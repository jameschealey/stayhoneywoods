#!/usr/bin/env python3
"""Makes the close-up surface pictures for the 3D map: grass, forest floor, gravel, asphalt, and the
walls and roofs of buildings.

Run it on a Mac, from the repository folder:
    python3 tools/make-surfaces.py SOME_FOLDER

It downloads photographed materials from Poly Haven (polyhaven.com, all CC0: free for any use, no
credit needed) into that folder, once, and writes two pictures for each into images/map/surface/:
  - NAME-detail.webp: the material's pattern with its overall colour taken out, so that the map can
    colour it itself (grass takes its colour from the aerial photograph, a wall from its paint).
    Mid grey means "no change"; lighter and darker are the pattern.
  - NAME-relief.webp: which way each point of the surface leans (red and green) and how rough it
    is (blue), for lighting.
It also prints each material's average colour, which map-close.js keeps in a list.
It needs curl, ffmpeg and cwebp.
"""
import json, os, shutil, subprocess, sys

AGENT = 'map-data-tool/1.0'
# name on the map, Poly Haven's name, pixels across, and whether to turn it on its side
SURFACES = [
    ['lawn', 'forrest_ground_01', 1024, False], ['meadow', 'leafy_grass', 1024, False], ['forest', 'sparse_grass', 1024, False],
    ['gravel', 'gravel_road', 1024, False], ['asphalt', 'asphalt_02', 1024, False],
    ['clapboard', 'white_planks_clean', 512, True],      # its planks run up and down; clapboards run across
    ['siding', 'weathered_plank_siding', 512, False], ['brick', 'red_brick_03', 512, False], ['stone', 'stacked_stone_wall', 512, False],
    ['shingle', 'roof_slates_02', 512, False], ['tile', 'grey_roof_tiles', 512, False], ['bark', 'bark_brown_02', 512, False],
]

cache = os.path.join(sys.argv[1], 'surfaces')
os.makedirs(cache, exist_ok=True)
os.makedirs('images/map/surface', exist_ok=True)

def fetch(asset, kind, short):
    path = os.path.join(cache, '%s-%s.jpg' % (asset, short))
    if not os.path.exists(path):
        listing = json.loads(subprocess.run(['curl', '-s', '-f', '-m', '60', '-A', AGENT, 'https://api.polyhaven.com/files/' + asset], capture_output=True, check=True).stdout)
        subprocess.run(['curl', '-s', '-f', '-L', '-m', '300', '-A', AGENT, '-o', path + '.part', listing[kind]['1k']['jpg']['url']], check=True)
        os.rename(path + '.part', path)
    return path

def pixels(path, size):
    return subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-vf', 'scale=%d:%d:flags=area' % (size, size), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout

def save(name, raw, size, quality):
    plain = os.path.join(cache, name + '.png')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '%dx%d' % (size, size), '-i', '-', '-frames:v', '1', plain], input=bytes(raw), check=True)
    small = os.path.join(cache, name + '.webp')
    subprocess.run(['cwebp', '-quiet', '-q', quality, '-m', '6', plain, '-o', small], check=True)
    shutil.copyfile(small, 'images/map/surface/%s.webp' % name)

TO_LIGHT = [(v / 255 / 12.92 if v <= 10 else ((v / 255 + 0.055) / 1.055) ** 2.4) for v in range(256)]     # a screen value to an amount of light

for name, asset, size, turned in SURFACES:
    colour, lean, body = pixels(fetch(asset, 'Diffuse', 'diff'), size), pixels(fetch(asset, 'nor_gl', 'nor'), size), pixels(fetch(asset, 'arm', 'arm'), size)
    count = size * size
    average = [sum(TO_LIGHT[colour[i * 3 + c]] for i in range(count)) / count for c in range(3)]
    detail, relief = bytearray(count * 3), bytearray(count * 3)
    for y in range(size):
        for x in range(size):
            source = (x * size + y) * 3 if turned else (y * size + x) * 3
            at = (y * size + x) * 3
            shade = 0.55 + 0.45 * body[source] / 255              # the small shadows in its hollows (ambient occlusion)
            for c in range(3):
                detail[at + c] = min(255, round(TO_LIGHT[colour[source + c]] / average[c] * shade * 127.5))
            # Turning the picture on its side swaps the two directions a point can lean in.
            relief[at], relief[at + 1] = (lean[source + 1], lean[source]) if turned else (lean[source], lean[source + 1])
            relief[at + 2] = body[source + 1]                     # roughness
    save(name + '-detail', detail, size, '84')
    save(name + '-relief', relief, size, '88')
    print("%-10s average colour [%.3f, %.3f, %.3f]" % (name, *average))
