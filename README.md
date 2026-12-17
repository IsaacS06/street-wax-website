# Street Wax Records website

Open `index.html` to preview it. Upload everything in this folder to GitHub Pages as is; there is nothing to build.

## Swap in the real details
Everything made up is marked on the page with a tilted "Sample" sticker.

- `config.json`: town, phone, email. There is deliberately no street address, since pickup is at a house.
- `data/records.json`: the stock. Same layout as the first version of the site, so a Square sync that wrote that file can write this one. Each `variants[].url` is a Square checkout link; without one the Buy button says "Preview". Set `"sample": false` to hide the stock stickers and the footer note.
- `index.html`: all page text. Search for `hype` to find every sample section, then delete that `<p class="hype">` line once the words are real.

Double-clicking `index.html` shows a saved copy of the two data files stored inside it (look for `id="fallback"`), because browsers won't read them from a folder. Once it's on GitHub Pages it reads the real files.

## Files
- `site.css`: colours and type. Each page's colours are the `body[data-at=...]` lines near the top.
- `kit.js`: page switching, record sleeves, melting type, 3D records, the corner player.
- `three.js`: the 3D library (three.js 0.170, MIT licence).
- `fonts/`: Climate Crisis and Familjen Grotesk (SIL Open Font Licence).
