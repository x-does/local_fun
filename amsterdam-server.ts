import { directions } from "./amsterdam-gps.ts";
import { bend, cornerSpeed } from "./amsterdam-navigation.ts";
export { bend };
import { StreetFleet, Motorist } from "./amsterdam-motorists.ts";
import { readFileSync } from "node:fs";
import { Vehicle, nearby, surface } from "./amsterdam-physics.ts";
import { body, contact } from "./amsterdam-contact.ts";
import { street, pose, points, type Kind } from "./amsterdam-street.ts";
import { at } from "./amsterdam-sites.ts";
import { randomBytes } from "node:crypto";
import type { WebSocket } from "ws";

type Point = [number, number];
type Route = {
  name: string;
  nodes: number[];
  path: Point[];
  length: number;
  heights: number[];
};
export const routes: Route[] = JSON.parse(
  readFileSync("public/amsterdam/city.json", "utf8"),
).events;
const token = () => randomBytes(18).toString("hex");
export class Driver extends Vehicle {
  id = token().slice(0, 8);
  secret = token();
  name = "Guest";
  ws?: WebSocket;
  gone = 0;
  input = 0;
  progress = -1;
  score = 0;
  hit: Kind | "skills" | null = null;
  private airborne = 0;
  private slideDistance = 0;
  private fastDistance = 0;
  private bankIn = 0;
  private basePoints = 0;
  private multiplier = 0;
  private skill = "";
  get skillState() {
    return this.pending
      ? {
          points: this.pending,
          name: this.skill,
          multiplier: this.multiplier,
          remaining: Math.ceil(this.bankIn * 10),
        }
      : undefined;
  }
  get pending() {
    return this.basePoints * this.multiplier;
  }
  private clearSkills() {
    this.airborne =
      this.slideDistance =
      this.fastDistance =
      this.basePoints =
      this.multiplier =
      this.bankIn =
        0;
    this.skill = "";
  }
  private combo(name: string, points: number) {
    this.skill = name;
    this.basePoints += points;
    this.multiplier = Math.min(5, this.multiplier + 1);
    this.bankIn = 3;
  }
  skills(dt: number) {
    if (this.wreck || this.cooldown || this.progress >= 0) {
      this.clearSkills();
      return;
    }
    const distance = Math.max(0, this.speed) * dt;
    if (this.lift > 0) this.airborne += distance;
    else {
      if (this.airborne >= 7 && this.paved) this.combo("Landing", 35);
      this.airborne = 0;
    }
    this.slideDistance = this.drifting ? this.slideDistance + distance : 0;
    if (this.slideDistance >= 5) {
      this.slideDistance -= 5;
      this.combo("Drift", 20);
    }
    this.fastDistance =
      this.speed >= 22 && this.paved && !this.lift
        ? this.fastDistance + distance
        : 0;
    if (this.fastDistance >= 60) {
      this.fastDistance -= 60;
      this.combo("Speed", 30);
    }
    if (this.bankIn > 0 && (this.bankIn -= dt) <= 0) {
      this.score += this.pending;
      this.hit = "skills";
      this.clearSkills();
    }
  }
  event = 0;
  private safe: { p: Point; angle: number; y: number }[] = [];
  private rememberRoad() {
    if (
      !this.paved ||
      this.lift ||
      this.speed < 4 ||
      this.cooldown ||
      Math.abs(this.lateral) > 2 ||
      this.grass > 0.25
    )
      return;
    const [x, z] = this.position,
      last = this.safe[0]?.p ?? routes[this.event].path[0];
    if (Math.hypot(x - last[0], z - last[1]) < (this.safe.length ? 14 : 48))
      return;
    const ahead = surface(
      x + Math.sin(this.angle) * 5,
      z + Math.cos(this.angle) * 5,
      this.height,
      this.angle,
    );
    if (
      !ahead?.paved ||
      ahead.water ||
      Math.abs(ahead.height - this.height) > 1
    )
      return;
    this.safe.unshift({ p: this.position, angle: this.angle, y: this.height });
    this.safe.length = Math.min(3, this.safe.length);
  }
  constructor() {
    super();
    this.place(0);
  }
  place(index: number) {
    this.safe = [];
    this.event = index;
    this.recover();
  }
  recover() {
    this.clearSkills();
    if (this.progress < 0 && this.safe.length) {
      const { p, angle, y } =
        this.safe.find(
          ({ p }) =>
            Math.hypot(p[0] - this.position[0], p[1] - this.position[1]) > 9,
        ) ?? this.safe[0];
      this.reset(p, [p[0] + Math.sin(angle), p[1] + Math.cos(angle)], y);
      this.safe = [];
      this.safe.push({ p, angle, y });
      return;
    }
    const { path, heights } = routes[this.event],
      i = Math.max(0, this.progress);
    this.reset(path[i], path[i + 1], heights[i]);
    // The mapped centreline lies on the planted median at Sloterplas.
    if (this.event === 4 && i === 0) this.position = at(3, 0, 0.6);
  }
  advance(dt: number) {
    const { path, heights } = routes[this.event];
    const steps = Math.ceil(dt * 60);
    for (let i = 0; i < steps; i++) {
      const power = this.power;
      // Brake on approach only. Steering, drifts and manual braking stay with the driver.
      if (power > 0 && this.speed > 8 && !this.handbrake && !this.lift) {
        const corner = bend(path, this.progress, this.position);
        if (corner) {
          const target = cornerSpeed(corner.turn);
          if (
            this.speed ** 2 >
            target ** 2 + 19 * Math.max(0, corner.distance - 8)
          )
            this.power = -1;
        }
      }
      this.step(dt / steps);
      this.power = power;
      if (this.wreck) {
        if (this.elapsed >= 3.5) {
          this.recover();
          return false;
        }
        continue;
      }
      if (this.progress < 0) {
        this.rememberRoad();
        continue;
      }
      const n = this.progress + 1,
        [x, z] = path[n];
      if (
        Math.hypot(x - this.position[0], z - this.position[1]) > 5 ||
        Math.abs(this.height - heights[n]) > 1.8
      )
        continue;
      if (++this.progress === path.length - 1) {
        this.progress = -1;
        return true;
      }
    }
    return false;
  }
}
export class CityRoom {
  // Cars may be placed on the same starting grid or recovery gate. Only
  // suppress contact for that pair, until their footprints first separate.
  fleet = new StreetFleet();
  private pairs = new WeakMap<
    Vehicle,
    WeakMap<Vehicle, { a: number; b: number; clear: boolean }>
  >();
  resolveCars(a: Vehicle, b: Vehicle) {
    if (
      a.wreck === "water" ||
      b.wreck === "water" ||
      Math.abs(a.height + a.lift - b.height - b.lift) > 1.45
    )
      return;
    let pairs = this.pairs.get(a);
    if (!pairs) this.pairs.set(a, (pairs = new WeakMap()));
    let pair = pairs.get(b);
    const dx = a.position[0] - b.position[0],
      dz = a.position[1] - b.position[1];
    const hit =
      Math.abs(dx) < 5 && Math.abs(dz) < 5
        ? contact(
            a.footprint(...a.position, a.angle),
            b.footprint(...b.position, b.angle),
          )
        : undefined;
    if (!pair || pair.a !== a.generation || pair.b !== b.generation) {
      pair = {
        a: a.generation,
        b: b.generation,
        clear: !hit || hit.depth < 0.8,
      };
      pairs.set(b, pair);
    }
    if (!hit) {
      pair.clear = true;
      return;
    }
    if (!pair.clear) return;
    const { nx, nz, depth } = hit;
    const push = (d: Vehicle, k: number) => !d.wreck && d.move(nx * k, nz * k);
    const half = (depth + 0.002) / 2;
    const movedA = push(a, half),
      movedB = push(b, -half);
    if (!movedA && movedB) push(b, -half);
    if (!movedB && movedA) push(a, half);
    const [ax, az] = a.velocity(),
      [bx, bz] = b.velocity();
    const closing = (bx - ax) * nx + (bz - az) * nz;
    if (closing <= 0) return;
    // Give the player more inertia against ambient cars, keeping the
    // equal-mass rule for competitive player-to-player contact.
    const lighter = b instanceof Motorist;
    const impulse =
      closing * (a.wreck || b.wreck ? 1.12 : lighter ? 0.36 : 0.56);
    const friction = Math.max(
      -impulse * 0.27,
      Math.min(impulse * 0.27, ((bx - ax) * nz - (bz - az) * nx) * 0.5),
    );
    const ix = impulse * nx + friction * nz,
      iz = impulse * nz - friction * nx;
    const apply = (d: Vehicle, x: number, z: number, sign: number) => {
      if (d.wreck) return;
      d.setVelocity(x + ix * sign, z + iz * sign);
      d.spin = Math.max(
        -1.6,
        Math.min(1.6, d.spin + (dx * iz - dz * ix) * 0.08),
      );
      d.impact(impulse, nx * sign, nz * sign);
    };
    apply(a, ax, az, 1);
    apply(b, bx, bz, lighter && !a.wreck ? -2.1 : -1);
  }
  hits = new Map<string, number>();
  collide(d: Driver, now: number) {
    if (
      d.progress >= 0 ||
      d.wreck ||
      Math.abs(d.height) > 0.6 ||
      Math.hypot(d.speed, d.lateral) < 1.5
    )
      return;
    const [x, z] = d.position;
    for (const road of nearby(x, z)?.roads ?? [])
      for (const item of street(road)) {
        if (this.hits.has(item.id)) continue;
        const p = pose(item, now / 1000),
          dx = p.x - x,
          dz = p.z - z;
        if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
        const [width, length, loss] = {
          cone: [0.27, 0.27, 0.016],
          crate: [0.42, 0.42, 0.09],
          barrel: [0.355, 0.355, 0.16],
          rider: [0.27, 0.87, 0.07],
        }[item.kind];
        if (
          d.lift >
          { cone: 0.8, crate: 0.84, barrel: 0.96, rider: 1.9 }[item.kind]
        )
          continue;
        const hit = contact(
          body(x, z, d.angle),
          body(p.x, p.z, p.a, width, length),
        );
        if (!hit) continue;
        const [vx, vz] = d.velocity();
        const force = Math.max(0, -vx * hit.nx - vz * hit.nz) * loss;
        d.setVelocity(vx + hit.nx * force, vz + hit.nz * force);
        d.spin += Math.max(
          -0.55,
          Math.min(0.55, (dz * hit.nx - dx * hit.nz) * force * 0.13),
        );
        d.impact(force, hit.nx, hit.nz);
        this.hits.set(item.id, now);
        if (this.hits.size > 128)
          this.hits.delete(this.hits.keys().next().value!);
        d.score += points[item.kind];
        d.hit = item.kind;
        if (d.wreck) return;
      }
  }
  drivers = new Map<string, Driver>();
  event = -1;
  start = 0;
  results: string[] = [];
  entrants = new Set<string>();
  retired: string[] = [];
  // Keep the race grid neutral. Free-roam arrivals can use either side of
  // the gate, staying within the 45 m race entry radius.
  arrival(d: Driver, i: number) {
    d.place(i);
    const occupied = [...this.drivers.values(), ...this.fleet.cars]
      .filter((c) => c !== d && Math.abs(c.height - d.height) < 1.5)
      .map((c) => c.footprint(...c.position, c.angle));
    const [x, z] = d.position;
    const slots: [number, number, number][] = [];
    for (let n = 0; n <= 18; n++) {
      const gap = Math.ceil(n / 2) * (n % 2 ? -4.8 : 4.8);
      slots.push([
        x + Math.sin(d.angle) * gap,
        z + Math.cos(d.angle) * gap,
        d.angle,
      ]);
    }
    for (const [a, b, u, v] of nearby(x, z)?.roads ?? []) {
      const angle = Math.atan2(u - a, v - b),
        length = Math.hypot(u - a, v - b);
      for (let t = 2.5; t < Math.min(length, 45); t += 2.4) {
        const fromStart = Math.hypot(a - x, b - z) < Math.hypot(u - x, v - z);
        const f = fromStart ? t / length : 1 - t / length;
        slots.push([a + (u - a) * f, b + (v - b) * f, angle]);
      }
    }
    let fallback: [number, number, number, number] | undefined;
    for (const [u, v, angle] of slots) {
      if (Math.hypot(u - x, v - z) > 44) continue;
      const car = body(u, v, angle);
      if (occupied.some((other) => contact(car, other))) continue;
      const g = surface(u, v, d.height, angle);
      if (!g?.paved || g.water || Math.abs(g.height - d.height) > 0.25)
        continue;
      const blocked = nearby(u, v)?.roads.some((r) =>
        street(r).some((item) => {
          const half = item.span / 2;
          return contact(
            car,
            body(
              item.x + half * Math.sin(item.a),
              item.z + half * Math.cos(item.a),
              item.a,
              half ? 0.27 : 0.42,
              half + (half ? 0.87 : 0.42),
            ),
          );
        }),
      );
      if (blocked) continue;
      // A clear patch at the far end of a street can face a wall. Prefer a
      // usable run-up, retaining a dry slot for a crowded gate as a fallback.
      fallback ??= [u, v, angle, g.height];
      let clear = true;
      for (let step = 1; step <= 9; step++) {
        const px = u + step * Math.sin(angle),
          pz = v + step * Math.cos(angle);
        const road = surface(px, pz, g.height, angle);
        if (
          !road?.paved ||
          road.water ||
          occupied.some((other) => contact(body(px, pz, angle), other))
        ) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      d.position = [u, v];
      d.angle = angle;
      d.height = g.height;
      return;
    }
    if (fallback) {
      const [u, v, angle, height] = fallback;
      d.position = [u, v];
      d.angle = angle;
      d.height = height;
    }
  }
  action(d: Driver, action: string, i: number, now: number) {
    if (d.wreck && action !== "withdraw") return;
    if (action === "jump") {
      if (!d.gone && (d.progress < 0 || now >= this.start)) d.jump();
      return;
    }
    if (action === "recover") {
      d.recover();
      return;
    }
    if (action === "withdraw" && d.progress >= 0) {
      d.progress = -1;
      this.retired.push(d.name + " · retired");
      return;
    }
    if (d.progress >= 0 || !Number.isInteger(i) || i < 0 || i >= routes.length)
      return;
    if (action === "travel") {
      this.arrival(d, i);
      return;
    }
    if (action !== "race") return;
    const [x, z] = d.position,
      [a, b] = routes[i].path[0];
    if (
      Math.hypot(x - a, z - b) > 45 ||
      Math.abs(d.height - routes[i].heights[0]) > 3
    )
      return;
    if (this.event === -1) {
      this.event = i;
      this.start = now + 12000;
      this.results = [];
      this.retired = [];
      this.entrants.clear();
    }
    if (this.event === i && now < this.start && !this.entrants.has(d.id)) {
      this.entrants.add(d.id);
      d.place(i);
      d.progress = 0;
    }
  }
  tick(now: number, dt: number) {
    for (const [id, time] of this.hits)
      if (now - time >= 18000) this.hits.delete(id);
    const active: Driver[] = [];
    for (const [id, d] of this.drivers) {
      if (d.gone && now - d.gone > 20000) {
        this.action(d, "withdraw", 0, now);
        this.drivers.delete(id);
        continue;
      }
      if (now - d.input > 600) {
        d.power = d.steer = 0;
        d.handbrake = d.boost = false;
      }
      if (d.gone || (d.progress >= 0 && now < this.start)) continue;
      active.push(d);
    }
    const roaming = active.filter((d) => d.progress < 0);
    this.fleet.update(dt, roaming);
    const steps = Math.max(1, Math.ceil(dt * 60));
    for (let i = 0; i < steps; i++) {
      const time = now - ((steps - i - 1) * dt * 1000) / steps;
      for (const d of active) {
        if (d.advance(dt / steps))
          this.results.push(
            `${this.results.length + 1}. ${d.name} · ${((now - this.start) / 1000).toFixed(2)} s`,
          );
        else this.collide(d, time);
      }
      for (const d of roaming)
        for (const c of this.fleet.cars)
          if (
            Math.abs(d.position[0] - c.position[0]) < 6 &&
            Math.abs(d.position[1] - c.position[1]) < 6
          )
            this.resolveCars(d, c);
      for (let j = 0; j < active.length; j++)
        for (let k = 0; k < j; k++) this.resolveCars(active[k], active[j]);
      for (const d of roaming) d.skills(dt / steps);
    }
    if (![...this.drivers.values()].some((d) => d.progress >= 0))
      this.event = -1;
  }
}
const rooms = new Map<string, CityRoom>();
let last = performance.now(),
  frame = 0;
setInterval(() => {
  const now = performance.now(),
    dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  frame++;
  for (const [code, room] of rooms) {
    room.tick(now, dt);
    if (!room.drivers.size) {
      rooms.delete(code);
      continue;
    }
    if (frame % 2) continue;
    const cars = [...room.drivers.values()].filter((d) => !d.gone);
    const state = JSON.stringify({
      clock: now,
      fleet: room.fleet.snapshot(),
      hits: [...room.hits],
      event: room.event,
      time: room.start - now,
      results: [...room.results, ...room.retired],
      entrants: [...room.entrants],
      cars: cars.map((d) => {
        return {
          id: d.id,
          name: d.name,
          p: d.position,
          y: d.height,
          lift: d.lift,
          vertical: d.vertical,
          a: d.angle,
          pitch: d.pitch,
          v: d.speed,
          wheel: d.wheel,
          charge: d.charge,
          boosting: d.boosting,
          score: d.score,
          combo: d.skillState,
          hit: d.hit,
          slip: d.lateral,
          drifting: d.drifting,
          paved: d.paved,
          grass: d.grass,
          damage: d.damage,
          dents: d.dents,
          wreck: d.wreck,
          elapsed: d.elapsed,
          n: d.progress,
          bend: bend(routes[d.event].path, d.progress, d.position),
        };
      }),
    });
    for (const d of cars)
      if (d.ws?.readyState === 1 && d.ws.bufferedAmount < 65536)
        d.ws.send(state);
  }
}, 1000 / 30).unref();

export function citySocket(ws: WebSocket) {
  let routing = false,
    lastRoute = -Infinity;
  let room: CityRoom | undefined,
    d: Driver | undefined,
    count = 0,
    alive = true;
  const timer = setInterval(() => {
    if (!alive || !d) return ws.terminate();
    alive = false;
    ws.ping();
  }, 15000);
  ws.on("pong", () => (alive = true));
  ws.on("error", () => ws.terminate());
  ws.on("close", () => {
    clearInterval(timer);
    if (d?.ws === ws) {
      d.gone = performance.now();
      d.ws = undefined;
    }
  });
  ws.on("message", (raw) => {
    try {
      if (raw.toString().length > 1024 || ++count > 1000) return ws.close();
      const m = JSON.parse(raw.toString()),
        now = performance.now();
      if (!room) {
        const code = m.code || randomBytes(6).toString("hex");
        room = rooms.get(code);
        if (!m.code && rooms.size < 128) {
          room = new CityRoom();
          rooms.set(code, room);
        }
        if (!room) return ws.close(4001, "Room unavailable");
        d = [...room.drivers.values()].find((c) => c.secret === m.secret);
        if (!d && room.drivers.size >= 8) return ws.close(4001, "Room full");
        if (!d) {
          d = new Driver();
          room.arrival(d, 0);
          d.name = String(m.name || "Driver").slice(0, 16);
          room.drivers.set(d.id, d);
        }
        d.ws?.close(4002);
        d.ws = ws;
        d.gone = 0;
        return ws.send(JSON.stringify({ code, id: d.id, secret: d.secret }));
      }
      if (!d || d.ws !== ws) return;
      if (m.action === "gps") {
        const { gps, target } = m;
        if (!Number.isSafeInteger(gps)) return;
        const valid = Array.isArray(target)
          ? target.length === 2 &&
            target.every(
              (x: unknown) => typeof x === "number" && Math.abs(x) <= 20000,
            )
          : Number.isInteger(target) && target >= 0 && target < routes.length;
        if (!valid || d.progress >= 0 || routing || now - lastRoute < 600) {
          ws.send(
            JSON.stringify({ gps, path: null, retry: valid && d.progress < 0 }),
          );
          return;
        }
        routing = true;
        lastRoute = now;
        void directions(d.position, d.height, d.angle, target).then((path) => {
          routing = false;
          if (d?.ws === ws && ws.readyState === 1)
            ws.send(JSON.stringify({ gps, path }));
        });
        return;
      }
      if (m.action === "drive") {
        d.steer =
          Number.isFinite(m.steer) && Math.abs(m.steer) <= 1 ? m.steer : 0;
        d.power = [-1, 1].includes(m.power) ? m.power : 0;
        d.handbrake = m.drift === true;
        d.boost = m.boost === true;
        d.input = now;
      } else if (m.action === "name")
        d.name = String(m.name || "Driver").slice(0, 16);
      else room.action(d, m.action, m.i, now);
    } catch {
      ws.close(1003);
    }
  });
  const window = setInterval(() => (count = 0), 10000);
  ws.on("close", () => clearInterval(window));
}
