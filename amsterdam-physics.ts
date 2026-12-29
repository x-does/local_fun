import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { Point, Tile } from "./amsterdam-scene.ts";
import { parking, localRoad, planted, sites } from "./amsterdam-sites.ts";
import {
  body,
  contact,
  trunk,
  wallContact,
  type Contact,
} from "./amsterdam-contact.ts";
const parked = parking.map(({ p, a }) => body(...p, a, 0.924, 1.932));

const inventory = JSON.parse(
  readFileSync("public/amsterdam/city.json", "utf8"),
).tiles;
type Cell = {
  roads: number[][];
  walls: Point[][][];
  water: Point[][][];
  trees: Point[];
};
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
              if (!c)
                grid!.set(
                  id,
                  (c = { roads: [], water: [], walls: [], trees: [] }),
                );
              add(c);
            }
        }
        const indexTree = (p: Point) => insert([p], 3, (c) => c.trees.push(p));
        data.t.forEach(indexTree);
        sites.forEach(([x, z], id) => {
          if (floor(x / 512) === u && floor(z / 512) === v)
            planted[id].forEach(indexTree);
        });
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
const empty: Cell = { roads: [], walls: [], water: [], trees: [] };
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
export function surface(
  x: number,
  z: number,
  y: number,
  angle: number,
  blocked?: (hit: Contact) => void,
) {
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
  if (Math.abs(height) < 1) {
    const car = body(x, z, angle);
    for (const rings of cell.walls) {
      const hit = wallContact(car, rings);
      if (hit) {
        blocked?.(hit);
        return;
      }
    }
    for (const other of parked) {
      if (Math.abs(x - other.x) > 5 || Math.abs(z - other.z) > 5) continue;
      const hit = contact(car, other);
      if (hit) {
        blocked?.(hit);
        return;
      }
    }
    for (const p of cell.trees) {
      if (Math.abs(x - p[0]) > 3 || Math.abs(z - p[1]) > 3) continue;
      const hit = trunk(
        car,
        p,
        0.21 * (1 + 0.48 * Math.abs(Math.sin(p[0] + p[1]))),
      );
      if (hit) {
        blocked?.(hit);
        return;
      }
    }
  }
  const water = !deck && cell.water.some((r) => overlaps(r, x, z, 0));
  // Sample the contact patches separately so dropping two wheels onto the
  // verge does not instantly change the grip of the entire car.
  let grass = 0;
  if (!deck && !water)
    for (const axle of [-1.27, 1.27])
      for (const side of [-0.85, 0.85]) {
        const u = x + axle * s + side * c,
          v = z + axle * c - side * s;
        const road =
          localRoad(u, v) ??
          cell.roads.some(([a, b, X, Z, w, , , , h, H]) => {
            const dx = X - a,
              dz = Z - b;
            const t = Math.max(
              0,
              Math.min(
                1,
                ((u - a) * dx + (v - b) * dz) / (dx * dx + dz * dz || 1),
              ),
            );
            return (
              Math.abs(h + (H - h) * t - height) < 1.2 &&
              (u - a - dx * t) ** 2 + (v - b - dz * t) ** 2 <= (w / 2) ** 2
            );
          });
        if (!road) grass += 0.25;
      }
  return {
    height,
    pitch,
    water,
    grass,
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
  grass = 0;
  private grassTarget = 0;
  spin = 0;
  generation = 0;
  velocity(): Point {
    const s = Math.sin(this.angle),
      c = Math.cos(this.angle);
    return [
      this.speed * s + this.lateral * c,
      this.speed * c - this.lateral * s,
    ];
  }
  setVelocity(x: number, z: number) {
    const s = Math.sin(this.angle),
      c = Math.cos(this.angle);
    this.speed = clamp(x * s + z * c, 36);
    this.lateral = clamp(x * c - z * s, 36);
  }
  dents = [0, 0, 0, 0]; // front, rear, left, right
  impact(force: number, nx: number, nz: number) {
    if (force <= 3 || this.cooldown || this.wreck) return;
    const forward = -(nx * Math.sin(this.angle) + nz * Math.cos(this.angle)),
      side = -(nx * Math.cos(this.angle) - nz * Math.sin(this.angle));
    const area =
      Math.abs(forward) > Math.abs(side)
        ? forward > 0
          ? 0
          : 1
        : side > 0
          ? 2
          : 3;
    const amount = Math.min(46, Math.round(force * 2.35));
    this.dents[area] += amount;
    this.damage = Math.min(100, this.damage + amount);
    this.cooldown = 0.5;
    if (this.damage === 100) {
      this.wreck = "fire";
      this.speed = this.lateral = this.spin = 0;
    }
  }
  move(dx: number, dz: number) {
    const x = this.position[0] + dx,
      z = this.position[1] + dz;
    const g = surface(x, z, this.height, this.angle);
    if (!g || g.water) return false;
    this.position = [x, z];
    this.paved = g.paved;
    this.grassTarget = g.grass;
    this.height = g.height;
    this.pitch = g.pitch;
    return true;
  }
  rebound({ nx, nz }: Contact, dt: number) {
    const [x, z] = this.velocity(),
      normal = x * nx + z * nz;
    const hit = Math.max(0, -normal);
    this.impact(hit, nx, nz);
    if (this.wreck) return;
    const tx = x - normal * nx,
      tz = z - normal * nz,
      tangent = Math.hypot(tx, tz);
    const carry = Math.max(0, 1 - (0.34 * hit) / Math.max(0.01, tangent));
    const bounce = normal > 0 ? normal : hit > 3 ? hit * 0.15 : 0;
    this.setVelocity(tx * carry + nx * bounce, tz * carry + nz * bounce);
    if (!carry && bounce === 0) this.speed = this.lateral = 0;
    const [vx, vz] = this.velocity();
    this.move(vx * dt, vz * dt);
  }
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
    this.grass = this.grassTarget = this.spin = 0;
    this.generation++;
    this.handbrake = false;
    this.slide = 0;
    this.damage = this.elapsed = this.cooldown = 0;
    this.dents.fill(0);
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
    this.spin *= Math.exp(-4 * dt);
    this.grass += clamp(this.grassTarget - this.grass, dt * 5);
    const initiate =
      this.handbrake &&
      this.paved &&
      v > 5 &&
      (Math.abs(this.steer) > 0.15 || this.slide > 0.1);
    this.slide += clamp(
      Number(initiate) - this.slide,
      dt * (initiate ? 5 : 2.5),
    );
    const grip = (10 - 8.55 * this.slide) * (1 - this.grass) + 3.6 * this.grass;
    // Keep tight parking turns, but give short steering taps less bite at speed.
    const fast = Math.max(0, Math.abs(v) - 6);
    const target = (this.steer * 0.62) / (1 + fast * 0.12);
    const rate = this.wheel * this.steer <= 0 ? 4.8 : 2.7 / (1 + fast * 0.08);
    this.wheel += clamp(target - this.wheel, dt * rate);
    const braking = v * this.power < 0;
    const drive = braking
      ? 13 - 7 * this.grass
      : (this.power > 0 ? 7 : 4) * (1 - 0.24 * this.grass);
    const resistance =
      0.75 +
      1.35 * this.grass +
      (0.005 + 0.023 * this.grass) * v * v +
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
        (10 - 6 * this.grass) / Math.max(1, Math.abs(this.speed)) +
          this.slide * 0.88,
      ) *
        dt +
      this.spin * dt;
    const angle = this.angle + yaw,
      s = Math.sin(angle),
      c = Math.cos(angle);
    // Rotate existing momentum into the new body frame before tyre friction.
    if (this.slide > 0 || Math.abs(this.spin) > 0.01 || this.grass > 0) {
      const forward = this.speed * Math.cos(yaw) + this.lateral * Math.sin(yaw);
      this.lateral =
        (this.lateral * Math.cos(yaw) - this.speed * Math.sin(yaw)) *
        Math.exp(-grip * dt);
      this.speed = clamp(forward, 36);
    } else
      this.lateral = (this.lateral - this.speed * yaw) * Math.exp(-grip * dt);
    const x = this.position[0] + (this.speed * s + this.lateral * c) * dt,
      z = this.position[1] + (this.speed * c - this.lateral * s) * dt;
    let obstacle: Contact | undefined;
    const ground = surface(x, z, this.height, angle, (hit) => (obstacle = hit));
    if (!ground) {
      if (obstacle) this.rebound(obstacle, dt);
      else this.speed = this.lateral = 0;
      this.slide = this.spin = 0;
      return;
    }
    this.angle = angle;
    this.position = [x, z];
    this.height = ground.height;
    this.pitch = ground.pitch;
    this.paved = ground.paved;
    this.grassTarget = ground.grass;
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
