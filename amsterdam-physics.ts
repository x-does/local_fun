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
export function nearby(x: number, z: number) {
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
  // The coupe measures 4.13 m bumper to bumper and 2.20 m across its mirrors.
  for (const offset of [-1.4, -0.7, 0, 0.7, 1.4]) {
    const a = x + s * offset,
      b = z + c * offset;
    if (Math.abs(height) < 1 && cell.walls.some((r) => overlaps(r, a, b, 1.17)))
      return;
    for (const {
      p: [px, pz],
      a: yaw,
    } of parking) {
      const u = a - px,
        v = b - pz;
      if (Math.abs(u) > 4 || Math.abs(v) > 4) continue;
      if (
        Math.abs(u * Math.cos(yaw) - v * Math.sin(yaw)) < 1.94 &&
        Math.abs(u * Math.sin(yaw) + v * Math.cos(yaw)) < 3.06
      )
        return;
    }
  }
  const water = !deck && cell.water.some((r) => overlaps(r, x, z, 0));
  return {
    height,
    pitch,
    water,
    paved: localRoad(x, z) ?? Number.isFinite(best),
  };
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
  handbrake = false;
  private slide = 0;
  get drifting() {
    return (
      this.slide > 0.08 &&
      this.paved &&
      this.speed > 3 &&
      Math.abs(this.lateral) > 1.35
    );
  }
  paved = true;
  damage = 0;
  wreck: "water" | "fire" | null = null;
  elapsed = 0;
  cooldown = 0;
  private drift: Point = [0, 0];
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
    this.handbrake = false;
    this.slide = 0;
    this.damage = this.elapsed = this.cooldown = 0;
    this.wreck = null;
  }
  step(dt: number) {
    if (this.wreck) {
      // Carry momentum beyond the bank, stopping at the far bank or a wall.
      if (this.wreck === "water" && this.elapsed < 1.5) {
        const distance = dt * Math.exp(-2 * this.elapsed);
        const x = this.position[0] + this.drift[0] * distance,
          z = this.position[1] + this.drift[1] * distance;
        if (surface(x, z, this.height, this.angle)?.water)
          this.position = [x, z];
        else this.drift = [0, 0];
      }
      this.elapsed += dt;
      return;
    }
    this.cooldown = Math.max(0, this.cooldown - dt);
    const v = this.speed;
    const initiate =
      this.handbrake &&
      this.paved &&
      v > 5 &&
      (Math.abs(this.steer) > 0.15 || this.slide > 0.1);
    this.slide += clamp(
      Number(initiate) - this.slide,
      dt * (initiate ? 5 : 2.5),
    );
    const grip = this.paved ? 10 - 8.55 * this.slide : 4;
    // Keep tight parking turns, but give short steering taps less bite at speed.
    const fast = Math.max(0, Math.abs(v) - 6);
    const target = (this.steer * 0.62) / (1 + fast * 0.12);
    const rate = this.wheel * this.steer <= 0 ? 4.8 : 2.7 / (1 + fast * 0.08);
    this.wheel += clamp(target - this.wheel, dt * rate);
    const braking = v * this.power < 0;
    const drive = braking ? 13 : this.power > 0 ? 7 : 4;
    const resistance =
      (this.paved ? 0.75 : 2.6) +
      (this.paved ? 0.005 : 0.045) * v * v +
      this.slide * 2;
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
        (this.paved ? 10 : 4) / Math.max(1, Math.abs(this.speed)) +
          this.slide * 0.88,
      ) * dt;
    const angle = this.angle + yaw,
      s = Math.sin(angle),
      c = Math.cos(angle);
    // Rotate existing momentum into the new body frame before tyre friction.
    if (this.slide > 0) {
      const forward = this.speed * Math.cos(yaw) + this.lateral * Math.sin(yaw);
      this.lateral =
        (this.lateral * Math.cos(yaw) - this.speed * Math.sin(yaw)) *
        Math.exp(-grip * dt);
      this.speed = clamp(forward, 36);
    } else
      this.lateral = (this.lateral - this.speed * yaw) * Math.exp(-grip * dt);
    const x = this.position[0] + (this.speed * s + this.lateral * c) * dt,
      z = this.position[1] + (this.speed * c - this.lateral * s) * dt;
    const ground = surface(x, z, this.height, angle);
    if (!ground) {
      const impact = Math.hypot(this.speed, this.lateral);
      if (impact > 3 && !this.cooldown) {
        this.damage = Math.min(
          100,
          this.damage + Math.min(46, Math.round(impact * 2.35)),
        );
        this.cooldown = 0.5;
        if (this.damage === 100) this.wreck = "fire";
      }
      this.speed = this.lateral = 0;
      this.slide = 0;
      return;
    }
    this.angle = angle;
    this.position = [x, z];
    this.height = ground.height;
    this.pitch = ground.pitch;
    this.paved = ground.paved;
    if (ground.water) {
      const factor = Math.min(1, 10 / Math.hypot(this.speed, this.lateral));
      this.drift = [
        (this.speed * s + this.lateral * c) * factor,
        (this.speed * c - this.lateral * s) * factor,
      ];
      this.wreck = "water";
      this.damage = 100;
      this.speed = this.lateral = 0;
    }
  }
}
