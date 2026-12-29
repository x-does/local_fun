import { readFileSync } from "node:fs";
import { Vehicle, nearby } from "./amsterdam-physics.ts";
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
  hit: Kind | null = null;
  event = 0;
  constructor() {
    super();
    this.place(0);
  }
  place(index: number) {
    this.event = index;
    this.recover();
  }
  recover() {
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
      this.step(dt / steps);
      if (this.wreck) {
        if (this.elapsed >= 3.5) {
          this.recover();
          return false;
        }
        continue;
      }
      if (this.progress < 0) continue;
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
  hits = new Map<string, number>();
  collide(d: Driver, now: number) {
    if (
      d.progress >= 0 ||
      d.wreck ||
      Math.abs(d.height) > 0.6 ||
      Math.abs(d.speed) < 1.5
    )
      return;
    const [x, z] = d.position,
      s = Math.sin(d.angle),
      c = Math.cos(d.angle);
    for (const road of nearby(x, z)?.roads ?? [])
      for (const item of street(road)) {
        if (this.hits.has(item.id)) continue;
        const p = pose(item, now / 1000),
          dx = p.x - x,
          dz = p.z - z;
        if (Math.abs(dx * c - dz * s) > 1.3 || Math.abs(dx * s + dz * c) > 2.24)
          continue;
        this.hits.set(item.id, now);
        if (this.hits.size > 128)
          this.hits.delete(this.hits.keys().next().value!);
        d.score += points[item.kind];
        d.hit = item.kind;
        d.speed *= item.kind === "cone" ? 0.98 : 0.89;
      }
  }
  drivers = new Map<string, Driver>();
  event = -1;
  start = 0;
  results: string[] = [];
  entrants = new Set<string>();
  retired: string[] = [];
  action(d: Driver, action: string, i: number, now: number) {
    if (d.wreck && action !== "withdraw") return;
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
      d.place(i);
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
    for (const [id, d] of this.drivers) {
      if (d.gone && now - d.gone > 20000) {
        this.action(d, "withdraw", 0, now);
        this.drivers.delete(id);
        continue;
      }
      if (now - d.input > 600) {
        d.power = d.steer = 0;
        d.handbrake = false;
      }
      if (d.gone || (d.progress >= 0 && now < this.start)) continue;
      if (d.advance(dt))
        this.results.push(
          `${this.results.length + 1}. ${d.name} · ${((now - this.start) / 1000).toFixed(2)} s`,
        );
      else this.collide(d, now);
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
          a: d.angle,
          pitch: d.pitch,
          v: d.speed,
          score: d.score,
          hit: d.hit,
          slip: d.lateral,
          drifting: d.drifting,
          paved: d.paved,
          damage: d.damage,
          wreck: d.wreck,
          elapsed: d.elapsed,
          n: d.progress,
        };
      }),
    });
    for (const d of cars)
      if (d.ws?.readyState === 1 && d.ws.bufferedAmount < 65536)
        d.ws.send(state);
  }
}, 1000 / 30).unref();

export function citySocket(ws: WebSocket) {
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
          d.name = String(m.name || "Driver").slice(0, 16);
          room.drivers.set(d.id, d);
        }
        d.ws?.close(4002);
        d.ws = ws;
        d.gone = 0;
        return ws.send(JSON.stringify({ code, id: d.id, secret: d.secret }));
      }
      if (!d || d.ws !== ws) return;
      if (m.action === "drive") {
        d.steer =
          Number.isFinite(m.steer) && Math.abs(m.steer) <= 1 ? m.steer : 0;
        d.power = [-1, 1].includes(m.power) ? m.power : 0;
        d.handbrake = m.drift === true;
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
