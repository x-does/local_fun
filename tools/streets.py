"""Rectify street-facing walls from Amsterdam municipal CC BY panoramas."""
import json, gzip, math, sys, urllib.request
from pathlib import Path
from PIL import Image
import numpy as np

out = Path('public/amsterdam')
cache = Path(sys.argv[1])
atlas = Image.new('RGB',(2048,2048))
panels = {}
sites = [
    (1,'2025-07-14_06-43-08_01252',103.30837,693.12326,.318121),
    (3,'2025-06-30_08-45-16_01398',1206.16239,-2678.21405,-.138885),
    (5,'2025-09-18_13-02-30_01831',9226.29494,6405.33209,-2.570255),
]
for k,stamp,x,z,angle in sites:
    file=cache/f'match{k}.jpg'
    if not file.exists():
        urllib.request.urlretrieve(f'https://t1.data.amsterdam.nl/panorama/2025/360geo/recording_{stamp}/equirectangular/panorama_8000.jpg',file)
    pano=np.asarray(Image.open(file))
    s,c=math.sin(angle),math.cos(angle)
    def local(a,b): return (a-x)*c-(b-z)*s,(a-x)*s+(b-z)*c
    for i in range(math.floor(x/512)-1,math.floor(x/512)+2):
        for j in range(math.floor(z/512)-1,math.floor(z/512)+2):
            tile=out/f'{i}_{j}.gz'
            if not tile.exists(): continue
            for h,p,*_ in json.load(gzip.open(tile))['b']:
                for (a,b),(d,e) in zip(p,p[1:]+p[:1]):
                    u,v=local(a,b);r,t=local(d,e)
                    if k==5:
                        if not (25<v<28 and 25<t<28 and abs(u-r)>4 and abs(u+r)<50):continue
                    elif not (-11<u<-7 and -11<r<-7 and abs(t-v)>2 and -4<(v+t)/2<36):continue
                    # Trim parked vehicles and foreground pavement below the windows.
                    w=np.clip((np.arange(256)-2)/251,0,1)
                    dx=a-x+(d-a)*w;dz=b-z+(e-b)*w
                    top=h if k==1 else 5.9
                    dy=top-(top-1.05)*np.clip((np.arange(512)[:,None]-2)/507,0,1)-2.55
                    col=((.5+np.arctan2(dx,-dz)/(2*np.pi))*pano.shape[1]).astype(int)%pano.shape[1]
                    row=((.5-np.arctan2(dy,np.hypot(dx,dz))/np.pi)*pano.shape[0]).astype(int)
                    n=len(panels)
                    panels[','.join(f'{v:g}' for v in (a,b,d,e))]=n
                    atlas.paste(Image.fromarray(pano[row,col]),(256*(n%8),512*(n//8)))
assert 12<=len(panels)<=32
atlas.save(out/'streets.webp',quality=90)
Path('amsterdam-panels.ts').write_text('export const panels: Record<string, number> = '+json.dumps(panels,indent=2)+';\n')
