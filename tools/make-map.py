#!/usr/bin/env python3
"""Makes the data for the 3D map in "The area".

Run it on a Mac, from the repository folder:
    python3 tools/make-map.py SOME_EMPTY_FOLDER

It downloads two things into that folder (and reuses them if they are already there):
  1. Elevation tiles from the AWS Terrain Tiles open dataset (U.S. Geological Survey data).
  2. Main road lines, and the positions of the places on the map, from OpenStreetMap.
Then it writes:
  - images/map/heights.webp: the height of the land as a grey picture (white is highest).
  - the block between DATA-BEGIN and DATA-END in map.js: the roads and the map's size.
It prints the positions of the places, for the data-lat and data-lon values in index.html.
It needs curl, ffmpeg and cwebp. Nothing about the house's address goes in or comes out.
"""
import json, math, os, re, subprocess, sys

WEST, EAST, NORTH, SOUTH = -74.00, -73.52, 42.02, 41.68   # the area the map covers
ZOOM = 11                # elevation tile detail: one pixel is about 57 metres here
PICTURE_WIDTH = 640      # width of heights.webp
GRID = 8191              # road points are stored as whole numbers from 0 to this
ROAD_KINDS = {'motorway': 0, 'trunk': 0, 'primary': 1, 'secondary': 2, 'tertiary': 3}
OVERPASS = 'https://overpass-api.de/api/interpreter'
AGENT = 'map-data-tool/1.0'

cache = sys.argv[1]
os.makedirs(cache, exist_ok=True)
os.makedirs('images/map', exist_ok=True)

def tile_x(lon): return (lon + 180) / 360 * 2 ** ZOOM
def tile_y(lat): return (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** ZOOM

LEFT, RIGHT, TOP, BOTTOM = tile_x(WEST), tile_x(EAST), tile_y(NORTH), tile_y(SOUTH)

def fetch(name, url, query=None):
    path = os.path.join(cache, name)
    if not os.path.exists(path):
        command = ['curl', '-s', '-f', '-A', AGENT, '-o', path, url]
        if query:
            command += ['--data-urlencode', 'data=' + query]
        subprocess.run(command, check=True)
    return path

# ---------- 1. Heights ----------
tiles = {}
for x in range(int(LEFT), int(RIGHT) + 1):
    for y in range(int(TOP), int(BOTTOM) + 1):
        path = fetch('%d_%d.png' % (x, y), 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/%d/%d/%d.png' % (ZOOM, x, y))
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

picture_height = round(PICTURE_WIDTH * (BOTTOM - TOP) / (RIGHT - LEFT))
grid = []
for j in range(picture_height):
    fy = (TOP + (BOTTOM - TOP) * j / (picture_height - 1)) * 256
    for i in range(PICTURE_WIDTH):
        fx = (LEFT + (RIGHT - LEFT) * i / (PICTURE_WIDTH - 1)) * 256
        grid.append(max(0.0, height(fx, fy)))
highest = math.ceil(max(grid) / 10) * 10
grey = bytes(round(h / highest * 255) for h in grid)
plain = os.path.join(cache, 'heights.png')
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', '%dx%d' % (PICTURE_WIDTH, picture_height),
                '-i', '-', '-frames:v', '1', plain], input=grey, check=True)
# WebP at this quality is about a ninth of the size and off by about 2 metres, which the map smooths away.
subprocess.run(['cwebp', '-quiet', '-q', '90', '-sharp_yuv', plain, '-o', 'images/map/heights.webp'], check=True)

# ---------- 2. Roads ----------
box = '%s,%s,%s,%s' % (SOUTH, WEST, NORTH, EAST)
roads_file = fetch('roads.json', OVERPASS, '[out:json][timeout:90][bbox:%s];way[highway~"^(%s)$"];out geom;' % (box, '|'.join(ROAD_KINDS)))

def place(lon, lat):
    """Where a point falls on the map, from 0 to GRID each way."""
    return ((tile_x(lon) - LEFT) / (RIGHT - LEFT) * GRID, (tile_y(lat) - TOP) / (BOTTOM - TOP) * GRID)

def thin(points, slack=3.0):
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

roads = []
for way in json.load(open(roads_file))['elements']:
    kind = ROAD_KINDS[way['tags']['highway']]
    run = []
    for node in way['geometry'] + [None]:
        spot = place(node['lon'], node['lat']) if node else None
        if spot and 0 <= spot[0] <= GRID and 0 <= spot[1] <= GRID:
            run.append(spot)
            continue
        if len(run) > 1:                      # the road left the map: keep the part that was on it
            line = [(round(x), round(y)) for x, y in thin(run)]
            flat = [kind, line[0][0], line[0][1]]
            for (x0, y0), (x1, y1) in zip(line, line[1:]):
                flat += [x1 - x0, y1 - y0]    # each later point is stored as a step from the one before
            roads.append(flat)
        run = []

lat0 = math.radians((NORTH + SOUTH) / 2)
width_km = (EAST - WEST) * 111.32 * math.cos(lat0)
data = {'box': [WEST, EAST, NORTH, SOUTH], 'km': [round(width_km, 2), round(width_km * (BOTTOM - TOP) / (RIGHT - LEFT), 2)],
        'top': highest, 'grid': GRID, 'roads': roads}
script = open('map.js').read()
block = '// DATA-BEGIN\n  var DATA = ' + json.dumps(data, separators=(',', ':')) + ';\n  // DATA-END'
script, found = re.subn(r'// DATA-BEGIN.*?// DATA-END', lambda m: block, script, flags=re.S)
assert found == 1, 'map.js has no DATA-BEGIN ... DATA-END block'
open('map.js', 'w').write(script)

# ---------- 3. Places ----------
places_file = fetch('places.json', OVERPASS, '[out:json][timeout:90][bbox:%s];('
    'nwr[name~"wings castle",i];nwr[name~"Millbrook Winery"];nwr[name~"Old Rhinebeck Aerodrome"];nwr[name~"Omega Institute"];'
    'nwr[railway=station][name~"Rhinecliff|Wassaic|Poughkeepsie"];node[place][name~"^(Pine Plains|Stanfordville)$"];);out center tags;' % box)
print('heights.webp: %d x %d, highest point %d m' % (PICTURE_WIDTH, picture_height, highest))
print('roads: %d lines, %d numbers' % (len(roads), sum(len(r) for r in roads)))
for item in json.load(open(places_file))['elements']:
    at = item.get('center', item)
    print('%-40s %.4f %.4f  (%s)' % (item['tags'].get('name'), at['lat'], at['lon'], item['type']))
