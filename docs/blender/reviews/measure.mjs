// node --import tsx docs/blender/reviews/measure.mjs > docs/blender/reviews/geometry.csv
import * as T from 'three';
import {readFileSync} from 'node:fs';
import {components} from '../../../assets/components.ts';
import {componentGeometry} from '../../../finishes.ts';
import {sportsCar} from '../../../sports-car.ts';
import {model, landmark, trackFeature} from '../../../models.ts';
import {unpackScenery} from '../../../waterfront.ts';
import {World} from '../../../worlds.ts';
import {districts} from '../../../districts.ts';
import {harbor} from '../../../harbor.ts';
import {headlands, tunnel, turnBoards} from '../../../coast.ts';
import {secretRoutes} from '../../../secret-routes.ts';

console.log('assembly,triangles,geometry_bytes,width_m,height_m,depth_m');
function report(name,obj) {
  const attributes=new Set(), bounds=new T.Box3();
  let triangles=0;
  obj.traverse(mesh=>{
    if(!mesh.isMesh) return;
    const g=mesh.geometry;
    g.computeBoundingBox();
    bounds.union(g.boundingBox);
    triangles+=(g.index??g.attributes.position).count/3;
    for(const a of Object.values(g.attributes)) attributes.add(a);
    if(g.index) attributes.add(g.index);
  });
  const bytes=[...attributes].reduce((n,a)=>n+a.array.byteLength,0);
  console.log([name,triangles,bytes,...bounds.getSize(new T.Vector3()).toArray().map(x=>x.toFixed(3))].join(','));
}
const stock=sportsCar('#717984',0);
report('coupe',stock);
report('coupe-far',new T.Mesh(stock.far));
report('garage',sportsCar('#717984',0,true));
for(const name of ['kart','tank','palm','beacon']) report('workshop-'+name,model(name));
for(const name of ['pickup','van','trailer','marina','palm','scrub']) for(const lod of ['','-far']) {
  const data=readFileSync(`assets/${name}${lod}.bin`);
  report(name+lod,new T.Mesh(unpackScenery(Uint8Array.from(data).buffer)));
}
for(const [name,fn] of Object.entries({terrain:headlands,tunnel,signs:turnBoards,shortcuts:secretRoutes}))
  for(let i=0;i<6;i++) report(`${name}-${i}`,fn(i));
for(let i=0;i<6;i++) {
  const scene=new T.Scene();
  new World(scene,i);
  const [site,kit]=scene.children;
  site.children.forEach((m,j)=>report(`world-${i}-${['fixed','moving','gondola'][j]}`,m));
  report(`world-${i}-kit`,kit);
  if(i>=3) report(`district-${i}`,districts(i));
  if(i===1||i===2) report(`course_props-${i}`,landmark(i));
}
for(const kind of ['portal','exit','cannon']) report(`gates-${kind}`,trackFeature(kind));
const quay=harbor(0);
for(const [i,name] of ['water','granite','lamp','furniture','sloop','reflection','cutter'].entries())
  report(name,quay.children[i]);
for(const key of Object.keys(components)) report(`part-${key}`,new T.Mesh(componentGeometry(key)));
