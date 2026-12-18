# Street Wax Records website

Open `index.html` to preview it. Upload everything in this folder to GitHub Pages as is; there is nothing to build.

## Swap in the real details
Everything made up is marked on the page with a tilted "Sample" sticker.

- `config.json`: town, phone, email. There is deliberately no street address, since pickup is at a house.
- `data/records.json`: the stock. Don't edit it by hand once Square is connected (below); the sync rewrites it.
- `index.html`: all page text. Search for `hype` to find every sample section, then delete that `<p class="hype">` line once the words are real.

Double-clicking `index.html` shows a saved copy of the two data files stored inside it (look for `id="fallback"`), because browsers won't read them from a folder. Once it's on GitHub Pages it reads the real files.

## Stock from Square
Every 15 minutes GitHub runs `scripts/sync_square.py`, which reads the Square catalog and rewrites `data/records.json`. The site updates a minute or two after that. Items sold in person or online drop off on their own.

**Adding an item in Square**
- Item name: `Artist - Title Format`, e.g. `Neil Young - Harvest LP`, `Nirvana - Nevermind 2CD`, `MF Doom - MM..FOOD CASS`, `Prince - Kiss 12"`. The format at the end moves to the version line ("2LP · Used"); a number only counts discs when it's joined on (`2LP`, `2xLP`), so `Weezer - 1192 LP` keeps its title. Gear works the same way: `Audio-Technica - AT-LP60X`.
- Category says what it is, and the condition for music: `Vinyl - New`, `Vinyl - Used`, `CD - New`, `CD - Used`, `Cassette - New`, `Cassette - Used`, `Turntables`, `Speakers`, `Headphones`, `Accessories`. Any other category (Electronic, Christmas, ...) is a genre.
- Price, and turn on stock tracking with the right count (1 for a used copy).
- Photo: optional. Without one, the sync finds the album cover on Apple Music or MusicBrainz, and gear gets drawn art.
- Description: shows on the back of the sleeve (condition notes, pressing).
- To hide an item from the site, archive it in Square. Sold-out items stay listed as "Sold out" for 14 days, then disappear.

On the site, vinyl slides out of its sleeve as a record, CDs as a CD, tapes as a cassette, and gear as a drawing of a turntable, speaker, headphones or a gift tag (`SW.disc` in `kit.js`).

**One-time setup**
1. In the [Square Developer dashboard](https://developer.squareup.com/apps), make an application, switch to **Production** and copy the **access token**.
2. In this repo on GitHub: Settings > Secrets and variables > Actions > New repository secret, named `SQUARE_ACCESS_TOKEN`.
3. Optional, on the **Variables** tab of the same page: `SQUARE_CATEGORY` (e.g. `Vinyl`) and `SQUARE_LOCATION_ID` if the account has more than one location.
4. Actions tab > "Sync stock from Square" > Run workflow, for the first run. It takes a few minutes the first time while it looks up covers (40 per run; the rest follow on later runs).

The sync also makes a Square checkout link for each in-stock version; the cart falls back on these until the checkout service below is set up. If a price changes in Square, the sync makes a new link and deletes the old one. `data/sync-cache.json` remembers covers and links between runs; it's safe to delete, but then every link is made again.

To try it on your own computer: `SQUARE_ACCESS_TOKEN=... python3 scripts/sync_square.py --dry-run` prints what it would publish and changes nothing.

## Cart and checkout
Shoppers press **Add to cart** on anything in stock. The cart lives in their browser (`cart.js`) and opens from the Cart button in the header. **Check out with Square** sends the whole cart to Square as one order.

Square only builds a checkout for several items through its API, which needs the access token, and the token must never be in the website. So a tiny service in `checkout/worker.js` holds it. The site sends it the variation ids and quantities. It checks that each one is still for sale and in stock, then asks Square for a checkout page. Prices always come from Square, never from the browser. After paying, Square sends the shopper back to the site, which empties their cart.

**One-time setup (Cloudflare Workers, free)**
1. Sign up at [dash.cloudflare.com](https://dash.cloudflare.com), then Workers & Pages > Create > Create Worker. Name it e.g. `streetwax-checkout`, Deploy, then Edit code: replace everything with `checkout/worker.js` and Deploy again.
2. The worker's Settings > Variables and secrets:
   - `SQUARE_ACCESS_TOKEN`, type **Secret**: the same production token as the GitHub secret.
   - `ALLOWED_ORIGINS`, type Text: `https://streetwax.ca,https://www.streetwax.ca`
   - Optional: `SQUARE_LOCATION_ID`, as for the sync.
3. Copy the worker's address (like `https://streetwax-checkout.yourname.workers.dev`) into `checkoutUrl` in `config.json` and push.

Until `checkoutUrl` is set, the cart still works: one item goes straight to its own Square link, and several items get a list of links to pay one at a time.

Each checkout makes a payment link in Square (Square Dashboard > Payment links). They are harmless; delete old ones whenever you like. If you change `worker.js`, paste it into Cloudflare again.

## Files
- `site.css`: colours and type. Each page's colours are the `body[data-at=...]` lines near the top.
- `cart.js`: the cart drawer and checkout.
- `checkout/`: the checkout service for Cloudflare (see above).
- `kit.js`: page switching, record sleeves, melting type, 3D records, the corner player.
- `three.js`: the 3D library (three.js 0.170, MIT licence).
- `favicon.ico`, `icons/`: the logo as the browser tab icon and phone home-screen icon.
- `fonts/`: Climate Crisis and Familjen Grotesk (SIL Open Font Licence).
