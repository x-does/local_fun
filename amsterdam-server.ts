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
  previous?: Edge;
  brakeHold = 0;
  constructor() {
    loadRoads();
    this.place(0);
  }
  place(index: number) {
    this.previous = undefined;
    this.brakeHold = 0;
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
  get pitch() {
    return Math.atan2(
      elevations[this.edge.to] - elevations[this.node],
      this.edge.length,
    );
  }
  // Use the same exit to preview the bend and to commit at the junction.
  choose(edge: Edge, from: number, nextNode?: number) {
    const options = exits[edge.to];
    if (nextNode !== undefined) return options.find((e) => e.to === nextNode);
    const forward = options.filter((e) => e.to !== from);
    const angle =
      edge.angle +
      (forward.length > 1 && this.buffer > 0 ? this.turn * 1.45 : 0);
    return (forward.length ? forward : options).reduce<Edge | undefined>(
      (best, e) =>
        !best || Math.cos(e.angle - angle) > Math.cos(best.angle - angle)
          ? e
          : best,
      undefined,
    );
  }
  get pose() {
    const left = this.edge.length - this.distance;
    const before = left < this.distance;
    const a = before ? this.edge : this.previous;
    const b = before
      ? this.choose(
          this.edge,
          this.node,
          this.progress >= 0
            ? routes[this.event].nodes[this.progress + 2]
            : undefined,
        )
      : this.edge;
    let angle = this.edge.angle;
    const [x, z] = points[this.node],
      s = Math.sin(this.edge.angle),
      c = Math.cos(this.edge.angle);
    let px = x + s * this.distance,
      pz = z + c * this.distance;
    if (a && b) {
      const radius = Math.min(5, a.length / 2, b.length / 2, a.width, b.width),
        d = before ? -left : this.distance;
      if (Math.abs(d) < radius && Math.cos(a.angle - b.angle) > -0.92) {
        const t = (radius + d) / (2 * radius),
          k = radius * Math.min(t, 1 - t) ** 2;
        px += k * (Math.sin(b.angle) - Math.sin(a.angle));
        pz += k * (Math.cos(b.angle) - Math.cos(a.angle));
        angle =
          a.angle +
          t *
            Math.atan2(
              Math.sin(b.angle - a.angle),
              Math.cos(b.angle - a.angle),
            );
      }
    }
    const position: Point = [
      px + Math.cos(angle) * this.offset,
      pz - Math.sin(angle) * this.offset,
    ];
    return { position, angle };
  }
  get position() {
    return this.pose.position;
  }
  advance(dt: number) {
    const racing = this.progress >= 0,
      route = routes[this.event].nodes;
    // A deliberate hold at rest turns around only where the reverse edge exists.
    if (!racing && this.power < 0 && this.speed === 0) {
      const prev = this.brakeHold;
      this.brakeHold += dt;
      if (prev < 0.65 && this.brakeHold >= 0.65) {
        const reverse = exits[this.edge.to].find((e) => e.to === this.node);
        if (reverse) {
          this.node = this.edge.to;
          this.edge = reverse;
          this.distance = Math.max(0, reverse.length - this.distance - 0.001);
          this.offset = -this.offset;
          this.previous = undefined;
          this.buffer = 0;
        }
      }
    } else this.brakeHold = 0;
    this.speed = Math.max(
      0,
      Math.min(
        racing ? 38 : 29,
        this.speed +
          dt *
            (this.power > 0 ? (racing ? 9 : 6.5) : this.power < 0 ? -16 : -2.5),
      ),
    );
    this.offset = Math.min(
      Math.max(0, this.edge.width / 2 - 1),
      Math.max(
        Math.min(0, 1 - this.edge.width / 2),
        this.offset +
          dt *
            Math.min(this.speed * 0.55, 4) *
            (this.steer || -this.offset * 0.48),
      ),
    );
    if (this.steer) {
      this.buffer = 1.5;
      this.turn = this.steer;
    } else this.buffer -= dt;
    if (!racing && this.speed > 6 && this.edge.length - this.distance < 35) {
      const exit = this.choose(this.edge, this.node);
      if (exit) {
        const curve = 1 - Math.cos(exit.angle - this.edge.angle);
        const limit = Math.sqrt(
          36 / Math.max(0.02, curve) + 18 * (this.edge.length - this.distance),
        );
        if (this.speed > limit)
          this.speed = Math.max(limit, this.speed - 19 * dt);
      }
    }
    this.distance += this.speed * dt;
    while (this.distance >= this.edge.length) {
      this.distance -= this.edge.length;
      const last = this.node;
      this.previous = this.edge;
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
      const turn =
        options.filter((e) => e.to !== last).length > 1 && this.buffer > 0;
      const next = this.choose(
        this.edge,
        last,
        racing ? route[this.progress + 1] : undefined,
      )!;
      const bend = Math.atan2(
        Math.sin(next.angle - this.edge.angle),
        Math.cos(next.angle - this.edge.angle),
      );
      this.offset =
        Math.sign(this.offset) *
        Math.min(Math.abs(this.offset), Math.max(0, next.width / 2 - 1));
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
      cars: cars.map((d) => {
        const pose = d.pose;
        return {
          id: d.id,
          name: d.name,
          p: pose.position,
          y: d.height,
          a: pose.angle,
          pitch: d.pitch,
          v: d.speed,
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
