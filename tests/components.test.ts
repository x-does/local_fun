import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { components, finishes } from '../assets/components.ts';
import { componentGeometry, surfaceBytes, type Component } from '../finishes.ts';
import { sportsCar } from '../sports-car.ts';
import { World } from '../worlds.ts';
import { secretRoutes } from '../secret-routes.ts';
import { harbor } from '../harbor.ts';

test('shoreline culling restores all instances for shadows and switches views safely',()=>{
  for(let track=0;track<3;track++) {
    const port=harbor(track), camera=new T.PerspectiveCamera(54,2,.1,1800);
    const rocks=port.children[1] as T.InstancedMesh;
    const total=rocks.count;
    port.prepareShore(camera,false);
    assert(rocks.count>0 && rocks.count<total/2);
    const first=rocks.instanceMatrix.array.slice(0,16*rocks.count);
    camera.rotation.y=Math.PI;
    port.prepareShore(camera,false);
    assert.notDeepEqual(first,rocks.instanceMatrix.array.slice(0,16*rocks.count));
    port.prepareShore(camera,true);
    assert.equal(rocks.count,total);
    camera.rotation.y=0;
    port.prepareShore(camera,false);
    assert.deepEqual(first,rocks.instanceMatrix.array.slice(0,16*rocks.count));
  }
});

test('component library has finite unit normals, valid faces and bounded surface masks',()=>{
  let triangles=0;
  for(const name of Object.keys(components) as Component[]) {
    const g=componentGeometry(name), {position,normal}=g.attributes;
    const faces=g.index!.array, tri=new T.Triangle();
    assert.equal(position.count,normal.count);
    for(let i=0;i<normal.count;i++)
      assert(Math.abs(new T.Vector3().fromBufferAttribute(normal,i).length()-1)<1e-5,name);
    for(let i=0;i<faces.length;i+=3) {
      tri.setFromAttributeAndIndices(position,faces[i],faces[i+1],faces[i+2]);
      assert(tri.getArea()>1e-9,name);
      triangles++;
    }
    const finish=components[name][0];
    assert(finishes[finish].every(x=>x>=0 && x<=1));
    const clean=surfaceBytes(finish,0,0,0), dirty=surfaceBytes(finish,0,1,0);
    assert(dirty[0]>=clean[0] && dirty[1]<=clean[1]);
    assert([...dirty,...clean].every(v=>v>=0 && v<=255));
  }
  assert(triangles>2500 && triangles<3000);
});

test('showroom separates glazing; race LOD reuses the physical finish buffer',()=>{
  const race=sportsCar('#717984',0), studio=sportsCar('#717984',0,true);
  assert.equal(race.children.length,0);
  const {finish,position}=race.near.attributes;
  assert.equal(finish,race.far.attributes.finish);
  assert.equal(finish.count,position.count);
  assert(finish.normalized && finish.array instanceof Uint8Array);
  const glass=studio.children[0] as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
  assert(glass.material.transparent && !glass.material.depthWrite);
  assert.equal(glass.geometry.attributes.position,studio.near.attributes.position);
  assert(studio.near.index!.count+glass.geometry.index!.count>race.near.index!.count);
});

test('landmarks animate around fixed mounts and gondolas stay vertical',()=>{
  for(let track=0;track<6;track++) {
    const scene=new T.Scene(), world=new World(scene,track);
    const site=scene.children[0], [base,rotor,cabins]=site.children;
    const anchor=rotor.position.clone(), foundation=base.quaternion.clone();
    const route=secretRoutes(track);
    assert(route.geometry.attributes.position.array.every(Number.isFinite));
    for(const t of [0,.5,2,9,16,43]) {
      world.update(t);
      assert(rotor.position.equals(anchor) && base.quaternion.equals(foundation));
      if(track!==0) continue;
      assert(cabins instanceof T.InstancedMesh && cabins.count===16);
      for(let i=0;i<16;i++) {
        const m=new T.Matrix4();
        cabins.getMatrixAt(i,m);
        const p=new T.Vector3().setFromMatrixPosition(m);
        assert(Math.abs(p.length()-18)<1e-5);
        assert(m.setPosition(0,0,0).equals(new T.Matrix4()));
        assert(Math.abs(p.x-18*Math.sin(i*Math.PI/8-rotor.rotation.z))<1e-5);
      }
    }
  }
});
