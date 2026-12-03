#!/usr/bin/env python3
"""Fetches building outlines for the close views of the 3D map, where OpenStreetMap has few.

Run it on a Mac, from the repository folder, before tools/make-close.py:
    python3 tools/make-footprints.py THE_SAME_FOLDER

The outlines come from Microsoft's Global ML Building Footprints (Open Database License), which
are published in large area files. This downloads the index and the area file that covers each
place in CLOSE into the folder, once, and writes footprints-NAME.json there: just the outlines
inside the place's square, each a list of [longitude, latitude] points. make-close.py reads that.
It needs curl. Nothing about the house's address goes in or comes out.
"""
import csv, gzip, json, math, os, subprocess, sys

AGENT = 'map-data-tool/1.0'
INDEX = 'https://minedbuildings.z5.web.core.windows.net/global-buildings/dataset-links.csv'
# These must match tools/make-close.py: name, latitude, longitude, half the width of the square in metres.
CLOSE = [['honeywoods', 41.8676, -73.7134, 800]]

cache = os.path.join(sys.argv[1], 'footprints')
os.makedirs(cache, exist_ok=True)

def fetch(name, url):
    path = os.path.join(cache, name)
    if not os.path.exists(path):
        subprocess.run(['curl', '-s', '-f', '-L', '-m', '1800', '--retry', '3', '-A', AGENT, '-o', path + '.part', url], check=True)
        os.rename(path + '.part', path)
    return path

def quadkey(lat, lon, zoom):
    """The name Bing-style maps give the square of the world a point falls in."""
    x = int((lon + 180) / 360 * 2 ** zoom)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** zoom)
    return ''.join(str(((x >> bit) & 1) + 2 * ((y >> bit) & 1)) for bit in range(zoom - 1, -1, -1))

rows = list(csv.DictReader(open(fetch('dataset-links.csv', INDEX), newline='')))
for name, lat, lon, half in CLOSE:
    key = quadkey(lat, lon, 9)
    # The index drops a leading zero from the square's name, so compare as numbers.
    found = [row for row in rows if row['QuadKey'].isdigit() and int(row['QuadKey']) == int(key) and len(row['QuadKey']) >= len(key) - 1]
    if not found:
        raise SystemExit('No area file covers ' + name)
    reach_lat = (half + 20) / 111320
    reach_lon = reach_lat / math.cos(math.radians(lat))
    rings = []
    for row in found:
        print(name, 'area file', row['Location'], row['QuadKey'], row.get('Size', ''))
        with gzip.open(fetch('%s-%s.csv.gz' % (row['Location'], row['QuadKey']), row['Url']), 'rt') as lines:
            for line in lines:
                shape = json.loads(line)['geometry']
                if shape['type'] != 'Polygon':
                    continue
                ring = shape['coordinates'][0]
                if all(abs(p[0] - lon) < reach_lon and abs(p[1] - lat) < reach_lat for p in ring):
                    rings.append([[round(p[0], 7), round(p[1], 7)] for p in ring])
    json.dump(rings, open(os.path.join(sys.argv[1], 'footprints-%s.json' % name), 'w'))
    print(name, len(rings), 'building outlines')
