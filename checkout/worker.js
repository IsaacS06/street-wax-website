/* Street Wax checkout: turns the website's cart into one Square checkout page.

   Runs as a Cloudflare Worker (free plan is plenty). The site sends
     POST { items: [{ id: "<Square variation id>", quantity: 2 }, ...] }
   and gets back { url: "https://square.link/..." } to send the shopper to.

   Prices are never taken from the browser: Square fills them in from the catalog, so a
   tampered cart can only change *which* items and how many. Each item is checked first:
   it must exist, be for sale at this location, have a fixed price and enough stock.

   Settings (Cloudflare: Worker > Settings > Variables and secrets):
     SQUARE_ACCESS_TOKEN  secret, required. Same production token the stock sync uses.
     ALLOWED_ORIGINS      required. Sites allowed to ask, comma-separated, e.g. "https://streetwax.ca,https://www.streetwax.ca".
     SQUARE_LOCATION_ID   optional. Defaults to the first active location.
     SQUARE_SANDBOX       optional. "1" uses Square's test environment.
*/
const SQUARE_VERSION = '2025-01-23';
const MAX_LINES = 50, MAX_QTY = 20;
let cachedLocation = null;

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
    const ok = allowed.includes(origin);
    const cors = ok ? {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    } : { 'Vary': 'Origin' };
    const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors } });

    if (req.method === 'OPTIONS') return new Response(null, { status: ok ? 204 : 403, headers: cors });
    if (req.method !== 'POST') return reply({ error: 'Send the cart with POST.' }, 405);
    if (!ok) return reply({ error: 'This site is not allowed to start a checkout.' }, 403);
    if (!env.SQUARE_ACCESS_TOKEN) return reply({ error: 'Checkout is not set up yet.' }, 503);

    // ---- read and tidy the cart ----
    let body;
    try { body = await req.json(); } catch { return reply({ error: 'The cart could not be read.' }, 400); }
    const raw = Array.isArray(body?.items) ? body.items : [];
    const want = new Map();
    for (const it of raw) {
      const id = String(it?.id || ''), q = Number(it?.quantity);
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(id) || !Number.isInteger(q) || q < 1) return reply({ error: 'The cart has an item it does not recognise.' }, 400);
      want.set(id, Math.min(MAX_QTY, (want.get(id) || 0) + q));
    }
    if (!want.size) return reply({ error: 'The cart is empty.' }, 400);
    if (want.size > MAX_LINES) return reply({ error: `Up to ${MAX_LINES} different items per order, please.` }, 400);

    const base = env.SQUARE_SANDBOX === '1' ? 'https://connect.squareupsandbox.com/v2' : 'https://connect.squareup.com/v2';
    const sq = async (path, method = 'GET', payload) => {
      const r = await fetch(base + path, {
        method,
        headers: { 'Authorization': `Bearer ${env.SQUARE_ACCESS_TOKEN}`, 'Square-Version': SQUARE_VERSION, 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: payload ? JSON.stringify(payload) : undefined,
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`Square ${method} ${path} ${r.status}: ${JSON.stringify(data.errors || data)}`);
      return data;
    };

    try {
      const loc = await locationId(sq, env);
      const ids = [...want.keys()];

      // ---- is each item still for sale, and how many are there? ----
      const cat = await sq('/catalog/batch-retrieve', 'POST', { object_ids: ids, include_related_objects: true });
      const vars = new Map((cat.objects || []).filter(o => o.type === 'ITEM_VARIATION').map(o => [o.id, o]));
      const items = new Map((cat.related_objects || []).filter(o => o.type === 'ITEM').map(o => [o.id, o]));
      const present = o => o.present_at_all_locations !== false ? !(o.absent_at_location_ids || []).includes(loc) : (o.present_at_location_ids || []).includes(loc);

      const problems = [], tracked = [];
      for (const id of ids) {
        const v = vars.get(id), vd = v?.item_variation_data || {}, item = items.get(vd.item_id), over = (vd.location_overrides || []).find(x => x.location_id === loc) || {};
        const forSale = v && !v.is_deleted && present(v) && vd.sellable !== false && item && !item.is_deleted && present(item) && !item.item_data?.is_archived
          && (vd.pricing_type || 'FIXED_PRICING') === 'FIXED_PRICING' && vd.price_money && !over.sold_out;
        if (!forSale) { problems.push({ id, available: 0 }); continue; }
        if (over.track_inventory ?? vd.track_inventory) tracked.push(id);
      }
      if (tracked.length) {
        const have = new Map();
        let cursor;
        do {
          const r = await sq('/inventory/counts/batch-retrieve', 'POST', { catalog_object_ids: tracked, location_ids: [loc], states: ['IN_STOCK'], ...(cursor ? { cursor } : {}) });
          for (const c of r.counts || []) have.set(c.catalog_object_id, (have.get(c.catalog_object_id) || 0) + Math.floor(Number(c.quantity) || 0));
          cursor = r.cursor;
        } while (cursor);
        for (const id of tracked) {
          const n = have.get(id) || 0;
          if (n < want.get(id)) problems.push({ id, available: n });
        }
      }
      if (problems.length) return reply({ error: 'Some things in your cart just sold or are running low.', problems }, 409);

      // ---- one checkout page for the whole cart ----
      const link = await sq('/online-checkout/payment-links', 'POST', {
        idempotency_key: crypto.randomUUID(),
        order: { location_id: loc, line_items: ids.map(id => ({ catalog_object_id: id, quantity: String(want.get(id)) })) },
        checkout_options: { redirect_url: `${origin}/?paid=1` },
      });
      return reply({ url: link.payment_link.url });
    } catch (e) {
      console.error(e.stack || String(e));
      return reply({ error: 'Square could not start the checkout. Please try again in a minute.' }, 502);
    }
  },
};

async function locationId(sq, env) {
  if (env.SQUARE_LOCATION_ID) return env.SQUARE_LOCATION_ID.trim();
  if (cachedLocation) return cachedLocation;
  const locs = ((await sq('/locations')).locations || []).filter(l => l.status === 'ACTIVE');
  if (!locs.length) throw new Error('This Square account has no active location.');
  return (cachedLocation = locs[0].id);
}
