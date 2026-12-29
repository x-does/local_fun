"""Project City of Amsterdam 2025 panoramas onto surveyed Docklands wall segments."""
import gzip
import json
from pathlib import Path
import sys
import urllib.request

import numpy as np
from PIL import Image

cache = Path(sys.argv[1])
out = Path('public/amsterdam')
recordings = {}
for n in range(2180, 2187):
    base = f'https://api.data.amsterdam.nl/panorama/panoramas/recording_2025-06-16_10-53-53_{n:05}/'
    metadata = cache / 'dock-list.json'
    if metadata.exists():
        info = next(p for p in json.loads(metadata.read_text())['_embedded']['panoramas']
                    if p['pano_id'] == base.split('/')[-2])
    else:
        request = urllib.request.Request(base + '?srid=4326', headers={'Accept': 'application/hal+json'})
        with urllib.request.urlopen(request, timeout=180) as response:
            info = json.load(response)
    lon, lat, *_ = info['geometry']['coordinates']
    photo = cache / f'dock-{n}.jpg'
    if not photo.exists():
        urllib.request.urlretrieve(info['_links']['equirectangular_full']['href'], photo)
    recordings[photo] = ((lon-4.9)*68100, (52.37-lat)*111270)

walls = {}
atlas = Image.new('RGB', (2048, 1024))
with gzip.open(out / '4_-1.gz') as f:
    buildings = json.load(f)['b']
with gzip.open(out / '5_-1.gz') as f:
    buildings.extend(json.load(f)['b'])
for photo, (px, pz) in recordings.items():
    pano = np.asarray(Image.open(photo).convert('RGB'))
    for height, ring, *_ in buildings:
        for (x,z),(a,b) in zip(ring, ring[1:] + ring[:1]):
            cx, cz = (x+a)/2, (z+b)/2
            end_wall = (x,z,a,b) == (2553.8,-286.3,2535,-282.8)
            if not end_wall and not (-325 < cz < -294 and 2 < abs(cx-2541.9-.186*(cz+328.9)) < 5.9
                    and 3.8 < abs(z-b) < 4.3 and abs(a-x)<1):
                continue
            if min(recordings, key=lambda k: np.hypot(recordings[k][0]-cx, recordings[k][1]-cz)) != photo:
                continue
            # Sample each wall in metres using spherical azimuth and elevation.
            u = np.clip((np.arange(256)-2)/251, 0, 1)
            dx, dz = x+(a-x)*u-px, z+(b-z)*u-pz
            # The last building's footprint includes a taller rear section.
            # Crop at the near parapet to keep sky out of the street wall.
            visible_height = 10.1 if end_wall else height
            dy = visible_height*(1-np.clip((np.arange(512)[:,None]-2)/507, 0, 1))-2.55
            col = ((.5+np.arctan2(dx,-dz)/(2*np.pi))*pano.shape[1]).astype(int) % pano.shape[1]
            row = ((.5-np.arctan2(dy,np.hypot(dx,dz))/np.pi)*pano.shape[0]).astype(int)
            index = len(walls)
            walls[','.join(f'{v:g}' for v in (x,z,a,b))] = index
            atlas.paste(Image.fromarray(pano[row,col]), (256*(index%8),512*(index//8)))
assert len(walls) == 15
atlas.save(out / 'docklands.webp', quality=91)
Path('amsterdam-walls.ts').write_text('export const walls: Record<string, number> = '+json.dumps(walls, indent=2)+';\n')
