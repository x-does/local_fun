import * as T from "three";
import { sportsCar } from "./sports-car.ts";
export type Point = [number, number];
export type Event = {
  name: string;
  length: number;
  path: Point[];
  heights: number[];
};
export type Car = {
  id: string;
  name: string;
  p: Point;
  y: number;
  a: number;
  v: number;
  n: number;
};
export type Tile = {
  r: number[][];
  b: [number, Point[], ...Point[][]][];
  w: Point[][][];
  t: Point[];
};
export function ahead([x, z]: Point, a: number, v: number) {
  const keys = new Set<string>();
  for (const d of [0, Math.min(700, Math.max(150, v * 17))]) {
    const i = Math.floor((x + Math.sin(a) * d) / 512),
      j = Math.floor((z + Math.cos(a) * d) / 512);
    keys.add(`${i}_${j}`);
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) keys.add(`${i + dx}_${j + dz}`);
  }
  return [...keys];
}
// IndexedDB also works on plain HTTP LAN addresses, unlike CacheStorage.
let database: Promise<IDBDatabase> | undefined;
async function store(key: string, value?: ArrayBuffer) {
  database ??= new Promise<IDBDatabase>((ok, fail) => {
    const open = indexedDB.open("tideway-amsterdam", 1);
    open.onblocked = () => fail(Error("Storage unavailable"));
    open.onupgradeneeded = () => open.result.createObjectStore("tiles");
    open.onerror = () => fail(open.error);
    open.onsuccess = () => ok(open.result);
  });
  const db = await database;
  return new Promise<ArrayBuffer | undefined>((ok, fail) => {
    const t = db
      .transaction("tiles", value ? "readwrite" : "readonly")
      .objectStore("tiles");
    const r = value ? t.put(value, key) : t.get(key);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function unpack(data: ArrayBuffer): Promise<Tile> {
  return new Response(
    new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip")),
  ).json();
}
async function download(key: string, version: string) {
  const id = key + ":" + version;
  try {
    const data = await store(id);
    if (data) return await unpack(data);
  } catch {
    /* storage blocked or corrupt */
  }
  const res = await fetch(`amsterdam/${key}.gz?v=${version}`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw Error("Missing district");
  const data = await res.arrayBuffer(),
    tile = await unpack(data);
  void store(id, data).catch(() => {});
  return tile;
}

function facade() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#edd2be";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 32; i++) {
    g.fillStyle = "#854a3638";
    g.fillRect(0, i * 8, 256, 1);
    for (let j = 0; j < 12; j++) g.fillRect(j * 24 + (i % 2) * 12, i * 8, 1, 8);
  }
  g.fillStyle = "#fff4dc";
  g.fillRect(51, 30, 154, 183);
  g.fillRect(42, 211, 172, 10);
  const glass = g.createLinearGradient(0, 40, 0, 205);
  glass.addColorStop(0, "#88afcd");
  glass.addColorStop(1, "#243745");
  g.fillStyle = glass;
  for (const x of [60, 131]) {
    g.fillRect(x, 39, 65, 41);
    g.fillRect(x, 86, 65, 118);
  }
  return new T.CanvasTexture(c);
}
function district(tile: Tile, materials: T.Material[]) {
  const group = new T.Group();
  const batches = materials.map(() => ({
    pos: [] as number[],
    uv: [] as number[],
    indices: [] as number[],
    colors: [] as number[],
  }));
  function face(
    which: number,
    pts: number[][],
    color: string,
    u = 1,
    v = 1,
    indices = [0, 1, 2, 0, 2, 3],
  ) {
    const b = batches[which],
      offset = b.pos.length / 3,
      c = new T.Color(color);
    pts.forEach((p, i) => {
      b.pos.push(...p);
      b.colors.push(c.r, c.g, c.b);
      b.uv.push(i === 1 || i === 2 ? u : 0, i > 1 ? v : 0);
    });
    for (const i of indices) b.indices.push(i + offset);
  }
  function polygon(
    [points, ...holes]: Point[][],
    height: number,
    color: string,
    material = 0,
  ) {
    if (points.length < 3) return;
    const triangles = T.ShapeUtils.triangulateShape(
      points.map(([x, z]) => new T.Vector2(x, z)),
      holes.map((ring) => ring.map(([x, z]) => new T.Vector2(x, z))),
    );
    face(
      material,
      [points, ...holes].flat().map(([x, z]) => [x, height, z]),
      color,
      1,
      1,
      triangles.flat(),
    );
  }
  for (const rings of tile.w) polygon(rings, -0.085, "#488da6", 6);
  for (const [h, ring, ...holes] of tile.b) {
    const [x, z] = ring[0],
      photo = Math.hypot(x - 4198, z + 1391) < 100;
    const tint = ["#d58564", "#ffd9ab", "#9c6960", "#ddaa91", "#e5e0d9"][
      Math.abs(Math.floor(x)) % 5
    ];
    for (const wall of [ring, ...holes])
      wall.forEach(([a, b], i) => {
        const [c, d] = wall[(i + 1) % wall.length];
        face(
          photo ? 2 + (i % 2) : 1,
          [
            [a, -0.1, b],
            [c, -0.1, d],
            [c, h, d],
            [a, h, b],
          ],
          photo ? "white" : tint,
          photo ? 1 : Math.max(1, Math.round(Math.hypot(c - a, d - b) / 3)),
          photo ? 1 : Math.max(1, Math.round(h / 3)),
        );
      });
    polygon([ring, ...holes], h, "#6a5856");
  }
  for (const [
    x,
    z,
    X,
    Z,
    width,
    major,
    bridge,
    tunnel,
    y0,
    y1,
    oneWay,
  ] of tile.r) {
    const len = Math.hypot(X - x, Z - z),
      dx = (X - x) / len,
      dz = (Z - z) / len;
    const p = (l: number, w: number, y: number) => [
      x + l * dx + w * dz,
      y + y0 + (y1 - y0) * Math.max(0, Math.min(1, l / len)),
      z + l * dz - w * dx,
    ];
    function stripe(
      w: number,
      y: number,
      color: string,
      start: number,
      end: number,
    ) {
      face(
        0,
        [p(start, -w, y), p(start, w, y), p(end, w, y), p(end, -w, y)],
        color,
      );
    }
    stripe(
      width / 2 + 0.5,
      -0.05,
      bridge ? "#bdc9d1" : "#c6bdb2",
      -0.5,
      len + 0.5,
    );
    stripe(
      width / 2,
      -0.025,
      tunnel ? "#313744" : major ? "#535c65" : "#736e70",
      -width * 0.36,
      len + width * 0.36,
    );
    if (bridge || tunnel || Math.min(y0, y1) < -0.1) {
      for (const side of [-1, 1]) {
        const w = side * (width / 2 + 0.45);
        const top = bridge ? 0.8 : 5;
        face(
          0,
          [p(0, w, -0.35), p(len, w, -0.35), p(len, w, top), p(0, w, top)],
          bridge ? "#89a4ad" : "#596373",
        );
        face(
          0,
          [
            p(0, w, top - 0.12),
            p(len, w, top - 0.12),
            p(len, w, top),
            p(0, w, top),
          ],
          "#ffe1a0",
        );
      }
      if (tunnel && Math.max(y0, y1) < -5)
        stripe(width / 2 + 0.5, 5, "#404a56", 0, len);
    }
    if (oneWay && len > 8) {
      const m = len / 2;
      face(
        0,
        [p(m - 1, -0.72, 0), p(m + 1, 0, 0), p(m - 1, 0.72, 0)],
        "#fff3ce",
        1,
        1,
        [0, 1, 2],
      );
    } else if (width >= 5.6)
      for (let l = 1; l < len; l += 6)
        stripe(0.065, -0.01, "#fcf3d9", l, Math.min(l + 2.6, len));
  }
  for (const [i, b] of batches.entries())
    if (b.pos.length) {
      const geo = new T.BufferGeometry();
      geo.setIndex(b.indices);
      geo.setAttribute("position", new T.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute("color", new T.Float32BufferAttribute(b.colors, 3));
      geo.setAttribute("uv", new T.Float32BufferAttribute(b.uv, 2));
      geo.computeVertexNormals();
      group.add(new T.Mesh(geo, materials[i]));
    }
  if (tile.t.length) {
    const m = new T.Matrix4();
    for (const [geo, y] of [
      [new T.CylinderGeometry(0.17, 0.24, 4, 6), 2],
      [new T.IcosahedronGeometry(2.35, 1), 5],
    ] as const) {
      const trees = new T.InstancedMesh(
        geo,
        materials[y === 2 ? 4 : 5],
        tile.t.length,
      );
      tile.t.forEach(([x, z], i) =>
        trees.setMatrixAt(i, m.makeTranslation(x, y, z)),
      );
      group.add(trees);
    }
  }
  return group;
}
export function cityView(
  canvas: HTMLCanvasElement,
  versions: Record<string, string>,
  events: Event[],
) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true }),
    camera = new T.PerspectiveCamera(64, 1, 0.15, 750),
    scene = new T.Scene();
  const resize = () => {
    renderer.setPixelRatio(Math.min(1.5, devicePixelRatio));
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  resize();
  addEventListener("resize", resize);
  scene.background = new T.Color("#bfe2f5");
  scene.fog = new T.FogExp2("#c7e1ed", 0.0048);
  const sun = new T.DirectionalLight("#fff0ce", 1.8);
  sun.position.set(1, 2, 1);
  scene.add(sun, new T.HemisphereLight("#e7f6ff", "#baa686", 2));
  const grass = new T.Mesh(
    new T.PlaneGeometry(60000, 60000),
    new T.MeshLambertMaterial({ color: "#86a16d" }),
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.1;
  scene.add(grass);
  const materials = [null, facade(), null, null].map((map) => {
    if (map) {
      map.colorSpace = T.SRGBColorSpace;
      map.wrapS = map.wrapT = T.RepeatWrapping;
    }
    return new T.MeshLambertMaterial({
      map,
      vertexColors: true,
      side: T.DoubleSide,
    });
  });
  materials.push(
    new T.MeshLambertMaterial({ color: "#634030" }),
    new T.MeshLambertMaterial({ color: "#528449", flatShading: true }),
    new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
  const chunks = new Map<string, { group: T.Group; data: Tile }>(),
    pending = new Set<string>(),
    retry = new Map<string, number>();
  let wanted: string[] = [];
  function load() {
    for (const key of wanted) {
      if (pending.size >= 3) break;
      if (
        !versions[key] ||
        pending.has(key) ||
        chunks.has(key) ||
        (retry.get(key) ?? 0) > Date.now()
      )
        continue;
      pending.add(key);
      void download(key, versions[key])
        .then((data) => {
          if (!wanted.includes(key)) return;
          if (
            !materials[2].map &&
            data.b.some(([, [[x, z]]]) => Math.hypot(x - 4198, z + 1391) < 100)
          ) {
            for (const [i, year] of ["16", "24"].entries()) {
              const texture = new T.TextureLoader().load(
                `amsterdam/brick${year}.jpg`,
              );
              texture.colorSpace = T.SRGBColorSpace;
              materials[2 + i].map = texture;
              materials[2 + i].needsUpdate = true;
            }
          }
          const group = district(data, materials);
          scene.add(group);
          chunks.set(key, { group, data });
          retry.delete(key);
        })
        .catch(() => retry.set(key, Date.now() + 2500))
        .finally(() => {
          pending.delete(key);
          load();
        });
    }
  }
  function prepare(p: Point, a: number, v: number, staging = false) {
    wanted = ahead(p, a, v);
    load();
    for (const [key, { group }] of chunks)
      if (!wanted.includes(key)) {
        scene.remove(group);
        group.traverse((m) => {
          if (m instanceof T.Mesh) m.geometry.dispose();
          if (m instanceof T.InstancedMesh) m.dispose();
        });
        chunks.delete(key);
      }
    return staging
      ? wanted.slice(0, 9).every((key) => !versions[key] || chunks.has(key))
      : chunks.has(wanted[0]);
  }
  const cars = new Map<string, T.Mesh>(),
    look = new T.Vector3();
  const gates = events.map(({ path }) => {
    const ring = new T.Mesh(
      new T.TorusGeometry(3, 0.14, 8, 36),
      new T.MeshBasicMaterial({ color: "#ffbe36" }),
    );
    ring.position.set(path[0][0], 1.6, path[0][1]);
    ring.rotation.y = Math.atan2(
      path[1][0] - path[0][0],
      path[1][1] - path[0][1],
    );
    scene.add(ring);
    return ring;
  });
  let last = 0;
  function draw(all: Car[], me: Car, dt: number, event: number) {
    const f = 1 - Math.exp(-dt * 17);
    for (const [id, car] of cars)
      if (!all.some((c) => c.id === id)) {
        scene.remove(car);
        car.geometry.dispose();
        (car.material as T.Material).dispose();
        cars.delete(id);
      }
    for (const c of all) {
      let car = cars.get(c.id);
      if (!car) {
        car = sportsCar(c.id === me.id ? "#ef5137" : "#268cdc");
        cars.set(c.id, car);
        scene.add(car);
      }
      look.set(c.p[0], c.y + 0.02, c.p[1]);
      const jump = car.position.distanceTo(look) > 30;
      car.position.lerp(look, jump ? 1 : f);
      car.rotation.y +=
        Math.atan2(
          Math.sin(c.a - car.rotation.y),
          Math.cos(c.a - car.rotation.y),
        ) * (jump ? 1 : f);
      car.visible =
        c === me ||
        car.position.distanceTo(new T.Vector3(me.p[0], me.y, me.p[1])) > 2;
    }
    const car = cars.get(me.id)!,
      { x, y, z } = car.position,
      a = car.rotation.y;
    grass.visible = materials[6].visible = y >= -0.05;
    camera.position.set(
      x - 7 * Math.sin(a),
      y + (y < 0 ? 3 : 4.1),
      z - 7 * Math.cos(a),
    );
    camera.lookAt(x + 5 * Math.sin(a), y + 1.1, z + 5 * Math.cos(a));
    gates.forEach((gate, i) => {
      gate.visible = me.n < 0 || i === event;
      const index =
        me.n >= 0 && i === event
          ? Math.min(me.n + 3, events[i].path.length - 1)
          : 0;
      const { path, heights } = events[i],
        p = path[index],
        next = path[index + 1] ?? path[index - 1];
      gate.position.set(p[0], heights[index] + 1.6, p[1]);
      gate.rotation.y = Math.atan2(next[0] - p[0], next[1] - p[1]);
    });
    if (performance.now() - last > 150) {
      prepare(me.p, me.a, me.v);
      last = performance.now();
    }
    renderer.render(scene, camera);
  }
  return { draw, prepare, chunks };
}
