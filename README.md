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
| `site.js` | The site's main script: smooth scrolling, the phone and tablet menu, the photo viewer, easing things in as you scroll, the room photos in "Inside", marking where you are in the navigation, fetching `map.js`, and sizing the booking form |
| `map.js` | The site's other script: the 3D map in "The area". It is fetched only when a visitor scrolls near the map. It also holds the roads, railways, rivers and names, which `tools/make-map.py` writes |
| `images/map/heights.webp` | The height of the land, as a grey picture. The 3D map is built from it. Made by `tools/make-map.py` |
| `images/map/cover.webp` | What covers the land: black is open land, grey is woods, white is water. Made by `tools/make-map.py` |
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

The places on the map are a list in `index.html`, inside `<ul class="places">`. Each `<li>` is one place: its name, a line saying what it is, a sentence or two, and a link. `data-lat` and `data-lon` put it on the 3D map. To add, change or remove a place, edit that list.

The house is marked at the hamlet of Stanfordville, not at its address.

The drawn map inside the `<svg>` tag is what visitors see when their browser cannot show the 3D map, or when they have asked their device for less motion. If you move a place, change it there too.

The terrain comes from U.S. Geological Survey data. The roads, railways, rivers, lakes and town names come from OpenStreetMap. The credit line under the map is a condition of using them, so keep it.

The woods are partly an estimate. OpenStreetMap has few woods mapped east of the Hudson, so the map also treats steep ground and high ground as wooded. The names of towns and ranges are listed near the top of `tools/make-map.py`.

## The booking form

The form under "Reserve your stay" is a frame from OwnerRez, the booking system. The form and the payment page run on OwnerRez's site, inside that box. This site never sees what a guest types into it.

The frame's address is in `index.html`, in the `<iframe>` tag. It holds the widget's id and the property's id from OwnerRez. To add another OwnerRez widget, such as a calendar, copy that `<iframe>` line and change the widget id. Keep the class `booking__frame`, which is how `site.js` knows to size it.

OwnerRez only shows the form on the site it was made for, so in a local preview the form appears but a booking made there may not behave as it does live.

## One-time GitHub setup

Run this after the first push, from the repository folder. Replace `OWNER/REPO` with the real names.

```bash
gh api repos/OWNER/REPO/rulesets --method POST --input .github/rulesets/protect-main.json
```
