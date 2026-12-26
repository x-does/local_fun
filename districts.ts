import * as T from "three";
import { besideBore, coasts } from "./coast.ts";
import { length, point, pose, relayMark } from "./game.ts";
import { bake, box } from "./models.ts";
import { polarLane, sectors } from "./sectors.ts";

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
        // Taper the towers against the sky without adding another draw.
        function spire(color: string, radius: number, h: number, z: number, tilt: number) {
          const geometry = new T.CylinderGeometry(radius * .55, radius, h, 10);
          const mesh = new T.Mesh(geometry, new T.MeshLambertMaterial({color}));
          mesh.position.set(p.x + z*sin, p.y + h/2, p.z + z*cos);
          mesh.rotation.set(0, a, tilt, "YXZ");
          group.add(mesh);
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
        } else if (track === 3) {
          // Paired pylons and suspended cables above the high deck.
          const h = odd ? 10 : 19;
          spire(dark, 1.2, h, 0, 0);
          part(rim, .22, h, .4, .94, h/2, 0, .54/h);
          part(light, 1.5, .5, 1.5, 0, h);
          for (const sign of [-1, 1]) {
            const wire = box(group, paint, .22, Math.hypot(h, 4), .22, p.x + sign*2*sin, p.y+h/2, p.z + sign*2*cos);
            wire.rotation.set(-sign*Math.atan2(4,h), a, 0, "YXZ");
          }
          part(odd ? light : rim, .4, .65, 8.1, 3.6, 1);
        } else if (track === 4) {
          // Concrete sluices with alternating open spillways and hazard bands.
          part("#245068", 4, 10, 7.9, -1, 5);
          part(dark, 5, 1, 8, -.5, 10);
          part(odd ? "#ff9964" : light, .3, .6, 8, 2, 10);
          for (const z of [-3,3]) part("#38768b", 3, 11, 1, 1.2, 5.5, z);
          for (let k = -2; k <= 2; k++) {
            const h = (odd ? 4 : 8) + .5*Math.sin(k*2);
            part(k % 2 ? rim : "#56bdde", .6, h, .97, 1.65, h/2, k, .13);
          }
          part("#cdfbff", 2, .55, 5, 2.7, .5);
        } else {
          // Polar ice shelves framed by a segmented aurora curtain.
          part("#93b7ff", 7, 2, 7.9, 0, .6);
          part("#f1ffff", 7.2, .4, 8, 0, 1.7);
          for (const k of [-1, 0, 1]) {
            const h = 5 + high*4 + 2*k;
            spire(k ? "#6389d9" : white, .93, h, k*2.2, k*.2);
            part(k ? "#5bede7" : rim, .35, 3 + high, 2.55, -2, 16 + 3*Math.sin((s+k*2)*.1), k*2.6, .25);
          }
        }
      }
    }
    if (group.children.length) {
      // Keep high contrast on the track, gates and drivers. Atmospheric
      // tint is baked once into the scenery, including the grandstands.
      for (const child of group.children) {
        const mesh = child as T.Mesh<T.BufferGeometry, T.MeshLambertMaterial>;
        mesh.material.color.multiplyScalar(.72).lerp(haze, .10);
      }
      bake(group);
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
