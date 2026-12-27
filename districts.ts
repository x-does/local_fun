import * as T from "three";
import { besideBore, coasts } from "./coast.ts";
import { length, point, pose, relayMark } from "./game.ts";
import { bake, box } from "./models.ts";
import { mount, type Component, type Finish } from './finishes.ts';
import { polarLane, sectors } from "./sectors.ts";

// One level wharf per site. Shorten it on the inside of a bend, testing the
// entire oriented footprint (including eaves) against both arms of a hairpin.
function wharf(group: T.Group, track: number, index: number, at: number, side: number, path: ReturnType<typeof point>[]) {
  const p = pose(at, side * 23, track);
  const a = p.a + (side < 0 ? Math.PI : 0);
  const c = Math.cos(a), s = Math.sin(a);
  // The final lodge and the finish terraces are only 32 m apart.
  const short = track === 5 && (index === 3 || index === 4);
  const span = [short ? 14 : 18, 12, 9].find(half =>
    ![at-half, at, at+half].some(u => besideBore(u, side, track)) &&
    !path.some(q => {
      const x = q.x-p.x, z = q.z-p.z;
      return Math.hypot(Math.max(0, Math.abs(x*c-z*s)-4), Math.max(0, Math.abs(x*s+z*c)-half)) < 17.5;
    }));
  if (!span) return;

  // Local +X looks toward the race. Keep the assembly opaque, including the
  // reflected sky on windows, so every component can share the district draw.
  const steel = "#394650", shadow = "#202c36", concrete = "#a0998c", salt = "#e4dfd1";
  const trim = ["#b66459", "#398c8b", "#946749"][track-3];
  function part(color: string, w: number, h: number, d: number, x: number, y: number, z = 0, pitch = 0, roll = 0) {
    const finish: Finish = color===steel || color===shadow ? 'steel' : color===concrete ? 'stone' :
      ['#416975','#789da6','#668091','#70909d','#739fa7','#b3c9c7'].includes(color) ? 'glass' :
      track===5 && [trim,'#845741','#654839'].includes(color) ? 'cedar' : 'enamel';
    const mesh = box(group, color, w,h,d, p.x+x*c+z*s, p.y+y, p.z-x*s+z*c,finish);
    mesh.rotation.set(pitch,a,roll,"YXZ");
  }
  function component(name:Component, color:string, x:number,y:number,z=0) {
    const mesh = mount(group,name,color,p.x+x*c+z*s,p.y+y,p.z-x*s+z*c);
    mesh.rotation.y=a;
    return mesh;
  }
  const depth = span*2;
  const bridge = track === 3 && index < 4;
  // Recessed bearings, salt-stained footings and a continuous shadow under
  // the cantilever. Piles extend to the water even on the elevated approaches.
  for (const z of [2-span, 0, span-2]) {
    const h = p.y+2;
    part("#686e70", 4.2,h,2.1, 0,-1-h/2,z);
    part("#454e52", 5,1.8,3, 0,-p.y-1.6,z);
    part(concrete, 6.4,.65,2.6, 0,-1.15,z);
    part(shadow, 5,.28,2.3, 0,-.7,z);
    for (const sign of [-1,1]) component('bearing',steel,sign*2.35,-.73,z);
  }
  part(steel,6.6,.64,depth, 0,-.55);
  part(concrete,7.8,.32,depth, 0,-.16);
  part(shadow,.15,.13,depth, 3.32,-.4);
  part(salt,.22,.21,depth, 3.78,.105);

  if (index >= 4) {
    // Finish-line terraces with a glazed timing suite and a cantilevered roof.
    part(steel,3.8,4,depth-2, -1.7,2);
    part("#70909d",4,1.6,depth-2.2, -1.65,3);
    for (let i=0; i<4; i++) {
      part("#64696a",.82,2-i*.46,depth-2, .55+.8*i,1-i*.23);
      part(i === 1 ? trim : "#384450",.58,.26,depth-2, .5+.8*i,2.13-i*.46);
    }
    for (let z=2-span; z<=span-2; z+=4) {
      part(concrete,.26,5.6,.28, .42,2.8,z);
      part(steel,7,.21,.23, 0,5.44,z,0,.1);
    }
    part(shadow,7.6,.24,depth, 0,5.65,0,0,.1);
    part(salt,7.7,.18,depth, 0,5.85,0,0,.1);
    part(trim,.12,.29,depth, 3.8,6.08);
  } else if (bridge) {
    const top = [23,17,20,14][index];
    // Split concrete legs meet at a steel saddle. Each stay runs from a
    // separate socket in the mast to an anchor on the longitudinal girder.
    part(shadow,6.6,.08,4.6, -.35,.04);
    // Clip the projected pylon shadow to the deck in local coordinates.
    const dx = (-317*c+212*s)/230, dz = (-317*s-212*c)/230;
    const reach = Math.min(top, 2.95/Math.abs(dx), (span-1)/Math.abs(dz));
    const cast = box(group,"#716e6b",1.55,.025,Math.hypot(dx,dz)*reach,
      p.x-317*reach/460,p.y+.024,p.z-212*reach/460);
    cast.rotation.y = Math.atan2(-317,-212);
    part(concrete,6.2,1.1,3.2, 0,.55);
    for (const sign of [-1,1]) {
      part(salt,1.05,Math.hypot(top-1,2.3),1.68, sign*1.15,(top+1)/2,0,0,sign*Math.atan2(2.3,top-1));
      part(steel,.32,.6,depth, sign*3.46,.3);
      part(concrete,.13,.14,depth, sign*3.46,1.33);
      for (let z=1-span; z<span; z+=3) part(steel,.1,.78,.12,sign*3.46,.94,z);
      for (let k=0; k<6; k++) {
        const run = (span-1)*(.33+.13*k), rise = top*(.58+.077*k)-.45;
        part("#ded7c9",.115,Math.hypot(run,rise),.115, 0,.45+rise/2,sign*run/2,-sign*Math.atan2(run,rise));
        component('anchor',steel,0,.33,sign*run).scale.set(1.12,2.1,1.4);
      }
    }
    part(steel,.68,top*.47,1.34, 0,top*.775);
    component('bearing',trim,0,top+.23).scale.set(1.05,1.12,1.08);
    component('lantern','#ffb17a',0,top+.77);
  } else if (track === 4) {
    // Marine laboratory: lower aquamarine observation gallery and a shorter
    // instrument floor, with wraparound glazing shaded by projecting fins.
    const floors = index === 1 || (side < 0 && index === 2) ? 1 : 2;
    const offset = side*(index%2 ? -1 : 1);
    part(shadow,7,.06,depth-1, -.32,.03);
    part(steel,5.8,1.1,depth-3, -.65,.55);
    for (let i=0; i<floors; i++) {
      const y = 1.1+i*3.5, d = (depth-4)*(i ? .63 : 1), z = i*offset*depth*.13;
      part(shadow,6.6,3.35,d, -.45,y+1.6,z);
      part(i ? "#789da6" : "#416975",6.66,2.46,d+.08, -.45,y+1.57,z);
      part(i ? "#b3c9c7" : "#739fa7",6.7,.65,d+.12, -.45,y+2.35,z);
      const bays = Math.ceil(d/2.5);
      // Fins cast a short, offset band across the reflective glass.
      for (let k=0; k<bays; k++) part("#365463",.035,2.4,.32, 2.905,y+1.58,z+d*(k/bays-.5)+.17);
      for (let k=0; k<=bays; k++) part(steel,.2,2.94,.11, 2.92,y+1.52,z+d*(k/bays-.5));
      for (const sign of [-1,1]) {
        part(trim,1.5,3.3,.24, -2.78,y+1.6,z+sign*d/2);
        for (const x of [-.9,1.1]) part(steel,.12,3,.18, x,y+1.55,z+sign*d/2);
      }
      part(shadow,7.2,.26,d+.85, -.2,y+2.98,z);
      part(salt,7.5,.4,d+1, -.12,y+3.31,z);
    }
    const roof = 1.1+floors*3.5;
    for(const z of [-1.04,1.04]) component('vent',steel,-.9,roof+.425,z).scale.z=1.48;
    for(const z of [-span+1,span-1]) component('dockBox',trim,-2.14,.49,z);
    part(concrete,2.2,.18,4.2, -.9,roof+.83);
    part(steel,.16,3.8,.16, -.9,roof+2.7);
    part(salt,.42,.3,2.6, -.9,roof+4.4);
    for (const z of [1-span,span-1]) part("#d79759",.5,.9,.5, 3.24,.45,z);
  } else {
    // Stone plinth, cedar lodges and deep snow-capped gables. The pitched
    // planes meet over a triangular attic, leaving the balcony in shade.
    part("#78777a",7.3,1.3,depth, 0,.65);
    part("#e1e9ee",7.7,.24,depth, 0,1.4);
    const count = span > 12 ? 2 : 1;
    for (let i=0; i<count; i++) {
      const z = count === 1 ? 0 : (i-.5)*span, d = depth/count-3;
      const floors = 1+((index+i+(side>0 ? 1 : 0))%2), eave = 1.5+floors*3;
      part(shadow,6.9,.09,d+1, -.25,1.56,z);
      part(i ? "#845741" : "#654839",5.7,floors*3,d, -.56,1.5+floors*1.5,z);
      for (let f=0; f<floors; f++) {
        const y = 1.5+f*3;
        part(shadow,6,2.28,d+.05, -.5,y+1.46,z);
        for (let k=-1; k<=1; k++) {
          part((k+f+i)%3 ? "#668091" : "#ffcd87",.12,1.74,d*.28, 2.53,y+1.35,z+k*d*.32);
          part(trim,.19,2.15,.12, 2.6,y+1.42,z+k*d*.32);
        }
        for (const sign of [-1,1]) part("#d0a578",3,.98,.14, -.55,y+1.32,z+sign*d/2);
        part(steel,1.4,.25,d+.24, 3,y+.15,z);
        part(trim,.14,.4,d, 3.56,y+.68,z);
        part("#e4ebf3",.21,.11,d, 3.56,y+.94,z);
        for(const k of [-.32,0,.32]) component('sill','#b98155',2.62,y+.43,z+k*d).scale.z=d*.15;
        for (const k of [-.49,0,.49]) part(trim,.2,3,.2, 3.53,y+1.5,z+k*d);
      }
      const gable = new T.BoxGeometry(5.7,2.1,d);
      const vertices = gable.getAttribute("position");
      for (let k=0; k<vertices.count; k++) if (vertices.getY(k)>0) vertices.setZ(k,0);
      gable.computeVertexNormals();
      const attic = new T.Mesh(gable,new T.MeshLambertMaterial({color:trim}));
      attic.position.set(p.x-.56*c+z*s,p.y+eave+1.05,p.z+.56*s+z*c);
      attic.rotation.y = a;
      group.add(attic);
      for (const sign of [-1,1]) {
        const run = d/2+.92, pitch = sign*Math.atan2(2.55,run);
        const slope = Math.hypot(run,2.55);
        part(shadow,7.44,.29,slope+.08, 0,eave+.78,z+sign*run/2,pitch);
        part("#eef5ff",7.6,.28,slope+.18, 0,eave+1.07,z+sign*run/2,pitch);
      }
      part(steel,.78,3.65,.87, -1.7,eave+1.62,z+1.5);
      component('snowCap','#e4ecf1',-1.7,eave+3.46,z+1.5);
    }
  }
}

// Build one static mesh per district. Everything solid sits beyond the shoulders;
// measure against the entire circuit so a hairpin cannot run through a building.
export function districts(track: number) {
  const root = new T.Group();
  const { rim, light, sea } = coasts[track];
  const path = Array.from({length: length / 2}, (_, i) => point(i * 2, track));
  const dark = "#211933", white = "#fff0cc";
  const paint = ["#fb7068", "#ff982b", "#a887ff", "#f550a3", "#38bba7", "#8c85ea"][track];
  const haze = new T.Color(coasts[track].haze);
  const sites = [...sectors[track].sites, 878, 22];
  for (const [index, at] of sites.entries()) {
    const home = index >= 4;
    const group = new T.Group();
    for (const side of [-1, 1]) {
      if (track >= 3) {
        wharf(group,track,index,at,side,path);
        continue;
      }
      for (let j = -2; j <= 2; j++) {
        const s = at + j * 8;
        if (besideBore(s, side, track)) continue;
        const p = pose(s, side * 23, track);
        if (path.some(q => Math.hypot(p.x - q.x, p.z - q.z) < 21)) continue;
        // Local +X faces the road on both sides. Bake directly into world space.
        const a = p.a + (side < 0 ? Math.PI : 0);
        const cos = Math.cos(a), sin = Math.sin(a);
        function part(color: string, w: number, h: number, d: number, x: number, y: number, z = 0, tilt = 0) {
          const mesh = box(group, color, w, h, d, p.x + x*cos + z*sin, p.y + y, p.z - x*sin + z*cos);
          mesh.rotation.set(0, a, tilt, "YXZ");
        }
        const odd = Math.abs(j) % 2;
        const high = 1 + Math.cos(s * .32);
        part(sea, 8, p.y + 2, 8.3, 0, -p.y / 2 - 1);
        part(rim, .25, .28, 8, 4, .14);
        if (home) {
          // Raked spectator terraces, illuminated canopies and checkered flags.
          for (let row = 0; row < 3; row++) {
            part(dark, 2, 1 + row, 8, 2 - row * 2, .5 + row * .5);
            for (let k = 0; k < 5; k++) {
              const h = .65 + .45 * Math.sin(s + k * 13 + row);
              part([paint, light, rim, white][(k + row + odd) % 4], .58, h, .67, 2 - row * 2, row + 1 + h / 2, k * 1.5 - 3);
            }
          }
          part(dark, .4, 7, .4, -3, 3.5);
          part(odd ? paint : rim, 7, .32, 7.8, 0, 6.4, 0, -.14);
          if (!odd) {
            part(white, .12, 4, .12, -3, 8);
            for (let k = 0; k < 4; k++)
              part(k === 0 || k === 3 ? dark : white, 1, .65, .12, -2.5 + k % 2, 9.65 - Math.floor(k / 2) * .65);
          }
        } else if (track === 0) {
          // Waterfront stalls, striped awnings and lanterns strung along the pier.
          part("#64314e", 5, 4, 7, -1, 2);
          part(light, .2, 2, 5, 1.5, 2.2);
          part(dark, 2, .42, 6, 2, 1.2);
          for (let k = -2; k <= 2; k++) part(k % 2 ? white : paint, 7, .38, 1.4, 0, 4.3, k * 1.4, -.17);
          part(dark, .2, 7, .2, 3, 3.5);
          part(dark, .12, .12, 8.4, 3, 7);
          for (const z of [-2, 2]) part(odd ? paint : light, .86, 1.3, .86, 3, 6.4, z);
        } else if (track === 1) {
          // Blast furnaces and open channels of molten ore.
          const h = 7 + high * 5;
          part("#54263b", 5, h, 5, -1, h / 2);
          for (const y of [2, h - 2, h]) part(y === 2 ? dark : paint, 5.2, .65, 5.2, -1, y);
          part("#ff572b", .4, h - 3, 1.6, 1.55, (h - 3) / 2);
          part("#ffcc42", 2.4, .25, 8, 2.7, .35);
          part(dark, .45, .8, 8, 4, .4);
          for (const z of [-2, 2]) part(light, .3, 1.1, .6, 4, 1, z, .24);
        } else if (track === 2) {
          // Faceted crystal clusters with floating diamond caps.
          for (const k of [-1, 0, 1]) {
            const h = k ? 4 + high : 8 + high * 3;
            const gem = new T.Mesh(new T.ConeGeometry(1.8, h, 5), new T.MeshLambertMaterial({color:k ? rim : paint}));
            gem.position.set(p.x + k*2*sin, p.y + h*.5, p.z + k*2*cos);
            gem.rotation.set(0, a, k * .22, "YXZ");
            group.add(gem);
          }
          part(light, 1.6, 1.6, 1.6, 0, 10+high*3, 0, Math.PI/4);
        }
      }
    }
    if (group.children.length) {
      // Keep high contrast on the track, gates and drivers. Atmospheric
      // tint is baked once into the scenery, including the grandstands.
      for (const child of group.children) {
        const mesh = child as T.Mesh<T.BufferGeometry, T.MeshLambertMaterial>;
        mesh.material.color.multiplyScalar(.72).lerp(haze, track >= 3 ? .045 : .10);
      }
      bake(group,track>=3);
      if (track >= 3) {
        // Bake contact darkening into lower corners and recessed undersides.
        // The entire pier shares a datum, including on sloped road segments.
        const { position, normal, color } = (group.children[0] as T.Mesh).geometry.attributes;
        const datum = pose(at,0,track).y;
        for (let i=0; i<position.count; i++) {
          const height = position.getY(i)-datum;
          const occlusion = .68+.32*T.MathUtils.smoothstep(height,-.6,2.4);
          const light = occlusion*(1+.32*Math.min(0,normal.getY(i)));
          color.setXYZ(i,color.getX(i)*light,color.getY(i)*light,color.getZ(i)*light);
        }
      }
      root.add(group);
    }
  }
  return root;
}

// Paint chevrons in track coordinates so the guide follows bends and slopes.
export function sectorPaint(track: number, lap = 0) {
  const { start, end } = sectors[track];
  const { rim } = coasts[track];
  const positions: number[] = [], colors: number[] = [];
  function strip(s: number, d: number, x: number, w: number, shift: number, color: string) {
    const tint = new T.Color(color);
    for (const [u,v] of [[0,0],[1,0],[0,1],[0,1],[1,0],[1,1]]) {
      const p = pose(s + d*v, x + w*(u-.5) + shift*v, track);
      positions.push(p.x, p.y + .115, p.z);
      colors.push(tint.r,tint.g,tint.b);
    }
  }
  function pad(s: number, x: number, width: number) {
    for (const side of [-1,1]) {
      for (let i=0; i<3; i++)
        strip(s-8+i*3, 1.8, x + side*(width/2-.4), .8, -side*(width/2-.4), "#7dffdc");
      for (let i=0; i<6; i++) strip(s-12+i*2, 1.65, x+side*width/2, .22, 0, rim);
    }
    strip(s, .55, x, width, 0, "#fff6b0");
  }
  switch (track) {
    case 0:
      pad(start,-5,6);
      for (let i=0; i<10; i++) strip(start+2+i*3, 1.8, -5+i, .55, .6, rim);
      pad(end,5,6);
      break;
    case 1: pad(start,-6,5); pad(start,6,5); break;
    case 2:
      for (const x of [-6,0,6]) pad(start,x,5);
      break;
    case 3:
      for (const x of [-6,0,6]) strip(relayMark-5, 1, x, 4, 0, "#ff91cf");
      pad(end,0,6);
      break;
    case 4:
      for (let s=start; s<end; s+=2)
        for (const side of [-1,1]) strip(s,2,side*3,.32,0,rim);
      pad(start,0,6); pad(end,0,6);
      break;
    case 5: pad(start,polarLane(lap),6); break;
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  return new T.Mesh(geometry,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
}
