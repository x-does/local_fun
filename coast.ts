import * as T from "three";
import { bend, boreLength, circuits, length, point, pose, secrets, tunnelLength } from "./game.ts";
import { bake, box } from "./models.ts";

export const coasts = [
  {
    sky: ["#18123d", "#71419e", "#ff7968", "#ffcb71"],
    light: "#ffe5a0",
    rim: "#74ebff",
    sea: "#312a5b",
    haze: "#cbbbab",
  },
  {
    sky: ["#310e36", "#aa315a", "#ff8746", "#ffce71"],
    light: "#fff7cc",
    rim: "#ff8650",
    sea: "#48243f",
    haze: "#d8a185",
  },
  {
    sky: ["#091435", "#3943a2", "#a471df", "#ffb1ad"],
    light: "#7affef",
    rim: "#8eaaff",
    sea: "#192e60",
    haze: "#a5bacd",
  },
  { sky: ["#181335", "#902d83", "#ff6799", "#ffe092"], light: "#fff09f", rim: "#ff82c9", sea: "#372149", haze: "#b95590" },
  { sky: ["#061e39", "#18567d", "#41c2bd", "#ffdfaa"], light: "#dcffbf", rim: "#54ffe1", sea: "#133954", haze: "#428994" },
  { sky: ["#140933", "#3943ad", "#37ceae", "#fcd4fc"], light: "#ffaefa", rim: "#baff88", sea: "#28215d", haze: "#5773ae" },
];

// Continuous walls follow both shoulders, including the inside of hairpins.
export function tunnel(track: number) {
  const start = circuits[track].tunnel, end = start + tunnelLength;
  const positions: number[] = [], colors: number[] = [];
  function strip(s: number, d: number, x: number, y: number, u: number, v: number, hex: string) {
    const color = new T.Color(hex);
    for (const [at, side, h] of [[s,x,y],[s,u,v],[s+d,x,y],[s+d,x,y],[s,u,v],[s+d,u,v]]) {
      const p = pose(at, side, track);
      positions.push(p.x, p.y + h, p.z);
      colors.push(color.r, color.g, color.b);
    }
  }
  for (let s = start; s < end; s += 3) {
    const rib = (s - start) % 9 === 0;
    const light = coasts[track].rim;
    strip(s, 3, -13, 9, 13, 9, rib ? "#443358" : "#18152d");
    if (rib) strip(s, 0.45, -13, 8.95, 13, 8.95, light);
    for (const side of [-1, 1]) {
      strip(s, 3, side*15, -1, side*15, 7, rib ? coasts[track].sea : "#18172e");
      if (rib) strip(s,.32,side*14.88,1,side*14.88,7,light);
      strip(s, 3, side*15, 7, side*13, 9, "#373058");
      strip(s, 3, side*14.9, 1, side*14.9, 1.28, light);
      if (track === 4) strip(s, 3, side*6, .11, side*6.35, .11, "#ff4767");
      if (track === 0 && s >= end - 12) strip(s, 1.5, side*3, .11, 0, .11, light);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  return new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors:true, side:T.DoubleSide }));
}

// Small, readable silhouettes in the water between the road and skyline.
// Bake one model, then instance it at safe anchorages around the course.
export function flotilla(track: number) {
  const group = new T.Group();
  const base = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: string,
  ) => box(group, color, w, h, d, x, y, z);
  if (track % 3 === 0) {
    base(3, 1.3, 11, 0, 0, 0, "#211c3b");
    base(3.1, 0.21, 11.1, 0, 0.56, 0, "#f7905a");
    base(0.18, 13, 0.18, 0, 6.6, 0, "#281d44");
    for (const sign of [-1, 1]) {
      const sail = new T.ConeGeometry(1, 1, 3);
      sail.scale(0.31, sign === 1 ? 11 : 8, 3);
      const mesh = new T.Mesh(
        sail,
        new T.MeshLambertMaterial({
          color: sign === 1 ? "#ffe1a0" : "#ef6272",
        }),
      );
      mesh.position.set(0, sign === 1 ? 7 : 5.5, sign * 2.9);
      mesh.rotation.x = -sign * 0.24;
      group.add(mesh);
    }
    base(0.35, 0.38, 0.35, 0, 13.2, 0, "#ffffc7");
  } else if (track % 3 === 1) {
    base(10, 2.1, 16, 0, 0, 0, "#362042");
    for (let i = 0; i < 3; i++) {
      const h = 12 + i * 4;
      base(2, h, 2, 1.6, h / 2, i * 4 - 4, "#4d2844");
      for (let j = 0; j < 3; j++)
        base(2.1, 0.71, 2.1, 1.6, h - 0.6 - j * 1.6, i * 4 - 4, "#ff9453");
      base(1.7, 0.45, 1.7, 1.6, h, i * 4 - 4, "#fff493");
    }
    for (let i = 0; i < 3; i++) {
      base(4, 2, 13, -2, 2 + i * 2, 0, "#6f3449");
      base(4.1, 0.55, 13.1, -2, 2.3 + i * 2, 0, "#ffe494");
    }
  } else {
    for (let i = 0; i < 5; i++) {
      const shard = new T.Mesh(
        new T.OctahedronGeometry(1),
        new T.MeshLambertMaterial({ color: i % 2 ? "#8a6ded" : "#65ffed" }),
      );
      // bake() combines indexed geometries.
      const count = shard.geometry.getAttribute("position").count;
      shard.geometry.setIndex(Array.from({ length: count }, (_, j) => j));
      shard.position.set(i * 2 - 4, i === 2 ? 10 : 4, Math.sin(i * 2) * 3);
      shard.scale.set(2.6, i === 2 ? 14 : 7, 2.5);
      shard.rotation.z = (2 - i) * 0.23;
      group.add(shard);
    }
  }
  bake(group);
  const mesh = group.children[0] as T.Mesh;
  const batch = new T.InstancedMesh(mesh.geometry, mesh.material, 16);
  const path = Array.from({ length: length / 2 }, (_, i) =>
    point(i * 2, track),
  );
  const dummy = new T.Object3D();
  let count = 0;
  for (let i = 0; i < 16; i++) {
    const p = pose(i * 56 + 32, i % 2 ? -47 : 58, track);
    if (path.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 32)) continue;
    dummy.position.set(p.x, -1.47, p.z);
    dummy.rotation.y = p.a + Math.sin(i) * 0.67;
    dummy.scale.setScalar(1 + 0.22 * Math.sin(2 * i));
    dummy.updateMatrix();
    batch.setMatrixAt(count++, dummy.matrix);
  }
  batch.count = count;
  return batch;
}

// Short runs on the outside of bends keep the views across the water open.
export function besideBore(s: number, x: number, track: number) {
  const gate = secrets[track];
  return x*gate.side > 0 && s >= gate.s-6 && s <= gate.s+boreLength+10;
}
export function roadside(track: number) {
  const kit = new T.Group();
  if (track === 3) {
    for (let i=0;i<5;i++) {
      const h=1+Math.sin(i*.65)*3;
      box(kit,"#361c49",.8,h+1,.7,0,h/2-.5,i-2);
      box(kit,i%2?"#ff86c0":"#fff8b6",.85,.44,.74,0,h,i-2);
    }
  } else if (track === 4) {
    for (const z of [-2,2]) {
      box(kit,"#163149",.65,4,.65,0,.7,z);
      box(kit,"#ff9b50",.7,.6,.7,0,2.4,z);
    }
    for(const y of [.5,1.4]) box(kit,"#54ffe1",.4,.22,4,0,y,0);
  } else if (track === 5) {
    box(kit,"#272448",.55,3,.55,0,.35,0);
    for(let i=0;i<3;i++) {
      const tree=new T.Mesh(new T.ConeGeometry(2.1-i*.4,3.8,6),new T.MeshLambertMaterial({color:i===2?"#eeffff":"#447894"}));
      tree.position.y=2+i*1.35;
      kit.add(tree);
    }
  } else if (track === 0) {
    for (const z of [-3, 0, 3]) {
      box(kit, "#28203c", 0.36, 3.2, 0.36, 0, 0, z);
      box(kit, "#ffe396", 0.44, 0.22, 0.44, 0, 1.56, z);
    }
    for (const y of [0.5, 1.25]) box(kit, "#69d3da", 0.16, 0.13, 6, 0, y, 0);
  } else if (track === 1) {
    box(kit, "#412338", 1.7, 2.4, 4, 0, -0.35, 0);
    box(kit, "#fc7745", 1.76, 0.28, 4.1, 0, 0.7, 0);
    for (const z of [-1.25, 1.25]) {
      box(kit, "#f38943", 0.45, 3, 0.45, 0, 1.9, z);
      box(kit, "#ffe8a0", 0.51, 0.35, 0.51, 0, 3.42, z);
      box(kit, "#c74834", 0.42, 3.5, 0.32, 0, 1.94, 0).rotation.x = z * 0.5;
    }
    box(kit, "#35213e", 0.77, 0.5, 3.5, 0, 3, 0);
  } else {
    for (let i = -1; i <= 1; i++) {
      const crystal = new T.Mesh(
        new T.ConeGeometry(0.91, i === 0 ? 5.8 : 4, 5),
        new T.MeshLambertMaterial({ color: i === 0 ? "#78ffee" : "#ab84ff" }),
      );
      crystal.position.set(0, i === 0 ? 1.35 : 0.5, i * 1.15);
      crystal.rotation.x = i * 0.34;
      kit.add(crystal);
    }
  }
  bake(kit);
  const part = kit.children[0] as T.Mesh;
  const batch = new T.InstancedMesh(
    part.geometry,
    part.material,
    Math.ceil(length / 8),
  );
  const dummy = new T.Object3D();
  const path = Array.from({ length: length / 2 }, (_, i) =>
    point(i * 2, track),
  );
  let count = 0;
  for (let s = 4; s < length; s += 8) {
    const turn = bend(s, track);
    if (Math.abs(turn) < 0.045 || (track !== 0 && s % 24 !== 4)) continue;
    const p = pose(s, Math.sign(turn) * 19, track);
    if (besideBore(s, Math.sign(turn), track)) continue;
    if (path.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 18.5)) continue;
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.y = p.a;
    dummy.updateMatrix();
    batch.setMatrixAt(count++, dummy.matrix);
  }
  batch.count = count;
  return batch;
}

// Surface detail is baked once, then mipmapped. UVs follow distance around
// the circuit rather than world axes, so tyre marks follow the bends.
export function asphalt(track: number) {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 512;
  const ctx = tile.getContext("2d")!;
  const base = ctx.createLinearGradient(0, 0, 512, 0);
  for (const [at, shade] of [
    [0, "#969299"],
    [0.09, "#b2b5c5"],
    [0.29, "#e3e3ed"],
    [0.5, "#fffaf5"],
    [0.71, "#e3e3ed"],
    [0.91, "#b2b5c5"],
    [1, "#969299"],
  ] as const)
    base.addColorStop(at, shade);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);
  let seed = 121 + track;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 24000; i++) {
    ctx.fillStyle = i % 4 ? "#11122816" : "#ffffff32";
    ctx.fillRect(
      random() * 512,
      random() * 512,
      1 + random(),
      1 + random() * 3,
    );
  }
  for (const x of [80, 196, 316, 432]) {
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = "#1c112805";
      ctx.fillRect(x + random() * 32 - 16, 0, random() * 6, 512);
    }
  }
  // Patch seams and mottled wear on the waterfront; keep the fantasy
  // circuits' illuminated edge paint on their own tiles.
  if (track === 0) {
    for (let i=0; i<90; i++) {
      const x=random()*512, y=48+random()*416;
      const stain=ctx.createRadialGradient(x,y,0,x,y,12+random()*35);
      stain.addColorStop(0, i%3 ? '#3d312f13' : '#fff3ce15');
      stain.addColorStop(1, '#766d6200');
      ctx.fillStyle=stain;
      ctx.fillRect(x-48,y-48,96,96);
    }
    ctx.strokeStyle='#35292042';
    ctx.lineWidth=1.3;
    for (let i=0;i<5;i++) {
      let x=random()*460, y=70+random()*370;
      ctx.beginPath(); ctx.moveTo(x,y);
      for (let k=0;k<12;k++) ctx.lineTo(x+=random()*9,y+=random()*8-4);
      ctx.stroke();
    }
  } else for (const x of [0, 512]) {
    const spill = ctx.createLinearGradient(x, 0, x ? 450 : 62, 0);
    spill.addColorStop(0, coasts[track].light + "85");
    spill.addColorStop(1, coasts[track].light + "00");
    ctx.fillStyle = spill;
    ctx.fillRect(0, 0, 512, 512);
    const glow = ctx.createRadialGradient(x, 256, 0, x, 256, 104);
    glow.addColorStop(0, coasts[track].rim);
    glow.addColorStop(1, coasts[track].rim + "00");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 512, 512);
  }
  const texture = new T.CanvasTexture(tile);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

// Overlapping ridges, with a gap for the sun's reflection on the water.
export function headlands(track: number) {
  const positions: number[] = [],
    colors: number[] = [];
  const palette = [
    ["#424944", "#63685d", "#958773"],
    ["#44203b", "#79314a", "#c85246"],
    ["#282a70", "#494da9", "#62d3e2"],
    ["#44244c", "#913970", "#ee7eac"],
    ["#124557", "#236878", "#93d1ac"],
    ["#252c65", "#778fc8", "#edfff8"],
  ][track].map((hex) => new T.Color(hex));
  for (let i = 0; i < 48; i++) {
    const a = i * 2.4,
      r = 256 + (i % 5) * 12;
    if (Math.cos(a - 0.98) > 0.93) continue;
    const x = r * Math.sin(a),
      z = r * Math.cos(a);
    const h = [11, 43, 35, 29, 42, 57][track] * (.45 + ((i * 13) % 19) / 26);
    const width = [39, 48, 34, 30, 43, 45][track] + (i % 9);
    function vertex(j: number, level: number) {
      const angle = a + j * Math.PI / 8, t = level / 5;
      const ridge = .13 * Math.sin(3 * angle + i) + .09 * Math.cos(7 * angle);
      const radius = width * Math.pow(1-t, track === 1 ? .35 : .66) * (1+ridge);
      positions.push(x + radius*Math.cos(angle) + t*12*Math.sin(i),
        -3 + h*t*(1 + ridge*(1-t)*2), z + radius*Math.sin(angle));
      const sun = Math.max(0, Math.cos(angle - .59) + ridge);
      const c = palette[0].clone().lerp(palette[1], t)
        .lerp(palette[2], t*(t + sun*(1-t)));
      colors.push(c.r,c.g,c.b);
    }
    for (let j=0;j<16;j++) for(let k=0;k<5;k++) {
      vertex(j,k); vertex(j+1,k); vertex(j,k+1);
      if(k<4) { vertex(j+1,k); vertex(j+1,k+1); vertex(j,k+1); }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  return new T.Mesh(
    geo,
    new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true }),
  );
}

// One batch of illuminated chevrons, facing approaching traffic on the
// outside of turns. Positive bend turns left in chase-camera coordinates.
export function turnBoards(track: number) {
  const vertices: number[] = [],
    colors: number[] = [];
  const path = Array.from({ length: length / 2 }, (_, i) =>
    point(i * 2, track),
  );
  for (let s = 0; s < length; s += 12) {
    const curve = bend(s, track);
    if (Math.abs(curve) < 0.075) continue;
    const side = Math.sign(curve),
      p = pose(s, side * 16.6, track);
    if (besideBore(s, side, track)) continue;
    if (path.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 15.8)) continue;
    const a = p.a - side * 0.86;
    const entry = Math.abs(bend(s - 12, track)) < 0.075;
    const size = track === 0 ? (entry ? .93 : .67) : entry ? 1.55 : 1.13;
    function panel(
      left: number,
      right: number,
      bottom: number,
      top: number,
      shift: number,
      depth: number,
      hex: string,
    ) {
      const c = new T.Color(hex);
      for (const [x, y] of [
        [left, bottom],
        [right, bottom],
        [right + shift, top],
        [left, bottom],
        [right + shift, top],
        [left + shift, top],
      ]) {
        vertices.push(
          p.x - size * x * Math.cos(a) - depth * Math.sin(a),
          p.y + y * size,
          p.z + size * x * Math.sin(a) - depth * Math.cos(a),
        );
        colors.push(c.r, c.g, c.b);
      }
    }
    panel(-0.13, 0.13, -1.7, 1, 0, 0, "#211836");
    panel(-2, 2, 0.8, 2.95, 0, 0, "#211836");
    panel(-2, 2, 2.86, 2.96, 0, 0.03, coasts[track].rim);
    for (const x of [-1.25, 0, 1.25]) {
      panel(x - 0.24, x + 0.24, 1.04, 1.87, -side * 0.5, 0.05, "#ffde78");
      panel(
        x - 0.24 - side * 0.5,
        x + 0.24 - side * 0.5,
        1.87,
        2.7,
        side * 0.5,
        0.05,
        "#ffde78",
      );
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  return new T.Mesh(
    geo,
    new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true }),
  );
}
