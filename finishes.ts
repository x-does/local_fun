import * as T from 'three';
import { components, finishes } from './assets/components.ts';

export type Component = keyof typeof components;
export type Finish = keyof typeof finishes;

// Reuse the same millimetre cage at every mounting point. Split steep face
// normals to keep bevel highlights narrow without duplicating whole faces.
export function componentGeometry(name: Component) {
  const [, mm, indices] = components[name];
  const points: T.Vector3[] = [];
  for (let i=0; i<mm.length; i+=3) points.push(new T.Vector3().fromArray(mm,i).multiplyScalar(.001));
  const positions: number[] = [], normals: T.Vector3[] = [], faces: number[] = [];
  const corners = points.map(() => [] as number[]);
  const tri = new T.Triangle(), normal = new T.Vector3();
  for (let i=0; i<indices.length; i+=3) {
    tri.setFromPointsAndIndices(points,indices[i],indices[i+1],indices[i+2]).getNormal(normal);
    for (let j=i; j<i+3; j++) {
      const source = indices[j];
      let k = corners[source].find(k=>normals[k].dot(normal)>.79*normals[k].length());
      if (k===undefined) {
        k = normals.length;
        corners[source].push(k);
        positions.push(...points[source].toArray());
        normals.push(normal.clone());
      } else normals[k].add(normal);
      faces.push(k);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normals.flatMap(v=>v.normalize().toArray()),3));
  geometry.setIndex(faces);
  return geometry;
}

export function mount(group:T.Group, name:Component, color:string, x:number, y:number, z:number) {
  const mesh = new T.Mesh(componentGeometry(name), new T.MeshLambertMaterial({color}));
  mesh.userData.finish = components[name][0];
  mesh.name = name;
  mesh.position.set(x,y,z);
  group.add(mesh);
  return mesh;
}

// Keep GGX direct lighting and derivative-based specular anti-aliasing from
// Three. Two normalized bytes per vertex carry linear roughness and metalness.
export function physicalBatch(side:T.Side=T.FrontSide) {
  const material = new T.MeshStandardMaterial({vertexColors:true,side});
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec2 finish; varying vec2 surfaceRM;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nsurfaceRM=finish;');
    shader.fragmentShader = 'varying vec2 surfaceRM;\n'+shader.fragmentShader.replace(
      '#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
      roughnessFactor = surfaceRM.x;
      metalnessFactor = surfaceRM.y;`);
  };
  return material;
}

export function surfaceBytes(finish: Finish, grain: number, dirt: number, wear: number) {
  const [rough,metal] = finishes[finish];
  return [Math.round(255*T.MathUtils.clamp(rough + grain*.028 + dirt*.17 - wear*.1,.1,.97)),
    Math.round(255*metal*(1-dirt*.55))];
}
