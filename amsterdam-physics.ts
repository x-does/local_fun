import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { Point, Tile } from "./amsterdam-scene.ts";
import { parking, localRoad } from "./amsterdam-sites.ts";

const inventory = JSON.parse(
  readFileSync("public/amsterdam/city.json", "utf8"),
).tiles;
type Cell = { roads: number[][]; walls: Point[][][]; water: Point[][][] };
const cache = new Map<string, Map<number, Cell>>();
const floor = Math.floor;
function nearby(x: number, z: number) {
  const i = floor(x / 512),
    j = floor(z / 512),
    key = `${i}_${j}`;
  if (!Object.hasOwn(inventory, key)) return;
  let grid = cache.get(key);
  if (!grid) {
    grid = new Map<number, Cell>();
    // Buildings belong to their centroid tile; index overlapping neighbours too.
    for (let u = i - 1; u <= i + 1; u++)
      for (let v = j - 1; v <= j + 1; v++) {
        const k = `${u}_${v}`;
        if (!Object.hasOwn(inventory, k)) continue;
        const data: Tile = JSON.parse(
          gunzipSync(readFileSync(`public/amsterdam/${k}.gz`)).toString(),
        );
        function insert(points: Point[], pad: number, add: (c: Cell) => void) {
          let l = Infinity,
            r = -Infinity,
            t = Infinity,
            b = -Infinity;
          for (const [a, d] of points) {
            l = Math.min(a, l);
            r = Math.max(a, r);
            t = Math.min(d, t);
            b = Math.max(d, b);
          }
          for (
            let a = Math.max(0, floor((l - pad) / 32) - 16 * i);
            a <= Math.min(15, floor((r + pad) / 32) - 16 * i);
            a++
          )
            for (
              let d = Math.max(0, floor((t - pad) / 32) - 16 * j);
              d <= Math.min(15, floor((b + pad) / 32) - 16 * j);
              d++
            ) {
              const id = a * 16 + d;
              let c = grid!.get(id);
              if (!c) grid!.set(id, (c = { roads: [], water: [], walls: [] }));
              add(c);
            }
        }
        for (const [, ...rings] of data.b)
          insert(rings[0], 3, (c) => c.walls.push(rings));
        for (const rings of data.w)
          if (rings[0]) insert(rings[0], 3, (c) => c.water.push(rings));
        for (const road of data.r) {
          const [a, b, c, d, w] = road;
          insert(
            [
              [a, b],
              [c, d],
            ],
            w / 2 + 2,
            (cell) => cell.roads.push(road),
          );
        }
      }
    if (cache.size >= 48) cache.delete(cache.keys().next().value!);
  }
  cache.delete(key);
  cache.set(key, grid);
  return (
    grid.get((floor(x / 32) - 16 * i) * 16 + floor(z / 32) - 16 * j) ?? empty
  );
}
const empty: Cell = { roads: [], walls: [], water: [] };
const clamp = (n: number, max: number) => Math.max(-max, Math.min(n, max));
function overlaps(rings: Point[][], x: number, z: number, radius: number) {
  let inside = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = ring[j],
        [c, d] = ring[i],
        dx = c - a,
        dz = d - b;
      if (b > z !== d > z && x < a + ((z - b) * dx) / dz) inside = !inside;
      const t = Math.max(
        0,
        Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)),
      );
      if ((x - a - t * dx) ** 2 + (z - b - t * dz) ** 2 < radius ** 2)
        return true;
    }
  return inside;
}
export function surface(x: number, z: number, y: number, angle: number) {
  const cell = nearby(x, z);
  if (!cell) return;
  let best = Infinity,
    height = 0,
    pitch = 0,
    deck = false;
  const s = Math.sin(angle),
    c = Math.cos(angle);
  for (const [a, b, X, Z, w, , bridge, tunnel, h, H] of cell.roads) {
    const dx = X - a,
      dz = Z - b,
      l2 = dx * dx + dz * dz;
    if (!l2) continue;
    const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / l2));
    const distance = Math.hypot(x - a - dx * t, z - b - dz * t),
      level = h + (H - h) * t;
    const score = distance + Math.abs(y - level) * 3;
    if (distance > w / 2 + 0.25 || Math.abs(y - level) > 1.2 || score >= best)
      continue;
    height = level;
    best = score;
    deck = !!(bridge || tunnel) || Math.abs(level) > 0.4;
    pitch = Math.atan(((H - h) * (s * dx + c * dz)) / l2);
  }
  if (Math.abs(height - y) > 1.2) return;
  for (const offset of [-1, 0, 1]) {
    const a = x + s * offset,
      b = z + c * offset;
    if (!deck && cell.water.some((r) => overlaps(r, a, b, 0.78))) return;
    if (Math.abs(height) < 1 && cell.walls.some((r) => overlaps(r, a, b, 0.78)))
      return;
    for (const {
      p: [px, pz],
      a: yaw,
    } of parking) {
      const u = a - px,
        v = b - pz;
      if (Math.abs(u) > 4 || Math.abs(v) > 4) continue;
      if (
        Math.abs(u * Math.cos(yaw) - v * Math.sin(yaw)) < 1.6 &&
        Math.abs(u * Math.sin(yaw) + v * Math.cos(yaw)) < 2.8
      )
        return;
    }
  }
  return { height, pitch, paved: localRoad(x, z) ?? Number.isFinite(best) };
}

export class Vehicle {
  position: Point = [0, 0];
  angle = 0;
  height = 0;
  pitch = 0;
  speed = 0;
  steer = 0;
  power = 0;
  lateral = 0;
  wheel = 0;
  paved = true;
  reset([x, z]: Point, [a, b]: Point, height: number) {
    this.position = [x, z];
    this.angle = Math.atan2(a - x, b - z);
    this.height = height;
    this.pitch =
      this.speed =
      this.steer =
      this.power =
      this.lateral =
      this.wheel =
        0;
    this.paved = true;
  }
  step(dt: number) {
    const grip = this.paved ? 10 : 4,
      v = this.speed;
    this.wheel += clamp(this.steer * 0.62 - this.wheel, dt * 2.7);
    const braking = v * this.power < 0;
    const drive = braking ? 13 : this.power > 0 ? 7 : 4;
    const resistance =
      (this.paved ? 0.75 : 2.6) + (this.paved ? 0.005 : 0.045) * v * v;
    const coast = v - clamp(v, resistance * dt);
    const speed =
      coast + dt * (this.power * drive - 9.81 * Math.sin(this.pitch));
    this.speed =
      braking && speed * v < 0 ? 0 : Math.max(-8, Math.min(36, speed));
    if (!this.speed && !this.lateral) return;
    // Bicycle steering with a lateral acceleration limit and damped tyre slip.
    const yaw =
      clamp(
        (this.speed * Math.tan(this.wheel)) / 2.55,
        grip / Math.max(1, Math.abs(this.speed)),
      ) * dt;
    const angle = this.angle + yaw,
      s = Math.sin(angle),
      c = Math.cos(angle);
    this.lateral = (this.lateral - this.speed * yaw) * Math.exp(-grip * dt);
    const x = this.position[0] + (this.speed * s + this.lateral * c) * dt,
      z = this.position[1] + (this.speed * c - this.lateral * s) * dt;
    const ground = surface(x, z, this.height, angle);
    if (!ground) {
      this.speed = this.lateral = 0;
      return;
    }
    this.angle = angle;
    this.position = [x, z];
    Object.assign(this, ground);
  }
}
