import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { Point, Tile } from "./amsterdam-scene.ts";
import {
  parking,
  localRoad,
  planted,
  sites,
  bridgePiers,
} from "./amsterdam-sites.ts";
import {
  body,
  streetBody,
  contact,
  trunk,
  wallContact,
  type Contact,
} from "./amsterdam-contact.ts";
const parked = parking.map(({ p, a }) => streetBody(...p, a));

const inventory = JSON.parse(
  readFileSync("public/amsterdam/city.json", "utf8"),
).tiles;
type Cell = {
  roads: number[][];
  walls: Point[][][];
  water: Point[][][];
  trees: Point[];
  bays: ReturnType<typeof body>[];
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
    const crossingRoads = new Set<string>();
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
                  (c = {
                    roads: [],
                    water: [],
                    walls: [],
                    trees: [],
                    bays: [],
                  }),
                );
              add(c);
            }
        }
        const indexTree = (p: Point) => insert([p], 3, (c) => c.trees.push(p));
        data.t.forEach(indexTree);
        data.canopy?.forEach(([x, z]) => indexTree([x, z]));
        for (const [x, z, a] of data.bays ?? []) {
          const car = streetBody(x, z, a);
          insert([[x, z]], 5, (cell) => cell.bays.push(car));
        }
        sites.forEach(([x, z], id) => {
          if (floor(x / 512) === u && floor(z / 512) === v)
            planted[id].forEach(indexTree);
        });
        for (const [i, [, ...rings]] of data.b.entries())
          for (const base of data.passages?.[i]?.[1] ?? [rings])
            insert(base[0], 3, (c) => c.walls.push(base));
        for (const [x, z, u, v, rail] of data.quays ?? [])
          if (rail) {
            const line: Point[] = [
              [x, z],
              [u, v],
            ];
            insert(line, 3, (c) => c.walls.push([line]));
          }
        for (const rings of data.w)
          if (rings[0]) insert(rings[0], 3, (c) => c.water.push(rings));
        for (const road of data.r) {
          const [a, b, c, d, w] = road;
          for (const l of bridgePiers(road, data.r, k)) {
            const t = l / Math.hypot(c - a, d - b);
            const ring: Point[] = Array.from({ length: 8 }, (_, i) => [
              a + t * (c - a) + Math.cos((i * Math.PI) / 4),
              b + t * (d - b) + Math.sin((i * Math.PI) / 4),
            ]);
            insert(ring, 3, (cell) => cell.walls.push([ring]));
          }
          // Piers above are local to each tile, but a crossing road and its
          // traffic should enter this collision grid just once.
          if (
            floor(a / 512) !== floor(c / 512) ||
            floor(b / 512) !== floor(d / 512)
          ) {
            const id = road.join(",");
            if (crossingRoads.has(id)) continue;
            crossingRoads.add(id);
          }
          insert(
            [
              [a, b],
              [c, d],
            ],
            w / 2 + 4,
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
const empty: Cell = { roads: [], walls: [], water: [], trees: [], bays: [] };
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
  footprint: typeof body = body,
) {
  const cell = nearby(x, z);
  if (!cell) return;
  let best = Infinity,
    height = 0,
    pitch = 0,
    deck = false;
  let tunnelEdge: Contact | undefined;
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
    // Keep supporting the car until the inside wheels leave the visible shoulder.
    const edge =
      Math.abs(level) > 0.4 ? (bridge || tunnel ? 0.5 : 2.1) + 0.85 : 0.25;
    if (
      y < -1.2 &&
      Math.abs(y - level) < 1.2 &&
      distance > w / 2 + edge &&
      distance < w / 2 + edge + 1
    ) {
      tunnelEdge = {
        nx: (a + dx * t - x) / distance,
        nz: (b + dz * t - z) / distance,
        depth: distance - w / 2 - edge,
      };
    }
    // At forks favour the axis under the wheels, not a neighbouring flat
    // extension that happens to be closer to the previous frame's elevation.
    const score =
      distance +
      Math.abs(y - level) +
      (1 - Math.abs(s * dx + c * dz) / Math.sqrt(l2)) * 0.25;
    if (distance > w / 2 + edge || Math.abs(y - level) > 1.2 || score >= best)
      continue;
    height = level;
    best = score;
    deck =
      !!(bridge || tunnel) ||
      Math.abs(level) > 0.4 ||
      ((h !== 0 || H !== 0) && distance <= w / 2);
    pitch = Math.atan(((H - h) * (s * dx + c * dz)) / l2);
  }
  // A missing deck under the wheels is a drop, not a solid wall.
  // Keep the tunnel ceiling solid when leaving a below-grade road.
  if (height - y > 1.2) {
    if (tunnelEdge) blocked?.(tunnelEdge);
    return;
  }
  if (Math.abs(height) < 1) {
    const car = footprint(x, z, angle);
    for (const rings of cell.walls) {
      const hit = wallContact(car, rings);
      if (hit) {
        blocked?.(hit);
        return;
      }
    }
    for (const others of [parked, cell.bays])
      for (const other of others) {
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
  readonly footprint: typeof body = body;
  position: Point = [0, 0];
  angle = 0;
  height = 0;
  pitch = 0;
  // Height tracks the road layer independently of the airborne chassis.
  lift = 0;
  vertical = 0;
  jumpDelay = 0;
  jump() {
    if (
      this.wreck ||
      this.jumpDelay ||
      this.lift ||
      this.speed < 4 ||
      this.height < -0.3
    )
      return;
    this.vertical = 7.5;
    this.jumpDelay = 1.45;
  }
  private fall(dt: number) {
    this.jumpDelay = Math.max(0, this.jumpDelay - dt);
    if (!this.lift && !this.vertical) return;
    this.vertical -= 15 * dt;
    this.lift = Math.max(0, this.lift + this.vertical * dt);
    if (!this.lift) {
      this.vertical = 0;
      this.jumpDelay = Math.max(this.jumpDelay, 0.3);
    }
  }
  speed = 0;
  steer = 0;
  power = 0;
  lateral = 0;
  wheel = 0;
  handbrake = false;
  boost = false;
  boosting = false;
  charge = 1;
  private rechargeDelay = 0;
  private slide = 0;
  get drifting() {
    return (
      !this.lift &&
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
    this.speed = clamp(x * s + z * c, 44);
    this.lateral = clamp(x * c - z * s, 36);
  }
  dents = [0, 0, 0, 0]; // front, rear, left, right
  impact(force: number, nx: number, nz: number) {
    // Measure the speed lost perpendicular to the contact in m/s. Bumpers
    // absorb parking knocks; a fast glancing scrape still carries momentum.
    const excess = force - 6;
    if (excess <= 0 || this.cooldown || this.wreck) return;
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
    const amount = Math.min(
      25,
      Math.round(excess * (0.65 + 0.021 * excess)),
      100 - this.damage,
    );
    if (!amount) return;
    this.dents[area] += amount;
    this.damage = Math.min(100, this.damage + amount);
    this.cooldown = 0.5;
    if (this.damage === 100) {
      this.wreck = "fire";
      this.boosting = false;
      this.lift = this.vertical = 0;
      this.speed = this.lateral = this.spin = 0;
    }
  }
  move(dx: number, dz: number) {
    const x = this.position[0] + dx,
      z = this.position[1] + dz;
    const g = surface(x, z, this.height, this.angle, undefined, this.footprint);
    if (!g || g.water || this.height - g.height > 0.25) return false;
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
    // A held steering input against a long wall otherwise converts each
    // frame of forward travel into another impact until the driver stalls.
    if (tangent > 2 && tangent > hit && !this.lift) {
      const along = Math.atan2(tx, tz) + (this.speed < 0 ? Math.PI : 0);
      const delta = along - this.angle;
      const a =
        this.angle +
        clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), dt * 2.6);
      const road = surface(...this.position, this.height, a);
      if (road && !road.water) this.angle = a;
    }
    this.setVelocity(tx * carry + nx * bounce, tz * carry + nz * bounce);
    if (!carry && bounce === 0) this.speed = this.lateral = 0;
    const [vx, vz] = this.velocity();
    this.move(vx * dt, vz * dt);
    if (dt > 0 && Math.abs(this.speed) < 2 && !this.lift) {
      this.barrier = { nx, nz, time: 0.65 };
    }
  }
  private barrier?: { nx: number; nz: number; time: number };
  private steerClear(dt: number) {
    const wall = this.barrier;
    if (!wall) return;
    const { nx, nz } = wall;
    // Keep steering between bumper contacts. A small gap after a rebound
    // used to disable steering assistance for most simulation ticks.
    if (
      (wall.time -= dt) <= 0 ||
      this.lift ||
      Math.abs(this.speed) > 2 ||
      this.power * (nx * Math.sin(this.angle) + nz * Math.cos(this.angle)) >= 0
    ) {
      this.barrier = undefined;
      return;
    }
    if (!this.steer) return;
    const turn = this.steer * this.power * dt * 1.65;
    const angle = this.angle + turn;
    // Make room for the outside corner, with shorter moves in tight spaces.
    for (const scale of [2.4, 1.2, 0]) {
      const clearance = Math.abs(turn) * scale;
      const x = this.position[0] + nx * clearance,
        z = this.position[1] + nz * clearance;
      const g = surface(x, z, this.height, angle);
      if (g && !g.water && Math.abs(g.height - this.height) < 0.25) {
        this.position = [x, z];
        this.angle = angle;
        return;
      }
    }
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
    this.vertical = this.jumpDelay = this.lift = 0;
    this.barrier = undefined;
    this.generation++;
    this.handbrake = this.boost = this.boosting = false;
    this.rechargeDelay = 0;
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
    this.fall(dt);
    this.steerClear(dt);
    this.rechargeDelay = Math.max(0, this.rechargeDelay - dt);
    this.boosting =
      this.boost &&
      this.power > 0 &&
      this.speed >= 4 &&
      this.paved &&
      !this.lift &&
      !this.handbrake &&
      this.charge > 0 &&
      (this.boosting || this.charge >= 0.15);
    if (this.boosting) {
      this.charge = Math.max(0, this.charge - dt / 3);
      this.rechargeDelay = 1;
    } else if (!this.rechargeDelay && !this.lift && this.speed > 2)
      this.charge = Math.min(
        1,
        this.charge + dt * (this.drifting ? 0.32 : 0.105),
      );
    const v = this.speed;
    this.spin *= Math.exp(-4 * dt);
    this.grass += clamp(this.grassTarget - this.grass, dt * 5);
    const initiate =
      !this.lift &&
      this.handbrake &&
      this.paved &&
      v > 5 &&
      (Math.abs(this.steer) > 0.15 || this.slide > 0.1);
    this.slide += clamp(
      Number(initiate) - this.slide,
      dt * (initiate ? 5 : 2.5),
    );
    const grip =
      (14 - 12.55 * this.slide) * (1 - this.grass) + 3.6 * this.grass;
    // Keep tight parking turns, but give short steering taps less bite at speed.
    const fast = Math.max(0, Math.abs(v) - 6);
    const target = (this.steer * 0.62) / (1 + fast * 0.085);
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
      this.slide * 2 +
      // Bleed speed on sustained lock, not on small steering corrections.
      Math.min(10, Math.max(0, v - 7) * 1.65) *
        Math.min(1, Math.abs(this.wheel) * 3) *
        (1 - this.slide);
    const coast = v - clamp(v, resistance * dt);
    const speed =
      coast +
      dt *
        (this.power * drive +
          (this.boosting ? 8 : 0) -
          9.81 * Math.sin(this.pitch));
    this.speed =
      braking && speed * v < 0
        ? 0
        : Math.max(-8, Math.min(this.boosting ? 44 : Math.max(36, v), speed));
    if (this.lift) this.speed = v;
    if (!this.speed && !this.lateral && !this.jumpDelay) return;
    // Bicycle steering with a lateral acceleration limit and damped tyre slip.
    const yaw = this.lift
      ? 0
      : clamp(
          (this.speed * Math.tan(this.wheel)) / 2.55,
          (22 - 12 * this.grass) / Math.max(1, Math.abs(this.speed)) +
            this.slide * 0.88,
        ) *
          dt +
        this.spin * dt;
    const angle = this.angle + yaw,
      s = Math.sin(angle),
      c = Math.cos(angle);
    // Rotate existing momentum into the new body frame before tyre friction.
    if (
      !this.lift &&
      (this.slide > 0 || Math.abs(this.spin) > 0.01 || this.grass > 0)
    ) {
      const forward = this.speed * Math.cos(yaw) + this.lateral * Math.sin(yaw);
      this.lateral =
        (this.lateral * Math.cos(yaw) - this.speed * Math.sin(yaw)) *
        Math.exp(-grip * dt);
      this.speed = clamp(forward, 44);
    } else if (!this.lift)
      this.lateral = (this.lateral - this.speed * yaw) * Math.exp(-grip * dt);
    const x = this.position[0] + (this.speed * s + this.lateral * c) * dt,
      z = this.position[1] + (this.speed * c - this.lateral * s) * dt;
    let obstacle: Contact | undefined;
    const ground = surface(x, z, this.height, angle, (hit) => (obstacle = hit));
    if (!ground) {
      if (obstacle) this.rebound(obstacle, dt);
      else {
        // At the edge of the city inventory, retain motion along the
        // district border instead of freezing both axes.
        const [u, v] = this.position;
        const [vx, vz] = this.velocity();
        if (nearby(x, v) && this.move(x - u, 0))
          this.setVelocity(vx, -vz * 0.15);
        else if (nearby(u, z) && this.move(0, z - v))
          this.setVelocity(-vx * 0.15, vz);
        else this.setVelocity(-vx * 0.15, -vz * 0.15);
      }
      this.slide = this.spin = 0;
      return;
    }
    this.angle = angle;
    this.position = [x, z];
    const drop = this.height - ground.height;
    if (this.lift || drop > 0.25) {
      this.lift = Math.max(0, this.lift + drop);
      if (!this.lift) this.vertical = 0;
    }
    this.height = ground.height;
    this.pitch = ground.pitch;
    this.paved = ground.paved;
    this.grassTarget = ground.grass;
    if (ground.water && !this.lift) {
      const factor = Math.min(1, 10 / Math.hypot(this.speed, this.lateral));
      this.drift = [
        (this.speed * s + this.lateral * c) * factor,
        (this.speed * c - this.lateral * s) * factor,
      ];
      this.wreck = "water";
      this.boosting = false;
      this.damage = 100;
      this.speed = this.lateral = 0;
    }
  }
}
