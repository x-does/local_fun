import { bendJoins, streetFinish } from "./amsterdam-pavement.ts";
import {
  facadePlan,
  buildingFinish,
  wallStyle,
  photoFront,
  shopWall,
  partyWalls,
  pitchedRoof,
} from "./amsterdam-architecture.ts";
import {
  bayStyle,
  commuterGeometry,
  commuterMaterial,
  paints,
} from "./amsterdam-cars.ts";
import type { Arrow } from "./amsterdam-navigation.ts";
import { motion } from "./amsterdam-motion.ts";
import {
  body,
  contact,
  safeLead,
  streetBody,
  wallContact,
} from "./amsterdam-contact.ts";
import { walls } from "./amsterdam-walls.ts";
import {
  clearance,
  collectWalls,
  damageEffects,
  type Wall,
} from "./amsterdam-effects.ts";
import { panels } from "./amsterdam-panels.ts";
import {
  sites,
  at,
  parking,
  houseboat,
  planted,
  bridgePiers,
} from "./amsterdam-sites.ts";
import * as T from "three";
import {
  streetSurface,
  frontage,
  entrances,
  crown,
  streetGarden,
  canopyShade,
  bark,
  roofTiles,
  skyDome,
  contactShadow,
} from "./amsterdam-materials.ts";
import { sportsCar } from "./sports-car.ts";
import {
  detailedCar,
  focalPixels,
  FrameBudget,
  pixelRatio,
} from "./amsterdam-budget.ts";
import { traffic } from "./amsterdam-traffic.ts";
import { skidMarks } from "./amsterdam-tracks.ts";
import type { Hit, Kind } from "./amsterdam-street.ts";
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
  pitch: number;
  lift: number;
  vertical: number;
  v: number;
  wheel: number;
  charge: number;
  boosting: boolean;
  bend?: { distance: number; turn: number };
  score: number;
  hit: Kind | "skills" | null;
  combo?: {
    points: number;
    name: string;
    multiplier: number;
    remaining: number;
  };
  slip: number;
  drifting: boolean;
  paved: boolean;
  grass: number;
  n: number;
  damage: number;
  dents: number[];
  wreck: "water" | "fire" | null;
  elapsed: number;
};
export type Tile = {
  r: number[][];
  b: [number, Point[], ...Point[][]][];
  w: Point[][][];
  t: Point[];
  lamps?: Point[];
  canopy?: [number, number, number][];
  bays?: [number, number, number][];
  boats?: number[];
  // Underside height, followed by solid ground-floor polygons around a drive.
  passages?: Record<number, [number, Point[][][]]>;
  quays?: [number, number, number, number, number][];
  architecture?: string;
  roofs?: Record<number, [number, Point, Point, Point, Point]>;
  ground?: string;
  land?: Point[][][];
  styles?: string;
  walks?: [number, number, number, number][];
  pathCuts?: Record<number, Point[][][]>;
  paths?: [number, number, number, number, number][];
};
// Every crossing segment is stored in its midpoint tile. Keep bridges with
// tile-local piers and long viaducts available throughout their entire span.
export function ownsStreet(
  key: string,
  x: number,
  z: number,
  u: number,
  v: number,
  bridge: number,
) {
  return (
    !!bridge ||
    (x - u) ** 2 + (z - v) ** 2 > 160 ** 2 ||
    key === `${Math.floor((x + u) / 1024)}_${Math.floor((z + v) / 1024)}`
  );
}
export function ahead([x, z]: Point, a: number, v: number) {
  // The resident square covers every direction out to 512 m. Beyond that,
  // prefetch just the driving corridor so bends don't rebuild two full squares.
  const i = Math.floor(x / 512),
    j = Math.floor(z / 512);
  const neighbors: [number, string][] = [];
  for (let dx = -1; dx <= 1; dx++)
    for (let dz = -1; dz <= 1; dz++) {
      if (!dx && !dz) continue;
      const u = i + dx,
        w = j + dz;
      const gap = (px: number, pz: number) =>
        Math.hypot(
          Math.max(0, Math.abs((u + 0.5) * 512 - px) - 256),
          Math.max(0, Math.abs((w + 0.5) * 512 - pz) - 256),
        );
      const forward = Math.max(-380, Math.min(380, v * 17));
      const distance = Math.min(
        gap(x, z),
        gap(x + Math.sin(a) * forward, z + Math.cos(a) * forward),
      );
      neighbors.push([distance, `${u}_${w}`]);
    }
  const keys = new Set([
    `${i}_${j}`,
    ...neighbors.sort((a, b) => a[0] - b[0]).map((n) => n[1]),
  ]);
  const reach = 420 + Math.min(700, Math.abs(v) * 17);
  const s = Math.sin(a) * Math.sign(v),
    c = Math.cos(a) * Math.sign(v);
  for (let d = 512; d < reach + 128; d += 128) {
    const t = Math.min(d, reach);
    keys.add(
      `${Math.floor((x + s * t) / 512)}_${Math.floor((z + c * t) / 512)}`,
    );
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

function district(tile: Tile, materials: T.Material[], key: string) {
  const group = new T.Group();
  const entrancesAt: number[] = [];
  const batch = () => ({
    pos: [] as number[],
    uv: [] as number[],
    indices: [] as number[],
    colors: [] as number[],
  });
  const batches = materials.map(batch);
  const trim = new Map<string, ReturnType<typeof batch>>();
  let detail: ReturnType<typeof batch> | undefined;
  function face(
    which: number,
    pts: number[][],
    color: string,
    u = 1,
    v = 1,
    indices = [0, 1, 2, 0, 2, 3],
    wall?: number,
    u0 = 0,
    v0 = 0,
  ) {
    const b = detail ?? batches[which],
      offset = b.pos.length / 3,
      c = new T.Color(color);
    pts.forEach((p, i) => {
      b.pos.push(...p);
      const shade =
        (which === 1 || which === 10 || which === 11) && i < 2 ? 0.53 : 1;
      b.colors.push(c.r * shade, c.g * shade, c.b * shade);
      if (wall !== undefined)
        b.uv.push(
          ((wall % 8) * 256 + (i === 1 || i === 2 ? 254 : 2)) / 2048,
          1 -
            (Math.floor(wall / 8) * 512 + (i > 1 ? 2 : 510)) /
              (which === 13 ? 2048 : 1024),
        );
      else if (which === 6) b.uv.push(p[0] / 12, p[2] / 12);
      else b.uv.push(u0 + (i === 1 || i === 2 ? u : 0), v0 + (i > 1 ? v : 0));
    });
    for (const i of indices) b.indices.push(i + offset);
  }
  function polygon(
    [points, ...holes]: Point[][],
    height: number,
    color: string,
    material = 0,
  ) {
    if (!points || points.length < 3) return;
    // Three removes closing duplicates in place. Use those same arrays for
    // vertex indexing or a closed courtyard shifts every subsequent hole.
    const rings = [points, ...holes].map((ring) =>
      ring.map(([x, z]) => new T.Vector2(x, z)),
    );
    const triangles = T.ShapeUtils.triangulateShape(rings[0], rings.slice(1));
    face(
      material,
      rings.flat().map((p) => [p.x, height, p.y]),
      color,
      1,
      1,
      triangles.flat(),
    );
  }
  for (const rings of tile.w) polygon(rings, -0.085, "white", 6);
  for (const [x, z, u, v, rail] of tile.quays ?? []) {
    const length = Math.hypot(u - x, v - z);
    const edge = (t: number, w: number, y: number) => [
      x + (u - x) * t + ((v - z) * w) / length,
      y,
      z + (v - z) * t - ((u - x) * w) / length,
    ];
    face(
      0,
      [
        edge(0, -0.28, 0.11),
        edge(1, -0.28, 0.11),
        edge(1, 0.28, 0.11),
        edge(0, 0.28, 0.11),
      ],
      "#ada598",
    );
    for (const w of [-0.28, 0.28])
      face(
        0,
        [
          edge(0, w, -0.13),
          edge(1, w, -0.13),
          edge(1, w, 0.11),
          edge(0, w, 0.11),
        ],
        "#55433b",
      );
    if (rail) {
      for (const y of [0.44, 0.93])
        face(
          0,
          [
            edge(0, 0, y),
            edge(1, 0, y),
            edge(1, 0, y + 0.055),
            edge(0, 0, y + 0.055),
          ],
          "#263336",
        );
      const count = Math.ceil(length / 3.2);
      for (let j = 0; j <= count; j++) {
        const t = j / count,
          w = 0.047 / length;
        face(
          0,
          [
            edge(t - w, 0, 0.1),
            edge(t + w, 0, 0.1),
            edge(t + w, 0, 1.04),
            edge(t - w, 0, 1.04),
          ],
          "#223033",
        );
      }
    }
  }
  for (const [x, z, a] of tile.bays ?? []) {
    const bay = (w: number, l: number) => [
      x + w * Math.cos(a) + l * Math.sin(a),
      -0.063,
      z - w * Math.sin(a) + l * Math.cos(a),
    ];
    face(
      8,
      [bay(-1.26, -2.62), bay(1.26, -2.62), bay(1.26, 2.62), bay(-1.26, 2.62)],
      "#d6d3c8",
      0.8,
      1.65,
    );
  }
  // World-locked UVs keep intersecting strips of the same surface identical.
  // Subtract whole texture repeats locally to preserve mobile UV precision.
  const [tileX, tileZ] = key.split("_").map(Number);
  function surfaceFace(
    material: number,
    pts: number[][],
    color: string,
    indices?: number[],
  ) {
    face(material, pts, color, 1, 1, indices);
    const uv = batches[material].uv;
    let i = uv.length - pts.length * 2;
    for (const [x, , z] of pts) {
      uv[i++] = (x - tileX * 512) / 3.2;
      uv[i++] = (z - tileZ * 512) / 3.2;
    }
  }
  const links = [
    ...(tile.paths ?? []),
    ...(tile.walks ?? []).map(([x, z, u, v]) => [x, z, u, v, 0]),
  ];
  const linkJoins = bendJoins(links, (i) => !tile.pathCuts?.[i]);
  for (const [i, [x, z, X, Z, kind]] of links.entries()) {
    const height = [-0.105, -0.061, -0.092][kind],
      material = kind === 1 ? 7 : 9,
      color = kind === 1 ? "#ff9b8a" : "#ddd9cf";
    const cuts = tile.pathCuts?.[i];
    if (cuts) {
      for (const polygon of cuts) {
        const rings = polygon.map((r) =>
          r.map(([x, z]) => new T.Vector2(x, z)),
        );
        const triangles = T.ShapeUtils.triangulateShape(
          rings[0],
          rings.slice(1),
        );
        surfaceFace(
          material,
          rings.flat().map((p) => [p.x, height, p.y]),
          color,
          triangles.flat(),
        );
      }
      continue;
    }
    const length = Math.hypot(X - x, Z - z),
      dx = (X - x) / length,
      dz = (Z - z) / length;
    const w = [0.85, 1.42, 2.4][kind];
    const path = (end: number, t: number) => {
      const slope = linkJoins[i][end];
      const d =
        (end ? length : 0) +
        (slope === undefined ? (end ? 0.32 : -0.32) : t * slope);
      return [x + d * dx + t * dz, height, z + d * dz - t * dx];
    };
    surfaceFace(
      material,
      [path(0, -w), path(0, w), path(1, w), path(1, -w)],
      color,
    );
  }
  const boats = new Set(tile.boats);
  const buildings = tile.b.map(([height, ring], index) => {
    const [x, z] = ring[0];
    const photo = Math.hypot(x - 4198, z + 1391) < 100;
    const boat = houseboat(x, z) || boats.has(index);
    const terrace =
      height > 6 &&
      ((Math.abs(x - 1190) < 35 && Math.abs(z + 2660) < 50) ||
        (Math.abs(x - 9205) < 45 && Math.abs(z - 6380) < 28)) &&
      ring.some(
        ([a, b], i) =>
          panels[[a, b, ...ring[(i + 1) % ring.length]].join(",")] !==
          undefined,
      );
    const h = boat ? 2.45 : terrace ? 5.85 : height;
    return { photo, boat, terrace, h };
  });
  const adjoining = partyWalls(
    tile.b,
    buildings.map((b, i) => (tile.passages?.[i] ? 0 : b.h)),
  );
  for (const [index, [, ring, ...holes]] of tile.b.entries()) {
    const [x, z] = ring[0];
    const { photo, boat, terrace, h } = buildings[index];
    let roof =
      !boat && !terrace && !photo && !holes.length
        ? tile.roofs?.[index]
        : undefined;
    const seed = bayStyle(x, z);
    const finish = buildingFinish(tile.architecture, index);
    const shop =
      finish.use === "shop" && !photo && !terrace && !boat
        ? shopWall(ring, tile.r, adjoining)
        : -1;
    const style = wallStyle(finish, h, seed);
    if (boat) {
      // Keep the hull on the surveyed waterline. Inset the cabin and gunwale
      // together so a boat beside a quay never grows over the bank.
      const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length,
        cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
      const cabin = ring.map(([a, b]): Point => [
        cx + (a - cx) * 0.88,
        cz + (b - cz) * 0.88,
      ]);
      const paint = ["#d4c6a9", "#7d9896", "#bc7052", "#e1dfd2", "#678490"][
        seed % 5
      ];
      const hull = ["#26383e", "#34433d", "#553232"][seed % 3];
      for (const [i, [a, b]] of ring.entries()) {
        const j = (i + 1) % ring.length,
          [c, d] = ring[j];
        const [u, v] = cabin[i],
          [U, V] = cabin[j];
        const length = Math.hypot(U - u, V - v);
        const side = (t: number, y: number, out = 0) => [
          u + (U - u) * t - ((V - v) * out) / length,
          y,
          v + (V - v) * t + ((U - u) * out) / length,
        ];
        face(
          0,
          [
            [a, -0.25, b],
            [c, -0.25, d],
            [c, 0.43, d],
            [a, 0.43, b],
          ],
          hull,
        );
        face(
          0,
          [[a, 0.43, b], [c, 0.43, d], side(1, 0.43), side(0, 0.43)],
          "#987961",
        );
        const strip = (
          lo: number,
          hi: number,
          y: number,
          Y: number,
          color: string,
          out = 0,
        ) =>
          face(
            0,
            [
              side(lo, y, out),
              side(hi, y, out),
              side(hi, Y, out),
              side(lo, Y, out),
            ],
            color,
          );
        strip(0, 1, 0.43, h, paint);
        strip(0, 1, h, h + 0.13, "#384347");
        const count = Math.floor(length / 1.6);
        for (let k = 0; k < count; k++) {
          const left = (k + 0.1) / count,
            right = (k + 0.9) / count;
          const door = count >= 4 && k === (seed % 2 ? 1 : count - 2);
          strip(left, right, door ? 0.43 : 0.88, h - 0.12, "#e3ddd1", 0.018);
          strip(
            left + 0.035 / count,
            right - 0.035 / count,
            door ? 0.46 : 0.94,
            h - 0.18,
            door ? hull : "#344958",
            0.03,
          );
          strip(
            left + 0.05 / count,
            right - 0.05 / count,
            h - 0.52,
            h - 0.2,
            k % 3 ? "#718995" : "#a6a496",
            0.04,
          );
          strip(
            (k + 0.48) / count,
            (k + 0.52) / count,
            0.94,
            h - 0.16,
            "#d7cdb5",
            0.05,
          );
        }
      }
      polygon([cabin], h + 0.13, "#68706e");
      continue;
    }
    const passage = tile.passages?.[index];
    if (passage) {
      const [bottom, bases] = passage;
      if (!bases.length) continue;
      const upper = h - bottom;
      // Recesses cut through the podium, without erasing the building above.
      for (const base of bases) {
        for (const loop of base)
          loop.forEach(([a, b], i) => {
            const [c, d] = loop[(i + 1) % loop.length];
            const span = Math.hypot(c - a, d - b);
            const count = Math.max(1, Math.ceil(span / 4));
            const pt = (j: number, y: number) => [
              a + ((c - a) * j) / count,
              y,
              b + ((d - b) * j) / count,
            ];
            for (let j = 0; j < count; j++)
              face(
                19,
                [
                  pt(j, -0.13),
                  pt(j + 1, -0.13),
                  pt(j + 1, bottom),
                  pt(j, bottom),
                ],
                "#c4bcb2",
                124 / 512,
                252 / 1024,
                undefined,
                undefined,
                2 / 512,
                514 / 1024,
              );
          });
        if (!upper) polygon(base, bottom, "#615e5b");
      }
      if (!upper) continue;
      polygon([ring, ...holes], bottom, "#554f49");
      for (const loop of [ring, ...holes])
        loop.forEach(([a, b], i) => {
          const [c, d] = loop[(i + 1) % loop.length];
          const plan = facadePlan(Math.hypot(c - a, d - b), upper, 1, seed);
          face(
            10,
            [
              [a, bottom, b],
              [c, bottom, d],
              [c, h, d],
              [a, h, b],
            ],
            "#ddd6cc",
            plan.bays / 4,
            plan.floors / 4,
          );
        });
    }
    const tint = [
      ["#f5e4d7", "#e8d2ba", "#d2cbc4", "#ffe9d6"],
      ["#f4d4bd", "#c7b1a9", "#ede6d7", "#ebbeae"],
      ["#f8eadd", "#ece3cc", "#f5dac5", "#d8cfc0"],
      ["#e1e4eb", "#fff6e8", "#e3d3c7", "#cac5c2"],
    ][finish.era][(seed >>> 3) % 4];
    for (const wall of passage ? [] : [ring, ...holes])
      wall.forEach(([a, b], i) => {
        const [c, d] = wall[(i + 1) % wall.length];
        const span = Math.hypot(c - a, d - b);
        if (span < 0.001) return;
        const shared =
          wall === ring ? adjoining.get(`${c},${d},${a},${b}`) : undefined;
        if (shared !== undefined) {
          // Exposed masonry above a neighbouring roof has no doors or windows.
          if (shared < h)
            face(
              0,
              [
                [a, shared, b],
                [c, shared, d],
                [c, h, d],
                [a, h, b],
              ],
              ["#815847", "#8d7866", "#9a7360"][seed % 3],
            );
          return;
        }
        const plan = facadePlan(span, h, style, seed, finish.levels);
        const { floors, bays, sections } = plan;
        const address = [a, b, c, d].join(","),
          extra = panels[address],
          panelId = walls[address] ?? extra;
        const retail =
          wall === ring && shop === i && panelId === undefined && h >= 3;
        const residential =
          panelId === undefined &&
          !photo &&
          !terrace &&
          !retail &&
          ["house", "apartments", "unknown"].includes(finish.use);
        const frontageId = residential
          ? photoFront(finish.era, floors, span, seed)
          : undefined;
        if (extra !== undefined && terrace && span > 4) {
          // One ridge per house, even where the frontage includes a small porch.
          const nx = (d - b) / span,
            nz = (a - c) / span;
          const depths = ring.map(([x, z]) => (x - a) * nx + (z - b) * nz);
          const lo = Math.min(...depths),
            hi = Math.max(...depths);
          const depth = (lo + hi) / 2;
          const dx = nx * depth,
            dz = nz * depth;
          const rise = tile.b[index][0] - h;
          roof = [
            rise,
            [a + nx * lo, b + nz * lo],
            [a + nx * hi, b + nz * hi],
            [c + nx * hi, d + nz * hi],
            [c + nx * lo, d + nz * lo],
          ];
          const slope = (t: number, s: number, lift = 0) => [
            a + t * (c - a) + s * dx,
            h + (rise * (s * depth - lo)) / (depth - lo) + lift,
            b + t * (d - b) + s * dz,
          ];
          if (extra === 22)
            for (let k = 0; k < 4; k++) {
              const t = 0.1 + k * 0.2;
              face(
                0,
                [
                  slope(t, 0.22, 0.04),
                  slope(t + 0.19, 0.22, 0.04),
                  slope(t + 0.19, 0.85, 0.04),
                  slope(t, 0.85, 0.04),
                ],
                "#26394d",
              );
            }
          if (extra === 19) {
            face(
              0,
              [
                slope(0.18, 0.25),
                slope(0.82, 0.25),
                slope(0.82, 0.25, rise * 0.51),
                slope(0.18, 0.25, rise * 0.51),
              ],
              "#e4e3de",
            );
            for (let j = 0; j < 3; j++) {
              const t = 0.2 + j * 0.21;
              face(
                0,
                [
                  slope(t, 0.24, 0.1),
                  slope(t + 0.18, 0.24, 0.1),
                  slope(t + 0.18, 0.24, rise * 0.47),
                  slope(t, 0.24, rise * 0.47),
                ],
                "#374450",
              );
            }
            face(
              0,
              [
                slope(0.15, 0.21, rise * 0.55),
                slope(0.85, 0.21, rise * 0.55),
                slope(0.85, 0.76),
                slope(0.15, 0.76),
              ],
              "#484849",
            );
            for (const t of [0.18, 0.82])
              face(
                0,
                [slope(t, 0.25), slope(t, 0.25, rise * 0.51), slope(t, 0.76)],
                "#797771",
                1,
                1,
                [0, 1, 2],
              );
          }
          if (extra % 3 === 1) {
            const corners = [
              [0.04, 0.78],
              [0.04, 0.96],
              [0.04 + 0.48 / span, 0.96],
              [0.04 + 0.48 / span, 0.78],
            ];
            const top = (t: number, s: number) =>
              slope(
                t,
                s,
                rise + 0.75 - (rise * (s * depth - lo)) / (depth - lo),
              );
            corners.forEach(([t, s], i) => {
              const [u, v] = corners[(i + 1) % 4];
              face(
                0,
                [slope(t, s), slope(u, v), top(u, v), top(t, s)],
                "#826659",
              );
            });
            face(
              0,
              corners.map(([t, s]) => top(t, s)),
              "#585554",
            );
          }
        }
        // Avoid squeezing a full window into a pier or putting residential
        // windows across a low storage shed or a long loading hall.
        const hall =
          (finish.use === "industrial" && span >= 4 && h >= 3.6) ||
          (finish.use === "unknown" &&
            span > 40 &&
            h >= 3.6 &&
            h < 10 &&
            !roof);
        if (
          !boat &&
          !photo &&
          panelId === undefined &&
          !retail &&
          (span < 1.6 || h < 3.6 || hall || finish.use === "shed")
        ) {
          const count = Math.max(1, Math.round(span / (hall ? 6 : 3.5)));
          const pt = (j: number, y: number) => [
            a + ((c - a) * j) / count,
            y,
            b + ((d - b) * j) / count,
          ];
          for (let j = 0; j < count; j++) {
            const shutter = hall && (j + seed) % 4 === 0;
            const panel = hall ? 1 : h < 3.6 && seed % 3 === 0 ? 3 : 0;
            const base = shutter ? Math.min(4.5, h * 0.83) : -0.1;
            const strip = (lo: number, hi: number, k: number) =>
              face(
                19,
                [pt(j, lo), pt(j + 1, lo), pt(j + 1, hi), pt(j, hi)],
                tint,
                (Math.min(1, span / count / 1.6) * 124) / 512,
                252 / 1024,
                undefined,
                undefined,
                (k * 128 + 2) / 512,
                514 / 1024,
              );
            strip(base, h, panel);
            if (shutter) strip(-0.1, base, 2);
          }
          return;
        }
        // Divide long rows into individual addresses without stretching one photograph.
        const count = Math.max(2, Math.round(span / 6.1));
        const row =
          residential &&
          span >= 10.5 &&
          span < 50 &&
          photoFront(finish.era, floors, span / count, seed) !== undefined;
        if (retail) {
          const base = floors === 1 ? Math.min(h, 4.2) : plan.level;
          const pt = (t: number, y: number) => [
            a + (c - a) * t,
            y,
            b + (d - b) * t,
          ];
          if (h > base)
            face(
              [1, 10, 11][style],
              [pt(0, base), pt(1, base), pt(1, h), pt(0, h)],
              tint,
              bays / 4,
              Math.max(1, floors - 1) / 4,
            );
          const n = Math.max(1, Math.round(span / 5.2));
          for (let j = 0; j < n; j++) {
            const pane = (seed + j) % 4;
            face(
              19,
              [
                pt(j / n, -0.1),
                pt((j + 1) / n, -0.1),
                pt((j + 1) / n, base),
                pt(j / n, base),
              ],
              "white",
              250 / 512,
              250 / 1024,
              undefined,
              undefined,
              ((pane % 2) * 256 + 3) / 512,
              (Math.floor(pane / 2) * 256 + 3) / 1024,
            );
            const [px, , pz] = pt((j + 0.82) / n, 0);
            entrancesAt.push(
              px,
              pz,
              Math.atan2(c - a, d - b),
              (span / n) * 0.18,
            );
          }
        } else if (row) {
          const pt = (j: number, y: number) => [
            a + ((c - a) * j) / count,
            y,
            b + ((d - b) * j) / count,
          ];
          for (let j = 0; j < count; j++)
            face(
              18,
              [pt(j, -0.1), pt(j + 1, -0.1), pt(j + 1, h), pt(j, h)],
              j % 2 ? tint : "white",
              1,
              1,
              undefined,
              photoFront(finish.era, floors, span / count, seed + j * 5),
            );
        } else if (
          sections > 1 &&
          h > 4 &&
          !photo &&
          !boat &&
          panelId === undefined
        ) {
          // Give each stairwell its own run of windows. Preserve the floor
          // lines and bay widths across sections, including the final one.
          const pt = (bay: number, y: number) => [
            a + ((c - a) * bay) / bays,
            y,
            b + ((d - b) * bay) / bays,
          ];
          for (let j = 0; j < sections; j++) {
            const start = Math.round((j * bays) / sections),
              end = Math.round(((j + 1) * bays) / sections);
            const tone = bayStyle(a + j, b - j);
            face(
              [1, 10, 11][style],
              [pt(start, -0.1), pt(end, -0.1), pt(end, h), pt(start, h)],
              j % 2 ? tint : ["#fff7ec", "#ded6ca", "#e5e3de"][tone % 3],
              (end - start) / 4,
              floors / 4,
              undefined,
              undefined,
              (tone % 4) / 4,
              ((tone >>> 4) % 4) / 4,
            );
          }
        } else
          face(
            frontageId !== undefined
              ? 18
              : extra !== undefined
                ? 13
                : panelId !== undefined
                  ? 12
                  : boat
                    ? 0
                    : photo
                      ? 2 + (i % 2)
                      : [1, 10, 11][style],
            [
              [a, -0.1, b],
              [c, -0.1, d],
              [c, h, d],
              [a, h, b],
            ],
            boat ? "#e4ded0" : photo || panelId !== undefined ? "white" : tint,
            photo ? 1 : bays / 4,
            photo ? 1 : floors / 4,
            undefined,
            panelId ?? frontageId,
            photo ? 0 : ((seed >>> 6) % 4) / 4,
            photo ? 0 : ((seed >>> 8) % 4) / 4,
          );
        if (span > 2 && h > 4) {
          const cell = `${Math.floor((a + c) / 192)}_${Math.floor((b + d) / 192)}`;
          detail = trim.get(cell);
          if (!detail) trim.set(cell, (detail = batch()));
          const point = (s: number, y: number, depth: number) => [
            a + ((c - a) * s + (d - b) * depth) / span,
            y,
            b + ((d - b) * s - (c - a) * depth) / span,
          ];
          const band = (lo: number, hi: number, depth: number, color: string) =>
            face(
              0,
              [
                point(0, lo, depth),
                point(span, lo, depth),
                point(span, hi, depth),
                point(0, hi, depth),
              ],
              color,
            );
          // Vertical fascia below the eave avoids coplanar trim on flat roofs.
          band(h - 0.19, h, -0.045, seed % 3 === 0 ? "#62594e" : "#d1c9b9");
          if (row || frontageId !== undefined) {
            // A slim coping casts a dark line across photographic frontages.
            band(h - 0.29, h - 0.19, -0.026, "#584b43");
          }
          if (
            !photo &&
            !row &&
            !retail &&
            panelId === undefined &&
            frontageId === undefined &&
            span >= 4.2
          ) {
            const { width, level, doors } = plan;
            const cap = Math.min(3.5, level * 0.94);
            if (sections > 1) {
              for (let j = 1; j < sections; j++) {
                const s = Math.round((j * bays) / sections) * width;
                const r = Math.min(0.18, width * 0.065);
                // Fold both edges back into the wall. Keep clear of the
                // projecting entrance frames and horizontal stone bands.
                for (const [u, v, left, right, color] of [
                  [s - r, s - r, 0, -0.105, "#62554c"],
                  [
                    s - r,
                    s + r,
                    -0.105,
                    -0.105,
                    style === 2 ? "#736454" : "#b09a88",
                  ],
                  [s + r, s + r, -0.105, 0, "#62554c"],
                ] as const)
                  face(
                    0,
                    [
                      point(u, 0.34, left),
                      point(v, 0.34, right),
                      point(v, h - 0.19, right),
                      point(u, h - 0.19, left),
                    ],
                    color,
                  );
              }
            }
            band(-0.12, 0.34, -0.012, ["#7e736a", "#999184", "#685f55"][style]);
            if (floors >= 3)
              band(
                level - 0.16,
                level - 0.046,
                -0.032,
                style === 2 ? "#635247" : "#cec2ad",
              );
            const frame = width * [0.339, 0.355, 0.423][style];
            for (const [j, s] of doors.entries()) {
              const [x, , z] = point(s, 0, 0);
              entrancesAt.push(x, z, Math.atan2(c - a, d - b), frame);
              const pane =
                style === 2 || frame > 1.16 ? 3 : ((seed >>> 4) + j) % 3;
              // A single atlas panel replaces five stacked rectangles. Keep
              // doors visible past the small-detail cutoff with the main walls.
              detail = undefined;
              face(
                19,
                [
                  point(s - frame, -0.12, -0.024),
                  point(s + frame, -0.12, -0.024),
                  point(s + frame, cap, -0.024),
                  point(s - frame, cap, -0.024),
                ],
                "white",
                118 / 512,
                238 / 1024,
                undefined,
                undefined,
                (pane * 128 + 5) / 512,
                777 / 1024,
              );
              detail = trim.get(cell);
              // Connect the lintel to the wall with a shaded underside.
              const w = frame + 0.066;
              face(
                0,
                [
                  point(s - w, cap, 0),
                  point(s + w, cap, 0),
                  point(s + w, cap, -0.15),
                  point(s - w, cap, -0.15),
                ],
                "#645c52",
              );
              face(
                0,
                [
                  point(s - w, cap, -0.15),
                  point(s + w, cap, -0.15),
                  point(s + w, cap + 0.083, -0.15),
                  point(s - w, cap + 0.083, -0.15),
                ],
                "#d9cebb",
              );
            }
          }
          detail = undefined;
        }
      });
    if (roof) {
      const color = terrace
        ? x > 9000
          ? "#ece9e6"
          : "#ffb49a"
        : ([undefined, "#ffa17b", "#7f8995", "#aeb0b6", "#c9c8bf", "#e9e5d8"][
            finish.roof
          ] ??
          ["#9ca8b3", "#f3a185", "#d59075", "#b7b2aa", "#dfa585"][seed % 5]);
      const [, a, , , d] = roof;
      const length = Math.hypot(a[0] - d[0], a[1] - d[1]);
      pitchedRoof(
        ring,
        h,
        roof,
        (pts, gable) => {
          face(
            gable ? 0 : 15,
            pts,
            gable ? "#916955" : color,
            1,
            1,
            pts.length === 3 ? [0, 1, 2] : undefined,
          );
          if (!gable) {
            const uv = batches[15].uv;
            let j = uv.length - 2 * pts.length;
            for (const [u, y, v] of pts) {
              uv[j++] =
                ((u - a[0]) * (d[0] - a[0]) + (v - a[1]) * (d[1] - a[1])) /
                (3 * length);
              uv[j++] = (y - h) / 2;
            }
          }
        },
        finish.roof,
      );
    } else
      polygon(
        [ring, ...holes],
        h,
        [undefined, "#935943", "#464c51", "#66676a", "#92918b", "#bdbbb2"][
          finish.roof
        ] ?? ["#55585a", "#676562", "#46494b", "#736f69", "#5b605e"][seed % 5],
      );
  }
  const customized = tile.r.map(([x, z, u, v]) =>
    sites.some(
      ([a, b]) =>
        Math.min(Math.hypot(x - a, z - b), Math.hypot(u - a, v - b)) < 55,
    ),
  );
  const finishes = tile.r.map((_, i) =>
    tile.styles && !customized[i] ? streetFinish(tile.styles[i]) : undefined,
  );
  const tapers = new Map<number, number[]>(),
    corners = new Map<number, number>();
  const joins = bendJoins(
    tile.r,
    (i) => !!finishes[i],
    (i, end, j, reverse) => {
      const a = finishes[i]!,
        b = finishes[j]!;
      if (
        a.leftLane ||
        a.rightLane ||
        b.leftLane ||
        b.rightLane ||
        a.brick !== b.brick
      )
        return;
      const half = tile.r[j][4] / 2;
      tapers.set(i * 2 + end, [
        half,
        (reverse ? b.rightWalk : b.leftWalk) ? 2.1 : 0,
        (reverse ? b.leftWalk : b.rightWalk) ? 2.1 : 0,
      ]);
    },
    (i, end, radius) => corners.set(i * 2 + end, radius),
  );
  for (const [
    roadIndex,
    [x, z, X, Z, width, major, bridge, tunnel, y0, y1, oneWay],
  ] of tile.r.entries()) {
    if (!ownsStreet(key, x, z, X, Z, bridge)) continue;
    const len = Math.hypot(X - x, Z - z),
      dx = (X - x) / len,
      dz = (Z - z) / len;
    const p = (l: number, w: number, y: number) => [
      x + l * dx + w * dz,
      y + y0 + (y1 - y0) * Math.max(0, Math.min(1, l / len)),
      z + l * dz - w * dx,
    ];
    // A single stretched quad over the end overlaps would tilt the entire
    // asphalt surface away from the simulated slope. Keep extensions flat.
    function stripe(
      w: number,
      y: number,
      color: string,
      start: number,
      end: number,
      material = 0,
    ) {
      if (y0 !== y1) {
        if (start < 0 && end > 0) {
          stripe(w, y, color, start, 0, material);
          start = 0;
        }
        if (end > len && start < len) {
          stripe(w, y, color, len, end, material);
          end = len;
        }
      }
      face(
        material,
        [p(start, -w, y), p(start, w, y), p(end, w, y), p(end, -w, y)],
        color,
        (2 * w) / 3.2,
        (end - start) / 3.2,
      );
    }
    const dock = x === 2541.9 && z === -328.9,
      amstel = (X === 103.6 && Z === 695.3) || (X === 114.5 && Z === 728.4),
      weesp =
        Math.hypot(x - 9220, z - 6398) < 55 &&
        Math.hypot(X - 9220, Z - 6398) < 55,
      noord = Math.hypot(x - 1204, z + 2660) < 60,
      sloter = Math.hypot(x + 4944, z - 410) < 60;
    const finish = finishes[roadIndex];
    const level = finish && !bridge && !tunnel && !y0 && !y1;
    const half = width / 2;
    const [start, end] = joins[roadIndex];
    const entry = tapers.get(roadIndex * 2),
      exit = tapers.get(roadIndex * 2 + 1);
    function band(
      lo: number,
      hi: number,
      y: number,
      material: number,
      tint: string,
      extension: number,
    ) {
      // Widen over six metres on the wider road only; keep the narrow
      // approach within its mapped footprint and away from adjacent props.
      const taper = (section: number[], last: boolean) => {
        const [radius, left, right] = section;
        const d = last ? len : 0,
          inner = last ? len - 6 : 6;
        const offset = (w: number) =>
          Math.sign(w) *
          (radius +
            (material === 9 ? (w > 0 ? left : right) : Math.abs(w) - half));
        surfaceFace(
          material,
          [
            p(d, offset(lo), y),
            p(d, offset(hi), y),
            p(inner, hi, y),
            p(inner, lo, y),
          ],
          tint,
        );
      };
      if (entry) taper(entry, false);
      if (exit) taper(exit, true);
      const edge = (w: number, last: boolean) => {
        if (last ? exit : entry) return p(last ? len - 6 : 6, w, y);
        const slope = last ? end : start;
        return p(
          (last ? len : 0) +
            (slope === undefined ? (last ? extension : -extension) : slope * w),
          w,
          y,
        );
      };
      surfaceFace(
        material,
        [edge(lo, false), edge(hi, false), edge(hi, true), edge(lo, true)],
        tint,
      );
    }
    if (level) {
      const left = finish.leftWalk ? 2.1 : 0,
        right = finish.rightWalk ? 2.1 : 0;
      if (left || right || entry || exit)
        band(-half - right, half + left, -0.075, 9, "white", 0.45);
      const paved = finish.brick;
      band(
        -half,
        half,
        paved ? -0.034 : -0.025,
        paved ? 8 : 7,
        paved ? "#eee1d4" : "white",
        Math.min(half, 1.6),
      );
      const laneWidth = Math.min(
        1.62,
        (width - 2.65) / (finish.leftLane && finish.rightLane ? 2 : 1),
      );
      for (const side of [-1, 1]) {
        if (side > 0 ? finish.leftLane : finish.rightLane) {
          band(side * (half - laneWidth), side * half, -0.018, 7, "#ff9b8a", 0);
          for (let l = 1; l < len - 1; l += 4) {
            const w = side * (half - laneWidth),
              stop = Math.min(len - 1, l + 1.35);
            face(
              0,
              [
                p(l, w, -0.009),
                p(l, w + side * 0.1, -0.009),
                p(stop, w + side * 0.1, -0.009),
                p(stop, w, -0.009),
              ],
              "#d9d4bf",
            );
          }
        } else if (finish.motorway && width >= 5) {
          band(
            side * (half - 0.34),
            side * (half - 0.22),
            -0.012,
            0,
            "#e1dfd1",
            0,
          );
        }
      }
    } else if (finish && !bridge && !tunnel && Math.max(y0, y1) > 0) {
      // A sloping sidewalk drawn across the whole deck can poke up through
      // the asphalt on a turning branch. Stop each shoulder at the junction.
      const a = corners.get(roadIndex * 2) ?? 0,
        b = len - (corners.get(roadIndex * 2 + 1) ?? 0);
      for (const side of [-1, 1]) {
        const w = side * half,
          out = side * (half + 2.1);
        const shoulder = (from: number, to: number, material: number) => {
          if (to > from)
            surfaceFace(
              material,
              [
                p(from, w, -0.05),
                p(from, out, -0.05),
                p(to, out, -0.05),
                p(to, w, -0.05),
              ],
              "white",
            );
        };
        if (b <= a) shoulder(0, len, 7);
        else {
          shoulder(0, a, 7);
          shoulder(a, b, 9);
          shoulder(b, len, 7);
        }
      }
    } else
      stripe(
        width / 2 +
          (bridge || tunnel
            ? 0.5
            : y0 || y1
              ? 2.1
              : dock
                ? 3.9
                : Math.hypot(x, z) < 2800
                  ? 3.45
                  : 2.1),
        -0.05,
        "white",
        amstel ? 0 : -0.5,
        amstel ? len : len + 0.5,
        9,
      );
    if (dock)
      face(
        8,
        [
          p(0, -2.7, -0.025),
          p(0, 0.5, -0.025),
          p(len, 0.5, -0.025),
          p(len, -2.7, -0.025),
        ],
        "white",
        1,
        len / 3.2,
      );
    else if (!level)
      stripe(
        amstel ? 2.15 : weesp && width < 4 ? 2.65 : width / 2,
        -0.025,
        tunnel ? "#99a5bc" : amstel ? "#dfd2c2" : "white",
        amstel ? 0 : -width * 0.52,
        amstel ? len : len + width * 0.52,
        amstel || weesp ? 8 : major || width > 5 || bridge || tunnel ? 7 : 8,
      );
    if (len > 10 && !dock && !weesp && !amstel && !entry && !exit)
      for (const side of [-1, 1]) {
        if (level && !(side > 0 ? finish.leftWalk : finish.rightWalk)) continue;
        const w = (side * width) / 2;
        face(
          0,
          [
            p(3, w, -0.018),
            p(3, w + side * 0.14, -0.018),
            p(len - 3, w + side * 0.14, -0.018),
            p(len - 3, w, -0.018),
          ],
          "#b6b7b3",
        );
      }
    if (Math.min(y0, y1) < 0 && !tunnel) {
      // Retaining walls descend with the approach, meeting the bank at grade.
      for (const side of [-1, 1]) {
        const w = side * (width / 2 + 2.1);
        face(
          0,
          [
            p(0, w, -0.1),
            p(len, w, -0.1),
            p(len, w, Math.max(0, -y1) + 0.16),
            p(0, w, Math.max(0, -y0) + 0.16),
          ],
          "#847e74",
        );
      }
    }
    if (Math.max(y0, y1) > 0.05) {
      for (const side of [-1, 1]) {
        const w = side * (width / 2 + (bridge ? 0.5 : 2.1));
        face(
          0,
          [
            p(0, w, -0.05),
            p(len, w, -0.05),
            p(len, w, bridge ? -0.58 : -y1 - 0.14),
            p(0, w, bridge ? -0.58 : -y0 - 0.14),
          ],
          "#777d80",
        );
      }
    }
    if (bridge || (tunnel && Math.max(y0, y1) < -3)) {
      // Long viaducts span several tiles. Only the tile containing a pier
      // emits it, and leave the lower carriageways and their shoulders clear.
      if (bridge) {
        stripe(width / 2 + 0.5, -0.58, "#666765", 0, len);
        for (const l of bridgePiers(
          [x, z, X, Z, width, major, bridge, tunnel, y0, y1],
          tile.r,
          key,
        )) {
          const h = p(l, 0, 0)[1];
          for (const [low, high, r, s] of [
            [-h - 0.2, -1.7, 0.98, 1.15],
            [-1.7, -0.53, 1.15, width * 0.47],
          ]) {
            const corner = (k: number, t: number, radius: number) =>
              p(
                l + Math.sin((k * Math.PI) / 4) * radius,
                Math.cos((k * Math.PI) / 4) * radius,
                t,
              );
            for (let k = 0; k < 8; k++)
              face(
                0,
                [
                  corner(k, low, r),
                  corner(k + 1, low, r),
                  corner(k + 1, high, s),
                  corner(k, high, s),
                ],
                "#93918c",
              );
          }
        }
      }
      for (const side of [-1, 1]) {
        const w = side * (width / 2 + 0.45);
        const top = bridge ? 0.8 : 5;
        face(
          0,
          [
            p(0, w, -0.35),
            p(len, w, -0.35),
            p(len, w, top - 0.12),
            p(0, w, top - 0.12),
          ],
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
      if (tunnel && Math.max(y0, y1) < -5) {
        stripe(width / 2 + 0.5, 5, "#404a56", 0, len);
        for (const sign of [-1, 1]) {
          const wall = sign * (width / 2 + 0.42);
          face(
            0,
            [
              p(0, wall, 0.72),
              p(len, wall, 0.72),
              p(len, wall, 0.87),
              p(0, wall, 0.87),
            ],
            "#e5ba6b",
          );
          for (let l = 2; l < len - 1; l += 12) {
            const end = Math.min(l + 3.5, len);
            face(
              0,
              [
                p(l, wall, 3.8),
                p(end, wall, 3.8),
                p(end, wall, 4.12),
                p(l, wall, 4.12),
              ],
              "#fff4cf",
            );
            face(
              0,
              [
                p(l, wall, 0),
                p(l + 0.14, wall, 0),
                p(l + 0.14, wall, 4.95),
                p(l, wall, 4.95),
              ],
              "#898f94",
            );
          }
        }
      }
    }
    const cycleSpace = level
      ? Number(finish.leftLane) + Number(finish.rightLane)
      : 0;
    if (oneWay && len > 18 && major && !finish?.motorway) {
      const m = len / 2;
      const offset = cycleSpace === 1 ? (finish?.leftLane ? -0.8 : 0.8) : 0;
      const arrow = (l: number, w: number) => p(m + l, w + offset, -0.007);
      face(
        0,
        [
          arrow(-1.6, -0.13),
          arrow(-1.6, 0.13),
          arrow(0.18, 0.13),
          arrow(0.18, -0.13),
        ],
        "#e4e0ce",
      );
      face(
        0,
        [arrow(0.18, -0.55), arrow(1.42, 0), arrow(0.18, 0.55)],
        "#e4e0ce",
        1,
        1,
        [0, 1, 2],
      );
    } else if (
      !finish?.brick &&
      !cycleSpace &&
      width >= 5.6 &&
      !weesp &&
      !amstel &&
      !noord &&
      !sloter
    )
      for (let l = entry ? 7 : 1; l < len - (exit ? 6 : 0); l += 6)
        stripe(
          0.065,
          -0.01,
          "#fcf3d9",
          l,
          Math.min(l + 2.6, len - (exit ? 6 : 0)),
        );
  }
  const treesAt = [...tile.t];
  const shrubs: Point[] = [];
  sites.forEach(([x, z], site) => {
    if (key !== `${Math.floor(x / 512)}_${Math.floor(z / 512)}`) return;
    treesAt.push(...planted[site]);
    const pos = (u: number, v: number, h: number) => {
      const [a, b] = at(site, u, v);
      return [a, h, b];
    };
    const strip = (
      u: number,
      v: number,
      w: number,
      l: number,
      mat: number,
      color = "white",
      y = -0.012,
    ) =>
      face(
        mat,
        [
          pos(u, v, y),
          pos(u + w, v, y),
          pos(u + w, v + l, y),
          pos(u, v + l, y),
        ],
        color,
        mat === 16 ? 1 : w / 3,
        mat === 16 ? 1 : l / 3,
      );
    const row = (
      u: number,
      v: number,
      count: number,
      step: number,
      bush = false,
    ) => {
      for (let i = 0; i < count; i++)
        (bush ? shrubs : treesAt).push(
          at(site, u + Math.sin(i * 17) * 0.35, v + i * step),
        );
    };
    function disk(
      u: number,
      v: number,
      h: number,
      r: number,
      color: string,
      vertical = false,
    ) {
      const rim = (i: number) => {
        const angle = (i * Math.PI) / 12,
          d = r * Math.sin(angle);
        return pos(
          u + r * Math.cos(angle),
          v + (vertical ? 0 : d),
          h + (vertical ? d : 0),
        );
      };
      for (let i = 0; i < 24; i++)
        face(0, [pos(u, v, h), rim(i), rim(i + 1)], color, 1, 1, [0, 1, 2]);
    }
    function post(u: number, v: number, h: number, r: number, color: string) {
      const point = (i: number, y: number) =>
        pos(
          u + r * Math.cos((i * Math.PI) / 5),
          v + r * Math.sin((i * Math.PI) / 5),
          y,
        );
      for (let i = 0; i < 10; i++)
        face(
          0,
          [point(i, 0), point(i + 1, 0), point(i + 1, h), point(i, h)],
          color,
        );
    }
    function grate(u: number, v: number) {
      strip(u, v, 0.63, 0.54, 0, "#61666a", 0.009);
      for (let j = 0; j < 8; j++)
        strip(
          u + 0.045,
          v + 0.035 + j * 0.061,
          0.54,
          0.026,
          0,
          "#353e44",
          0.012,
        );
      for (let j = 0; j < 4; j++)
        strip(u + 0.1 + j * 0.14, v + 0.03, 0.016, 0.48, 0, "#868989", 0.014);
    }
    // Thin metal rims and frames share the street furniture draw call.
    function bicycle(u: number, v: number) {
      const pt = (z: number, y: number) => pos(u + 0.13 * z, v + z, y);
      for (const axle of [-0.54, 0.54]) {
        const rim = (i: number, r: number) =>
          pt(
            axle + r * Math.cos((i * Math.PI) / 9),
            0.35 + r * Math.sin((i * Math.PI) / 9),
          );
        for (let i = 0; i < 18; i++)
          face(
            0,
            [rim(i, 0.35), rim(i, 0.315), rim(i + 1, 0.315), rim(i + 1, 0.35)],
            "#272d32",
          );
      }
      for (const [a, b, c, d] of [
        [-0.54, 0.35, 0, 0.29],
        [0, 0.29, 0.45, 0.86],
        [-0.54, 0.35, -0.1, 0.85],
        [-0.1, 0.85, 0, 0.29],
        [-0.1, 0.8, 0.45, 0.86],
        [0.54, 0.35, 0.4, 1.08],
        [-0.22, 0.91, 0.01, 0.91],
        [0.28, 1.06, 0.5, 1.06],
      ]) {
        const len = Math.hypot(c - a, d - b),
          x = (0.036 * (d - b)) / len,
          y = (0.036 * (a - c)) / len;
        face(
          0,
          [pt(a, b), pt(c, d), pt(c + x, d + y), pt(a + x, b + y)],
          "#303d46",
        );
      }
    }
    if (site === 0) {
      // The right facade photograph already includes the parked bicycle.
      for (const u of [-1.84, 1.34])
        for (let i = 0; i < 44; i++) {
          const v = 1 + i * 0.56 + 0.24 * Math.cos(i * 13);
          strip(
            u - 0.04,
            v,
            0.035 + 0.06 * Math.abs(Math.sin(i)),
            0.12 + 0.25 * Math.abs(Math.sin(i * 9)),
            0,
            i % 3 ? "#646e43" : "#404b34",
            0.012,
          );
        }
      row(3.55, 7, 9, 3, true);
      row(-3.3, 15, 7, 2.7, true);
      strip(-1.83, -3, 3.17, 34, 17, "white", -0.006);
      disk(-0.25, 9.3, 0.005, 0.23, "#41413f");
      for (const v of [1, 3, 5]) {
        post(2.64, v, 9, 0.042, "#d2d5d9");
        for (const y of [1.2, 3, 4.2, 6])
          face(
            0,
            [
              pos(2.58, v - 0.06, y),
              pos(2.58, v + 0.06, y),
              pos(2.58, v + 0.06, y + 0.09),
              pos(2.58, v - 0.06, y + 0.09),
            ],
            "#985454",
          );
      }
      for (const y of [0, 3, 6]) {
        strip(2.56, 0.5, 1.12, 4.6, 0, "#77777a", y + 2.96);
        for (const v of [1, 3])
          face(
            0,
            [
              pos(2.62, v, y),
              pos(2.62, v + 0.07, y),
              pos(2.62, v + 2, y + 2.95),
              pos(2.62, v + 1.93, y + 2.95),
            ],
            "#adb2b4",
          );
      }
      for (const y of [1.2, 3, 4.2, 6, 7.2, 9])
        face(
          0,
          [
            pos(2.6, 0.5, y),
            pos(2.6, 5, y),
            pos(2.6, 5, y + 0.075),
            pos(2.6, 0.5, y + 0.075),
          ],
          "#aaaeb1",
        );
      for (const u of [-2.01, 1.34]) {
        strip(u - 0.06, -1, 0.3, 32, 14, "white", 0.003);
        strip(u, -1, 0.18, 32, 9, "#d7dcde", 0.085);
        for (const edge of [u, u + 0.18])
          face(
            0,
            [
              pos(edge, -1, 0),
              pos(edge, 31, 0),
              pos(edge, 31, 0.085),
              pos(edge, -1, 0.085),
            ],
            "#696b69",
          );
      }
    } else if (site === 1) {
      strip(7, -8, 17, 42, 6, "white", -0.074);
      strip(-7.8, -7, 14.8, 43, 8, "#bbbcb8", -0.009);
      strip(-2.55, -7, 4.3, 43, 8, "#dfd2c2", 0.006);
      for (const [u, start, len] of [
        [-2.6, 1, 9],
        [-2.6, 18, 11],
        [1.75, 1, 11],
        [1.75, 16, 15],
      ]) {
        strip(u, start, 0.065, len, 0, "#b1b1a6", 0.009);
        for (const v of [start, start + len])
          strip(u, v, Math.sign(u) * 2.5, 0.07, 0, "#b1b1a6", 0.009);
      }
      // Roof cap, raised cabin and mooring piles on the mapped barge.
      strip(8.84, 7.36, 5, 21.9, 0, "#41474a", 1.91);
      strip(9.32, 12.4, 3.8, 9.3, 0, "#c7c4b8", 2.93);
      for (const u of [9.5, 12.94]) {
        face(
          0,
          [
            pos(u, 12.5, 1.86),
            pos(u, 21.6, 1.86),
            pos(u, 21.6, 2.9),
            pos(u, 12.5, 2.9),
          ],
          "#d6d4c4",
        );
        for (let j = 0; j < 7; j++) {
          const v = 12.65 + j * 1.28;
          face(
            0,
            [
              pos(u - 0.02, v, 2),
              pos(u - 0.02, v + 1.14, 2),
              pos(u - 0.02, v + 1.14, 2.78),
              pos(u - 0.02, v, 2.78),
            ],
            "#364953",
          );
        }
      }
      for (const v of [12.5, 21.6])
        face(
          0,
          [
            pos(9.5, v, 1.85),
            pos(12.94, v, 1.85),
            pos(12.94, v, 2.91),
            pos(9.5, v, 2.91),
          ],
          "#858d87",
        );
      for (const v of [8, 17, 28]) post(8.45, v, 1.45, 0.105, "#48433c");
      row(6.76, 8, 5, 1.45, true);
      strip(1.2, 9, 7, 9, 16, "white", 0.019);
      row(7, 16, 7, 2, true);
      row(-7.4, 12, 7, 3, true);
    } else if (site === 2) {
      grate(-1, 8.1);
      bicycle(-5.65, 11.4);
      bicycle(-6.1, 12.2);
      for (let i = 0; i < 26; i++)
        shrubs.push(at(site, 7 + i * 1.3, 39 + Math.cos(i) * 2));
      strip(3, 10, 26, 29, 14, "white", -0.066);
      for (let i = 0; i < 5; i++) {
        const v = 10 + i * 0.7;
        for (const u of [-6.4, -5.45]) post(u, v, 0.85, 0.025, "#52595b");
        face(
          0,
          [
            pos(-6.4, v, 0.8),
            pos(-5.45, v, 0.8),
            pos(-5.45, v, 0.85),
            pos(-6.4, v, 0.85),
          ],
          "#52595b",
        );
      }
      row(6, 1, 55, 1.3, true);
      row(-8, 1, 34, 1.5, true);
      for (const v of [8, 33]) {
        face(
          0,
          [
            pos(-4.9, v, 0),
            pos(-4.76, v, 0),
            pos(-4.76, v, 6.1),
            pos(-4.9, v, 6.1),
          ],
          "#777b7e",
        );
        face(
          0,
          [
            pos(-4.9, v, 6),
            pos(-3.35, v, 6),
            pos(-3.35, v, 6.12),
            pos(-4.9, v, 6.12),
          ],
          "#4b555b",
        );
      }
      for (const u of [-2.7, 2.2]) {
        strip(u, 2, 1.6, 28, 7);
        for (let i = 3; i < 30; i += 4)
          strip(u < 0 ? u + 1 : u, i, 0.1, 1.8, 0, "#bcbdb7", 0.002);
      }
    } else if (site === 3) {
      strip(7.5, -4, 11, 36, 9, "white", -0.019);
      strip(8.6, 1, 1.3, 30, 14, "white", -0.005);
      for (let i = 0; i < 10; i++)
        post(10.3, 2 + i * 2.6, 0.69, 0.095, i % 3 ? "#94999a" : "#555e61");
      strip(-4.3, 1, 7, 9, 16, "white", 0.055);
      strip(-3.2, 15, 6, 8, 16, "white", 0.055);
      row(-7, 1, 36, 1.45, true);
      row(-9, 2, 34, 1.6, true);
      disk(2.55, 8.88, 1.8, 0.25, "#343c40", true);
      disk(2.55, 8.87, 1.8, 0.22, "#a1a7a5", true);
      for (let i = 0; i < 16; i++) {
        const arc = (j: number, r: number, y: number) =>
          pos(
            2.65 + r * Math.cos((j * Math.PI) / 16),
            10 + r * Math.sin((j * Math.PI) / 16),
            y,
          );
        face(
          14,
          [pos(2.65, 10, 0.02), arc(i, 1, 0.02), arc(i + 1, 1, 0.02)],
          "white",
          1,
          1,
          [0, 1, 2],
        );
        face(
          0,
          [
            arc(i, 1, 0.09),
            arc(i, 1.1, 0.09),
            arc(i + 1, 1.1, 0.09),
            arc(i + 1, 1, 0.09),
          ],
          "#b9b9b5",
        );
        face(
          0,
          [
            arc(i, 1.1, 0),
            arc(i, 1.1, 0.09),
            arc(i + 1, 1.1, 0.09),
            arc(i + 1, 1.1, 0),
          ],
          "#767778",
        );
      }
      strip(-2.2, -4, 9.7, 19, 7);
      strip(-6, -5, 2.7, 65, 8, "#de9d90");
      strip(1.65, -4, 2, 14, 14, "white", 0.02);
      strip(2.4, 20, 1.6, 27, 14, "white", 0.02);
      for (const u of [1.55, 3.65]) strip(u, -4, 0.1, 14, 0, "#cccac7", 0.045);
      for (let i = 0; i < 9; i++)
        strip(-1.6 + i * 0.36, 4, 0.13, i % 2 ? 1.1 : 2.1, 0, "#fafafa", 0.01);
      row(3, 22, 12, 1.5, true);
      for (const h of [0, 0.9])
        for (const axis of [0, 1]) {
          const pole = (s: number, y: number) =>
            pos(2.55 + s * axis, 9 + s * (1 - axis), y);
          face(
            0,
            [
              pole(-0.09, h),
              pole(0.09, h),
              pole(0.09, h + 0.9),
              pole(-0.09, h + 0.9),
            ],
            h ? "#e7e6df" : "#f3bf15",
          );
        }
    } else {
      grate(-1.3, 4.8);
      strip(-6.5, 4, 6, 8, 16, "white", 0.096);
      post(3.9, 10, 3.45, 0.055, "#535859");
      face(
        0,
        [
          pos(3.9, 10, 3.1),
          pos(4.95, 9.25, 3.1),
          pos(4.95, 9.25, 3.38),
          pos(3.9, 10, 3.38),
        ],
        "#325785",
      );
      for (const u of [-15.05, 3.25])
        strip(u, -4, 13, 13.5, 14, "white", -0.008);
      strip(-23, 17.8, 46, 3.8, 8);
      for (let i = -22; i < 24; i += 2) shrubs.push(at(site, i, 24));
      strip(-2.05, -2, 5.3, 14.5, 8, "#939ca0", -0.003);
      strip(-28, 12.5, 58, 5.3, 8, "#939ca0", -0.002);
      for (const sign of [-1, 1]) {
        const edge = 0.6 + sign * 2.65;
        for (let j = 0; j < 130; j++) {
          const u = edge - sign * (0.03 + 0.36 * Math.sin(j * 18) ** 6),
            v = 2 + j * 0.057;
          face(
            0,
            [
              pos(u, v, 0.006),
              pos(u + 0.044, v + 0.016, 0.006),
              pos(u + 0.022, v + 0.068, 0.006),
            ],
            ["#b19354", "#786434", "#cdad6e"][j % 3],
            1,
            1,
            [0, 1, 2],
          );
        }
        strip(edge, -4, sign * 1.65, 13.5, 9, "#929797", 0.065);
        strip(edge, -4, sign * 0.15, 13.5, 0, "#898881", 0.08);
        face(
          0,
          [
            pos(edge, -4, 0),
            pos(edge, 9.5, 0),
            pos(edge, 9.5, 0.08),
            pos(edge, -4, 0.08),
          ],
          "#515351",
        );
        strip(0.6 + sign * 5.65, 10.85, sign * 17, 1.65, 9, "#929797", 0.065);
        strip(0.6 + sign * 5.65, 12.35, sign * 17, 0.15, 0, "#898881", 0.08);
        for (let i = 0; i < 10; i++) {
          const curb = (n: number, r: number, y = 0.08) =>
            pos(
              0.6 + sign * (5.65 - r * Math.cos((n * Math.PI) / 20)),
              9.5 + r * Math.sin((n * Math.PI) / 20),
              y,
            );
          face(
            9,
            [
              curb(i, 1.35, 0.065),
              curb(i, 2.85, 0.065),
              curb(i + 1, 2.85, 0.065),
              curb(i + 1, 1.35, 0.065),
            ],
            "#929797",
            0.5,
            0.14,
          );
          face(
            0,
            [curb(i, 3, 0), curb(i + 1, 3, 0), curb(i + 1, 3), curb(i, 3)],
            "#515351",
          );
          face(
            0,
            [curb(i, 3), curb(i, 2.85), curb(i + 1, 2.85), curb(i + 1, 3)],
            "#898881",
          );
          face(
            8,
            [pos(edge, 12.5, 0.002), curb(i, 3, 0.002), curb(i + 1, 3, 0.002)],
            "#939ca0",
            1,
            1,
            [0, 1, 2],
          );
        }
      }
    }
  });
  if (shrubs.length) {
    for (const angle of [0, Math.PI / 2]) {
      const mesh = new T.InstancedMesh(
        new T.PlaneGeometry(2.35, 1.7),
        materials[5],
        shrubs.length,
      );
      shrubs.forEach(([x, z], i) =>
        mesh.setMatrixAt(
          i,
          new T.Matrix4()
            .makeRotationY(x + angle)
            .scale(
              new T.Vector3(1 + 0.22 * Math.cos(x), 1 + 0.23 * Math.sin(z), 1),
            )
            .setPosition(x, 0.65, z),
        ),
      );
      mesh.castShadow = true;
      group.add(mesh);
    }
  }
  function emit(i: number, b: ReturnType<typeof batch>, small = false) {
    if (b.pos.length) {
      const geo = new T.BufferGeometry();
      geo.setIndex(b.indices);
      geo.setAttribute("position", new T.Float32BufferAttribute(b.pos, 3));
      if (i !== 12 && i !== 13 && i !== 14 && i !== 16 && i !== 17)
        geo.setAttribute(
          "color",
          new T.Uint8BufferAttribute(
            Uint8Array.from(b.colors, (v) => Math.round(v * 255)),
            3,
            true,
          ),
        );
      if (i !== 0)
        geo.setAttribute("uv", new T.Float32BufferAttribute(b.uv, 2));
      geo.computeVertexNormals();
      geo.setAttribute(
        "normal",
        new T.Int8BufferAttribute(
          Int8Array.from(geo.attributes.normal.array, (v) =>
            Math.round(v * 127),
          ),
          3,
          true,
        ),
      );
      const mesh = new T.Mesh(geo, materials[i]);
      if (small) {
        geo.computeBoundingSphere();
        mesh.userData.trim = true;
      }
      mesh.castShadow = [1, 2, 3, 10, 11, 12, 13, 15, 18].includes(i);
      mesh.receiveShadow = i !== 16;
      group.add(mesh);
    }
  }
  for (const [i, b] of batches.entries()) emit(i, b);
  for (const b of trim.values()) emit(0, b, true);
  if (treesAt.length) {
    const m = new T.Matrix4();
    for (const [geo, y] of [
      [new T.CylinderGeometry(0.11, 0.21, 4, 8), 2],
      [new T.PlaneGeometry(8.2, 7.5), 5.7],
      [new T.PlaneGeometry(7.8, 7.2).rotateY(Math.PI / 2), 5.55],
    ] as const) {
      const trees = new T.InstancedMesh(
        geo,
        materials[y === 2 ? 4 : 5],
        treesAt.length,
      );
      treesAt.forEach(([x, z], i) => {
        const s = 1 + 0.48 * Math.abs(Math.sin(x + z));
        const width = y === 2 ? s : s * (0.86 + 0.22 * Math.cos(z + y * 7)),
          height = s * (1 + 0.18 * Math.sin(x * 3));
        const lift =
          y !== 2 && Math.hypot(x - sites[4][0], z - sites[4][1]) < 14
            ? 0.82
            : 0;
        trees.setMatrixAt(
          i,
          m
            .makeRotationY(x + (y === 5.55 ? 0.28 * Math.sin(z) : 0))
            .multiply(
              new T.Matrix4().makeRotationZ(
                (y === 2 ? 0.065 : 0.125) * Math.sin(z + y * 9),
              ),
            )
            .scale(new T.Vector3(width, height, width))
            .setPosition(x, y * height + lift, z),
        );
      });
      trees.castShadow = true;
      group.add(trees);
    }
  }
  return { group, entrancesAt: new Float32Array(entrancesAt) };
}
export function cityView(
  canvas: HTMLCanvasElement,
  versions: Record<string, string>,
  events: Event[],
) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true }),
    camera = new T.PerspectiveCamera(64, 1, 0.15, 750),
    scene = new T.Scene();
  const mobile =
    matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
  const budget = new FrameBudget();
  const resize = () => {
    renderer.setDrawingBufferSize(
      innerWidth,
      innerHeight,
      pixelRatio(innerWidth, innerHeight, devicePixelRatio, mobile) *
        budget.scale,
    );
    canvas.style.width = innerWidth + "px";
    canvas.style.height = innerHeight + "px";
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  resize();
  addEventListener("resize", resize);
  const sky = skyDome();
  scene.add(sky);
  const models = [false, true].map((estate) => ({
    near: commuterGeometry(estate, true),
    far: commuterGeometry(estate, false),
  }));
  const finishes = paints.map((color) => commuterMaterial(color).material);
  const shade = new T.Mesh(
    new T.PlaneGeometry(3, 5.4),
    new T.MeshBasicMaterial({
      map: contactShadow(),
      opacity: 0.8,
      transparent: true,
      depthWrite: false,
    }),
  );
  const parked: {
    car: T.Mesh;
    model: (typeof models)[number];
    footprint: T.Mesh;
  }[] = [];
  for (const [
    i,
    {
      p: [x, z],
      a,
    },
  ] of parking.entries()) {
    const model = models[i % models.length],
      car = new T.Mesh(model.near, finishes[i % finishes.length]);
    car.position.set(x, -0.025, z);
    car.rotation.y = a;
    car.receiveShadow = true;
    car.castShadow = true;
    scene.add(car);
    const footprint = shade.clone();
    footprint.rotation.set(-Math.PI / 2, a, 0, "YXZ");
    footprint.position.set(x, 0.012, z);
    scene.add(footprint);
    parked.push({ car, model, footprint });
  }
  scene.fog = new T.FogExp2("#b9ccdb", 0.00325);
  const sun = new T.DirectionalLight("#fff0d6", 3.95);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  sun.castShadow = true;
  const shadowSize = mobile ? 1024 : 1536;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(sun.shadow.camera, {
    left: -44,
    right: 44,
    top: 44,
    bottom: -44,
    near: 1,
    far: 180,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.045;
  sun.shadow.bias = -0.00015;
  scene.add(sun, sun.target, new T.HemisphereLight("#e1efff", "#c1afa0", 1.78));
  const ground = streetSurface("grass");
  // Keep the UV range small. Snap by whole texture periods so the pattern
  // stays anchored in world coordinates even on mobile GPUs.
  ground.repeat.set(128, 128);
  ground.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const grass = new T.Mesh(
    new T.PlaneGeometry(1280, 1280, 16, 16),
    new T.MeshLambertMaterial({ map: ground }),
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.1;
  grass.receiveShadow = true;
  scene.add(grass);
  const materials = [null, frontage(0), null, null].map((map) => {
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
  const trunk = bark();
  trunk.repeat.y = 3;
  materials.push(
    new T.MeshLambertMaterial({ map: trunk }),
    new T.MeshLambertMaterial({
      map: crown(),
      alphaTest: 0.42,
      side: T.DoubleSide,
    }),
    ...[
      streetSurface("water"),
      streetSurface("road"),
      streetSurface("pavers"),
      streetSurface("walk"),
      frontage(1),
      frontage(2),
    ].map(
      (map) =>
        new T.MeshLambertMaterial({
          map,
          vertexColors: true,
          side: T.DoubleSide,
        }),
    ),
  );
  const atlases = ["docklands", "streets"].map((name) => ({
    name,
    material: new T.MeshLambertMaterial({ side: T.DoubleSide }),
    users: 0,
    texture: null as T.Texture | null,
  }));
  materials.push(...atlases.map((a) => a.material));
  function atlasUsers(group: T.Group, delta: number) {
    for (const atlas of atlases) {
      const { material, name } = atlas;
      if (
        !group.children.some(
          (m) => m instanceof T.Mesh && m.material === material,
        )
      )
        continue;
      atlas.users += delta;
      if (!atlas.users) {
        atlas.texture?.dispose();
        atlas.texture = null;
        material.map = null;
        material.needsUpdate = true;
      } else if (!atlas.texture) {
        // Keep patterned walls while the municipal image loads or if it fails.
        material.map = materials[1].map;
        material.needsUpdate = true;
        const map = new T.TextureLoader().load(
          `amsterdam/${name}.webp`,
          (loaded) => {
            if (atlas.texture === loaded) material.map = loaded;
          },
        );
        map.colorSpace = T.SRGBColorSpace;
        map.anisotropy = Math.min(
          mobile ? 4 : 8,
          renderer.capabilities.getMaxAnisotropy(),
        );
        atlas.texture = map;
      }
    }
  }
  materials.push(
    new T.MeshLambertMaterial({
      map: streetSurface("grass"),
      side: T.DoubleSide,
    }),
    new T.MeshLambertMaterial({
      map: roofTiles(),
      vertexColors: true,
      side: T.DoubleSide,
    }),
  );
  materials.push(
    new T.MeshLambertMaterial({
      map: canopyShade(),
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
    }),
    new T.MeshLambertMaterial({
      map: materials[8].map,
      color: new T.Color(1.65, 1.74, 1.75),
      side: T.DoubleSide,
    }),
  );
  const fronts = materials[1].clone();
  materials.push(
    fronts,
    new T.MeshLambertMaterial({
      map: entrances(),
      side: T.DoubleSide,
      vertexColors: true,
    }),
  );
  new T.TextureLoader().load("amsterdam/fronts.webp", (texture) => {
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = 4;
    fronts.map = texture;
  });
  const nearbyWalls: Wall[] = [];
  const solidEdges: ReturnType<typeof body>[] = [],
    streetObstacles: ReturnType<typeof body>[] = [];
  // Road segments repeat across district boundaries. Each baked lamp has one
  // owner. Pool only visible-range poles so distant tiles add no draw calls.
  const lamps = (() => {
    const profile = [
      [0.115, 0],
      [0.115, 0.72],
      [0.064, 0.87],
      [0.047, 5.08],
      [0.34, 5.16],
      [0.34, 5.28],
      [0.22, 5.38],
      [0, 5.42],
    ];
    const geo = new T.LatheGeometry(
      profile.map(([r, y]) => new T.Vector2(r, y)),
      6,
    );
    const colors: number[] = [];
    const iron = new T.Color("#36444b"),
      glass = new T.Color("#e3e1cf");
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const c = y > 5.1 && y < 5.3 ? glass : iron;
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    const mesh = new T.InstancedMesh(geo, materials[0], 192);
    mesh.count = 0;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  })();
  // Pool surveyed vegetation across district boundaries. Rebuild only after
  // moving, streaming or travelling. Keep trunks for every nearby solid tree.
  const treeForms = [
    new T.CylinderGeometry(0.11, 0.21, 4, 6, 1, true),
    new T.PlaneGeometry(8.2, 7.5),
    new T.PlaneGeometry(7.8, 7.2).rotateY(Math.PI / 2),
  ].map((geo, i) => {
    const mesh = new T.InstancedMesh(geo, materials[i ? 5 : 4], 1500);
    mesh.count = 0;
    mesh.castShadow = true;
    scene.add(mesh);
    return mesh;
  });
  // Pool the closest surveyed cars. Their bodywork shares the same geometry
  // as traffic. Never cull the solid cars nearest the driver by view angle.
  const capacity = 64;
  const curbMaterial = commuterMaterial().material;
  const curbCars = models.flatMap(({ near, far }) =>
    [near, far].map((geometry) => {
      const mesh = new T.InstancedMesh(geometry, curbMaterial, capacity);
      mesh.castShadow = geometry === near;
      mesh.count = 0;
      mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    }),
  );
  const curbShadows = new T.InstancedMesh(
    shade.geometry,
    shade.material,
    capacity,
  );
  scene.add(curbShadows);
  // Surveyed bays often extend beyond the generated sidewalk. Give the
  // entire parked footprint a paved base, including perpendicular bays.
  const bayGeometry = new T.PlaneGeometry(2.12, 4.14);
  bayGeometry.setAttribute(
    "color",
    new T.Uint8BufferAttribute(new Uint8Array(12).fill(174), 3, true),
  );
  const bayPaving = new T.InstancedMesh(bayGeometry, materials[8], capacity);
  scene.add(bayPaving);
  const canopyShadows = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    materials[16],
    90,
  );
  scene.add(canopyShadows);
  const instance = new T.Object3D();
  // Tiny front gardens and bicycles sit flush against nearby exterior walls.
  // Only collect candidate walls while the camera collision cache is refreshed.
  const gardens = new T.InstancedMesh(
    new T.PlaneGeometry(3, 1.5),
    new T.MeshLambertMaterial({
      map: streetGarden(),
      side: T.DoubleSide,
      alphaTest: 0.42,
    }),
    80,
  );
  gardens.receiveShadow = true;
  scene.add(gardens);
  function dressWalls() {
    gardens.count = 0;
    solidEdges.length = streetObstacles.length = 0;
    const blockers: ReturnType<typeof body>[] = [];
    const polygons: Point[][][] = [];
    const close = (x: number, z: number, r = 28) =>
      Math.abs(x - wallX) < r && Math.abs(z - wallZ) < r;
    for (const {
      p: [x, z],
      a,
    } of parking)
      if (close(x, z)) {
        const bay = streetBody(x, z, a);
        blockers.push(bay);
        streetObstacles.push(bay);
      }
    function segment(
      x: number,
      z: number,
      u: number,
      v: number,
      w: number,
      extra: number,
    ) {
      const length = Math.hypot(u - x, v - z);
      const a = (x + u) / 2,
        b = (z + v) / 2;
      if (close(a, b, 28 + length / 2 + w + extra))
        blockers.push(
          body(a, b, Math.atan2(u - x, v - z), w, length / 2 + extra),
        );
    }
    for (const [key, { data, entrancesAt }] of chunks) {
      // Water is clipped to tile boundaries and street furniture has a single
      // owner. Include neighbouring tiles before the driver reaches the seam.
      const [i, j] = key.split("_").map(Number);
      if (!close(i * 512 + 256, j * 512 + 256, 256 + 64)) continue;
      // Leave a clear approach to doorways, including along district seams.
      for (let i = 0; i < entrancesAt.length; i += 4) {
        const x = entrancesAt[i],
          z = entrancesAt[i + 1];
        if (close(x, z))
          blockers.push(
            body(x, z, entrancesAt[i + 2], 0.86, entrancesAt[i + 3] + 0.15),
          );
      }
      for (const [x, z, a] of data.bays ?? [])
        if (close(x, z)) {
          const bay = streetBody(x, z, a);
          blockers.push(bay);
          streetObstacles.push(bay);
        }
      for (const points of [data.t, data.canopy ?? [], data.lamps ?? []])
        for (const [x, z] of points)
          if (close(x, z)) blockers.push(body(x, z, 0, 0.33, 0.33));
      for (const [x, z, u, v, w, , bridge, tunnel, y, h] of data.r)
        if (!bridge && !tunnel && Math.min(y, h) < 1.5)
          segment(x, z, u, v, w / 2, w * 0.52);
      for (const [x, z, u, v, k] of data.paths ?? [])
        segment(x, z, u, v, [0.85, 1.42, 2.4][k], 0.32);
      for (const [x, z, u, v] of data.walks ?? [])
        segment(x, z, u, v, 0.85, 0.32);
      for (const [x, z, u, v, rail] of data.quays ?? []) {
        segment(x, z, u, v, 0.28, 0);
        const half = Math.hypot(u - x, v - z) / 2;
        if (rail && close((x + u) / 2, (z + v) / 2, 28 + half))
          streetObstacles.push(
            body((x + u) / 2, (z + v) / 2, Math.atan2(u - x, v - z), 0, half),
          );
      }
      for (const rings of data.w) if (rings[0]?.length) polygons.push(rings);
    }
    for (const [a, b, dx, dz] of nearbyWalls) {
      segment(a, b, a + dx, b + dz, 0.04, 0);
      solidEdges.push(
        body(
          a + dx / 2,
          b + dz / 2,
          Math.atan2(dx, dz),
          0,
          Math.hypot(dx, dz) / 2,
        ),
      );
    }
    for (const [a, b, dx, dz, h] of nearbyWalls) {
      const length = Math.hypot(dx, dz);
      if (
        h < 4 ||
        length < 4.2 ||
        sites.some(([u, v]) => Math.hypot(a - u, b - v) < 58)
      )
        continue;
      const seed = Math.abs(Math.round(a * 13 + b * 47));
      if (seed % 4 === 0) continue;
      for (let s = 2.65; s < length - 1.42; s += 13 + (seed % 12)) {
        const x = a + (dx * s - dz * 0.32) / length,
          z = b + (dz * s + dx * 0.32) / length;
        if (Math.hypot(x - wallX, z - wallZ) > 21) continue;
        const scale = 0.92 + 0.1 * Math.sin(s + a);
        const garden = body(x, z, Math.atan2(dx, dz), 0.19, 1.5 * scale);
        if (
          blockers.some((other) => contact(garden, other)) ||
          polygons.some((rings) => wallContact(garden, rings))
        )
          continue;
        blockers.push(garden);
        instance.rotation.set(0, Math.atan2(-dz, dx), 0);
        instance.position.set(x, scale * 0.75 - 0.09, z);
        instance.scale.set(seed % 2 ? scale : -scale, scale, 1);
        instance.updateMatrix();
        gardens.setMatrixAt(gardens.count++, instance.matrix);
        if (gardens.count === 80) break;
      }
      if (gardens.count === 80) break;
    }
    gardens.instanceMatrix.needsUpdate = true;
    gardens.computeBoundingSphere();
  }
  let curbX = Infinity,
    curbZ = Infinity,
    curbAngle = 0,
    curbFocal = 0;
  function updateCurbs(x: number, z: number, angle: number, focal: number) {
    if (
      treeX !== Infinity &&
      Math.hypot(curbX - x, curbZ - z) < 3 &&
      Math.abs(angle - curbAngle) < 0.22 &&
      Math.abs(focal - curbFocal) < 40
    )
      return;
    curbX = x;
    curbZ = z;
    curbAngle = angle;
    curbFocal = focal;
    const cars: [number, number, number, number][] = [];
    for (const { data } of chunks.values())
      for (const [u, v, a] of data.bays ?? []) {
        const d = (x - u) ** 2 + (z - v) ** 2;
        if (
          d < 18 ** 2 ||
          (d < 155 ** 2 &&
            (u - x) * Math.sin(angle) + (v - z) * Math.cos(angle) > 0)
        )
          cars.push([d, u, v, a]);
      }
    cars.sort((a, b) => a[0] - b[0]);
    curbShadows.count = 0;

    for (const mesh of curbCars) mesh.count = 0;
    for (const [d, u, v, a] of cars.slice(0, capacity)) {
      const style = bayStyle(u, v);
      const close =
        d < 10 ** 2 || (curbShadows.count < 9 && d < (focal * 0.04) ** 2);
      const mesh = curbCars[(style % 2) * 2 + (close ? 0 : 1)];
      mesh.setColorAt(mesh.count, paints[(style >>> 1) % paints.length]);
      instance.position.set(u, -0.028, v);
      instance.scale.set(1, 1, 1);
      instance.rotation.set(0, a, 0, "YXZ");
      instance.updateMatrix();
      mesh.setMatrixAt(mesh.count++, instance.matrix);
      instance.position.y = 0.008;
      instance.scale.set(1, 1, 1);
      instance.rotation.set(-Math.PI / 2, a, 0, "YXZ");
      instance.updateMatrix();
      curbShadows.setMatrixAt(curbShadows.count, instance.matrix);
      // Below street markings and tyres, above the generated sidewalk.
      instance.matrix.setPosition(u, -0.039, v);
      bayPaving.setMatrixAt(curbShadows.count++, instance.matrix);
    }
    for (const mesh of curbCars)
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    bayPaving.count = curbShadows.count;
    for (const mesh of [...curbCars, curbShadows, bayPaving]) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }
  let treeX = Infinity,
    treeZ = Infinity;
  function updateTrees(x: number, z: number) {
    if (Math.hypot(treeX - x, treeZ - z) < 12) return;
    treeX = x;
    treeZ = z;
    const poles: [number, number, number][] = [];
    const nearby: [number, number, number, number][] = [];
    for (const { data } of chunks.values()) {
      for (const [u, v] of data.lamps ?? []) {
        const distance = (u - x) ** 2 + (v - z) ** 2;
        if (distance < 225 ** 2) poles.push([distance, u, v]);
      }
      for (const [u, v, h] of data.canopy ?? []) {
        const distance = (u - x) ** 2 + (v - z) ** 2;
        if (distance < Math.min(350, 120 + h * 16) ** 2)
          nearby.push([distance, u, v, h]);
      }
    }
    poles.sort((a, b) => a[0] - b[0]);
    lamps.count = Math.min(lamps.instanceMatrix.count, poles.length);
    const matrix = new T.Matrix4();
    for (let i = 0; i < lamps.count; i++)
      lamps.setMatrixAt(i, matrix.makeTranslation(poles[i][1], 0, poles[i][2]));
    lamps.instanceMatrix.needsUpdate = true;
    lamps.computeBoundingSphere();
    nearby.sort((a, b) => a[0] - b[0]);
    canopyShadows.count = 0;
    for (const [d, u, v, h] of nearby) {
      if (d > 58 ** 2 || canopyShadows.count === 90) break;
      instance.position.set(u - h * 0.28, -0.006, v + h * 0.19);
      instance.rotation.set(-Math.PI / 2, u, 0, "YXZ");
      instance.scale.set(6 + h * 0.35, 5 + h * 0.35, 1);
      instance.updateMatrix();
      canopyShadows.setMatrixAt(canopyShadows.count++, instance.matrix);
    }
    canopyShadows.instanceMatrix.needsUpdate = true;
    canopyShadows.computeBoundingSphere();
    const m = new T.Matrix4(),
      scale = new T.Vector3(),
      tint = new T.Color();
    treeForms.forEach((mesh, i) => {
      mesh.count = 0;
      for (const [distance, u, v, h] of nearby) {
        if (
          mesh.count === mesh.instanceMatrix.count ||
          (!i && distance > 225 ** 2)
        )
          break;
        const height = Math.max(0.76, h / 9.3),
          width = i
            ? Math.sqrt(height) * (0.9 + 0.17 * Math.sin(v))
            : 1 + 0.48 * Math.abs(Math.sin(u + v));
        mesh.setMatrixAt(
          mesh.count,
          m
            .makeRotationY(u + 0.25 * i)
            .scale(scale.set(width, height, width))
            .setPosition(u, (i ? 5.7 : 2) * height, v),
        );
        if (i)
          mesh.setColorAt(
            mesh.count,
            tint.setHSL(
              0.18 + 0.05 * Math.sin(u),
              0.28,
              0.79 + 0.1 * Math.cos(v),
            ),
          );
        mesh.count++;
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
    renderer.shadowMap.needsUpdate = true;
  }
  let wallX = Infinity,
    wallZ = Infinity,
    arm = 10;
  const chunks = new Map<
      string,
      { group: T.Group; data: Tile; entrancesAt: Float32Array }
    >(),
    pending = new Set<string>(),
    retry = new Map<string, number>();
  let wanted: string[] = [];
  // One small orthophoto per streamed district, with the shared fine grain
  // of the fallback terrain. Keep water, paths and road decks above it.
  const fallbackGround = ground.clone();
  fallbackGround.repeat.set(52, 52);
  const fallbackLand = new T.MeshLambertMaterial({ map: fallbackGround });
  function terrain(
    group: T.Group,
    key: string,
    hash: string,
    land?: Point[][][],
  ) {
    const [i, j] = key.split("_").map(Number);
    const material = new T.MeshLambertMaterial({ color: 0xe6e5db });
    let geometry: T.BufferGeometry;
    if (land) {
      // Cut through the aerial plane only where the approach is exposed.
      // ShapeGeometry uses local coordinates as UVs; restore tile alignment.
      const shapes = land.map(([outer, ...holes]) => {
        const points = (loop: Point[]) =>
          loop.map(
            ([x, z]) => new T.Vector2(x - i * 512 - 256, j * 512 + 256 - z),
          );
        const shape = new T.Shape(points(outer));
        shape.holes = holes.map((loop) => new T.Path(points(loop)));
        return shape;
      });
      geometry = new T.ShapeGeometry(shapes);
      const uv = geometry.getAttribute("uv");
      for (let n = 0; n < uv.count; n++)
        uv.setXY(n, uv.getX(n) / 512 + 0.5, uv.getY(n) / 512 + 0.5);
    } else geometry = new T.PlaneGeometry(512, 512);
    // Keep the portal cutouts and a textured verge while imagery downloads,
    // including on LAN connections where an image request may fail.
    const mesh = new T.Mesh(geometry, fallbackLand);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(i * 512 + 256, -0.125, j * 512 + 256);
    mesh.receiveShadow = true;
    mesh.userData.terrain = material;
    group.add(mesh);
    material.onBeforeCompile = (shader) => {
      shader.uniforms.grain = { value: ground };
      shader.fragmentShader =
        "uniform sampler2D grain;\n" +
        shader.fragmentShader.replace(
          "#include <map_fragment>",
          `#include <map_fragment>
        vec3 textureGrain = texture2D(grain, vMapUv * 52.0).rgb;
        float vegetation = smoothstep(0.0, 0.04, diffuseColor.g - diffuseColor.r);
        vec3 base = mix(vec3(0.26,0.245,0.21), textureGrain, vegetation);
        diffuseColor.rgb = mix(diffuseColor.rgb, base, 0.44) * clamp(0.28 + textureGrain.g * 3.8, 0.6, 1.5);
      `,
        );
    };
    const request = (retry: boolean) => {
      material.map = new T.TextureLoader().load(
        `amsterdam/${key}.webp?v=${hash}`,
        () => {
          mesh.material = material;
          mesh.userData.ready = true;
        },
        undefined,
        () => {
          if (retry)
            window.setTimeout(() => {
              if (chunks.get(key)?.group !== group) return;
              material.map?.dispose();
              request(false);
            }, 2500);
        },
      );
      material.map.colorSpace = T.SRGBColorSpace;
    };
    request(true);
  }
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
          const { group, entrancesAt } = district(data, materials, key);
          if (data.ground) terrain(group, key, data.ground, data.land);
          atlasUsers(group, 1);
          scene.add(group);
          renderer.shadowMap.needsUpdate = true;
          chunks.set(key, { group, data, entrancesAt });
          treeX = Infinity;
          wallX = Infinity;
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
    const next = ahead(p, a, v);
    // Reuse a recently loaded border district through short bends. Limit
    // retention to nearby tiles and never keep the old city after travel.
    if (!staging)
      for (const key of wanted) {
        if (next.length >= 12) break;
        if (next.includes(key) || !chunks.has(key)) continue;
        const [i, j] = key.split("_").map(Number);
        if (Math.hypot((i + 0.5) * 512 - p[0], (j + 0.5) * 512 - p[1]) < 1024)
          next.push(key);
      }
    wanted = next;
    load();
    for (const [key, { group }] of chunks)
      if (!wanted.includes(key)) {
        scene.remove(group);
        atlasUsers(group, -1);
        group.traverse((m) => {
          if (m.userData.terrain && m instanceof T.Mesh) {
            m.userData.terrain.map.dispose();
            m.userData.terrain.dispose();
          }
          if (m instanceof T.Mesh) m.geometry.dispose();
          if (m instanceof T.InstancedMesh) m.dispose();
        });
        chunks.delete(key);
        wallX = Infinity;
        treeX = Infinity;
      }
    return staging
      ? wanted.slice(0, 9).every((key) => !versions[key] || chunks.has(key))
      : chunks.has(wanted[0]);
  }
  const cars = new Map<string, ReturnType<typeof sportsCar>>(),
    look = new T.Vector3();
  const motions = new Map<string, ReturnType<typeof motion>>();
  const effects = new Map<string, ReturnType<typeof damageEffects>>();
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
  const shadow = new T.InstancedMesh(
    new T.PlaneGeometry(3.2, 5.9),
    new T.MeshBasicMaterial({
      map: shade.material.map,
      transparent: true,
      opacity: 0.79,
      depthWrite: false,
    }),
    8,
  );
  scene.add(shadow);
  const streetLife = traffic(scene);
  // Reuse parked-car geometry, paint and shadows. Keep the pool bounded
  // even when people in the same room are driving in separate districts.
  const commuters = new Map<
    number,
    {
      car: T.Mesh<T.BufferGeometry, T.MeshPhongMaterial>;
      shadow: T.Mesh;
      spin: { value: number };
    }
  >();
  function drawFleet(
    fleet: number[][],
    x: number,
    z: number,
    age: number,
    f: number,
    focal: number,
  ) {
    for (const [id, pair] of commuters) {
      if (!fleet.some((c) => c[0] === id)) {
        scene.remove(pair.car, pair.shadow);
        pair.car.material.dispose();
        commuters.delete(id);
      }
    }
    for (const [id, X, Z, A, V] of fleet) {
      const a = A / 1000,
        d = (age * V) / 10;
      const u = X / 100 + d * Math.sin(a),
        v = Z / 100 + d * Math.cos(a);
      const distance = Math.hypot(x - u, z - v);
      const model = models[id % models.length];
      let pair = commuters.get(id);
      if (!pair) {
        if (distance > 155) continue;
        const { material, spin } = commuterMaterial(
          paints[id % paints.length],
          true,
        );
        const car = new T.Mesh(model.near, material),
          shadow = shade.clone();
        car.position.set(u, -0.025, v);
        car.receiveShadow = true;
        car.rotation.y = a;
        pair = { car, shadow, spin };
        scene.add(car, shadow);
        commuters.set(id, pair);
      }
      const { car, shadow } = pair;
      car.visible = distance < 155;
      shadow.visible = distance < 65;
      const travel =
        ((u - car.position.x) * Math.sin(a) +
          (v - car.position.z) * Math.cos(a)) *
        f;
      car.position.x += (u - car.position.x) * f;
      car.position.z += (v - car.position.z) * f;
      car.rotation.y +=
        Math.atan2(Math.sin(a - car.rotation.y), Math.cos(a - car.rotation.y)) *
        f;
      car.geometry = detailedCar(
        (4 * focal) / Math.max(1, distance),
        car.geometry === model.near,
        false,
      )
        ? model.near
        : model.far;
      pair.spin.value =
        car.geometry === model.near
          ? (pair.spin.value + travel / 0.325) % (2 * Math.PI)
          : 0;
      shadow.position.set(car.position.x, 0.012, car.position.z);
      shadow.rotation.set(-Math.PI / 2, car.rotation.y, 0, "YXZ");
    }
  }
  const tracks = skidMarks(scene);
  const chevron = new T.BufferGeometry();
  chevron.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [
        -1, 0, -0.65, 0, 0, 0.12, 1, 0, -0.65, 1, 0, -0.18, 0, 0, 0.65, -1, 0,
        -0.18,
      ],
      3,
    ),
  );
  chevron.setIndex([0, 1, 5, 5, 1, 4, 1, 2, 3, 1, 3, 4]);
  const arrows = new T.InstancedMesh(
    chevron,
    new T.MeshBasicMaterial({
      color: 0x42ffef,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    }),
    20,
  );
  arrows.frustumCulled = false;
  scene.add(arrows);
  const marker = new T.Object3D();
  let shown: Arrow[] | undefined;
  let driftView = 0,
    slideAngle = 0;
  function draw(
    all: Car[],
    me: Car,
    dt: number,
    event: number,
    clock = performance.now(),
    hits: Hit[] = [],
    age = 0,
    fleet: number[][] = [],
    marks?: Arrow[],
  ) {
    if (shown !== marks) {
      shown = marks;
      arrows.count = Math.min(20, marks?.length ?? 0);
      for (let i = 0; i < arrows.count; i++) {
        const m = marks![i];
        marker.position.set(m.x, m.y + 0.18, m.z);
        marker.rotation.set(m.pitch, m.angle, 0, "YXZ");
        marker.updateMatrix();
        arrows.setMatrixAt(i, marker.matrix);
      }
      arrows.instanceMatrix.needsUpdate = true;
    }
    arrows.visible = !!arrows.count && !!marks;
    if (mobile && budget.sample(dt)) resize();
    const targetFov =
      (camera.aspect < 1 ? 75 : 64) +
      T.MathUtils.smoothstep(me.v, 10, 40) * 6 +
      (me.boosting ? 4 : 0);
    camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-dt * 5));
    camera.updateProjectionMatrix();
    const focal = focalPixels(canvas.height, camera.fov);
    const f = 1 - Math.exp(-dt * 21);
    shadow.count = 0;
    for (const [id, car] of cars)
      if (!all.some((c) => c.id === id)) {
        scene.remove(car);
        effects.get(id)?.dispose();
        effects.delete(id);
        motions.delete(id);
        tracks.end(id);
        car.near.dispose();
        car.far.dispose();
        (car.material as T.Material).dispose();
        cars.delete(id);
      }
    for (const c of all) {
      let car = cars.get(c.id);
      if (!car) {
        car = sportsCar(
          c.id === me.id ? "#b62427" : "#268cdc",
          undefined,
          false,
          true,
        );
        motions.set(c.id, motion(car.material));
        car.rotation.order = "YXZ";
        cars.set(c.id, car);
        effects.set(c.id, damageEffects(car, scene));
        scene.add(car);
      }
      const sinking = c.wreck === "water";
      const vx = c.v * Math.sin(c.a) + (c.slip || 0) * Math.cos(c.a),
        vz = c.v * Math.cos(c.a) - (c.slip || 0) * Math.sin(c.a);
      let lead = age;
      if (
        age > 0 &&
        Math.hypot(c.p[0] - wallX, c.p[1] - wallZ) < 18 &&
        Math.abs(c.y + (c.lift || 0)) < 1.45
      ) {
        const box = body(c.p[0], c.p[1], c.a);
        lead = safeLead(box, vx, vz, age, solidEdges);
        lead = safeLead(box, vx, vz, lead, streetObstacles);
      } else if (age > 0 && c === me && Math.hypot(vx, vz) > 0.1) {
        const room = clearance(
          nearbyWalls,
          c.p[0],
          c.p[1],
          c.y + (c.lift || 0) + 0.7,
          Math.atan2(-vx, -vz),
          age * Math.hypot(vx, vz) + 2.4,
        );
        lead = Math.min(age, Math.max(0, room - 1.8) / Math.hypot(vx, vz));
      }
      look.set(
        c.p[0] + lead * vx,
        c.y +
          (c.lift || 0) -
          0.025 -
          (sinking ? Math.min(3, c.elapsed * 1.35) : 0),
        c.p[1] + lead * vz,
      );
      const jump = car.position.distanceTo(look) > 5;
      motions.get(c.id)!(c, dt, jump);
      car.position.lerp(look, jump ? 1 : f);
      car.rotation.x +=
        (-c.pitch -
          T.MathUtils.clamp((c.vertical || 0) * 0.018, -0.16, 0.12) +
          (sinking ? Math.min(0.62, c.elapsed) : 0) -
          car.rotation.x) *
        (jump ? 1 : f);
      car.rotation.y +=
        Math.atan2(
          Math.sin(c.a - car.rotation.y),
          Math.cos(c.a - car.rotation.y),
        ) * (jump ? 1 : f);
      const distance = Math.hypot(
        car.position.x - me.p[0],
        car.position.y - me.y,
        car.position.z - me.p[1],
      );
      car.visible = c === me || distance > 2;
      if (
        car.visible &&
        !sinking &&
        distance < 85 &&
        shadow.count < shadow.instanceMatrix.count
      ) {
        instance.position.set(car.position.x, c.y - 0.005, car.position.z);
        instance.rotation.set(-Math.PI / 2 - c.pitch, car.rotation.y, 0, "YXZ");
        instance.scale.set(1, 1, 1);
        instance.updateMatrix();
        shadow.setMatrixAt(shadow.count++, instance.matrix);
      }
      tracks.sample(
        c.id,
        car,
        c.drifting && c.paved && !c.wreck && !jump && car.visible,
        clock / 1000,
      );
    }
    const car = cars.get(me.id)!,
      { x, z } = car.position,
      y = me.wreck === "water" ? me.y : car.position.y;
    // Look partway down the actual travel direction so the driver sees the exit.
    const slipAngle = me.drifting ? Math.atan2(me.slip, me.v) * 0.62 : 0;
    slideAngle += (slipAngle - slideAngle) * (1 - Math.exp(-dt * 7));
    const a = car.rotation.y + slideAngle;
    const underground = me.y < -0.05;
    updateCurbs(x, z, a, focal);
    updateTrees(x, z);
    // Keep a ground plane beneath the camera through tunnel approaches.
    grass.position.set(
      Math.round(x / 40) * 40,
      underground || chunks.get(wanted[0])?.data.land
        ? Math.min(-8, y - 2)
        : -0.16,
      Math.round(z / 40) * 40,
    );
    materials[6].visible = !underground;
    shadow.instanceMatrix.needsUpdate = true;
    shadow.computeBoundingSphere();
    if (sun.target.position.distanceTo(car.position) > 12) {
      sun.target.position.copy(car.position);
      sun.position.set(x + 58, y + 60, z - 41);
      renderer.shadowMap.needsUpdate = true;
    }
    const portrait = camera.aspect < 1;
    driftView += (Number(!!me.drifting) - driftView) * (1 - Math.exp(-dt * 5));
    if (Math.hypot(x - wallX, z - wallZ) > 8) {
      nearbyWalls.length = 0;
      wallX = x;
      wallZ = z;
      for (const { data } of chunks.values())
        for (const [i, [height, ...rings]] of data.b.entries()) {
          const passage = data.passages?.[i];
          if (passage) {
            for (const base of passage[1])
              collectWalls(base, passage[0], x, z, nearbyWalls);
          } else collectWalls(rings, height, x, z, nearbyWalls);
        }
      dressWalls();
    }
    let limit = clearance(
      nearbyWalls,
      x,
      z,
      y + 1.5,
      a,
      (portrait ? 9.6 : 7) + me.v * 0.045 + driftView * 2,
    );
    // A single centre ray misses a building corner beside the lens.
    for (const offset of [-0.32, 0.32])
      limit = clearance(
        nearbyWalls,
        x + offset * Math.cos(a),
        z - offset * Math.sin(a),
        y + 1.5,
        a,
        limit,
      );
    arm = Math.min(limit, arm + Math.min(dt, 0.1) * 7);
    const back = arm,
      rise = underground
        ? 2.7
        : (portrait ? 3.7 : 3.2) +
          Math.max(0, 5 - back) * 0.45 +
          driftView * 1.1;
    const tilt = me.wreck || me.lift ? 0 : car.rotation.x;
    camera.position.set(
      x - back * Math.sin(a),
      y + rise + back * tilt,
      z - back * Math.cos(a),
    );
    const aheadDistance =
      (portrait ? 4 : 6) * T.MathUtils.smoothstep(back, 2.5, 7);
    camera.lookAt(
      x + aheadDistance * Math.sin(a),
      y + Math.min(back * 0.28, portrait ? 0.8 : 1.55) - aheadDistance * tilt,
      z + aheadDistance * Math.cos(a),
    );
    camera.updateMatrixWorld();
    drawFleet(me.n < 0 && !underground ? fleet : [], x, z, age, f, focal);
    const riderNearby = streetLife(
      chunks,
      x,
      z,
      clock / 1000,
      hits,
      me.n < 0 && !underground,
      camera,
      focal,
    );
    for (const { group } of chunks.values())
      for (const mesh of group.children) {
        if (!mesh.userData.trim || !(mesh instanceof T.Mesh)) continue;
        const sphere = mesh.geometry.boundingSphere;
        const distance =
          camera.position.distanceTo(sphere.center) - sphere.radius;
        mesh.visible =
          distance <
          Math.min(190, Math.max(58, focal * 0.14)) + (mesh.visible ? 10 : 0);
      }
    for (const { car: vehicle, model, footprint } of parked) {
      const distance = vehicle.position.distanceTo(camera.position);
      const pixels = (4 * focal) / Math.max(1, distance);
      vehicle.geometry = detailedCar(
        pixels,
        vehicle.geometry === model.near,
        false,
      )
        ? model.near
        : model.far;
      vehicle.visible = pixels > 7 && distance < 390;
      footprint.visible = vehicle.visible && pixels > 18;
    }
    for (const vehicle of cars.values())
      if (vehicle !== car) {
        const pixels =
          (4 * focal) /
          Math.max(1, vehicle.position.distanceTo(camera.position));
        vehicle.geometry = detailedCar(
          pixels,
          vehicle.geometry === vehicle.near,
          true,
        )
          ? vehicle.near
          : vehicle.far;
      }
    const now = performance.now();
    for (const c of all) effects.get(c.id)!.update(c, now, camera);
    sky.position.copy(camera.position);
    gates.forEach((gate, i) => {
      gate.visible =
        me.n >= 0
          ? i === event
          : Math.hypot(x - events[i].path[0][0], z - events[i].path[0][1]) > 16;
      const index =
        me.n >= 0 && i === event
          ? Math.min(me.n + 1, events[i].path.length - 1)
          : 0;
      const { path, heights } = events[i],
        p = path[index],
        next = path[index - 1] ?? path[index + 1];
      gate.position.set(p[0], heights[index] + 1.6, p[1]);
      gate.rotation.y = Math.atan2(next[0] - p[0], next[1] - p[1]);
    });
    if (performance.now() - last > 150) {
      prepare(me.p, me.a, me.v);
      last = performance.now();
    }
    renderer.render(scene, camera);
    return riderNearby;
  }
  return { draw, prepare, chunks };
}
