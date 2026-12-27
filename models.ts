import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { colors } from "./game.ts";
import { helmets, paints, parts, visors } from "./designs.ts";
import { sportsCar } from "./sports-car.ts";
import workshop from "./assets/workshop.json";
import { mount, physicalBatch, surfaceBytes, type Finish } from './finishes.ts';

// Combine Blender's material batches in one indexed mesh, tinting the
// livery in linear space. Positions in the export are integer millimetres.
export function model(
  name: keyof typeof workshop,
  paint = colors[0],
  driver = 0,
  design?: number,
) {
  const [body, spoiler, pattern, helmet, visor, gear] = parts(design ?? 0);
  const custom = name === "kart" && design !== undefined;
  const wingStyle = custom ? [0, 1, 3][spoiler] : driver % 4;
  const shell = new T.Color(helmets[helmet]);
  const lens = new T.Color(visors[visor]);
  if (custom) paint = paints[body];
  const positions: number[] = [],
    faces: number[] = [],
    tints: number[] = [];
  for (const [material, [points, indices]] of Object.entries(workshop[name])) {
    const color = new T.Color(material === "paint" ? paint : `#${material}`);
    // Retain the shared vertices so the helmet, tyres and bevels catch
    // continuous highlights. Material seams remain separate.
    const start = positions.length / 3;
    for (const index of indices) faces.push(start + index);
    for (let i = 0; i < points.length; i += 3) {
      const x = points[i] / 1000,
        y = points[i + 1] / 1000,
        z = points[i + 2] / 1000;
      // Vary the whole wing assembly, including its end caps and stripe.
      const wing =
        name === "kart" && z < -0.8 && y > 0.93 && Math.abs(x) <= 1.18;
      const tip = wing ? Math.abs(x) * [0, 0.18, -0.11, 0.36][wingStyle] : 0;
      positions.push(
        x,
        y + tip,
        z + (wing && wingStyle % 2 ? Math.abs(x) * 0.18 : 0),
      );
      const tint = custom && y > 1 && Math.abs(z) < 0.7
        ? material === "paint" ? shell : material === "16254a" || material === "ffb439" ? lens : color
        : color;
      // Bake occlusion along the undertray into the existing colour stream.
      const light = name === "kart" ? 0.62 + 0.38 * Math.min(1, y / 0.9) : 1;
      tints.push(tint.r * light, tint.g * light, tint.b * light);
    }
  }
  if (name === "kart") {
    const detailStart = positions.length / 3;
    // Conform the racing stripes to the helmet and side pods, in the same
    // mesh as the paint so that a full grid costs no extra draw calls.
    const accent = new T.Color(custom ? ["#241538", "#fff6bb", "#251836"][pattern] : driver % 2 ? "#201634" : "#fff0bf");
    const stripes = 1 + (custom ? pattern : driver % 4);
    if (custom && gear) {
      // Low-poly ears or a swept crest, merged into the existing kart draw.
      const crests = gear === 1 ? [-0.36, 0.36] : [0];
      for (const x of crests) {
        const w = gear === 1 ? 0.19 : 0.09, d = gear === 1 ? 0.13 : 0.46;
        const base = [[x-w,1.88,-d],[x-w,1.88,d],[x+w,1.88,d],[x+w,1.88,-d]];
        for (let i=0; i<4; i++) {
          positions.push(...base[i], ...base[(i+1)%4], x*1.35, 2.53, gear === 1 ? 0 : -0.33);
          const tint = i % 2 ? lens : shell;
          for (let j=0; j<3; j++) tints.push(tint.r,tint.g,tint.b);
        }
      }
    }
    for (let j = 0; j < stripes; j++) {
      const offset = (j - (stripes - 1) / 2) * 0.16;
      for (let k = 0; k < 12; k++) {
        for (const [side, step] of [
          [-1, 0],
          [1, 0],
          [1, 1],
          [-1, 0],
          [1, 1],
          [-1, 1],
        ]) {
          const x = offset - side * 0.046,
            a = (k + step) * 0.16 - 0.17;
          const r = Math.sqrt(0.583 ** 2 - x * x);
          positions.push(x, 1.59 + r * Math.sin(a), -r * Math.cos(a));
          tints.push(accent.r, accent.g, accent.b);
        }
      }
      for (const sign of [-1, 1]) {
        for (const [u, v] of [
          [-1, 0],
          [1, 0],
          [1, 1],
          [-1, 0],
          [1, 1],
          [-1, 1],
        ]) {
          positions.push(
            sign * 1.04,
            0.59 + v * 0.27,
            offset - sign * u * 0.046 + v * 0.13,
          );
          tints.push(accent.r, accent.g, accent.b);
        }
      }
    }
    // Stripes and accessories above are already arranged in triangle order.
    for (let i = detailStart; i < positions.length / 3; i++) faces.push(i);
  }
  const geometry = new T.BufferGeometry();
  geometry.setIndex(faces);
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(tints, 3));
  geometry.computeVertexNormals();
  return new T.Mesh(
    geometry,
    name === "kart"
      ? new T.MeshPhongMaterial({
          vertexColors: true,
          specular: 0x60677e,
          shininess: 38,
        })
      : new T.MeshLambertMaterial({ vertexColors: true }),
  );
}
export const block = new T.BoxGeometry();
// Bake the little painted parts into one draw call per driver.
export function bake(group: T.Group, physical = false) {
  const parts = group.children.map((child) => {
    const mesh = child as T.Mesh<T.BufferGeometry, T.MeshLambertMaterial>;
    mesh.updateMatrix();
    const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrix);
    // Components and Three primitives have different UV layouts. These
    // batches only consume vertex data, so discard unused UVs before merging.
    geometry.deleteAttribute('uv');
    const {position, normal} = geometry.attributes;
    const count = position.count,
      colors = new Float32Array(count * 3);
    const finish: Finish = mesh.userData.finish ?? 'enamel';
    const packed = physical ? new Uint8Array(count*2) : undefined;
    const seed = mesh.position.x*1.17 + mesh.position.z*4.11 + mesh.position.y*.86;
    const variation = .982+.018*Math.sin(seed);
    const color = mesh.material.color;
    for (let i = 0; i < count; i++) {
      const y = position.getY(i), up = normal.getY(i);
      const grain = Math.sin(position.getX(i)*8.71+position.getZ(i)*3.47+y*9.13+seed);
      const exposed = finish === 'alloy' || finish === 'steel' || finish === 'cedar';
      const wear = exposed && up > .12 && up < .96 ? .42+.21*grain : 0;
      const dirt = finish === 'glass' || finish === 'lens' ? 0 :
        Math.max(0,-up)*.38 + .47*(1-T.MathUtils.smoothstep(y,-.15,.85));
      const value = variation*(1+.013*grain-.24*dirt+.075*wear);
      colors[3*i] = color.r*value;
      colors[3*i+1] = color.g*value*(1-.025*dirt);
      colors[3*i+2] = color.b*value*(1-.07*dirt);
      if (packed) packed.set(surfaceBytes(finish,grain,dirt,wear),2*i);
    }
    if (packed) geometry.setAttribute('finish',new T.BufferAttribute(packed,2,true));
    geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
    mesh.material.dispose();
    if (mesh.geometry !== block) mesh.geometry.dispose();
    return geometry;
  });
  group.clear();
  group.add(
    new T.Mesh(
      mergeGeometries(parts),
      physical ? physicalBatch() : new T.MeshLambertMaterial({ vertexColors: true }),
    ),
  );
  parts.forEach((p) => p.dispose());
}
export function box(
  parent: T.Object3D,
  color: string,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  finish: Finish = 'enamel',
) {
  const mesh = new T.Mesh(block, new T.MeshLambertMaterial({ color }));
  mesh.userData.finish = finish;
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
// Twin tapered plumes, including their hot centers, share one additive draw.
function boostJets() {
  const positions:number[]=[], colors:number[]=[], indices:number[]=[];
  for(const x of [-.51,.51]) for(const core of [false,true]) {
    const first=positions.length/3;
    for(const [j,[z,r,alpha]] of [[0,.105,.95],[.22,.15,.78],[.65,.094,.36],[1.23,.009,0]].entries()) {
      for(let i=0;i<8;i++) {
        const a=i*Math.PI/4, width=r*(core?.61:1);
        positions.push(x+Math.cos(a)*width,Math.sin(a)*width*.84,-z*(core?.64:1));
        colors.push(1,core?.83:.19,core?.47:.015,alpha*(core?.98:.64));
        if(j) {
          const n=first+(j-1)*8+i, next=first+(j-1)*8+(i+1)%8;
          indices.push(n,next,n+8,next,next+8,n+8);
        }
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,4));
  geometry.setIndex(indices);
  return new T.Mesh(geometry,new T.MeshBasicMaterial({vertexColors:true,transparent:true,
    side:T.DoubleSide,forceSinglePass:true,blending:T.AdditiveBlending,depthWrite:false}));
}

export function vehicle(i: number, tank: boolean, design?: number) {
  const car = new T.Group();
  car.add(tank ? model("tank", colors[i], i, design) : sportsCar(i === 0 ? "#717984" : colors[i], design));
  if (!tank) {
    const exhaust = boostJets();
    exhaust.position.set(0, 0.33, -2.102);
    car.add(exhaust);
    exhaust.name = "jet";
    exhaust.visible = false;
    const light = new T.Mesh(
      mergeGeometries([-1,1].map(side=>new T.BoxGeometry(.78,.069,.032)
        .rotateZ(.095*side).translate(side*.495,.785,-2.015))),
      new T.MeshBasicMaterial({ color: "#ff3925" }),
    );
    car.add(light);
    light.name = "brake";
    light.visible = false;
    const shield = new T.Mesh(
      new T.IcosahedronGeometry(1.95, 1),
      new T.MeshBasicMaterial({
        color: "#78eeff",
        wireframe: true,
        transparent: true,
        opacity: 0.54,
        depthWrite: false,
      }),
    );
    shield.position.y = 0.7;
    shield.scale.set(0.83, 0.73, 1.12);
    shield.visible = false;
    car.add(shield);
    // Three-star antenna. Bake both faces and the mast into one extra
    // draw only when the driver has earned it.
    const topper = new T.Group();
    box(topper, "#28213a", 0.045, 1.16, 0.045, 0, 0.58, 0);
    // Two shallow triangle fans keep the badge indexed like the mast.
    const star = new T.BufferGeometry();
    const points = [0, 0, 0.1, 0, 0, -0.1],
      faces: number[] = [];
    for (let n = 0; n < 10; n++) {
      const a = (n * Math.PI) / 5,
        r = n % 2 ? 0.16 : 0.34;
      points.push(r * Math.sin(a), r * Math.cos(a), 0);
      const next = 2 + ((n + 1) % 10);
      faces.push(0, next, n + 2, 1, n + 2, next);
    }
    star.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    star.setAttribute(
      "uv",
      new T.Float32BufferAttribute(new Float32Array(24), 2),
    );
    star.setIndex(faces);
    star.computeVertexNormals();
    const badge = new T.Mesh(
      star,
      new T.MeshLambertMaterial({ color: "#ffd346" }),
    );
    badge.position.y = 1.2;
    topper.add(badge);
    bake(topper);
    topper.name = "star";
    topper.position.set(0.82, 0.95, -1.35);
    topper.visible = false;
    car.add(topper);
  }
  return car;
}

export function trackFeature(kind: "portal" | "cannon" | "exit") {
  const prop = new T.Group();
  const portal = kind !== "cannon";
  const glow = portal ? "#80fff1" : "#ffd56d";
  const edge = portal ? "#207aaa" : "#d75c30";
  box(prop, "#211c3a", 4.65, 0.26, 6, 0, 0.08, 0);
  for (const x of [-2, 2]) {
    for (const z of [-2.32,2.32]) mount(prop,'gateFoot','#3d515e',x,.26,z);
    box(prop, edge, 0.42, 0.45, 5.6, x, 0.23, 0);
    box(prop, glow, 0.23, 0.13, 5.6, x, 0.51, 0);
  }
  if (kind !== "exit")
    for (const z of [-8, -5.8, -3.6])
      for (const side of [-1, 1])
        box(prop, glow, 1.48, 0.1, 0.27, side * 0.57, 0.08, z).rotation.y =
          side * 0.61;
  if (portal) {
    const radius = kind === "exit" ? 1.94 : 2.15;
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12;
      const x = Math.sin(a) * radius,
        y = 2.18 + Math.cos(a) * radius;
      box(prop, "#46545d", .59, 0.25, 0.42, x, y, 0,'steel').rotation.z = -a;
      if (i%6===0) mount(prop,'clamp','#779297',x,y,0).rotation.z=-a;
      box(
        prop,
        i % 3 === 0 ? "#fff5cf" : glow,
        .49,
        0.09,
        0.45,
        x,
        y,
        0,
      ).rotation.z = -a;
    }
  } else {
    for (const x of [-1.95, 1.95]) {
      for (const z of [-.8,1.35]) mount(prop,'valve','#9d7960',x,1.39,z).scale.setScalar(.78);
      box(prop, "#5d3543", 0.61, 2.35, 3.1, x, 1.1, 0.25).rotation.x = -0.15;
      box(prop, glow, 0.43, 0.19, 3.4, x, 2.3, 0.4).rotation.x = -0.15;
    }
    for (const z of [-2, -0.65, 0.7, 2.05])
      for (const dir of [-1, 1])
        box(prop, glow, 1.35, 0.06, 0.25, dir * 0.52, 0.24, z).rotation.y =
          dir * 0.67;
  }
  bake(prop,true);
  return prop;
}

export function landmark(track: number) {
  const prop = new T.Group();
  if (track === 0) {
    prop.add(model("beacon"));
    return prop;
  } else if (track === 1) {
    // Dock cranes, cargo and warning lamps.
    box(prop, "#46324e", 24, 2, 15, 0, -0.7, 0);
    for (const x of [-6, 6]) {
      for (const z of [-4, 4]) box(prop, "#eb7552", 1, 15, 1, x, 7.5, z);
      box(prop, "#ffa857", 1.4, 1.5, 22, x, 15, 4);
      for (const sign of [-1, 1]) {
        box(prop, "#ffb248", 0.51, 15, 0.55, x, 7.5, 0).rotation.x =
          sign * 0.49;
        box(prop, "#ffe49a", 0.25, 5, 0.25, x, 16.9, sign * 2).rotation.x =
          sign * 1.04;
      }
      mount(prop,'craneCab','#455665',x,13.4,4);
      box(prop, "#73bbce", 2.49, 0.85, 3.19, x, 13.6, 4,'glass');
      for (const z of [-3,1,7,10]) box(prop,'#745535',1.45,.24,.31,x,15.77,z,'steel');
      box(prop, "#342336", 0.2, 7, 0.2, x, 11.6, 13);
      box(prop, "#ffe393", 1.8, 0.55, 1.2, x, 8, 13);
    }
    for (let i = 0; i < 6; i++)
      box(
        prop,
        i % 2 ? "#d55c59" : "#5c8ca4",
        3.6,
        2.4,
        6,
        ((i % 3) - 1) * 4,
        1.2 + Math.floor(i / 3) * 2.4,
        0,
      );
  } else {
    // Six-cut glass spires, each modeled from a different tilt and scale.
    box(prop, "#352c60", 15, 2, 15, 0, -0.6, 0);
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4,
        h = i === 0 ? 20 : 6 + ((i * 3) % 12);
      const crystal = new T.Mesh(
        new T.CylinderGeometry(0.35, 2.6, h, 6),
        new T.MeshLambertMaterial({ color: i % 2 ? "#b58cff" : "#72e0df" }),
      );
      crystal.position.set(
        Math.sin(a) * i * 0.88,
        h * 0.45,
        Math.cos(a) * i * 0.88,
      );
      crystal.rotation.set(Math.sin(a) * 0.17, a, Math.cos(a) * 0.23);
      prop.add(crystal);
      mount(prop,'bearing','#575674',crystal.position.x,.48,crystal.position.z).scale.set(2.4,1.2,2);
      const halo = new T.Mesh(
        new T.TorusGeometry(2.6, 0.085, 5, 16),
        new T.MeshLambertMaterial({ color: "#fff4b1" }),
      );
      halo.position.copy(crystal.position);
      halo.rotation.set(1.25, a, 0.3);
      prop.add(halo);
    }
  }
  bake(prop);
  return prop;
}
