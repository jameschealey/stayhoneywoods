#!/usr/bin/env python3
"""Makes the data for the 3D map in "The area".

Run it on a Mac, from the repository folder:
    python3 tools/make-map.py SOME_EMPTY_FOLDER

It downloads two things into that folder (and reuses them if they are already there):
  1. Elevation tiles from the AWS Terrain Tiles open dataset (U.S. Geological Survey data).
  2. From OpenStreetMap: main roads, railways, rivers and streams, lakes, woods and town names.
  3. Aerial photographs from the U.S. Geological Survey's National Map (public domain).
Then it writes:
  - images/map/heights.webp: the height of the land as a grey picture (white is highest).
  - images/map/cover.webp: what covers the land. Black is open land, grey is woods, white is water.
  - images/map/land-*.webp, sharp-*.webp and near-*.webp: the aerial photographs: the whole area, the
    core in a grid of sharp squares, and sharper still close to each place.
  - map-buildings.js: the buildings of the core.
  - map-data.js: the lines, the names, the photo squares, the driving routes and the map's size.
It needs curl, ffmpeg and cwebp. Nothing about the house's address goes in or comes out.
"""
import concurrent.futures, json, math, os, shutil, subprocess, sys, time

WEST, EAST, NORTH, SOUTH = -74.32, -73.40, 42.24, 41.62   # the area the map covers
ZOOM = 11                # elevation tile detail: one pixel is about 57 metres here
PICTURE_WIDTH = 1024     # width of the two pictures
GRID = 8191              # line points are stored as whole numbers from 0 to this
ROADS = {'motorway': 0, 'trunk': 0, 'primary': 1, 'secondary': 2, 'tertiary': 3}
RAIL, RIVER, STREAM = 4, 5, 6
WOODS_ABOVE = 380        # metres. The mountains here are wooded even where the map data has gaps.
WOODS_STEEPER = 0.075    # a slope of 7.5 in 100. See the note where it is used.
# Names drawn on the map that are not towns: text, kind, latitude, longitude.
FEATURES = [
    ['Catskill Mountains', 'range', 42.135, -74.17], ['Taconic Mountains', 'range', 42.07, -73.475],
    ['Shawangunk Ridge', 'range', 41.735, -74.20], ['Stissing Mountain', 'range', 41.953, -73.687],
    ['Hudson River', 'water', 41.80, -73.948], ['Ashokan Reservoir', 'water', 41.945, -74.20],
]
# Towns worth naming. The positions come from OpenStreetMap.
TOWNS = ['Kingston', 'Rhinebeck', 'Red Hook', 'Millbrook', 'Millerton', 'Amenia', 'Hyde Park', 'Woodstock',
         'Saugerties', 'Tivoli', 'New Paltz', 'Hudson', 'Catskill', 'Dover Plains', 'Pleasant Valley']
SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
AGENT = 'map-data-tool/1.0'
PHOTOS = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/%d/%d/%d'   # zoom, row, column
BASE_ZOOM, PATCH_ZOOM = 13, 16      # photo detail: about 14 metres a pixel for the whole area, under 2 metres near a place
PATCH_KM = 5.0                      # each sharper square is this many kilometres across
# The core of the map, where the places are. It gets sharp photographs all over, cut into a grid of
# squares that the map loads as the camera roams, and its buildings.
CORE = [-74.00, -73.52, 42.02, 41.68]      # west, east, north, south
CORE_ZOOM, CORE_GRID, CORE_PIXELS = 15, 8, 1408
# A sharper square around each place: name, latitude, longitude. Wing's Castle and the winery share one.
PATCHES = [['honeywoods', 41.8676, -73.7134], ['pine-plains', 41.9797, -73.6563], ['millbrook', 41.8405, -73.6822],
           ['aerodrome', 41.9703, -73.8649], ['omega', 41.8855, -73.8199], ['rhinecliff', 41.9213, -73.9513],
           ['wassaic', 41.8148, -73.5623], ['poughkeepsie', 41.7070, -73.9380]]

cache = sys.argv[1]
os.makedirs(cache, exist_ok=True)
os.makedirs('images/map', exist_ok=True)

def tile_x(lon): return (lon + 180) / 360 * 2 ** ZOOM
def tile_y(lat): return (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** ZOOM

LEFT, RIGHT, TOP, BOTTOM = tile_x(WEST), tile_x(EAST), tile_y(NORTH), tile_y(SOUTH)
PICTURE_HEIGHT = round(PICTURE_WIDTH * (BOTTOM - TOP) / (RIGHT - LEFT))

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

def osm(name, ask, area=None):
    west, east, north, south = area or (WEST, EAST, NORTH, SOUTH)
    box = '%s,%s,%s,%s' % (south, west, north, east)
    return json.load(open(fetch(name, SERVERS, '[out:json][timeout:240][bbox:%s];%s' % (box, ask))))['elements']

# ---------- 1. Heights ----------
tiles = {}
for x in range(int(LEFT), int(RIGHT) + 1):
    for y in range(int(TOP), int(BOTTOM) + 1):
        path = fetch('%d_%d.png' % (x, y), ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/%d/%d/%d.png' % (ZOOM, x, y)])
        tiles[(x, y)] = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout

def metres(px, py):
    """Height at a whole pixel, counted across all the tiles."""
    raw = tiles[(px // 256, py // 256)]
    at = ((py % 256) * 256 + px % 256) * 3
    return raw[at] * 256 + raw[at + 1] + raw[at + 2] / 256 - 32768

def height(fx, fy):
    """Height between pixels, blended from the four around it."""
    x, y = int(fx), int(fy)
    a, b = fx - x, fy - y
    return (metres(x, y) * (1 - a) + metres(x + 1, y) * a) * (1 - b) + (metres(x, y + 1) * (1 - a) + metres(x + 1, y + 1) * a) * b

land = []
for j in range(PICTURE_HEIGHT):
    fy = (TOP + (BOTTOM - TOP) * j / (PICTURE_HEIGHT - 1)) * 256
    for i in range(PICTURE_WIDTH):
        fx = (LEFT + (RIGHT - LEFT) * i / (PICTURE_WIDTH - 1)) * 256
        land.append(max(0.0, height(fx, fy)))
highest = math.ceil(max(land) / 10) * 10

def picture(name, grey, quality):
    plain = os.path.join(cache, name + '.png')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', '%dx%d' % (PICTURE_WIDTH, PICTURE_HEIGHT),
                    '-i', '-', '-frames:v', '1', plain], input=bytes(grey), check=True)
    small = os.path.join(cache, name + '.webp')
    subprocess.run(['cwebp', '-quiet'] + quality + [plain, '-o', small], check=True)
    shutil.copyfile(small, 'images/map/%s.webp' % name)

# The grey is the square root of the height, which keeps the low valleys as exact as the peaks.
picture('heights', [round(math.sqrt(h / highest) * 255) for h in land], ['-q', '90', '-sharp_yuv'])

# ---------- 2. Lines: roads, railways, rivers and streams ----------
def place(lon, lat, size=GRID):
    """Where a point falls on the map, from 0 to `size` across (and in step with that, down)."""
    return ((tile_x(lon) - LEFT) / (RIGHT - LEFT) * size, (tile_y(lat) - TOP) / (BOTTOM - TOP) * size)

def thin(points, slack):
    """Drops points that sit within `slack` of the straight line between their neighbours."""
    if len(points) < 3:
        return points
    (ax, ay), (bx, by) = points[0], points[-1]
    length = math.hypot(bx - ax, by - ay) or 1e-9
    far, where = 0.0, 0
    for k in range(1, len(points) - 1):
        px, py = points[k]
        off = abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / length
        if off > far:
            far, where = off, k
    if far <= slack:
        return [points[0], points[-1]]
    return thin(points[:where + 1], slack)[:-1] + thin(points[where:], slack)

lines = []
def add_lines(ways, kind_of, slack):
    for way in ways:
        kind = kind_of(way['tags'])
        run = []
        for node in way['geometry'] + [None]:
            spot = place(node['lon'], node['lat']) if node else None
            if spot and 0 <= spot[0] <= GRID and 0 <= spot[1] <= GRID:
                run.append(spot)
                continue
            if len(run) > 1:                      # the line left the map: keep the part that was on it
                line = [(round(x), round(y)) for x, y in thin(run, slack)]
                flat = [kind, line[0][0], line[0][1]]
                for (x0, y0), (x1, y1) in zip(line, line[1:]):
                    flat += [x1 - x0, y1 - y0]    # each later point is stored as a step from the one before
                lines.append(flat)
            run = []

add_lines(osm('roads.json', 'way[highway~"^(%s)$"];out geom;' % '|'.join(ROADS)), lambda tags: ROADS[tags['highway']], 2.5)
add_lines(osm('rail.json', 'way[railway=rail][!service];out geom;'), lambda tags: RAIL, 2.5)
add_lines(osm('streams.json', '(way[waterway=river];way[waterway=stream][name](if: length() > 1200););out geom;'),
          lambda tags: RIVER if tags['waterway'] == 'river' else STREAM, 3.0)

# ---------- 3. Cover: woods and water ----------
cover = [0] * (PICTURE_WIDTH * PICTURE_HEIGHT)

def paint(shapes, value):
    """Fills each shape. A shape is a list of outlines; a point inside an odd number of them is filled."""
    for outlines in shapes:
        crossings = {}
        for outline in outlines:
            for (x0, y0), (x1, y1) in zip(outline, outline[1:]):
                if y0 > y1:
                    x0, y0, x1, y1 = x1, y1, x0, y0
                for row in range(max(math.ceil(y0 - 0.5), 0), min(math.ceil(y1 - 0.5), PICTURE_HEIGHT)):
                    crossings.setdefault(row, []).append(x0 + (x1 - x0) * (row + 0.5 - y0) / (y1 - y0))
        for row, xs in crossings.items():
            xs.sort()
            for left, right in zip(xs[0::2], xs[1::2]):
                for column in range(max(math.ceil(left - 0.5), 0), min(math.ceil(right - 0.5), PICTURE_WIDTH)):
                    cover[row * PICTURE_WIDTH + column] = value

def shapes(elements):
    made = []
    for item in elements:
        parts = [item] if item['type'] == 'way' else [m for m in item.get('members', []) if m['type'] == 'way']
        outlines = [[place(n['lon'], n['lat'], PICTURE_WIDTH - 1) for n in part['geometry']] for part in parts if part.get('geometry')]
        made.append([[(x, y * (PICTURE_HEIGHT - 1) / (PICTURE_WIDTH - 1)) for x, y in outline] for outline in outlines])
    return made

paint(shapes(osm('woods.json', '(way[natural=wood](if: length() > 2500);way[landuse=forest](if: length() > 2500);'
                 'relation[natural=wood];relation[landuse=forest];);out geom;')), 128)
for k, h in enumerate(land):
    if h > WOODS_ABOVE:
        cover[k] = 128
# East of the Hudson the map data has few woods, though the hills there are wooded and the valley floors
# are farmed. So steeper ground also counts as woods. This part is an estimate, not a survey.
metres_per_pixel = (EAST - WEST) * 111320 * math.cos(math.radians((NORTH + SOUTH) / 2)) / PICTURE_WIDTH
def at(i, j): return land[min(max(j, 0), PICTURE_HEIGHT - 1) * PICTURE_WIDTH + min(max(i, 0), PICTURE_WIDTH - 1)]
steep = [math.hypot(at(i + 1, j) - at(i - 1, j), at(i, j + 1) - at(i, j - 1)) / (2 * metres_per_pixel)
         for j in range(PICTURE_HEIGHT) for i in range(PICTURE_WIDTH)]
for j in range(PICTURE_HEIGHT):
    for i in range(PICTURE_WIDTH):
        around = [steep[min(max(j + b, 0), PICTURE_HEIGHT - 1) * PICTURE_WIDTH + min(max(i + a, 0), PICTURE_WIDTH - 1)]
                  for a in (-2, 0, 2) for b in (-2, 0, 2)]
        if sum(around) / 9 > WOODS_STEEPER:
            cover[j * PICTURE_WIDTH + i] = 128
paint(shapes(osm('water.json', '(way[natural=water](if: length() > 1200);relation[natural=water];);out geom;')), 255)
picture('cover', cover, ['-lossless'])

# ---------- 4. Names ----------
names = [[text, kind, lat, lon] for text, kind, lat, lon in FEATURES]
found = {}
for node in osm('towns.json', 'node[place~"^(city|town|village|hamlet)$"];out;'):
    found.setdefault(node['tags'].get('name'), node)
for town in TOWNS:
    if town in found:
        names.append([town, 'town', round(found[town]['lat'], 4), round(found[town]['lon'], 4)])

# ---------- 5. Aerial photographs ----------
# One picture of the whole area, in two sizes, and a sharper square around each place.
def tile_at(lon, lat, zoom):
    scale = 2 ** (zoom - ZOOM)
    return tile_x(lon) * scale, tile_y(lat) * scale

def photo(name, zoom, left, right, top, bottom, widths, quality='78'):
    """Downloads the photo tiles for one rectangle, joins them, and saves it at each width."""
    wanted = [(x, y) for y in range(int(top), int(bottom) + 1) for x in range(int(left), int(right) + 1)]
    def get(tile):
        return fetch('photo_%d_%d_%d.jpg' % (zoom, tile[0], tile[1]), [PHOTOS % (zoom, tile[1], tile[0])])
    with concurrent.futures.ThreadPoolExecutor(6) as pool:
        paths = list(pool.map(get, wanted))
    row = os.path.join(cache, 'row_' + name)
    shutil.rmtree(row, ignore_errors=True)
    os.makedirs(row)
    for number, path in enumerate(paths):
        os.symlink(path, os.path.join(row, '%05d.jpg' % number))
    columns, rows = int(right) - int(left) + 1, int(bottom) - int(top) + 1
    crop = 'crop=%d:%d:%d:%d' % (round((right - left) * 256), round((bottom - top) * 256), round((left - int(left)) * 256), round((top - int(top)) * 256))
    for width in widths:
        plain = os.path.join(cache, '%s-%d.png' % (name, width))
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-start_number', '0', '-i', os.path.join(row, '%05d.jpg'), '-frames:v', '1',
                        '-vf', 'tile=%dx%d,%s,scale=%d:-2:flags=lanczos' % (columns, rows, crop, width), plain], check=True)
        small = plain[:-4] + '.webp'
        subprocess.run(['cwebp', '-quiet', '-q', quality, plain, '-o', small], check=True)
        shutil.copyfile(small, 'images/map/%s-%d.webp' % (name, width))

left, top = tile_at(WEST, NORTH, BASE_ZOOM)
right, bottom = tile_at(EAST, SOUTH, BASE_ZOOM)
photo('land', BASE_ZOOM, left, right, top, bottom, [4096, 2048])
patches = []
for slug, lat, lon in PATCHES:
    x, y = tile_at(lon, lat, PATCH_ZOOM)
    half = PATCH_KM * 500 / (40075016.686 * math.cos(math.radians(lat)) / 2 ** PATCH_ZOOM)    # half the square, in tiles
    photo('near-' + slug, PATCH_ZOOM, x - half, x + half, y - half, y + half, [2048])
    scale = 2 ** (PATCH_ZOOM - ZOOM)
    corners = (((x - half) / scale - LEFT) / (RIGHT - LEFT), ((y - half) / scale - TOP) / (BOTTOM - TOP),
               ((x + half) / scale - LEFT) / (RIGHT - LEFT), ((y + half) / scale - TOP) / (BOTTOM - TOP))
    patches.append([slug] + [round(v, 5) for v in corners])     # where the square sits on the map, 0 to 1 each way

# The sharp squares over the whole core, numbered across and down from its north-west corner.
left, top = tile_at(CORE[0], CORE[2], CORE_ZOOM)
right, bottom = tile_at(CORE[1], CORE[3], CORE_ZOOM)
for down in range(CORE_GRID):
    for across in range(CORE_GRID):
        photo('sharp-%d-%d' % (across, down), CORE_ZOOM,
              left + (right - left) * across / CORE_GRID, left + (right - left) * (across + 1) / CORE_GRID,
              top + (bottom - top) * down / CORE_GRID, top + (bottom - top) * (down + 1) / CORE_GRID, [CORE_PIXELS], '72')
scale = 2 ** (CORE_ZOOM - ZOOM)
sharp = {'across': CORE_GRID, 'down': CORE_GRID, 'pixels': CORE_PIXELS,
         'box': [round(v, 5) for v in ((left / scale - LEFT) / (RIGHT - LEFT), (top / scale - TOP) / (BOTTOM - TOP),
                                       (right / scale - LEFT) / (RIGHT - LEFT), (bottom / scale - TOP) / (BOTTOM - TOP))]}

# ---------- 6. Buildings ----------
# Each building in the core becomes six whole numbers: where its middle is (metres east and south of
# the map's centre), how long and how deep it is (metres), which way its long side runs (degrees), and
# how tall it is (metres). The map raises a simple block with a roof from these.
span_km = (EAST - WEST) * 111.32 * math.cos(math.radians((NORTH + SOUTH) / 2))
deep_km = span_km * (BOTTOM - TOP) / (RIGHT - LEFT)
buildings = []
for way in osm('buildings.json', 'way[building];out geom;', CORE):
    corners = []
    for node in way.get('geometry', []):
        u, v = place(node['lon'], node['lat'], 1.0)
        corners.append(((u - 0.5) * span_km * 1000, (v - 0.5) * deep_km * 1000))
    if len(corners) < 4:
        continue
    longest, turn = 0.0, 0.0
    for (x0, z0), (x1, z1) in zip(corners, corners[1:]):       # the longest wall sets which way the building faces
        if math.hypot(x1 - x0, z1 - z0) > longest:
            longest, turn = math.hypot(x1 - x0, z1 - z0), math.atan2(z1 - z0, x1 - x0)
    cos, sin = math.cos(turn), math.sin(turn)
    along = [x * cos + z * sin for x, z in corners]
    across = [-x * sin + z * cos for x, z in corners]
    length, depth = max(along) - min(along), max(across) - min(across)
    if length * depth < 30 or length > 400:
        continue
    mid_along, mid_across = (max(along) + min(along)) / 2, (max(across) + min(across)) / 2
    tags = way.get('tags', {})
    try:
        tall = float(tags['height'].split()[0]) if 'height' in tags else float(tags['building:levels']) * 3.2 + 1.5
    except (KeyError, ValueError):
        tall = 5.5 if length * depth < 120 else 7 if length * depth < 400 else 9 if length * depth < 1500 else 11
    buildings += [round(mid_along * cos - mid_across * sin), round(mid_along * sin + mid_across * cos),
                  round(length), round(depth), round(math.degrees(turn)) % 180, round(min(tall, 60))]
open('map-buildings.js', 'w').write('// The buildings of the core of the map, six numbers each: metres east, metres south, length, depth,\n'
                                    '// the direction of the long side in degrees, and height. tools/make-map.py writes this file.\n'
                                    'export default ' + json.dumps(buildings, separators=(',', ':')) + ';\n')

# ---------- 7. Driving routes ----------
# routes.json holds, for each place, the miles and minutes by car from the house and the route's line
# from the hamlet. It is worked out separately (see the README) and is simply packed in here.
routes = {}
routes_file = os.path.join(cache, 'routes.json')
if os.path.exists(routes_file):
    for name, found in json.load(open(routes_file))['places'].items():
        line = [(round(x), round(y)) for x, y in (place(lon, lat) for lat, lon in found['route'])]
        flat = [line[0][0], line[0][1]]
        for (x0, y0), (x1, y1) in zip(line, line[1:]):
            flat += [x1 - x0, y1 - y0]
        routes[name] = {'miles': round(found['miles']), 'minutes': round(found['minutes']), 'line': flat}     # whole numbers only

lat0 = math.radians((NORTH + SOUTH) / 2)
width_km = (EAST - WEST) * 111.32 * math.cos(lat0)
data = {'box': [WEST, EAST, NORTH, SOUTH], 'km': [round(width_km, 2), round(width_km * (BOTTOM - TOP) / (RIGHT - LEFT), 2)],
        'top': highest, 'grid': GRID, 'lines': lines, 'names': names, 'patches': patches, 'sharp': sharp, 'routes': routes}
open('map-data.js', 'w').write('// The data for the 3D map: lines, names, photo squares and driving routes.\n'
                               '// tools/make-map.py writes this file. Do not edit it by hand.\n'
                               'export default ' + json.dumps(data, separators=(',', ':'), ensure_ascii=False) + ';\n')

print('pictures: %d x %d, highest point %d m' % (PICTURE_WIDTH, PICTURE_HEIGHT, highest))
print('lines: %d, numbers: %d' % (len(lines), sum(len(line) for line in lines)))
print('cover: %d%% woods, %d%% water' % (cover.count(128) * 100 // len(cover), cover.count(255) * 100 // len(cover)))
print('names:', ', '.join(name[0] for name in names))
print('buildings: %d' % (len(buildings) // 6))
print('photo squares:', ', '.join(patch[0] for patch in patches), '| routes:', ', '.join(routes) or 'none yet')
