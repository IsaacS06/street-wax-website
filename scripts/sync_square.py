#!/usr/bin/env python3
"""Copy the record stock from Square into data/records.json.

Runs on GitHub every 15 minutes (.github/workflows/sync-stock.yml). It:
  1. reads every item, photo, category, price and stock count from Square;
  2. turns "Artist - Title" item names into artist and title, and categories like "Vinyl - Used" or
     "Turntables" into what the item is (kind), its condition and format; other categories are genres;
  3. finds cover art for items without a Square photo (Apple Music, then
     MusicBrainz / Cover Art Archive), remembering results in data/sync-cache.json;
  4. makes one Square checkout link per in-stock version so the Buy button works;
  5. rewrites data/records.json only when something actually changed.

Settings (environment variables):
  SQUARE_ACCESS_TOKEN  required. A production access token from the Square Developer dashboard.
  SQUARE_LOCATION_ID   optional. Which Square location's stock to use; defaults to the first active one.
  SQUARE_CATEGORY      optional. Only list items in this category (comma-separate several), e.g. "Vinyl".
  SQUARE_SANDBOX=1     optional. Use Square's test environment.

Flags: --dry-run prints what would change and writes nothing, makes no links.
       --no-links skips making checkout links.
Only the Python standard library is used, so there is nothing to install.
"""
import json, os, re, sys, time, uuid, unicodedata, urllib.parse, urllib.request, urllib.error
from datetime import datetime, timezone, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RECORDS = os.path.join(ROOT, 'data', 'records.json')
CACHE = os.path.join(ROOT, 'data', 'sync-cache.json')

SQUARE_VERSION = '2025-01-23'
UA = 'RecordShopStockSync/1.0'
SOLD_OUT_KEEP_DAYS = 14      # a sold-out record stays on the site (marked sold out) this long
COVER_RETRY_DAYS = 30        # a record with no cover found is searched again after this long
COVER_LOOKUPS_PER_RUN = 40   # keeps a first run with hundreds of records polite to the free services

NOW = datetime.now(timezone.utc)
ISO = lambda d: d.strftime('%Y-%m-%dT%H:%M:%SZ')


def warn(msg):
    print(f'::warning::{msg}' if os.environ.get('GITHUB_ACTIONS') else f'warning: {msg}', file=sys.stderr)


def http_json(url, method='GET', body=None, headers=None, timeout=30):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={'User-Agent': UA, 'Accept': 'application/json', **(headers or {})})
    if data is not None:
        req.add_header('Content-Type', 'application/json')
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read()
        return json.loads(raw) if raw else {}


# ---------------- Square ----------------

class Square:
    def __init__(self, token, sandbox=False):
        self.base = 'https://connect.squareupsandbox.com/v2' if sandbox else 'https://connect.squareup.com/v2'
        self.h = {'Authorization': f'Bearer {token}', 'Square-Version': SQUARE_VERSION}

    def call(self, path, method='GET', body=None):
        for attempt in range(4):
            try:
                return http_json(self.base + path, method, body, self.h)
            except urllib.error.HTTPError as e:
                detail = e.read().decode(errors='replace')
                if e.code == 429 or e.code >= 500:
                    time.sleep(2 ** attempt * 2)
                    continue
                if e.code == 401:
                    sys.exit('Square refused the access token (401). Check the SQUARE_ACCESS_TOKEN secret.')
                raise RuntimeError(f'Square {method} {path} failed ({e.code}): {detail}') from None
        raise RuntimeError(f'Square {method} {path} kept failing; try again later.')

    def location(self, wanted):
        locs = [l for l in self.call('/locations').get('locations', []) if l.get('status') == 'ACTIVE']
        if wanted:
            if not any(l['id'] == wanted for l in locs):
                sys.exit(f'SQUARE_LOCATION_ID {wanted} is not an active location. Active: ' + ', '.join(f"{l['id']} ({l.get('name')})" for l in locs))
            return wanted
        if not locs:
            sys.exit('This Square account has no active location.')
        if len(locs) > 1:
            warn('Several Square locations; using ' + locs[0].get('name', locs[0]['id']) + '. Set SQUARE_LOCATION_ID to choose.')
        return locs[0]['id']

    def catalog(self):
        objs, cursor = [], None
        while True:
            q = {'types': 'ITEM,IMAGE,CATEGORY'}
            if cursor:
                q['cursor'] = cursor
            r = self.call('/catalog/list?' + urllib.parse.urlencode(q))
            objs += r.get('objects', [])
            cursor = r.get('cursor')
            if not cursor:
                return objs

    def counts(self, ids, loc):
        out = {}
        for i in range(0, len(ids), 500):
            cursor = None
            while True:
                body = {'catalog_object_ids': ids[i:i + 500], 'location_ids': [loc], 'states': ['IN_STOCK']}
                if cursor:
                    body['cursor'] = cursor
                r = self.call('/inventory/counts/batch-retrieve', 'POST', body)
                for c in r.get('counts', []):
                    out[c['catalog_object_id']] = out.get(c['catalog_object_id'], 0) + int(float(c.get('quantity') or 0))
                cursor = r.get('cursor')
                if not cursor:
                    break
        return out

    def make_link(self, variation_id, loc):
        r = self.call('/online-checkout/payment-links', 'POST', {
            'idempotency_key': str(uuid.uuid4()),
            'order': {'location_id': loc, 'line_items': [{'catalog_object_id': variation_id, 'quantity': '1'}]},
        })
        pl = r['payment_link']
        return {'id': pl['id'], 'url': pl['url']}

    def drop_link(self, link_id):
        try:
            self.call(f'/online-checkout/payment-links/{link_id}', 'DELETE')
        except RuntimeError as e:
            warn(f'Could not delete an old checkout link: {e}')


def present(obj, loc):
    if obj.get('present_at_all_locations', True):
        return loc not in (obj.get('absent_at_location_ids') or [])
    return loc in (obj.get('present_at_location_ids') or [])


SEP = re.compile(r'\s+[-\u2013\u2014]\s*|\s*[\u2013\u2014]\s+|(?<=[\w.)])-\s+')
INVISIBLE = re.compile(r'[\u200b-\u200f\u202a-\u202e\u2060\ufeff]')


def split_name(name):
    """'Artist - Title' -> ('Artist', 'Title'). Takes hyphens, en and em dashes, also typed as 'Artist- Title'.
    No dash: title only. A hyphen inside a word (Jay-Z, Audio-Technica) is never a split."""
    name = ' '.join(INVISIBLE.sub('', name or '').split())
    parts = SEP.split(name, maxsplit=1)
    return (parts[0].strip(), parts[1].strip()) if len(parts) == 2 and parts[0].strip() and parts[1].strip() else ('', name)


# What each item is, from its Square categories. Anything else in categories is a genre.
KINDS = [('vinyl', r'^(vinyl|records?|lps?)\b'), ('cd', r'^cds?\b'), ('cassette', r'^(cassettes?|tapes?)\b'),
         ('turntable', r'^turntables?\b'), ('speakers', r'^speakers?\b'), ('headphones', r'^head ?phones?\b'),
         ('accessory', r'^accessor')]
MUSIC = {'vinyl': 'LP', 'cd': 'CD', 'cassette': 'Cassette'}
# a format at the end of a title: "Bleed American LP", "Stick Season (2LP)", "Nevermind 2CD", "Anthology 4LP Boxset",
# "Kiss 12"", "MM..FOOD CASS", "... [LP] [Pink]". A number only counts discs when it's joined on ("2LP", "2xLP", "2-12""),
# so "Weezer - 1192 LP" and "Vol. 1 LP" keep their numbers.
FMT = re.compile(r'\s*[(\[]?\b('
                 r'(?:\d\s*x\s*|\d)?(?:LP|CD)s?(?:\s*box\s*set)?'
                 r'|(?:\d[-x]\s*)?(?:7|10|12)(?:"|\u201d|\u2033|-inch| inch)(?:\s+single)?'
                 r'|EP|Cassette|Tape|CASS|(?:vinyl\s+)?box\s*set'
                 r')(?![\w"\u201d\u2033])[)\]]?(?=(?:\s*[(\[][^()\[\]]*[)\]])*\s*$)', re.I)


def fmt_label(raw):
    t = raw.strip()
    box = ' box set' if re.search(r'box\s*set', t, re.I) else ''
    m = re.match(r'(?:(\d)\s*x?\s*)?(LP|CD)', t, re.I)
    if m:
        n = int(m.group(1) or 1)
        return (f'{n}' if n > 1 else '') + m.group(2).upper() + box
    m = re.match(r'(?:(\d)[-x]\s*)?(7|10|12)', t)
    if m:
        return (f'{m.group(1)}\u00d7' if m.group(1) else '') + m.group(2) + '\u2033' + (' single' if re.search('single', t, re.I) else '')
    if re.match(r'(cassette|tape|cass)$', t, re.I):
        return 'Cassette'
    return 'Box set' if box else t.upper()


def kind_of(names, title):
    """-> (kind, condition or '', genres, title without its format, format label or '')"""
    kind, cond, genres = None, '', []
    for n in names:
        k = next((k for k, pat in KINDS if re.search(pat, n.strip(), re.I)), None)
        if k:
            kind = kind or k
            m = re.search(r'\b(new|used|pre-?owned)\b', n, re.I)
            if m and not cond:
                cond = 'New' if m.group(1).lower() == 'new' else 'Used'
        else:
            genres.append(n)
    fmt = ''
    m = list(FMT.finditer(title))
    if m:
        m = m[-1]
        fmt = fmt_label(m.group(1))
        title = (title[:m.start()] + title[m.end():]).strip(' -\u2013') or title
        if not kind:
            kind = 'cd' if 'CD' in fmt else 'cassette' if fmt == 'Cassette' else 'vinyl'
    return kind or 'vinyl', cond, genres, title, fmt


def build(objects, counts, loc, only_categories):
    """Square catalog objects -> records in the site's format (links and covers filled in later)."""
    images = {o['id']: o.get('image_data', {}).get('url') for o in objects if o['type'] == 'IMAGE'}
    cats = {o['id']: o.get('category_data', {}).get('name', '') for o in objects if o['type'] == 'CATEGORY'}
    only = {c.strip().lower() for c in (only_categories or '').split(',') if c.strip()}
    records = []
    for o in objects:
        if o['type'] != 'ITEM' or o.get('is_deleted') or not present(o, loc):
            continue
        d = o.get('item_data', {})
        if d.get('is_archived') or d.get('ecom_visibility') in ('HIDDEN', 'UNAVAILABLE'):
            continue
        if d.get('product_type') not in (None, 'REGULAR'):
            continue
        cat_ids = [c['id'] for c in d.get('categories') or []] or ([d['category_id']] if d.get('category_id') else [])
        names = [cats[c] for c in cat_ids if cats.get(c)]
        if only and not any(n.lower() in only for n in names):
            continue
        variants = []
        for v in d.get('variations') or []:
            vd = v.get('item_variation_data', {})
            if v.get('is_deleted') or not present(v, loc) or vd.get('sellable') is False:
                continue
            over = next((x for x in vd.get('location_overrides') or [] if x.get('location_id') == loc), {})
            tracked = over.get('track_inventory', vd.get('track_inventory', False))
            qty = counts.get(v['id'], 0) if tracked else None
            money = vd.get('price_money') if vd.get('pricing_type', 'FIXED_PRICING') == 'FIXED_PRICING' else None
            vname = (vd.get('name') or '').strip()
            variants.append({
                'id': v['id'],
                'name': '' if vname.lower() == 'regular' else vname,
                'price': money.get('amount') if money else None,
                'quantity': qty,
                'available': not over.get('sold_out', False) and qty != 0,
                'url': None,
            })
        if not variants:
            continue
        artist, title = split_name(d.get('name'))
        kind, cond, genres, title, fmt = kind_of([n for n in names if n.lower() not in only], title)
        for v in variants:  # "LP · New", "2LP · Used", "CD · New"; gear keeps its own names
            if kind in MUSIC and '\u00b7' not in v['name']:
                v['name'] = ' \u00b7 '.join(x for x in (fmt or MUSIC[kind], v['name'] or cond) if x)
            elif not v['name'] and len(variants) > 1:
                v['name'] = cond or 'New'
        img = next((images[i] for i in d.get('image_ids') or [] if images.get(i)), None)
        records.append({
            'id': o['id'],
            'kind': kind,
            'artist': artist,
            'title': title,
            'genres': genres,
            'description': (d.get('description_plaintext') or re.sub(r'<[^>]+>', ' ', d.get('description') or '')).strip(),
            'image': img,
            'updatedAt': o.get('updated_at'),
            'variants': variants,
        })
    return records


# ---------------- cover art ----------------

def norm(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()
    s = re.sub(r'[\(\[].*?[\)\]]', ' ', s)   # (Remastered), [Deluxe], (180g) ...
    s = s.replace('&', ' and ')
    s = re.sub(r'[^a-z0-9 ]', ' ', s)
    s = re.sub(r'^the ', '', ' '.join(s.split()))
    return s


def same(a, b):
    a, b = norm(a), norm(b)
    return bool(a and b) and (a == b or a.startswith(b + ' ') or b.startswith(a + ' '))


def cover_apple(artist, title):
    q = urllib.parse.urlencode({'term': f'{artist} {title}', 'entity': 'album', 'limit': 15, 'country': 'CA'})
    for r in http_json('https://itunes.apple.com/search?' + q).get('results', []):
        if same(r.get('artistName'), artist) and same(r.get('collectionName'), title) and r.get('artworkUrl100'):
            return r['artworkUrl100'].replace('100x100bb', '600x600bb')
    return None


def cover_musicbrainz(artist, title):
    esc = lambda s: re.sub(r'([+\-&|!(){}\[\]^"~*?:\\/])', r'\\\1', s)
    q = urllib.parse.urlencode({'query': f'releasegroup:"{esc(title)}" AND artist:"{esc(artist)}"', 'fmt': 'json', 'limit': 5})
    time.sleep(1.1)  # MusicBrainz allows one request a second
    for rg in http_json('https://musicbrainz.org/ws/2/release-group/?' + q).get('release-groups', []):
        credit = ''.join(c.get('name', '') + c.get('joinphrase', '') for c in rg.get('artist-credit', []))
        if rg.get('score', 0) >= 90 and same(rg.get('title'), title) and same(credit, artist):
            try:
                http_json(f"https://coverartarchive.org/release-group/{rg['id']}")
                return f"https://coverartarchive.org/release-group/{rg['id']}/front-500"
            except urllib.error.HTTPError:
                continue
    return None


def add_covers(records, cache):
    covers, looked = cache.setdefault('covers', {}), 0
    for r in records:
        if r['image'] or not r['artist'] or r.get('kind') not in MUSIC:  # gear without a photo gets drawn art
            continue
        key = norm(r['artist']) + '|' + norm(r['title'])
        hit = covers.get(key)
        stale = hit and not hit.get('url') and datetime.fromisoformat(hit['checked'].replace('Z', '+00:00')) < NOW - timedelta(days=COVER_RETRY_DAYS)
        if hit and not stale:
            r['image'] = hit.get('url')
            continue
        if looked >= COVER_LOOKUPS_PER_RUN:
            continue
        looked += 1
        url, src, failed = None, None, False
        for name, fn in (('apple', cover_apple), ('musicbrainz', cover_musicbrainz)):
            try:
                url = fn(r['artist'], r['title'])
            except Exception as e:  # a lookup service being down shouldn't stop the stock update
                warn(f'{name} cover lookup failed for {r["artist"]} - {r["title"]}: {e}')
                failed = True
                continue
            if url:
                src = name
                break
        time.sleep(3)  # Apple's search allows about 20 a minute
        r['image'] = url
        if url or not failed:  # a service that was down gets asked again next run, not in 30 days
            covers[key] = {'url': url, 'source': src, 'checked': ISO(NOW)}
    return looked


# ---------------- checkout links ----------------

def add_links(records, cache, sq, loc, make):
    links, made = cache.setdefault('links', {}), 0
    for r in records:
        for v in r['variants']:
            have = links.get(v['id'])
            if have and have.get('price') == v['price']:
                v['url'] = have['url']
                continue
            if not make or v['price'] is None or not v['available']:
                v['url'] = None
                continue
            if have:  # price changed: the old link would charge the old price
                sq.drop_link(have['id'])
            link = sq.make_link(v['id'], loc)
            links[v['id']] = {**link, 'price': v['price']}
            v['url'] = link['url']
            made += 1
    return made


# ---------------- sold-out records ----------------

def trim_sold_out(records, cache):
    since = cache.setdefault('soldOutSince', {})
    keep = []
    for r in records:
        if any(v['available'] for v in r['variants']):
            since.pop(r['id'], None)
            keep.append(r)
            continue
        first = since.setdefault(r['id'], ISO(NOW))
        if datetime.fromisoformat(first.replace('Z', '+00:00')) > NOW - timedelta(days=SOLD_OUT_KEEP_DAYS):
            keep.append(r)
    live = {r['id'] for r in records}
    for k in [k for k in since if k not in live]:
        del since[k]
    return keep


def load(path, default):
    try:
        with open(path) as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def save(path, obj):
    with open(path, 'w') as f:
        json.dump(obj, f, indent=1, ensure_ascii=False)
        f.write('\n')


def main():
    dry = '--dry-run' in sys.argv
    token = os.environ.get('SQUARE_ACCESS_TOKEN', '').strip()
    if not token:
        warn('SQUARE_ACCESS_TOKEN is not set, so the stock was not updated. Add it under the repo\'s Settings > Secrets and variables > Actions.')
        return
    sq = Square(token, os.environ.get('SQUARE_SANDBOX') == '1')
    loc = sq.location(os.environ.get('SQUARE_LOCATION_ID', '').strip())
    objects = sq.catalog()
    var_ids = [v['id'] for o in objects if o['type'] == 'ITEM' for v in o.get('item_data', {}).get('variations') or []]
    records = build(objects, sq.counts(var_ids, loc) if var_ids else {}, loc, os.environ.get('SQUARE_CATEGORY'))
    cache = load(CACHE, {})
    records = trim_sold_out(records, cache)
    looked = add_covers(records, cache)
    made = add_links(records, cache, sq, loc, make=not dry and '--no-links' not in sys.argv)
    records.sort(key=lambda r: r.get('updatedAt') or '', reverse=True)

    old = load(RECORDS, {})
    currency = next((o['item_data']['variations'][0]['item_variation_data'].get('price_money', {}).get('currency')
                     for o in objects if o['type'] == 'ITEM' and o.get('item_data', {}).get('variations')), None) or 'CAD'
    new = {'sample': False, 'generatedAt': old.get('generatedAt'), 'currency': currency, 'records': records}
    with_photo = sum(1 for r in records if r['image'])
    print(f'{len(records)} records, {with_photo} with covers ({looked} looked up), {made} new checkout links.')
    if dry:
        print(json.dumps(records[:3], indent=1, ensure_ascii=False))
        return
    if new != old:
        new['generatedAt'] = ISO(NOW)
        save(RECORDS, new)
        print('records.json updated.')
    else:
        print('No stock changes.')
    save(CACHE, cache)


if __name__ == '__main__':
    main()
