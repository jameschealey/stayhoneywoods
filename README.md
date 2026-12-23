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
| `index.html` | The front page: a short film of arriving at the house, then a letter with four objects as its menu (Explore, Gallery, Field notes, Reserve). A visitor who has been before skips the film |
| `letter/` | The front page's own files: its styles, script, film, images and list of photographs |
| `house.html` | The long page: the house, the rooms, the gallery, the area, "Good to know" and the common questions. The front page links to it |
| `styles.css` | Colors, type and layout |
| `site.js` | The site's main script: smooth scrolling, the phone and tablet menu, the photo viewer, easing things in as you scroll, the room photos in "Inside", marking where you are in the navigation, and fetching `map.js` |
| `map.js` | The site's other script: the 3D map in "The area". It is fetched only when a visitor scrolls to within three screens of the map, and it gets ready out of sight so that it is not freezing when they reach it |
| `map-data.js` | The map's data: roads, railways, rivers, names, driving routes and where the sharper photos sit. Written by `tools/make-map.py` |
| `map-air.js` | The map's sky, changing light, clouds and film-style finish |
| `map-life.js` | The map's moving cars, trains, boats and birds |
| `map-town.js` | The buildings between the places: plain houses and blocks at their true size, in the colours of the close views, with windows that light at dusk |
| `map-buildings.js` | The list of buildings for `map-town.js`. Written by `tools/make-map.py` |
| `map-close.js` | The close view of a place on the map: a square of land built like a game world, with real ground, roads, railways, water, trees, buildings and cars. Fetched when the camera comes near a place |
| `map-close-*.js` | The roads, railways, streams, water and buildings for each place's close view. Written by `tools/make-close.py` |
| `map-houses.js` | Turns building outlines into detailed houses, barns, sheds and churches for the close view |
| `map-trees.js` | The map's trees: pictures of scanned trees that turn to face the camera |
| `map-season.js` | The map's Christmas dressing: garland, snow and music-box carols. Fetched only from 1 December to 6 January |
| `audio/` | The map's piano music: Bach's Prelude in C major, as one MP3 file. Fetched only when a visitor presses the music button |
| `vendor/three/` | three.js, the 3D library the map is built with, and its licence. It is someone else's code, kept here so that nothing loads from outside the site. The only change is one line near the top of each add-on file (`Sky.js` and the files in `postprocessing/` and `shaders/`), which points at the copy of three.js beside it |
| `images/map/heights.webp` | The height of the land, as a grey picture. The 3D map is built from it. Made by `tools/make-map.py` |
| `images/map/cover.webp` | What covers the land: black is open land, grey is woods, white is water. Made by `tools/make-map.py` |
| `images/map/land-*.webp` | Aerial photographs of the whole area, in two sizes. Made by `tools/make-map.py` |
| `images/map/sharp-*.webp` | Sharp aerial photographs of the core of the map, in a grid of 64 squares that load as the camera roams. Made by `tools/make-map.py` |
| `images/map/near-*.webp` | A sharper still aerial photograph of the five kilometres around each place. Made by `tools/make-map.py` |
| `images/map/close/` | For each close view: the fine heights of its land, what covers the ground, the colour of the open ground, and the woods around it. Made by `tools/make-close.py` |
| `images/map/surface/` | Close-up surfaces: grass, forest floor, gravel, asphalt, walls and roofs. Made by `tools/make-surfaces.py` |
| `images/map/trees/` | Sheets of pictures of each kind of tree, from 32 sides. Made with `tools/tree-bake.html` |
| `images/` | Photos, with no location data |
| `images/web/` | Right-sized copies of each photo, which the page loads. Each size comes in two formats: AVIF, which is smaller, and WebP for browsers that cannot read AVIF. Made by `tools/make-images.sh` |
| `tools/make-images.sh` | Makes the copies in `images/web/`. Not published |
| `tools/make-map.py` | Downloads elevation and map data and makes the 3D map's data. Not published. It only needs running again if the map's area changes |
| `tools/make-footprints.py` | Downloads building outlines for a close view, where OpenStreetMap has few. Not published |
| `tools/make-close.py` | Makes the data for a close view. Not published |
| `tools/make-surfaces.py` | Downloads the close-up surfaces and prepares them. Not published |
| `tools/tree-bake.html`, `tools/tree-bake-serve.py` | Photograph a scanned tree from 32 sides to make its sheet of pictures. Not published |
| `404.html` | The page shown for a wrong address |
| `turnover.html` | A page for the hosts, at `/turnover`. It opens a private page on Claude, and Claude asks for the sign-in. Do not link to it from other pages, and do not add it to `sitemap.xml` or `robots.txt` |
| `apple-touch-icon.png` | The icon phones use for a home-screen shortcut |
| `share.jpg` | The picture that Messages, WhatsApp and social sites show when someone shares a link to the site |
| `fonts/` | EB Garamond, upright and italic, and its licence |
| `favicon.svg` | The browser tab icon |
| `CNAME` | Tells GitHub Pages which domain to serve |
| `_config.yml` | Tells GitHub Pages which files not to publish |
| `robots.txt` | Tells search engines and AI assistants that they may read the whole site, and where the sitemap is |
| `sitemap.xml` | The list of the site's pages for search engines. There is one page |
| `.github/rulesets/protect-main.json` | The branch protection rule, ready to apply |

## Adding or changing a photo

1. Save the photo in `images/` as a `.jpg`, no more than 2,400 pixels wide, with location data removed. A photo straight from a phone carries the place it was taken, so check.
2. On a Mac, run `sh tools/make-images.sh` from the repository folder. It needs `cwebp` and `ffmpeg`, which you can install with `brew install webp ffmpeg`.
3. In `house.html`, copy an existing `<picture>` line and change the file names and the sizes after each name to match the new files in `images/web/`. The line names each size twice: once ending in `.avif` and once ending in `.webp`.
4. Add the photo to the list in `letter/photos.js`, with the same description, so the front page's gallery shows it too.

## The map in "The area"

The places on the map are a list inside `<ul class="places">`. The list is in two files, `house.html` and `index.html`, because the map appears on both pages; change both. Each `<li>` is one place: its name, a line saying what it is, a sentence or two, and a link. `data-lat` and `data-lon` put it on the 3D map. To add, change or remove a place, edit that list.

The house is marked at the hamlet of Stanfordville, not at its address.

The Christmas garland, snow and music are switched on by `data-season="christmas"` on the map's `<div>` in `house.html` and `index.html`. They appear by themselves from 1 December to 6 January and stay away the rest of the year. Remove that attribute to stop them for good. The Christmas music is three old carols played by the browser itself, so there is no sound file, and it stays silent until a visitor presses its button.

The piano music is Bach's Prelude in C major from The Well-Tempered Clavier, played by Kimiko Ishizaka. She released the recording to the public domain (CC0), and it is on Wikimedia Commons. `audio/bach-prelude-in-c.mp3` is that recording made smaller and louder. It plays only when a visitor presses the music button, repeats until they press it again, and stops when they leave the page. The page's security policy lets sound files play from this site only.

The drawn map inside the `<svg>` tag is what visitors see when their browser cannot show the 3D map, or when they have asked their device for less motion. If you move a place, change it there too.

The terrain and the aerial photographs come from the U.S. Geological Survey. The roads, railways, buildings, rivers, lakes and town names come from OpenStreetMap. The credit line under the map is a condition of using them, so keep it.

The miles and minutes by car are worked out on James's computer from the house's real position, and only the rounded figures are stored here. The route drawn on the map starts at the hamlet, so the map does not show where the house is. The working that uses the address is kept out of this repository. A new place needs its route worked out the same way before it will show a distance.

### The close view

A place can have a close view: a square of land, 1.6 kilometres across, built like a game world instead of laid with a photograph. `data-close="NAME"` on the place's `<li>` in `house.html` and `index.html` switches it on, and the name must match the files `map-close-NAME.js` and `images/map/close/NAME-*`, and the name of the sharper photograph around the place (`images/map/near-NAME-2048.webp`). Two places that are close together can share one view, as Wing's Castle and the winery do. The map keeps one close view at a time and swaps it as the camera moves from place to place. A close view is built a little at a time over many pictures, and its photographs are unpacked in the background, so the map keeps moving while it loads. Phones keep the photograph for now, because the close view has not been tried on one.

The fine heights of a close view are stored as a PNG picture, with each height spread over its red and green values. `map.js` unpacks that file itself and does not let the browser read it as a picture. Some browsers and privacy add-ons change a picture's values slightly when a page reads them back, and one step of red is 25 metres of height, so the ground came out as spikes. A browser too old to unpack the file keeps the photograph.

To make the data for a close view, add the place to the `CLOSE` list near the top of `tools/make-footprints.py` and `tools/make-close.py`, then run both, in that order, with the same folder that `tools/make-map.py` used. Mark a place as a town in that list and its large buildings become flat-roofed town blocks instead of barns. The ground's cover (woods, grass, bare earth, ponds) is read from the aerial photograph, and land at sea level counts as the Hudson, so these are estimates, not a survey. What each building is (house, barn, shop) is guessed from its size, and its colours are invented.

The extra building outlines come from Microsoft's Global ML Building Footprints, under the Open Database License. The trees and the close-up surfaces come from Poly Haven, which gives its scans away with no conditions (CC0). Microsoft's credit under the map is a condition of use, so keep it.

The trees are made once. `tools/tree-bake.html` loads a scanned tree, photographs it from 8 directions at 4 heights, and sends the pictures to `tools/tree-bake-serve.py`, which saves them. The notes at the top of the page say how to run it.

The woods are partly an estimate. OpenStreetMap has few woods mapped east of the Hudson, so the map also treats steep ground and high ground as wooded. The names of towns and ranges are listed near the top of `tools/make-map.py`.

## Being found by search engines and AI assistants

People now ask assistants such as ChatGPT, Gemini and Claude where to stay, as well as searching. Both read the page the same way, so the site gives them three things:

1. **Plain facts on the page.** The "Common questions" section in `house.html` answers what guests ask most, in short sentences.
2. **Structured data.** Two blocks marked `application/ld+json` state the same facts in the form machines read. The one near the top of `index.html` describes the house. The one near the top of `house.html` repeats the common questions. Visitors do not see them.
3. **Open doors.** `robots.txt` lets every crawler in and `sitemap.xml` lists both pages.

Rules for changing any of it:

- Never add text that visitors cannot see in order to rank better. Search engines treat that as spam and can drop the site for it. The structured data is the one accepted kind of unseen text, and it must only repeat what the two pages say.
- When a question or answer changes, change it in both places: the "Common questions" section and the block marked `FAQPage`.
- When a fact about the house changes (guests, beds, check-in, rules), change it everywhere it appears. In `house.html`: the top of the page, "Good to know" and "Common questions". In `index.html`: the letter's words, the Reserve section and the block marked `VacationRental`. The letter itself is a picture, `letter/note.webp`, with the same words typed out twice in `index.html`. The facts must also match the listing.
- The structured data names the town only. Never add the street address or map coordinates.
- After a change to the page's wording, set the date in `sitemap.xml` to that day.

## The Reserve button

"Reserve your stay" appears twice in `house.html`: in the header and in the phone menu. The front page has a third button, "Check dates on OwnerRez", in its Reserve section in `index.html`. All three open the booking form that OwnerRez hosts for Honeywoods, in a new tab. Guests book and pay on OwnerRez, not on this site.

The address has two long codes: the form's id and the property's id. To get a new address, open the booking form under Widgets in OwnerRez and copy its "Hosted Link". Change all three copies.

## The guest rating

The facts strip under the main photo ends with one line: five small stars, then "5.0 from 3 guest reviews on Airbnb and Booking.com". The rating is every review on those two sites counted equally. A Booking.com score is out of 10, so it is halved first. In December 2026 that was three reviews, all top marks: 5.0.

The reviews themselves stay on those sites. The two names in the line are links to them.

When a new review arrives, work the average out again and change two things in `house.html`, both marked by a comment in the facts strip:

1. The width of the `stars-earned` box: the rating divided by 5, times 120. That is how much of the five stars is coloured.
2. The rating and the number of reviews in the sentence.

The front page states the rating too, in words, at the end of its Field notes section in `index.html`. Change that sentence as well.

The rating is not in the structured data. Google does not accept rating markup for reviews that live on other sites.

## Who can merge, and the security check

Nothing reaches `main`, and so nothing reaches the live site, without James's approval. Three files in `.github/` set this up:

| File | What it does |
|---|---|
| `rulesets/protect-main.json` | The rule on `main`: every change comes through a pull request, and the pull request needs an approval from a code owner. A new push after the approval cancels it. The repository's owner can merge his own pull requests. |
| `CODEOWNERS` | Names James as the code owner of every file, so the approval has to be his. |
| `workflows/flag-sensitive-changes.yml` | Looks at each pull request and flags changes that touch security or privacy. |

The check flags a pull request when it changes the security policy, the files in `.github/`, the domain name, third-party code or the ignore list. It flags a "Reserve your stay" button that leads somewhere new, and any other new or changed link that leaves the site, and shows where each one goes. It also flags new inline scripts or styles, anything loaded from another website, scripts that contact another website or store data in the browser, anything that looks like a password or key, and anything that looks like a street address or coordinates.

A flagged pull request gets the label `security-review`, a comment listing what was found, and a red cross. The check does not block merging and cannot judge whether a change is safe. It tells the reviewer where to look.

One limit: GitHub runs the pull request's own copy of the check, so a pull request that edits or deletes the check can quieten it. Read any change under `.github/` closely.

A collaborator with write access can push branches and open pull requests. They cannot merge without James's approval, and they cannot change the repository's settings, this rule, or who has access.

## One-time GitHub setup

Run this after the first push, from the repository folder. Replace `OWNER/REPO` with the real names.

```bash
gh api repos/OWNER/REPO/rulesets --method POST --input .github/rulesets/protect-main.json
```
