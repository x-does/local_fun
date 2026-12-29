"""Build from the pinned Noord-Holland extract and Amsterdam municipal data. See docs/AMSTERDAM.md."""
import sys, json, gzip, math, hashlib, heapq
from collections import defaultdict
from pathlib import Path
import osmium, shapely, networkx as nx
from shapely.geometry import shape, Polygon, box
from PIL import Image, ImageDraw

src = Path(sys.argv[1])
out = Path('public/amsterdam')
out.mkdir(parents=True, exist_ok=True)
boundary = shape(json.loads((src/'ams-bound.json').read_text())['features'][0]['geometry']).union(box(4.937,52.285,5.055,52.356))
shapely.prepare(boundary)
coverage=shapely.transform(boundary,lambda x,y: ((x-4.9)*68100,(52.37-y)*111270),interleaved=False)
shapely.prepare(coverage)
def xy(lon,lat):
    return round((lon-4.9)*68100,1),round((52.37-lat)*111270,1)

def number(tag, default):
    try:
        value = float(tag.rstrip(' m'))
        if 0 < value < 500: return value
    except (AttributeError, ValueError): pass
    return default

def tile(p): return math.floor(p[0]/512),math.floor(p[1]/512)
tiles = defaultdict(lambda:dict(b=[],w=[],r=[],t=[]))
graph = nx.DiGraph()
roads = {'motorway','primary','secondary','tertiary','trunk','residential','living_street','unclassified','service'}
class City(osmium.SimpleHandler):
    def node(self,n):
        if n.tags.get('natural')=='tree' and shapely.contains_xy(boundary,n.lon,n.lat):
            p=xy(n.lon,n.lat)
            tiles[tile(p)]['t'].append(p)

    def way(self,w):
        t=w.tags
        kind=t.get('highway','').removesuffix('_link')
        road=kind in roads and t.get('motorcar',t.get('motor_vehicle',t.get('access'))) not in ('private','no') and t.get('service') not in ('driveway','parking_aisle')
        if not road or len(w.nodes)<2: return
        first=w.nodes[0]
        if not (4.69<first.lon<5.15 and 52.24<first.lat<52.47): return
        nodes=[(n.ref,xy(n.lon,n.lat),shapely.contains_xy(boundary,n.lon,n.lat)) for n in w.nodes]
        if not any(n[2] for n in nodes): return
        if road:
            one=t.get('oneway','yes' if kind=='motorway' or t.get('junction')=='roundabout' else 'no')
            if one=='-1': nodes.reverse()
            two=one not in ('1','yes','true','-1')
            lanes=number(t.get('lanes'),1 if kind in ('service','living_street') or not two else 2)
            width=round(number(t.get('width'),lanes*3.2),1)
            for (i,p,a),(j,q,b) in zip(nodes,nodes[1:]):
                if not (a and b) or p==q: continue
                graph.add_node(i,p=p);graph.add_node(j,p=q)
                bridge=t.get('bridge','no')!='no'
                tunnel=t.get('tunnel','no')!='no'
                try: level=int(t.get('layer','0'))
                except ValueError: level=0
                level=max(-3,min(3,level or (1 if bridge else -1 if tunnel else 0)))
                info=dict(length=math.dist(p,q),width=width,major=kind not in ('service','living_street','residential'),bridge=bridge,tunnel=tunnel,level=level)
                graph.add_edge(i,j,**info)
                if two: graph.add_edge(j,i,**info)
            return
    def area(self,a):
        t=a.tags
        water=t.get('natural')=='water' or t.get('waterway')=='riverbank'
        if not water and 'building' not in t: return
        for outer in a.outer_rings():
            if not water and not shapely.contains_xy(boundary,outer[0].lon,outer[0].lat): continue
            coords=lambda ring:[xy(n.lon,n.lat) for n in ring]
            poly=Polygon(coords(outer),[coords(r) for r in a.inner_rings(outer)])
            if not coverage.intersects(poly): continue
            for part in shapely.get_parts(poly.buffer(0).simplify(.35)):
                if part.geom_type=='Polygon' and part.area>=5: self.surface(part,water,t,a.orig_id())

    def surface(self,poly,water,t,ref):
        def rings(p): return [list(r.coords)[:-1] for r in [p.exterior,*p.interiors]]
        if water:
            x,z,X,Z=poly.bounds
            for i in range(math.floor(x/512),math.floor(X/512)+1):
                for j in range(math.floor(z/512),math.floor(Z/512)+1):
                    cell=box(i*512,j*512,i*512+512,j*512+512)
                    if not coverage.intersects(cell): continue
                    cut=poly.intersection(cell)
                    for part in shapely.get_parts(cut):
                        if part.geom_type=='Polygon': tiles[i,j]['w'].append(rings(part))
        else:
            h=number(t.get('height'),3*number(t.get('building:levels'),1 if poly.area<40 else 3+ref%3))
            tiles[tile(poly.centroid.coords[0])]['b'].append([round(h,1),*rings(poly)])

City().apply_file(str(src/'ams16.pbf'),locations=True,idx='sparse_file_array')
print('network',len(graph),graph.size(),flush=True)
ids={n:i for i,n in enumerate(graph)}
points=[graph.nodes[n]['p'] for n in graph]
# Spread deck and bore elevations along connected approaches, independent of direction.
def profile(sign):
    heights=defaultdict(float)
    for a,b,d in graph.edges(data=True):
        h=sign*d['level']*6
        if h>0:
            for n in (a,b): heights[n]=max(heights[n],h)
    queue=[(-h,n) for n,h in heights.items()]
    heapq.heapify(queue)
    while queue:
        neg,n=heapq.heappop(queue)
        if -neg<heights[n]: continue
        for neighbors in (graph.pred[n],graph.succ[n]):
            for m,d in neighbors.items():
                h=-neg-d['length']*.12
                if h>heights.get(m,0):
                    heights[m]=h
                    heapq.heappush(queue,(-h,m))
    return heights
up,down=profile(1),profile(-1)
elevation=[round(up.get(n,0)-down.get(n,0),2) for n in graph]
edges=[]
for a,b,d in graph.edges(data=True):
    p,q=points[ids[a]],points[ids[b]]
    edges.append([ids[a],ids[b],d['width']])
    if a>b and graph.has_edge(b,a): continue
    keys={tile((p[0]+(q[0]-p[0])*f,p[1]+(q[1]-p[1])*f)) for f in [i/16 for i in range(17)]}
    for key in sorted(keys): tiles[key]['r'].append([*p,*q,d['width'],int(d['major']),int(d['bridge']),int(d['tunnel']),elevation[ids[a]],elevation[ids[b]],0 if graph.has_edge(b,a) else 1])

def pack(data): return gzip.compress(json.dumps(data,separators=(',',':')).encode(),compresslevel=6,mtime=0)
Path('amsterdam-roads.gz').write_bytes(pack([points,edges,elevation]))
overview=Image.new('RGB',(1800,1200),'#102234')
draw=ImageDraw.Draw(overview)
def project(p): return (900+(p[0]-1100)*.064,600+(p[1]-1600)*.064)
for data in tiles.values():
    for rings in data['w']:
        for i,ring in enumerate(rings):
            if len(ring)>=3: draw.polygon([project(p) for p in ring],fill='#102234' if i else '#19547a')
for a,b,w in edges: draw.line([project(points[a]),project(points[b])],fill='#568399' if w>=6 else '#315366',width=2 if w>=6 else 1)
overview.save(out/'overview.png')
inventory={}
for (i,j),data in tiles.items():
    blob=pack(data)
    name=f'{i}_{j}'
    inventory[name]=hashlib.sha256(blob).hexdigest()[:16]
    (out/(name+'.gz')).write_bytes(blob)
for year in (16,24):
    photo=Image.open(src/f'ams{year}.jpg')
    photo.transform((1024,840),Image.Transform.QUAD,(2630,1550,2640,2570,3730,2450,3740,1630),Image.Resampling.BICUBIC).save(out/f'brick{year}.jpg',quality=89)

# Select starts on the connected network, with enough road for a starting grid.
core=max(nx.strongly_connected_components(graph),key=len)
starts=sorted(n for n in core if any(d['length']>24 and d['width']>=5 for d in graph[n].values()))
def nearest(p): return min(starts,key=lambda n:math.dist(graph.nodes[n]['p'],xy(*p)))
events=[]
for name,start,finish in [
    ('Eastern Docklands',(4.937,52.373),(4.985,52.355)),
    ('Amstel Run',(4.903,52.364),(4.912,52.341)),
    ('Westpoort',(4.837,52.394),(4.775,52.404)),
    ('Noord',(4.917,52.394),(4.954,52.403)),
    ('Sloterplas',(4.825,52.368),(4.806,52.347)),
    ('Weesp',(5.036,52.312),(5.066,52.302))]:
    path=nx.shortest_path(graph,nearest(start),nearest(finish),weight='length')
    length=round(nx.path_weight(graph,path,'length'))
    print(name,length,len(path),graph.nodes[path[0]]['p'])
    assert 500<length<15000 and math.dist(graph.nodes[path[0]]['p'],xy(*start))<500
    events.append(dict(name=name,length=length,nodes=[ids[n] for n in path],path=[graph.nodes[n]['p'] for n in path],heights=[elevation[ids[n]] for n in path]))
(out/'city.json').write_text(json.dumps(dict(tiles=inventory,events=events),separators=(',',':')))
for path in out.glob('*_*.gz'):
    if path.stem not in inventory and all(v.removeprefix('-').isdigit() for v in path.stem.split('_')):
        path.unlink()
