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
| `site.js` | The site's only script: smooth scrolling, the phone and tablet menu, the photo viewer, easing things in as you scroll, the room photos in "Inside", and marking where you are in the navigation |
| `images/` | Photos, with no location data |
| `images/web/` | Right-sized copies of each photo, which the page loads. Each size comes in two formats: AVIF, which is smaller, and WebP for browsers that cannot read AVIF. Made by `tools/make-images.sh` |
| `tools/make-images.sh` | Makes the copies in `images/web/`. Not published |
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

The map in "The area" is drawn in `index.html` itself, inside the `<svg>` tag. To move or rename a place, edit its line there.

## One-time GitHub setup

Run this after the first push, from the repository folder. Replace `OWNER/REPO` with the real names.

```bash
gh api repos/OWNER/REPO/rulesets --method POST --input .github/rulesets/protect-main.json
```
