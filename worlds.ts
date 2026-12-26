import * as T from "three";
import { coasts } from "./coast.ts";
import { length, point, pose } from "./game.ts";
import { bake, box } from "./models.ts";

// The grid looks out at a moving landmark. Smaller installations repeat its
// visual language around the lap, batched into a single instanced draw.
export class World {
  private moving = new T.Group();
  private particles: T.Points;
  private height = 0;
  constructor(scene: T.Scene, private track: number) {
    const { rim, light, sea } = coasts[track];
    const fixed = new T.Group(), moving = this.moving, kit = new T.Group();
    const metal = "#271c42";
    function shape(group: T.Group, geometry: T.BufferGeometry, color: string, x: number, y: number, z = 0) {
      const mesh = new T.Mesh(geometry, new T.MeshLambertMaterial({color, flatShading:true}));
      mesh.position.set(x,y,z);
      group.add(mesh);
      return mesh;
    }
    function ring(group:T.Group, r:number, thickness:number, color:string, y=0, z=0) {
      return shape(group, new T.TorusGeometry(r,thickness,6,40),color,0,y,z);
    }
    function tower(group:T.Group, top:number, bottom:number, h:number, color:string, y:number, x=0) {
      return shape(group, new T.CylinderGeometry(top,bottom,h,10),color,x,y);
    }
    switch(track) {
      case 0: { // A seaside wheel and lantern piers
        this.height = 22;
        box(fixed,"#896952",43,.65,17,0,.98,0);
        for(const z of [-7,0,7]) for(let x=-20;x<=20;x+=4) {
          box(fixed,"#544438",.72,5,.72,x,-1,z);
          box(fixed,"#e6d3ad",.8,.34,.8,x,.42,z);
          if(x<20) box(fixed,"#675342",.32,4.7,.32,x+2,-.55,z).rotation.z=1.04;
        }
        for(const z of [-8,8]) {
          for(let x=-21;x<=21;x+=2)box(fixed,"#cec0a3",.11,1.3,.11,x,1.9,z);
          box(fixed,"#faf2d1",42,.12,.12,0,2.52,z);
        }
        for (const sign of [-1,1]) {
          box(fixed,rim,1.3,25,1.3,sign*5,11,2).rotation.z=sign*.43;
          box(fixed,light,37,.6,.4,0,1.5,sign*6);
        }
        ring(moving,18,.5,rim);
        ring(moving,15,.25,light);
        ring(moving,4,.8,"#ff789d");
        for (let i=0;i<16;i++) {
          const a=i*Math.PI/8;
          box(moving,"#fff1c4",.23,18,.26,9*Math.sin(a),9*Math.cos(a),0).rotation.z=-a;
          shape(moving,new T.SphereGeometry(1.7,8,6),i%2?"#ff8294":light,18*Math.sin(a),18*Math.cos(a));
        }
        tower(kit,2,4,14,"#fff1dc",6);
        for(const y of [5,10]) tower(kit,3.8-y*.12,4-y*.12,2,"#dc4955",y);
        tower(kit,3,3,1,metal,13);
        tower(kit,1.7,1.7,3,light,15);
        tower(kit,0,3,3,"#db5361",18);
        break;
      }
      case 1: { // Furnace caldera and slag vents
        this.height=31;
        tower(fixed,10,37,33,"#622439",14);
        tower(fixed,10,12,3,"#ff552d",29);
        for(let i=0;i<11;i++) {
          const a=i*2.4;
          const flow=box(fixed,i%2?"#ff7633":"#ffb239",1+i%3,43,1,23*Math.sin(a),15,23*Math.cos(a));
          flow.rotation.set(-.73,a,0,"YXZ");
          const flame=tower(moving,0,3,9+i%5*2,i%2?"#ffcb42":"#ff621d",2,7*Math.sin(a));
          flame.position.z=6*Math.cos(a);
          flame.rotation.z=Math.sin(a)*.25;
        }
        for(const x of [-4,0,4]) {
          const h= x===0?17:10;
          tower(kit,1.7,2.4,h,"#492538",h/2-1,x);
          for(let j=0;j<3;j++) tower(kit,1.95,1.95,.8,j?"#ff6337":light,h-1-j*2,x);
        }
        break;
      }
      case 2: { // Suspended prism temple
        this.height=24;
        for(const sign of [-1,1]) {
          tower(fixed,1,5,39,"#776ee6",17,sign*16);
          tower(fixed,0,3,10,light,41,sign*16);
        }
        tower(fixed,16,10,5,sea,1);
        for(const sign of [-1,1]) tower(moving,0,9,15,sign>0?"#b1fffe":"#927fff",sign*7.5).rotation.x=sign>0?0:Math.PI;
        for(let i=0;i<3;i++) ring(moving,11+i,.28,i?rim:light).rotation.set(1.1,i*1.05,0);
        for(const x of [-5,5]) tower(kit,1,2.4,15,rim,6,x);
        ring(kit,5,.65,light,13);
        break;
      }
      case 3: { // Broadcast tower and orbital maglev
        this.height=28;
        tower(fixed,2,8,50,metal,23);
        tower(fixed,10,6,6,rim,34);
        tower(fixed,11,11,3,metal,38);
        tower(fixed,1,3,19,light,46);
        for(const h of [14,19,24]) tower(fixed,7,7,.8,rim,h);
        ring(fixed,22,.55,light,27).rotation.x=Math.PI/2;
        for(let i=0;i<8;i++) {
          const a=i*.235;
          for(const y of [0,1.4]) box(moving,y?light:"#fd488f",4.8,1.7,2.4,22*Math.sin(a),y,22*Math.cos(a)).rotation.y=a;
        }
        box(kit,metal,6,30,6,0,13,0);
        for(let i=0;i<8;i++) box(kit,i%3?rim:light,6.2,1,6.2,0,4+i*3,0);
        tower(kit,0,2,11,rim,33);
        break;
      }
      case 4: { // Turbine barrage
        this.height=22;
        tower(fixed,2,6,26,sea,10);
        ring(fixed,21,1.7,metal,22);
        ring(fixed,19.5,.4,rim,22,-1);
        for(let i=0;i<8;i++) {
          const a=i*Math.PI/4;
          box(moving,i%2?light:rim,4,16,1.4,10*Math.sin(a),10*Math.cos(a),0).rotation.z=.22-a;
        }
        shape(moving,new T.SphereGeometry(4,12,8),"#ffab5c",0,0);
        for(const x of [-5,5]) {
          tower(kit,1,2,13,"#296675",5,x);
          tower(kit,1.4,1.4,2,"#ffae65",12,x);
        }
        for(const y of [4,7,10]) box(kit,rim,10,.5,1,0,y,0);
        break;
      }
      default: { // Polar observatory
        this.height=26;
        tower(fixed,12,18,8,"#394676",2);
        shape(fixed,new T.SphereGeometry(11,16,10),"#ccc9ff",0,5);
        shape(moving,new T.SphereGeometry(6.6,20,12),light,0,0);
        for(let i=0;i<3;i++) {
          ring(moving,12+i*2,.42,i?rim:light).rotation.set(.4+i*.5,i,0);
          shape(moving,new T.SphereGeometry(1.6,8,6),rim,0,0,12+i*2);
        }
        for(let i=0;i<3;i++) {
          const x=(i-1)*5;
          tower(kit,.4,.6,9,metal,3,x);
          for(let j=0;j<4;j++) tower(kit,0,4-j*.6,7,j===3?"#daefff":"#316372",5+j*3+(i%2)*3,x);
        }
      }
    }
    for (const group of [fixed,moving,kit]) bake(group);
    const grid=pose(0,0,track), side=track<3?1:-1;
    const site = new T.Group();
    site.rotation.y=grid.a;
    site.position.set(grid.x,0,grid.z);
    site.translateZ(105).translateX(-side*25);
    if(track===0)site.scale.setScalar(.78);
    moving.position.y=this.height;
    site.add(fixed,moving);
    scene.add(site);

    const part=kit.children[0] as T.Mesh;
    const batch=new T.InstancedMesh(part.geometry,part.material,30);
    const path=Array.from({length:length/3},(_,i)=>point(i*3,track));
    const anchor=new T.Object3D();
    batch.count=0;
    for(let i=0;i<30;i++) {
      if (track === 0 && i !== 9) continue;
      const p=pose(i*30+23,(i%2?1:-1)*(34+i%4*6),track);
      if(Math.hypot(site.position.x-p.x,site.position.z-p.z)<45 || path.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<28)) continue;
      anchor.position.set(p.x,0,p.z);
      anchor.rotation.y=p.a+.6;
      anchor.scale.setScalar(.6+(i*7%11)*.055);
      anchor.updateMatrix();
      batch.setMatrixAt(batch.count++,anchor.matrix);
    }
    scene.add(batch);
    const dots = new T.BufferGeometry();
    const positions=[];
    for(let i=1;i<=560;i++) positions.push(206*Math.sin(i*37), (i*23)%74, 206*Math.cos(i*13));
    dots.setAttribute("position",new T.Float32BufferAttribute(positions,3));
    this.particles=new T.Points(dots,new T.PointsMaterial({color:track===1?"#ffb041":light,size:[.34,.46,.25,.3,.28,.48][track],transparent:true,opacity:.72,depthWrite:false}));
    scene.add(this.particles);
  }
  update(seconds:number) {
    const m=this.moving;
    switch(this.track) {
      case 0: m.rotation.z=seconds*.16; break;
      case 1: m.scale.y=1+.14*Math.sin(seconds*5)+.1*Math.sin(seconds*8); break;
      case 2: m.position.y=this.height+Math.sin(seconds*1.2)*2; m.rotation.y=seconds*.55; break;
      case 3: m.rotation.y=seconds*.85; break;
      case 4: m.rotation.z=-seconds*.64; break;
      case 5: m.rotation.set(seconds*.17,seconds*.31,.4); break;
    }
    this.particles.rotation.y=seconds*.007;
    this.particles.position.y=3*Math.sin(seconds*.75);
  }
}
