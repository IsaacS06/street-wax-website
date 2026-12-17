# Street Wax Records website

Open `index.html` to preview it. Upload everything in this folder to GitHub Pages as is; there is nothing to build.

## Swap in the real details
Everything made up is marked on the page with a tilted "Sample" sticker.

- `config.json`: town, phone, email. There is deliberately no street address, since pickup is at a house.
- `data/records.json`: the stock. Don't edit it by hand once Square is connected (below); the sync rewrites it.
- `index.html`: all page text. Search for `hype` to find every sample section, then delete that `<p class="hype">` line once the words are real.

Double-clicking `index.html` shows a saved copy of the two data files stored inside it (look for `id="fallback"`), because browsers won't read them from a folder. Once it's on GitHub Pages it reads the real files.

## Stock from Square
Every 15 minutes GitHub runs `scripts/sync_square.py`, which reads the Square catalog and rewrites `data/records.json`. The site updates a minute or two after that. Records sold in person or online drop off on their own.

**Adding a record in Square**
- Item name: `Artist - Title`, e.g. `Neil Young - Harvest`. A plain hyphen, en dash or em dash all work, with spaces around it. Without one, the whole name becomes the title.
- Price, and turn on stock tracking with the right count (1 for a used copy).
- Variations are the versions: name them like `LP · VG+` or `2xLP · New`. A single variation left as "Regular" shows no version name.
- Categories become genres (Jazz, Rock, ...). If the shop sells other things in Square, put records in a `Vinyl` category too and set `SQUARE_CATEGORY` (below).
- Photo: optional. Without one, the sync finds the album cover on Apple Music or MusicBrainz. A photo of the actual copy always wins, and is worth taking for used records or when the found cover is the wrong pressing.
- Description: shows on the back of the sleeve (condition notes, pressing).
- To hide an item from the site, archive it in Square. Sold-out records stay listed as "Sold out" for 14 days, then disappear.

**One-time setup**
1. In the [Square Developer dashboard](https://developer.squareup.com/apps), make an application, switch to **Production** and copy the **access token**.
2. In this repo on GitHub: Settings > Secrets and variables > Actions > New repository secret, named `SQUARE_ACCESS_TOKEN`.
3. Optional, on the **Variables** tab of the same page: `SQUARE_CATEGORY` (e.g. `Vinyl`) and `SQUARE_LOCATION_ID` if the account has more than one location.
4. Actions tab > "Sync stock from Square" > Run workflow, for the first run. It takes a few minutes the first time while it looks up covers (40 per run; the rest follow on later runs).

The Buy button opens a Square checkout link the sync makes for each in-stock version. If a price changes in Square, the sync makes a new link and deletes the old one. `data/sync-cache.json` remembers covers and links between runs; it's safe to delete, but then every link is made again.

To try it on your own computer: `SQUARE_ACCESS_TOKEN=... python3 scripts/sync_square.py --dry-run` prints what it would publish and changes nothing.

## Files
- `site.css`: colours and type. Each page's colours are the `body[data-at=...]` lines near the top.
- `kit.js`: page switching, record sleeves, melting type, 3D records, the corner player.
- `three.js`: the 3D library (three.js 0.170, MIT licence).
- `fonts/`: Climate Crisis and Familjen Grotesk (SIL Open Font Licence).
