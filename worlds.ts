import * as T from "three";
import { besideBore, coasts } from "./coast.ts";
import { length, point, pose } from "./game.ts";
import { bake, box } from "./models.ts";
import { mount } from './finishes.ts';

// The grid looks out at a moving landmark. Smaller installations repeat its
// visual language around the lap, batched into a single instanced draw.
export class World {
  private moving = new T.Group();
  private particles: T.Points;
  private height = 0;
  private cabins?: T.InstancedMesh;
  private hanger = new T.Matrix4();
  constructor(scene: T.Scene, private track: number) {
    const { rim, light } = coasts[track];
    const fixed = new T.Group(), moving = this.moving, kit = new T.Group();
    const metal = "#34434a", ivory = "#eee9d9", glass = "#345565", steel = "#81949a";
    function shape(group: T.Group, geometry: T.BufferGeometry, color: string, x: number, y: number, z = 0) {
      const mesh = new T.Mesh(geometry, new T.MeshLambertMaterial({color}));
      mesh.userData.finish = color===glass ? 'glass' : color===steel || color===metal ? 'steel' : 'enamel';
      mesh.position.set(x,y,z);
      group.add(mesh);
      return mesh;
    }
    function ring(group:T.Group, r:number, thickness:number, color:string, y=0, z=0) {
      return shape(group, new T.TorusGeometry(r,thickness,6,40),color,0,y,z);
    }
    function tower(group:T.Group, top:number, bottom:number, h:number, color:string, y:number, x=0, z=0) {
      return shape(group, new T.CylinderGeometry(top,bottom,h,16),color,x,y,z);
    }
    // Reach below both water levels. Overlapping weathered boulders break up
    // the perimeter; the darker footing sits in the shade of the seawall.
    function island(group:T.Group, radius:number) {
      tower(group,radius*.86,radius,4.6,"#575653",-1.6);
      tower(group,radius*.84,radius*.88,.55,"#a59d89",.96);
      for(let i=0;i<23;i++) {
        const a=i*2.4, r=radius*(.86+.1*Math.sin(i*7)), size=radius*(.13+.08*Math.cos(i*3));
        const rock=shape(group,new T.SphereGeometry(1,6,4),["#73695e","#887f70","#625f5a","#999184"][i%4],r*Math.sin(a),-.8,r*Math.cos(a));
        rock.scale.set(size*1.6,1.35+.8*Math.sin(i*4),size);
        rock.rotation.set(.21*Math.cos(i),a,.24*Math.sin(i));
      }
    }
    // A pitched roof with deep eaves, clerestory glazing and a loading door.
    function shed(group:T.Group, x:number, y:number, z:number, wall:string, roof:string) {
      box(group,metal,10.4,.4,6.4,x,y+.2,z);
      box(group,wall,10,3.8,6,x,y+2.2,z);
      box(group,glass,10.06,.87,6.06,x,y+3.26,z);
      box(group,"#474d50",10.1,.28,6.1,x,y+3.93,z);
      for(const sign of [-1,1]) {
        box(group,roof,10.8,.26,3.82,x,y+4.64,z+sign*1.75).rotation.x=sign*.39;
        box(group,metal,2.7,2.86,.14,x+2.6,y+1.75,z+sign*3.04);
        for(const dx of [-4,-1,1,4]) box(group,wall,.16,1,.14,x+dx,y+3.25,z+sign*3.04);
      }
      const gable=shape(group,new T.CylinderGeometry(1,1,10,3),wall,x,y+4.46,z);
      gable.scale.set(3.47,1,.9);
      gable.rotation.set(0,-Math.PI/2,-Math.PI/2,"ZXY");
      box(group,steel,.48,1.9,.53,x-3,y+5.23,z+.72);
    }
    if(track>0) {
      const paint=["","#a34e32","#d9e3df","#9b9091","#478184","#ad4934"][track];
      box(kit,"#645748",14,.7,9,0,.49,0);
      for(const x of [-6,0,6]) for(const z of [-3.8,3.8]) box(kit,metal,.5,5,.5,x,-1.9,z);
      shed(kit,-.7,.84,0,paint,track===5?"#dfe5e6":"#505d63");
      box(kit,steel,.12,7,.12,5.6,4.3,2);
      box(kit,ivory,1.6,.1,.1,5.6,7.37,2);
      box(kit,"#ffac60",.24,.32,.24,5.6,7.85,2);
    }
    switch(track) {
      case 0: { // A seaside wheel and lantern piers
        this.height = 22;
        box(fixed,"#896952",43,.65,17,0,.98,0);
        for(const z of [-7,0,7]) for(let x=-20;x<=20;x+=4) {
          if (Math.abs(x)===20 && z!==0)
            mount(fixed,'pile','#8b7e70',x,-1.31,z).scale.set(.64,2,.64);
          else {
            box(fixed,"#544438",.72,5,.72,x,-1.9,z,'cedar');
            box(fixed,"#e6d3ad",.8,.34,.8,x,.52,z);
          }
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
        ring(moving,18,.35,rim);
        ring(moving,15,.19,light);
        ring(moving,4,.55,"#ca5c53");
        mount(moving,'hub',ivory,0,0,0).rotation.x=Math.PI/2;
        const cabin = new T.Group();
        mount(cabin,'cab','#cf5945',0,-1.27,0);
        mount(cabin,'cabGlass',glass,0,-1.27,0);
        box(cabin,ivory,2.4,.15,2.06,0,-.16,0);
        box(cabin,metal,.27,.54,.27,0,.03,0);
        bake(cabin);
        const shell=cabin.children[0] as T.Mesh;
        this.cabins=new T.InstancedMesh(shell.geometry,shell.material,16);
        this.cabins.position.y=this.height;
        this.cabins.boundingSphere=new T.Sphere(new T.Vector3(),22);
        this.updateCabins(0);
        for (let i=0;i<16;i++) {
          const a=i*Math.PI/8;
          box(moving,"#fff1c4",.23,18,.26,9*Math.sin(a),9*Math.cos(a),0).rotation.z=-a;
          const b=a+Math.PI/8, dx=18*Math.sin(b)-15*Math.sin(a), dy=18*Math.cos(b)-15*Math.cos(a);
          box(moving,steel,.14,Math.hypot(dx,dy),.19,15*Math.sin(a)+dx/2,15*Math.cos(a)+dy/2,0).rotation.z=-Math.atan2(dx,dy);
        }
        island(kit,12);
        shed(kit,1,1.23,6,ivory,"#944537");
        tower(kit,2,3.6,15,ivory,8.5,0,-1);
        for(const y of [6,12]) tower(kit,3.64-y*.106,3.88-y*.106,2,"#b43531",y,0,-1);
        tower(kit,3.1,2,.95,metal,16,0,-1);
        tower(kit,1.67,1.67,2.8,"#ffe79d",17.8,0,-1);
        mount(kit,'beaconRoof','#983326',0,19.2,-1);
        mount(kit,'lantern','#ffce78',0,21.03,-1);
        for(let i=0;i<12;i++) {
          const a=i*Math.PI/6;
          for(const r of [1.68,2.93]) box(kit,metal,.12,r<2?2.9:1.1,.12,r*Math.sin(a),r<2?17.8:17,-1+r*Math.cos(a));
        }
        ring(kit,2.95,.08,metal,17.55,-1).rotation.x=Math.PI/2;
        break;
      }
      case 1: { // Tank farm and flare stack
        island(fixed,22);
        this.height=29;
        shed(fixed,-5,1.23,-10,"#ab573c",metal);
        for(const x of [-10,10]) {
          const h=x<0?10:7;
          tower(fixed,5.6,5.6,h,ivory,h/2+1.2,x,2);
          tower(fixed,.9,5.75,1.1,steel,h+1.75,x,2);
          for(const y of [1.6,h*.5+1,h+1]) tower(fixed,5.69,5.69,.32,y===1.6?metal:"#b24b2c",y,x,2);
          for(const dx of [-.47,.47]) box(fixed,metal,.13,h,.15,x+dx,h/2+1.2,-3.65);
          for(let i=0;i<h;i++) box(fixed,steel,1,.1,.15,x,i+1.6,-3.7);
          box(fixed,"#b75829",.6,4,.6,x,3,8);
          mount(fixed,'valve',metal,x,h+2.25,2);
          for (const z of [6.9,8.9]) mount(fixed,'valve','#c27d52',x,1.23,z);
          for(const y of [2.4,4.7]) box(fixed,steel,.76,.14,3,x,y,7.92,'steel');
        }
        box(fixed,"#ba6138",20.6,.6,.6,0,5,8);
        tower(fixed,.66,1.15,28,metal,15);
        for(const x of [-1.6,1.6]) for(const z of [-1.6,1.6]) {
          box(fixed,"#9d4024",.34,25,.34,x,13.7,z);
          for(let i=0;i<6;i++) box(fixed,steel,.17,5.1,.17,0,3.3+i*4,z).rotation.z=Math.sign(x)*.68;
        }
        for(const y of [9,17,25]) box(fixed,steel,4.7,.32,4.7,0,y,0);
        for(const y of [9,17,25]) for(const s of [-1,1]) {
          box(fixed,'#db9241',4.68,.112,.112,0,y+1.12,s*2.15);
          for(const x of [-2.15,0,2.15]) box(fixed,steel,.086,1,.086,x,y+.62,s*2.15);
        }
        for(let i=0;i<5;i++) {
          const flame=shape(moving,new T.SphereGeometry(1,7,5),i%2?"#ffb444":"#ff732f",.4*Math.cos(i),1.25,Math.sin(i)*.45);
          flame.scale.set(.55,1.8+i*.35,.6);
          flame.rotation.z=-.1*i;
        }
        break;
      }
      case 2: { // Terraced glass marina and rotating harbour radar
        island(fixed,21);
        this.height=19;
        for(let floor=0;floor<3;floor++) {
          const y=1.23+floor*4, r=14-floor*3;
          tower(fixed,r,r,4,["#38616e","#538490","#73a4ac"][floor],y+2);
          tower(fixed,r+.1,r+.1,.44,metal,y+3.68);
          tower(fixed,r+1.2,r+1.2,.46,ivory,y+4);
          for(let i=0;i<32;i++) {
            const a=i*Math.PI/16;
            box(fixed,steel,.15,3.8,.18,r*Math.sin(a),y+1.94,r*Math.cos(a)).rotation.y=a;
          }
        }
        tower(fixed,.55,1.2,6,ivory,16);
        tower(moving,1,1,1,steel,0);
        mount(moving,'radar',ivory,0,.53,0);
        box(moving,"#297e89",7.75,.26,.78,0,.49,0);
        for (const x of [-5,5]) {
          mount(fixed,'cupola',ivory,x,13.46,0);
          mount(fixed,'dockBox','#36808a',x,1.23+ .49,15);
        }
        break;
      }
      case 3: { // Broadcast tower with a revolving glazed restaurant
        island(fixed,17);
        this.height=26;
        tower(fixed,2.3,5,27,"#b6ada2",14);
        tower(fixed,9,3,4,steel,22);
        tower(fixed,9.5,9.5,.65,metal,24);
        tower(moving,9,8.5,3.6,glass,0);
        for(let i=0;i<32;i++) {
          const a=i*Math.PI/16;
          box(moving,i%7===0?"#ffda9f":steel,i%7===0?1.35:.17,3.55,.2,8.8*Math.sin(a),0,8.8*Math.cos(a)).rotation.set(.14,a,0,"YXZ");
        }
        tower(fixed,6,9.7,1.6,ivory,28.5);
        tower(fixed,1,3.2,8,metal,33);
        for(let i=0;i<6;i++) tower(fixed,.44,.47,2,i%2?"#c24a46":ivory,38+i*2);
        for(const y of [31,34,36]) tower(fixed,3.3,3.3,.28,steel,y);
        for (const y of [39,43,47]) mount(fixed,'insulator',ivory,0,y,0).scale.set(1.7,1,1.7);
        for(const sign of [-1,1]) mount(fixed,'radar',steel,sign*2.81,35,0).rotation.z=Math.PI/2;
        tower(fixed,.28,.28,.7,"#ff634e",49.3);
        shed(fixed,1,1.23,-9,"#c1b6ab",metal);
        break;
      }
      case 4: { // Offshore wind turbine and service landing
        this.height=31;
        tower(fixed,2.5,3.1,8,"#cf892e",.5);
        tower(fixed,4,4,.6,metal,4.5);
        tower(fixed,1,2,27,ivory,18);
        for(const y of [5.4,5.9]) ring(fixed,3.85,.075,"#e9ad43",y).rotation.x=Math.PI/2;
        for(let i=0;i<16;i++) box(fixed,steel,.1,1.2,.1,3.85*Math.sin(i*Math.PI/8),5.4,3.85*Math.cos(i*Math.PI/8));
        mount(fixed,'nacelle',ivory,0,31,.65);
        box(fixed,"#2a8080",3.03,.51,5,0,30.75,1.2);
        for(let i=0;i<3;i++) {
          const a=i*2*Math.PI/3;
          mount(moving,'blade',ivory,0,0,-3).rotation.z=-a;
          tower(moving,.07,.16,1.3,"#c24e37",20.65*Math.cos(a),20.65*Math.sin(a),-3).rotation.z=-a;
        }
        mount(moving,'hub',ivory,0,0,-3).rotation.x=Math.PI/2;
        for(const x of [-.42,.42]) box(fixed,steel,.11,6.8,.11,x,1.68,3.13,'steel');
        for(let i=0;i<12;i++) box(fixed,'#dca044',.92,.1,.12,0,-.42+i*.45,3.13);
        box(fixed,metal,2.35,.32,1.8,0,.23,3.53);
        break;
      }
      default: { // Polar research station with an azimuth-tracking dish
        island(fixed,18);
        this.height=13;
        shed(fixed,-5,1.23,-8,"#b75842",ivory);
        tower(fixed,6,7,6,"#919da3",4);
        tower(fixed,6.2,6.2,1.6,glass,6.5);
        tower(fixed,6.6,6.6,.42,ivory,7.5);
        tower(fixed,2,3.4,6,steel,10);
        const dish=new T.Group();
        // Two faces of a shallow spherical reflector, with a braced feed horn.
        for(const inside of [false,true]) {
          const bowl=new T.SphereGeometry(18,28,7,0,2*Math.PI,Math.PI-.59,.59);
          if(inside) {
            const indices=bowl.index!;
            for(let i=0;i<indices.count;i+=3) {
              const a=indices.getX(i);
              indices.setX(i,indices.getX(i+1));
              indices.setX(i+1,a);
            }
            bowl.computeVertexNormals();
          }
          shape(dish,bowl,inside?ivory:steel,0,inside?18.12:18);
        }
        for(let i=0;i<4;i++) {
          const a=i*Math.PI/2;
          box(dish,metal,.15,11,.15,4.6*Math.sin(a),5.65,4.6*Math.cos(a)).rotation.set(-1.01,a,0,"YXZ");
        }
        mount(dish,'feed',metal,0,8.7,0);
        for(let i=0;i<12;i++) {
          const a=i*Math.PI/6;
          box(dish,steel,.125,10.36,.16,4.94*Math.sin(a),1.43,4.94*Math.cos(a),'steel').rotation.set(1.28,a,0,'YXZ');
        }
        mount(fixed,'cupola',ivory,4,7.7,0);
        dish.rotation.x=-.76;
        dish.updateMatrix();
        for(const part of [...dish.children]) {
          part.applyMatrix4(dish.matrix);
          moving.add(part);
        }
      }
    }
    for (const group of [fixed,moving,kit]) {
      bake(group,group===moving && track!==1);
      if(group===moving) continue;
      // Bake contact shading into the piles and wet rock, without shadow maps.
      const {position,color}=(group.children[0] as T.Mesh).geometry.attributes;
      for(let i=0;i<position.count;i++) {
        const shade=.42+.58*T.MathUtils.smoothstep(position.getY(i),-1.6,1.3);
        color.setXYZ(i,color.getX(i)*shade,color.getY(i)*shade,color.getZ(i)*shade);
      }
    }
    const grid=pose(0,0,track), side=track<3?1:-1;
    const site = new T.Group();
    site.rotation.y=grid.a;
    site.position.set(grid.x,0,grid.z);
    site.translateZ(105).translateX(-side*25);
    if(track===0)site.scale.setScalar(.78);
    moving.position.y=this.height;
    site.add(fixed,moving);
    if(this.cabins) site.add(this.cabins);
    site.traverse(o=>o.layers.enable(1));
    scene.add(site);

    const part=kit.children[0] as T.Mesh;
    const batch=new T.InstancedMesh(part.geometry,part.material,7);
    const path=Array.from({length:length/3},(_,i)=>point(i*3,track));
    const anchor=new T.Object3D();
    batch.count=0;
    for(let i=0;i<(track===0?1:7);i++) {
      const s=track===0?293:157+i*103, offset=track===0?40:(i%3===1?-1:1)*(41+i%4*7);
      const p=pose(s,offset,track);
      if(besideBore(s,offset,track) || Math.hypot(site.position.x-p.x,site.position.z-p.z)<45 || path.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<33)) continue;
      anchor.position.set(p.x,0,p.z);
      anchor.rotation.y=p.a+.55*Math.sin(i*17);
      anchor.scale.setScalar(track===0?1:.8+(i*7%11)*.045);
      anchor.updateMatrix();
      batch.setMatrixAt(batch.count++,anchor.matrix);
    }
    batch.layers.enable(1);
    scene.add(batch);
    const dots = new T.BufferGeometry();
    const positions=[];
    for(let i=1;i<=560;i++) positions.push(206*Math.sin(i*37), (i*23)%74, 206*Math.cos(i*13));
    dots.setAttribute("position",new T.Float32BufferAttribute(positions,3));
    this.particles=new T.Points(dots,new T.PointsMaterial({color:track===1?"#ffb041":light,size:[.34,.46,.25,.3,.28,.48][track],transparent:true,opacity:.72,depthWrite:false}));
    scene.add(this.particles);
  }
  private updateCabins(rotation:number) {
    if(!this.cabins) return;
    for(let i=0;i<16;i++) {
      const a=i*Math.PI/8-rotation;
      this.cabins.setMatrixAt(i,this.hanger.makeTranslation(18*Math.sin(a),18*Math.cos(a),0));
    }
    this.cabins.instanceMatrix.needsUpdate=true;
  }
  update(seconds:number) {
    const m=this.moving;
    switch(this.track) {
      case 0: m.rotation.z=seconds*.16; this.updateCabins(m.rotation.z); break;
      case 1: m.scale.y=1+.14*Math.sin(seconds*5)+.1*Math.sin(seconds*8); break;
      case 2: m.rotation.y=seconds*.55; break;
      case 3: m.rotation.y=seconds*.12; break;
      case 4: m.rotation.z=-seconds*.64; break;
      case 5: m.rotation.y=Math.sin(seconds*.31)*1.1; break;
    }
    this.particles.rotation.y=seconds*.007;
    this.particles.position.y=3*Math.sin(seconds*.75);
  }
}
