import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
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
let points: Point[];
let elevations: number[];
type Edge = { to: number; width: number; angle: number; length: number };
let exits: Edge[][];
export function loadRoads() {
  if (exits) return;
  const [coords, edges, heights]: [Point[], number[][], number[]] = JSON.parse(
    gunzipSync(readFileSync("amsterdam-roads.gz")).toString(),
  );
  points = coords;
  elevations = heights;
  exits = coords.map(() => []);
  for (const [a, b, width] of edges) {
    const x = points[b][0] - points[a][0],
      z = points[b][1] - points[a][1];
    exits[a].push({
      to: b,
      width,
      length: Math.hypot(x, z),
      angle: Math.atan2(x, z),
    });
  }
}
const token = () => randomBytes(18).toString("hex");
export class Driver {
  id = token().slice(0, 8);
  secret = token();
  name = "Guest";
  ws?: WebSocket;
  gone = 0;
  node = 0;
  edge!: Edge;
  distance = 0;
  speed = 0;
  offset = 0;
  steer = 0;
  power = 0;
  input = 0;
  progress = -1;
  event = 0;
  buffer = 0;
  turn = 0;
  constructor() {
    loadRoads();
    this.place(0);
  }
  place(index: number) {
    this.event = index;
    const [a, b] = routes[index].nodes;
    this.node = a;
    this.edge = exits[a].find((e) => e.to === b)!;
    this.distance =
      this.speed =
      this.offset =
      this.steer =
      this.power =
      this.buffer =
      this.turn =
        0;
  }
  get height() {
    const h = elevations[this.node];
    return (
      h + ((elevations[this.edge.to] - h) * this.distance) / this.edge.length
    );
  }
  get position(): Point {
    const [x, z] = points[this.node],
      s = Math.sin(this.edge.angle),
      c = Math.cos(this.edge.angle);
    return [
      x + s * this.distance + c * this.offset,
      z + c * this.distance - s * this.offset,
    ];
  }
  advance(dt: number) {
    const racing = this.progress >= 0,
      route = routes[this.event].nodes;
    this.speed = Math.max(
      0,
      Math.min(
        38,
        this.speed + dt * (this.power > 0 ? 9 : this.power < 0 ? -22 : -4),
      ),
    );
    this.offset = Math.min(
      Math.max(0, this.edge.width / 2 - 1),
      Math.max(
        Math.min(0, 1 - this.edge.width / 2),
        this.offset + dt * this.steer * 4,
      ),
    );
    if (this.steer) {
      this.buffer = 1;
      this.turn = this.steer;
    } else this.buffer -= dt;
    this.distance += this.speed * dt;
    while (this.distance >= this.edge.length) {
      this.distance -= this.edge.length;
      const last = this.node;
      this.node = this.edge.to;
      if (racing && this.node === route[this.progress + 1]) {
        this.progress++;
        if (this.progress === route.length - 1) {
          this.progress = -1;
          this.distance = 0;
          const options = exits[this.node];
          this.edge = options.reduce((a, b) =>
            Math.cos(a.angle - this.edge.angle) >
            Math.cos(b.angle - this.edge.angle)
              ? a
              : b,
          );
          return true;
        }
      }
      const options = exits[this.node];
      if (!options.length) {
        this.place(this.event);
        if (racing) this.progress = 0;
        return false;
      }
      const forward = options.filter((e) => e.to !== last);
      const turn = forward.length > 1 && this.buffer > 0 ? this.turn : 0;
      const angle = this.edge.angle + turn * 1.45;
      const best = (forward.length ? forward : options).reduce((a, b) =>
        Math.cos(a.angle - angle) > Math.cos(b.angle - angle) ? a : b,
      );
      // Keep a registered run on its directed course; controls select turns in free roam.
      const next =
        (racing && options.find((e) => e.to === route[this.progress + 1])) ||
        best;
      const bend = Math.atan2(
        Math.sin(next.angle - this.edge.angle),
        Math.cos(next.angle - this.edge.angle),
      );
      if (racing && Math.abs(bend) > 0.48) {
        const limit = 30 - Math.min(18, Math.abs(bend) * 9);
        const aligned = this.buffer > 0 && this.turn === Math.sign(bend);
        if (this.speed > limit + (aligned ? 4 : 0))
          this.speed *= aligned ? 0.68 : 0.32;
        else if (!aligned) this.speed *= 0.8;
      }
      this.edge = next;
      if (turn) this.buffer = 0;
    }
    return false;
  }
}
export class CityRoom {
  drivers = new Map<string, Driver>();
  event = -1;
  start = 0;
  results: string[] = [];
  entrants = new Set<string>();
  retired: string[] = [];
  action(d: Driver, action: string, i: number, now: number) {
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
    for (const [id, d] of this.drivers) {
      if (d.gone && now - d.gone > 20000) {
        this.action(d, "withdraw", 0, now);
        this.drivers.delete(id);
        continue;
      }
      if (now - d.input > 600) d.power = d.steer = 0;
      if (!d.gone && (d.progress < 0 || now >= this.start) && d.advance(dt))
        this.results.push(
          `${this.results.length + 1}. ${d.name} · ${((now - this.start) / 1000).toFixed(2)} s`,
        );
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
      event: room.event,
      time: room.start - now,
      results: [...room.results, ...room.retired],
      entrants: [...room.entrants],
      cars: cars.map((d) => ({
        id: d.id,
        name: d.name,
        p: d.position,
        y: d.height,
        a: d.edge.angle,
        v: d.speed,
        n: d.progress,
      })),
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
        d.steer = [-1, 1].includes(m.steer) ? m.steer : 0;
        d.power = [-1, 1].includes(m.power) ? m.power : 0;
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
