# stayhoneywoods.com

The website for Honeywoods, a rental home in Stanfordville, New York.

The working rules and security rules are in a steering file that is kept out of this repository. Ask James for a copy and save it as `private/STEERING.md`. Read it before making a change.

## Preview on your computer

```bash
python3 -m http.server 4173 --bind 127.0.0.1
```

Then open http://127.0.0.1:4173 in a browser.

## Files

| File | What it is |
|---|---|
| `index.html` | The page |
| `styles.css` | Colors, type and layout |
| `site.js` | The site's main script: smooth scrolling, the phone and tablet menu, the photo viewer, easing things in as you scroll, the room photos in "Inside", marking where you are in the navigation, and fetching `map.js` |
| `map.js` | The site's other script: the 3D map in "The area". It is fetched only when a visitor scrolls near the map |
| `map-data.js` | The map's data: roads, railways, rivers, names, driving routes and where the sharper photos sit. Written by `tools/make-map.py` |
| `map-air.js` | The map's sky, changing light, clouds and film-style finish |
| `map-life.js` | The map's moving cars, trains, boats and birds |
| `map-miniatures.js` | The small 3D models that stand at each place on the map |
| `map-town.js` | Raises the buildings of the towns as simple blocks with roofs, lit at dusk |
| `map-buildings.js` | The list of buildings for `map-town.js`. Written by `tools/make-map.py` |
| `map-season.js` | The map's Christmas dressing: garland, snow and music-box carols. Fetched only from 1 December to 6 January |
| `vendor/three/` | three.js, the 3D library the map is built with, and its licence. It is someone else's code, kept here so that nothing loads from outside the site. The only change is one line near the top of each add-on file (`Sky.js` and the files in `postprocessing/` and `shaders/`), which points at the copy of three.js beside it |
| `images/map/heights.webp` | The height of the land, as a grey picture. The 3D map is built from it. Made by `tools/make-map.py` |
| `images/map/cover.webp` | What covers the land: black is open land, grey is woods, white is water. Made by `tools/make-map.py` |
| `images/map/land-*.webp` | Aerial photographs of the whole area, in two sizes. Made by `tools/make-map.py` |
| `images/map/sharp-*.webp` | Sharp aerial photographs of the core of the map, in a grid of 64 squares that load as the camera roams. Made by `tools/make-map.py` |
| `images/map/near-*.webp` | A sharper still aerial photograph of the five kilometres around each place. Made by `tools/make-map.py` |
| `images/` | Photos, with no location data |
| `images/web/` | Right-sized copies of each photo, which the page loads. Each size comes in two formats: AVIF, which is smaller, and WebP for browsers that cannot read AVIF. Made by `tools/make-images.sh` |
| `tools/make-images.sh` | Makes the copies in `images/web/`. Not published |
| `tools/make-map.py` | Downloads elevation and map data and makes the 3D map's data. Not published. It only needs running again if the map's area changes |
| `404.html` | The page shown for a wrong address |
| `apple-touch-icon.png` | The icon phones use for a home-screen shortcut |
| `share.jpg` | The picture that Messages, WhatsApp and social sites show when someone shares a link to the site |
| `fonts/` | EB Garamond, upright and italic, and its licence |
| `favicon.svg` | The browser tab icon |
| `CNAME` | Tells GitHub Pages which domain to serve |
| `_config.yml` | Tells GitHub Pages which files not to publish |
| `.github/rulesets/protect-main.json` | The branch protection rule, ready to apply |

## Adding or changing a photo

1. Save the photo in `images/` as a `.jpg`, with location data removed.
2. On a Mac, run `sh tools/make-images.sh` from the repository folder. It needs `cwebp` and `ffmpeg`, which you can install with `brew install webp ffmpeg`.
3. In `index.html`, copy an existing `<picture>` line and change the file names and the sizes after each name to match the new files in `images/web/`. The line names each size twice: once ending in `.avif` and once ending in `.webp`.

## The map in "The area"

The places on the map are a list in `index.html`, inside `<ul class="places">`. Each `<li>` is one place: its name, a line saying what it is, a sentence or two, and a link. `data-lat` and `data-lon` put it on the 3D map, and `data-kind` picks the small model that stands there: `house`, `town`, `castle`, `winery`, `aerodrome`, `retreat` or `station`. To add, change or remove a place, edit that list.

The house is marked at the hamlet of Stanfordville, not at its address.

The Christmas garland, snow and music are switched on by `data-season="christmas"` on the map's `<div>` in `index.html`. They appear by themselves from 1 December to 6 January and stay away the rest of the year. Remove that attribute to stop them for good. The music is three old carols played by the browser itself, so there is no sound file, and it stays silent until a visitor presses the music button.

The drawn map inside the `<svg>` tag is what visitors see when their browser cannot show the 3D map, or when they have asked their device for less motion. If you move a place, change it there too.

The terrain and the aerial photographs come from the U.S. Geological Survey. The roads, railways, buildings, rivers, lakes and town names come from OpenStreetMap. The credit line under the map is a condition of using them, so keep it.

The miles and minutes by car are worked out on James's computer from the house's real position, and only the rounded figures are stored here. The route drawn on the map starts at the hamlet, so the map does not show where the house is. The working that uses the address is kept out of this repository. A new place needs its route worked out the same way before it will show a distance.

The woods are partly an estimate. OpenStreetMap has few woods mapped east of the Hudson, so the map also treats steep ground and high ground as wooded. The names of towns and ranges are listed near the top of `tools/make-map.py`.

## One-time GitHub setup

Run this after the first push, from the repository folder. Replace `OWNER/REPO` with the real names.

```bash
gh api repos/OWNER/REPO/rulesets --method POST --input .github/rulesets/protect-main.json
```
