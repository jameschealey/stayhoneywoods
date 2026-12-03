#!/usr/bin/env python3
"""Makes the data for the close, modelled view of a place on the 3D map in "The area".

Run it on a Mac, from the repository folder, after tools/make-map.py has filled the same folder:
    python3 tools/make-close.py THE_SAME_FOLDER
(add place names after the folder to make only those places)

For each place in CLOSE it downloads (once, into that folder):
  1. Finer elevation tiles from the AWS Terrain Tiles open dataset (U.S. Geological Survey data).
  2. From OpenStreetMap: every road, lane, stream, building and named ground inside the square.
It reuses the aerial photographs that make-map.py has already fetched. Then it writes, for a place
called NAME:
  - images/map/close/NAME-heights.png: the fine heights of the land, already levelled under the roads
    and dished under the ponds. Each height is two bytes, red then green, in tenths of a metre above
    the lowest point of the square.
  - images/map/close/NAME-ground.webp: what lies on the ground at each point. Red is how much tree
    cover there is, green how dry the grass is, blue how much is paved or bare earth.
  - images/map/close/NAME-tint.webp: the colour of the open ground, taken from the photograph with
    the trees and their shadows painted out.
  - images/map/close/NAME-woods.webp: how much tree cover there is across the wider photograph
    that make-map.py laid around the place (white is thick woods).
  - map-close-NAME.js: the roads, streams, ponds and buildings as lists of points, in metres from
    the middle of the square (x to the east, z to the south).
If the folder holds footprints-NAME.json (building outlines from another open source, see the
README), those buildings are used as well as OpenStreetMap's.
It needs curl, ffmpeg and cwebp. Nothing about the house's address goes in or comes out.
"""
import json, math, os, shutil, subprocess, sys, time

# These must stay the same as in tools/make-map.py: they fix where the map's edges are.
WEST, EAST, NORTH, SOUTH = -74.32, -73.40, 42.24, 41.62
ZOOM = 11
SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
AGENT = 'map-data-tool/1.0'
PHOTO_ZOOM = 16

# The places with a modelled close view: name, latitude, longitude, half the width of the square in
# metres, and whether it is a town (there, large buildings are town blocks, not barns).
CLOSE = [['honeywoods', 41.8676, -73.7134, 800, False], ['pine-plains', 41.9797, -73.6563, 800, True], ['millbrook', 41.8405, -73.6822, 800, False],
         ['aerodrome', 41.9703, -73.8649, 800, False], ['omega', 41.8855, -73.8199, 800, False], ['rhinecliff', 41.9213, -73.9513, 800, True],
         ['wassaic', 41.8148, -73.5623, 800, False], ['poughkeepsie', 41.7070, -73.9380, 800, True]]
HEIGHT_ZOOM = 14         # one pixel is about 7 metres here
HEIGHT_STEP = 2          # metres between the heights that are stored
GROUND_PIXELS = 1024     # the ground picture is this many pixels across

cache = sys.argv[1]
os.makedirs('images/map/close', exist_ok=True)

def tile_x(lon): return (lon + 180) / 360 * 2 ** ZOOM
def tile_y(lat): return (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** ZOOM
LEFT, RIGHT, TOP, BOTTOM = tile_x(WEST), tile_x(EAST), tile_y(NORTH), tile_y(SOUTH)
KM_WIDE = (EAST - WEST) * 111.32 * math.cos(math.radians((NORTH + SOUTH) / 2))
KM_DEEP = KM_WIDE * (BOTTOM - TOP) / (RIGHT - LEFT)

def fetch(name, urls, query=None):
    """Downloads a file once. A busy server is tried again, more slowly each time."""
    path = os.path.join(cache, name)
    for attempt in range(12):
        if os.path.exists(path):
            return path
        command = ['curl', '-s', '-f', '-m', '300', '-A', AGENT, '-o', path + '.part', urls[attempt % len(urls)]]
        if query:
            command += ['--data-urlencode', 'data=' + query]
        if subprocess.run(command).returncode == 0:
            os.rename(path + '.part', path)
        else:
            time.sleep(min(15 * 2 ** attempt, 180))
    raise SystemExit('Could not download ' + name)

def pixels(path, extra=()):
    """Reads a picture as raw red, green, blue bytes."""
    return subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, *extra, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout

def save(name, raw, width, height, form, quality):
    """Writes raw bytes as a picture into the folder, then copies it to the site (see the README on why)."""
    plain = os.path.join(cache, name + '.png')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', form, '-s', '%dx%d' % (width, height), '-i', '-', '-frames:v', '1', plain], input=bytes(raw), check=True)
    if quality is None:
        shutil.copyfile(plain, 'images/map/close/%s.png' % name)
        return
    small = os.path.join(cache, name + '.webp')
    subprocess.run(['cwebp', '-quiet'] + quality + [plain, '-o', small], check=True)
    shutil.copyfile(small, 'images/map/close/%s.webp' % name)

for name, lat, lon, half, town in CLOSE:
    if len(sys.argv) > 2 and name not in sys.argv[2:]:      # name places after the folder to make only those
        continue
    # Where the square sits. Points are measured in metres from its middle, to the east (x) and south (z),
    # on the same footing as the map itself, so a point here lands on the same spot there.
    mid_x, mid_y = tile_x(lon), tile_y(lat)
    per_metre_x = (RIGHT - LEFT) / (KM_WIDE * 1000)        # tiles to a metre, across
    per_metre_y = (BOTTOM - TOP) / (KM_DEEP * 1000)        # and down
    def spot(lon, lat):
        return ((tile_x(lon) - mid_x) / per_metre_x, (tile_y(lat) - mid_y) / per_metre_y)
    def lonlat(x, z):
        tx, ty = mid_x + x * per_metre_x, mid_y + z * per_metre_y
        return (tx / 2 ** ZOOM * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * ty / 2 ** ZOOM)))))

    # ---------- 1. The aerial photograph of the square, from the tiles make-map.py fetched ----------
    scale = 2 ** (PHOTO_ZOOM - ZOOM)
    left, right = (mid_x - half * per_metre_x) * scale, (mid_x + half * per_metre_x) * scale
    top, bottom = (mid_y - half * per_metre_y) * scale, (mid_y + half * per_metre_y) * scale
    row = os.path.join(cache, 'row_close-' + name)
    shutil.rmtree(row, ignore_errors=True)
    os.makedirs(row)
    number = 0
    for y in range(int(top), int(bottom) + 1):
        for x in range(int(left), int(right) + 1):
            path = fetch('photo_%d_%d_%d.jpg' % (PHOTO_ZOOM, x, y), ['https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/%d/%d/%d' % (PHOTO_ZOOM, y, x)])
            os.symlink(path, os.path.join(row, '%05d.jpg' % number))
            number += 1
    columns, rows = int(right) - int(left) + 1, int(bottom) - int(top) + 1
    crop = 'crop=%d:%d:%d:%d' % (round((right - left) * 256), round((bottom - top) * 256), round((left - int(left)) * 256), round((top - int(top)) * 256))
    photo_png = os.path.join(cache, 'close-%s-photo.png' % name)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-start_number', '0', '-i', os.path.join(row, '%05d.jpg'), '-frames:v', '1',
                    '-vf', 'tile=%dx%d,%s,scale=%d:%d:flags=lanczos' % (columns, rows, crop, GROUND_PIXELS, GROUND_PIXELS), photo_png], check=True)
    photo = pixels(photo_png)
    print(name, 'photo', len(photo) // 3, 'pixels,', round(2 * half / GROUND_PIXELS, 2), 'metres each')

    # ---------- 2. Fine heights ----------
    scale = 2 ** (HEIGHT_ZOOM - ZOOM)
    edge = half + 60                       # a little beyond the square, so its rim can be worked out
    tiles = {}
    for tx in range(int((mid_x - edge * per_metre_x) * scale), int((mid_x + edge * per_metre_x) * scale) + 1):
        for ty in range(int((mid_y - edge * per_metre_y) * scale), int((mid_y + edge * per_metre_y) * scale) + 1):
            tiles[(tx, ty)] = pixels(fetch('h%d_%d_%d.png' % (HEIGHT_ZOOM, tx, ty), ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/%d/%d/%d.png' % (HEIGHT_ZOOM, tx, ty)]))
    def metres(px, py):
        raw = tiles[(px // 256, py // 256)]
        at = ((py % 256) * 256 + px % 256) * 3
        return max(raw[at] * 256 + raw[at + 1] + raw[at + 2] / 256 - 32768, -3.0)       # the survey includes the river's bed: keep it shallow
    def surveyed(x, z):                    # the height at a point, blended from the four survey points around it
        fx, fy = (mid_x + x * per_metre_x) * scale * 256 - 0.5, (mid_y + z * per_metre_y) * scale * 256 - 0.5
        px, py = int(fx), int(fy)
        a, b = fx - px, fy - py
        return (metres(px, py) * (1 - a) + metres(px + 1, py) * a) * (1 - b) + (metres(px, py + 1) * (1 - a) + metres(px + 1, py + 1) * a) * b
    H = 2 * half // HEIGHT_STEP + 1
    high = [surveyed(i * HEIGHT_STEP - half, j * HEIGHT_STEP - half) for j in range(H) for i in range(H)]
    for _ in range(3):                     # smooth away the facets that blending between survey points leaves
        spare = high[:]
        for j in range(H):
            up, down = max(j - 1, 0) * H, min(j + 1, H - 1) * H
            for i in range(H):
                l, r = max(i - 1, 0), min(i + 1, H - 1)
                high[j * H + i] = (spare[j * H + i] * 4 + (spare[j * H + l] + spare[j * H + r] + spare[up + i] + spare[down + i]) * 2
                                   + spare[up + l] + spare[up + r] + spare[down + l] + spare[down + r]) / 16
    def height(x, z):                      # the smoothed height anywhere in the square
        fx, fz = min(max((x + half) / HEIGHT_STEP, 0), H - 1.001), min(max((z + half) / HEIGHT_STEP, 0), H - 1.001)
        i, j = int(fx), int(fz)
        a, b = fx - i, fz - j
        return (high[j * H + i] * (1 - a) + high[j * H + i + 1] * a) * (1 - b) + (high[(j + 1) * H + i] * (1 - a) + high[(j + 1) * H + i + 1] * a) * b

    # ---------- 3. What is on the ground, read from the photograph ----------
    # Woods are dark and rough in the photograph; grass is bright and smooth; roads, roofs and bare
    # earth have little green in them; ponds are dark and smooth.
    N = GROUND_PIXELS
    red, green, blue = photo[0::3], photo[1::3], photo[2::3]
    bright = [(red[i] + green[i] + blue[i]) / 3 for i in range(N * N)]

    def box(values, radius):
        """The mean of each point's surroundings, by running sums."""
        w = N + 1
        table = [0.0] * (w * w)
        for y in range(N):
            run, base, above, at = 0.0, (y + 1) * w, y * w, y * N
            for x in range(N):
                run += values[at + x]
                table[base + x + 1] = table[above + x + 1] + run
        made = [0.0] * (N * N)
        for y in range(N):
            y0, y1 = max(y - radius, 0), min(y + radius + 1, N)
            for x in range(N):
                x0, x1 = max(x - radius, 0), min(x + radius + 1, N)
                made[y * N + x] = (table[y1 * w + x1] - table[y0 * w + x1] - table[y1 * w + x0] + table[y0 * w + x0]) / ((y1 - y0) * (x1 - x0))
        return made

    def clamp(v): return 0.0 if v < 0 else 1.0 if v > 1 else v
    mean = box(bright, 3)
    square = box([v * v for v in bright], 3)
    rough = [math.sqrt(max(square[i] - mean[i] * mean[i], 0)) for i in range(N * N)]
    leaf = [green[i] - (red[i] + blue[i]) / 2 for i in range(N * N)]              # how much greener than grey
    trees = box([clamp((rough[i] - 6) / 6) * clamp((115 - mean[i]) / 25) for i in range(N * N)], 2)
    bare = box([clamp((7 - leaf[i]) / 6) * clamp((mean[i] - 95) / 30) for i in range(N * N)], 1)
    dry = [clamp((19 - leaf[i]) / 13) for i in range(N * N)]

    # Water: patches that are dark, smooth and not green, and big enough to matter; and any land at
    # sea level, which here is the tidal Hudson.
    wet = [mean[i] < 80 and rough[i] < 4.5 and leaf[i] < 11 for i in range(N * N)]
    tidal = [False] * (N * N)
    for py in range(N):
        for px in range(N):
            if height(px * 2 * half / (N - 1) - half, py * 2 * half / (N - 1) - half) < 0.6:
                wet[py * N + px] = tidal[py * N + px] = True
    # Near the banks the survey of the river is unreliable (it shows land where there is water), so the
    # river is grown outward from its sure part over whatever the photograph shows as water: smooth,
    # dark and not green. Then small gaps in it are closed.
    edge = [at for at in range(N * N) if tidal[at]]
    while edge:
        at = edge.pop()
        x, y = at % N, at // N
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            to = ny * N + nx
            if 0 <= nx < N and 0 <= ny < N and not tidal[to] and mean[to] < 92 and rough[to] < 4.8 and leaf[to] < 12:
                wet[to] = tidal[to] = True
                edge.append(to)
    if any(tidal):                         # close the gaps: spread the river 30 metres, then draw it back by as much
        spread = [v > 0 for v in box([1.0 if t else 0.0 for t in tidal], 20)]
        back = box([1.0 if t else 0.0 for t in spread], 20)
        for at in range(N * N):
            if back[at] > 0.9999 or tidal[at]:
                wet[at] = tidal[at] = True
    of_the_sea = set()                     # the numbers of the waters that are the tidal river
    pond_of = [0] * (N * N)
    ponds = []
    for start in range(N * N):
        if not wet[start] or pond_of[start]:
            continue
        number, stack, members = len(ponds) + 1, [start], []
        pond_of[start] = number
        while stack:
            at = stack.pop()
            members.append(at)
            x, y = at % N, at // N
            for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if 0 <= nx < N and 0 <= ny < N and wet[ny * N + nx] and not pond_of[ny * N + nx]:
                    pond_of[ny * N + nx] = number
                    stack.append(ny * N + nx)
        # Keep it if it is big enough (about 300 square metres) and lies level, as water does: a
        # shadow on a slope is dark and smooth too, but it is not level.
        keep = len(members) >= 120
        if keep and sum(1 for at in members[::7] if tidal[at]) * 7 > len(members) / 2:
            of_the_sea.add(number)
        elif keep:
            levels = sorted(height((at % N) * 2 * half / (N - 1) - half, (at // N) * 2 * half / (N - 1) - half) for at in members[::7])
            keep = levels[len(levels) * 9 // 10] - levels[len(levels) // 10] < 1.0
        ponds.append(members if keep else None)
    for members in ponds:
        for at in members or []:
            trees[at] = 0.0
    save('%s-ground' % name, [round(v * 255) for i in range(N * N) for v in (trees[i], dry[i], bare[i])], N, N, 'rgb24', ['-lossless'])

    # The colour of open ground. Trees and the shadows beside them are painted out: open ground keeps
    # its own colour, and each covered point takes the average colour of the open grass near it (or,
    # deep in the woods, of the grass farther off), so that the map can cast its own shadows.
    def soft(values, radius):                  # three passes of the mean make a smooth, round blur
        return box(box(box(values, radius), radius), radius)
    keep = soft([(1 - clamp(trees[i] * 3)) * clamp((mean[i] - 88) / 20) for i in range(N * N)], 1)
    grass = [keep[i] * (1 - clamp(bare[i] * 2)) + 0.00002 for i in range(N * N)]
    near_weight, far_weight = soft(grass, 4), soft(grass, 30)
    tint = [0] * (N * N * 3)
    for c, channel in enumerate((red, green, blue)):
        weighted = [channel[i] * grass[i] for i in range(N * N)]
        near, far, everywhere = soft(weighted, 4), soft(weighted, 30), sum(weighted) / sum(grass)
        for i in range(N * N):
            trust_near, trust_far = clamp(near_weight[i] * 5), clamp(far_weight[i] * 20)
            wide = far[i] / far_weight[i] * trust_far + everywhere * (1 - trust_far)
            fill = near[i] / near_weight[i] * trust_near + wide * (1 - trust_near)
            tint[i * 3 + c] = round(min(max(channel[i] * keep[i] + fill * (1 - keep[i]), 0), 255))
    save('%s-tint' % name, tint, N, N, 'rgb24', ['-q', '86'])
    print(name, 'ground: %d%% trees, %d ponds' % (sum(trees) * 100 // (N * N), sum(1 for p in ponds if p)))

    # The woods of the wider land around the square, read the same way from the photograph that
    # make-map.py laid around the place. The map plants its far trees by this.
    wide_photo = pixels(os.path.join(cache, 'near-%s-2048.png' % name), ['-vf', 'scale=%d:%d:flags=area' % (N, N)])
    wide_bright = [(wide_photo[i * 3] + wide_photo[i * 3 + 1] + wide_photo[i * 3 + 2]) / 3 for i in range(N * N)]
    wide_mean, wide_square = box(wide_bright, 1), box([v * v for v in wide_bright], 1)
    wide_trees = box([clamp((math.sqrt(max(wide_square[i] - wide_mean[i] * wide_mean[i], 0)) - 4.5) / 5) * clamp((112 - wide_mean[i]) / 25) for i in range(N * N)], 1)
    save('%s-woods' % name, [round(v * 255) for v in wide_trees], N, N, 'gray', ['-q', '55'])
    print(name, 'wider woods: %d%%' % (sum(wide_trees) * 100 // (N * N)))

    # ---------- 4. Roads, streams and buildings from OpenStreetMap ----------
    west, north = lonlat(-half - 150, -half - 150)
    east, south = lonlat(half + 150, half + 150)
    ask = ('[out:json][timeout:120][bbox:%f,%f,%f,%f];(way[highway];way[waterway];way[building];way[railway=rail];way[leisure];way[landuse];way[amenity];'
           'way[power=line];node[power=tower];);out geom;' % (south, west, north, east))
    for attempt in range(8):               # a busy server sometimes sends an apology instead of an answer: ask again
        answer = fetch('close-%s-osm.json' % name, SERVERS[attempt % 2:] + SERVERS[:attempt % 2], ask)
        try:
            found = json.load(open(answer))['elements']
            break
        except ValueError:
            os.remove(answer)
            time.sleep(20 * (attempt + 1))
    else:
        raise SystemExit('OpenStreetMap gave no answer for ' + name)
    # How wide each kind of road is drawn, in metres, and what it is surfaced with.
    ROADS = {'primary': (7.4, 'main'), 'primary_link': (6.0, 'main'), 'secondary': (7.0, 'main'), 'tertiary': (6.4, 'road'),
             'unclassified': (5.6, 'road'), 'residential': (5.6, 'road'), 'service': (3.2, 'drive'), 'track': (2.8, 'track'), 'footway': (1.4, 'path'), 'path': (1.2, 'path')}
    def area(outline):                     # the ground a building covers, in square metres
        return abs(sum(x0 * z1 - x1 * z0 for (x0, z0), (x1, z1) in zip(outline, outline[1:] + outline[:1]))) / 2
    def inside(x, z, slack): return abs(x) <= half + slack and abs(z) <= half + slack
    def pieces(points, slack=40):          # the parts of a line that lie in the square
        made, run = [], []
        for point in points + [None]:
            if point and inside(point[0], point[1], slack):
                run.append(point)
                continue
            if len(run) > 1:
                made.append(run)
            run = []
        return made
    def finer(points, step):               # the same line with a point at least every `step` metres
        made = [points[0]]
        for (x0, z0), (x1, z1) in zip(points, points[1:]):
            parts = max(1, math.ceil(math.hypot(x1 - x0, z1 - z0) / step))
            made += [(x0 + (x1 - x0) * p / parts, z0 + (z1 - z0) * p / parts) for p in range(1, parts + 1)]
        return made
    roads, streams, buildings, grounds, wires = [], [], [], [], []
    for item in found:
        tags = item.get('tags', {})
        if item['type'] == 'node':
            continue
        points = [spot(node['lon'], node['lat']) for node in item['geometry']]
        if tags.get('highway') in ROADS and tags.get('area') != 'yes':
            wide, kind = ROADS[tags['highway']]
            if tags.get('service') == 'driveway':
                wide = 2.8
            for run in pieces(points):
                roads.append({'kind': kind, 'wide': wide, 'name': tags.get('name', ''), 'points': finer(run, 4)})
        elif tags.get('railway') == 'rail' and tags.get('tunnel') != 'yes':
            for run in pieces(points):
                roads.append({'kind': 'rail', 'wide': 3.6, 'name': '', 'points': finer(run, 4)})
        elif tags.get('waterway') in ('river', 'stream'):
            for run in pieces(points):
                streams.append({'wide': 7.0 if tags['waterway'] == 'river' else 2.2, 'name': tags.get('name', ''), 'points': finer(run, 4)})
        elif 'building' in tags and len(points) > 3:
            if all(inside(x, z, 0) for x, z in points):
                kind = {'church': 'church', 'chapel': 'church', 'barn': 'barn', 'farm_auxiliary': 'barn', 'garage': 'garage', 'garages': 'garage', 'shed': 'shed',
                        'retail': 'shop', 'commercial': 'shop', 'civic': 'civic', 'public': 'civic', 'school': 'civic'}.get(tags['building'], '')
                if tags.get('amenity') in ('townhall', 'library', 'fire_station', 'school', 'post_office'):
                    kind = 'civic'
                if tags.get('amenity') == 'place_of_worship':
                    kind = 'church'
                outline = points[:-1] if points[0] == points[-1] else points
                if town and not kind and area(outline) > 260:
                    kind = 'block'
                buildings.append({'outline': outline, 'kind': kind, 'levels': tags.get('building:levels'), 'name': tags.get('name', '')})
        elif tags.get('power') == 'line':
            for run in pieces(points):
                wires.append(run)
        elif tags.get('landuse') == 'cemetery' or tags.get('leisure') in ('park', 'pitch', 'playground'):
            grounds.append({'kind': tags.get('landuse') or tags.get('leisure'), 'name': tags.get('name', ''), 'outline': points})
    # Building outlines from another open source, if they have been fetched (see the README).
    extra = os.path.join(cache, 'footprints-%s.json' % name)
    if os.path.exists(extra):
        def middle(outline): return (sum(p[0] for p in outline) / len(outline), sum(p[1] for p in outline) / len(outline))
        known = [middle(b['outline']) for b in buildings]
        for ring in json.load(open(extra)):
            outline = [spot(lon, lat) for lon, lat in ring]
            if outline[0] == outline[-1]:
                outline = outline[:-1]
            mx, mz = middle(outline)
            if len(outline) > 3 - 1 and all(inside(x, z, 0) for x, z in outline) and all(math.hypot(mx - kx, mz - kz) > 6 for kx, kz in known):
                buildings.append({'outline': outline, 'kind': 'block' if town and area(outline) > 260 else '', 'levels': None, 'name': ''})

    # ---------- 5. Shape the land for the roads and the water ----------
    # Under each road the land is levelled across to the height of the road's middle, so that the road
    # lies flat from side to side and the ground meets its edges.
    target, strength = [0.0] * (H * H), [0.0] * (H * H)
    for road in sorted(roads, key=lambda r: r['wide']):            # wider roads are laid last and win where roads meet
        line = road['points']
        own = [height(x, z) for x, z in line]
        span = 6                                                   # smooth the road's own rise and fall over about 50 metres
        road['high'] = [sum(own[max(k - span, 0):k + span + 1]) / len(own[max(k - span, 0):k + span + 1]) for k in range(len(own))]
        flat, fade = road['wide'] / 2 + 0.8, 5.0
        for k in range(len(line) - 1):
            (x0, z0), (x1, z1) = line[k], line[k + 1]
            length2 = (x1 - x0) ** 2 + (z1 - z0) ** 2 or 1e-9
            reach = flat + fade
            for j in range(max(int((min(z0, z1) - reach + half) / HEIGHT_STEP), 0), min(int((max(z0, z1) + reach + half) / HEIGHT_STEP) + 2, H)):
                for i in range(max(int((min(x0, x1) - reach + half) / HEIGHT_STEP), 0), min(int((max(x0, x1) + reach + half) / HEIGHT_STEP) + 2, H)):
                    x, z = i * HEIGHT_STEP - half, j * HEIGHT_STEP - half
                    along = min(max(((x - x0) * (x1 - x0) + (z - z0) * (z1 - z0)) / length2, 0), 1)
                    off = math.hypot(x - x0 - (x1 - x0) * along, z - z0 - (z1 - z0) * along)
                    pull = 1.0 if off <= flat else 1 - (off - flat) / fade
                    if pull > strength[j * H + i] or (pull == 1.0 and strength[j * H + i] == 1.0):
                        strength[j * H + i] = pull
                        target[j * H + i] = road['high'][k] * (1 - along) + road['high'][k + 1] * along
    for at in range(H * H):
        pull = strength[at] * strength[at] * (3 - 2 * strength[at])
        high[at] = high[at] * (1 - pull) + target[at] * pull
    # Each pond is given a level surface, and the land under it is dished so that the water has a bed.
    waters = []
    to_ground = (N - 1) / (2 * half)                               # metres to pixels of the ground picture
    for members in ponds:
        if not members:
            continue
        spots = [((at % N) / to_ground - half, (at // N) / to_ground - half) for at in members]
        level = 0.15 if pond_of[members[0]] in of_the_sea else sorted(height(x, z) for x, z in spots)[len(spots) // 10]      # the river stands at sea level; a pond near the lowest ground it covers
        xs, zs = [p[0] for p in spots], [p[1] for p in spots]
        waters.append({'box': [min(xs) - 6, min(zs) - 6, max(xs) + 6, max(zs) + 6], 'level': level - 0.15})
        number = pond_of[members[0]]
        for j in range(max(int((min(zs) + half) / HEIGHT_STEP) - 1, 0), min(int((max(zs) + half) / HEIGHT_STEP) + 2, H)):
            for i in range(max(int((min(xs) + half) / HEIGHT_STEP) - 1, 0), min(int((max(xs) + half) / HEIGHT_STEP) + 2, H)):
                gx, gy = round((i * HEIGHT_STEP) * to_ground), round((j * HEIGHT_STEP) * to_ground)
                if pond_of[min(gy, N - 1) * N + min(gx, N - 1)] == number:
                    high[j * H + i] = min(high[j * H + i], level - 0.9)
                else:
                    high[j * H + i] = max(high[j * H + i], level + 0.12)           # the bank stands just clear of the water
    # A stream's bed is cut a little into the land along its course.
    for stream in streams:
        own = [height(x, z) for x, z in stream['points']]
        lowest = own[:]
        for k in range(1, len(own)):                               # water does not run uphill: carry the lowest level on
            lowest[k] = min(lowest[k], lowest[k - 1]) if own[0] >= own[-1] else lowest[k]
        if own[0] < own[-1]:
            for k in range(len(own) - 2, -1, -1):
                lowest[k] = min(lowest[k], lowest[k + 1])
        stream['high'] = [v - 0.5 for v in lowest]
        reach = stream['wide'] / 2 + 2.5
        for k, (x, z) in enumerate(stream['points']):
            for j in range(max(int((z - reach + half) / HEIGHT_STEP), 0), min(int((z + reach + half) / HEIGHT_STEP) + 2, H)):
                for i in range(max(int((x - reach + half) / HEIGHT_STEP), 0), min(int((x + reach + half) / HEIGHT_STEP) + 2, H)):
                    off = math.hypot(i * HEIGHT_STEP - half - x, j * HEIGHT_STEP - half - z)
                    if off < reach and strength[j * H + i] < 0.5:                  # but never under a road: there the stream runs in a pipe
                        cut = min(1.0, (reach - off) / 2.5)
                        high[j * H + i] = min(high[j * H + i], lowest[k] - 1.1 * cut + (1 - cut) * 3)
    low = math.floor(min(high))
    packed = []
    for value in high:
        tenths = min(max(round((value - low) * 10), 0), 65535)
        packed += [tenths >> 8, tenths & 255, 0]
    save('%s-heights' % name, packed, H, H, 'rgb24', None)

    # ---------- 6. Write the lists ----------
    def flat(points, places=1): return [round(v, places) for point in points for v in point]
    data = {
        'name': name, 'lat': lat, 'lon': lon, 'half': half, 'step': HEIGHT_STEP, 'across': H, 'low': low, 'ground': N,
        'roads': [{'kind': r['kind'], 'wide': r['wide'], 'name': r['name'], 'points': flat(r['points']), 'high': [round(v, 2) for v in r['high']]} for r in roads],
        'streams': [{'wide': s_['wide'], 'points': flat(s_['points']), 'high': [round(v, 2) for v in s_['high']]} for s_ in streams],
        'waters': [{'box': [round(v, 1) for v in w['box']], 'level': round(w['level'], 2)} for w in waters],
        'buildings': [{'outline': flat(b['outline']), 'kind': b['kind'], 'levels': b['levels'], 'name': b['name']} for b in buildings],
        'grounds': [{'kind': g['kind'], 'name': g['name'], 'outline': flat(g['outline'])} for g in grounds],
        'wires': [flat(w) for w in wires],
    }
    open('map-close-%s.js' % name, 'w').write('// The roads, streams, ponds and buildings for the close view of one place on the 3D map, in metres\n'
                                              '// from the middle of its square. tools/make-close.py writes this file. Do not edit it by hand.\n'
                                              'export default ' + json.dumps(data, separators=(',', ':'), ensure_ascii=False) + ';\n')
    print(name, 'heights %d x %d from %d m; %d roads, %d streams, %d ponds, %d buildings' % (H, H, low, len(roads), len(streams), len(waters), len(buildings)))
