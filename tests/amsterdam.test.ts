import test from "node:test";
import assert from "node:assert/strict";
import { CityRoom, Driver, routes, citySocket } from "../amsterdam-server.ts";
import { WebSocket, WebSocketServer } from "ws";
import { once } from "node:events";
import { ahead } from "../amsterdam-scene.ts";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import type { Tile } from "../amsterdam-scene.ts";

test("street steering follows continuous bends and respects one-way traffic", () => {
  const d = new Driver();
  d.distance = 12;
  const forward = d.edge;
  d.steer = 1;
  d.power = -1;
  for (let i = 0; i < 32; i++) d.advance(1 / 30);
  assert.equal(d.offset, 0);
  assert.equal(d.edge, forward);
  d.place(1);
  d.distance = 12;
  d.power = -1;
  const origin = d.node,
    start = d.position;
  for (let i = 0; i < 75; i++) d.advance(1 / 30);
  assert.equal(d.edge.to, origin);
  assert.ok(
    Math.hypot(start[0] - d.position[0], start[1] - d.position[1]) < 0.01,
  );
  d.place(0);
  d.distance = d.edge.length - 0.1;
  d.speed = 6;
  const before = d.pose;
  d.advance(1 / 30);
  assert.ok(Math.abs(before.angle - d.pose.angle) < 0.15);
  assert.ok(
    Math.hypot(
      before.position[0] - d.position[0],
      before.position[1] - d.position[1],
    ) < 0.3,
  );
});

test(
  "room sockets restore the same entrant and allow a roaming third driver",
  { timeout: 8000 },
  async () => {
    const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
    server.on("connection", citySocket);
    await once(server, "listening");
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const sockets: WebSocket[] = [];
    async function join(name: string, code?: string, secret?: string) {
      const ws = new WebSocket(
        `ws://127.0.0.1:${(addr as { port: number }).port}`,
      );
      sockets.push(ws);
      await once(ws, "open");
      ws.send(JSON.stringify({ name, code, secret }));
      const hello = JSON.parse((await once(ws, "message"))[0].toString());
      return {
        ws,
        hello,
        send: (action: string, i: number) =>
          ws.send(JSON.stringify({ action, i })),
      };
    }
    try {
      const a = await join("A"),
        b = await join("B", a.hello.code),
        c = await join("C", a.hello.code);
      a.send("race", 0);
      b.send("race", 0);
      c.send("travel", 5);
      const disconnected = once(b.ws, "close");
      b.ws.close();
      await disconnected;
      const restored = await join("B", a.hello.code, b.hello.secret);
      assert.equal(restored.hello.id, b.hello.id);
      const state = JSON.parse(
        (await once(restored.ws, "message"))[0].toString(),
      );
      assert.equal(state.cars.length, 3);
      assert.deepEqual(
        new Set(state.entrants),
        new Set([a.hello.id, b.hello.id]),
      );
      assert.equal(
        state.cars.find((d: { name: string }) => d.name === "B").n,
        0,
      );
      assert.deepEqual(
        state.cars.find((d: { name: string }) => d.name === "C").p,
        routes[5].path[0],
      );
    } finally {
      for (const ws of sockets) ws.terminate();
      server.close();
    }
  },
);

test("all six directed courses complete and finishers keep driving", () => {
  assert.equal(routes.length, 6);
  for (const [i, r] of routes.entries()) {
    const room = new CityRoom(),
      a = new Driver(),
      b = new Driver(),
      spectator = new Driver();
    for (const d of [a, b, spectator]) room.drivers.set(d.id, d);
    for (const d of [a, b]) {
      room.action(d, "travel", i, 0);
      room.action(d, "race", i, 0);
    }
    room.action(a, "travel", (i + 1) % 6, 1);
    assert.equal(a.event, i);
    a.power = 1;
    let clock = 12000;
    for (; a.progress >= 0 && clock < 400000; clock += 33) {
      a.input = clock;
      room.tick(clock, 0.033);
    }
    assert.equal(a.progress, -1, r.name);
    assert.equal(room.results.length, 1);
    assert.equal(room.event, i);
    assert.equal(room.results[0].startsWith("1. "), true);
    const late = new Driver();
    room.drivers.set(late.id, late);
    room.action(late, "travel", i, clock);
    room.action(late, "race", i, clock);
    assert.equal(late.progress, -1);
    room.action(a, "travel", (i + 1) % 6, clock);
    assert.equal(a.event, (i + 1) % 6);
    a.power = 1;
    assert.equal(spectator.progress, -1);
    const finish = a.position;
    room.tick(clock, 0.033);
    assert.notDeepEqual(a.position, finish);
    b.gone = clock;
    room.tick(clock + 21000, 0.033);
    assert.equal(room.event, -1);
    assert.equal(room.retired.length, 1);
    room.action(a, "travel", i, clock + 22000);
    room.action(a, "race", i, clock + 22000);
    assert.equal(a.progress, 0);
    assert.deepEqual(room.retired, []);
    assert.deepEqual(room.results, []);
  }
});
test("race entry checks the level, countdown, and withdrawal once per driver", () => {
  const room = new CityRoom(),
    a = new Driver(),
    b = new Driver();
  for (const d of [a, b]) room.drivers.set(d.id, d);
  Object.defineProperty(a, "height", {
    value: b.height + 6,
    configurable: true,
  });
  room.action(a, "race", 0, 1);
  assert.equal(room.event, -1);
  Reflect.deleteProperty(a, "height");
  for (const d of [a, b]) room.action(d, "race", 0, 1);
  a.power = 1;
  a.input = 100;
  room.tick(100, 0.033);
  assert.equal(a.distance, 0);
  room.action(a, "withdraw", 0, 110);
  room.action(a, "withdraw", 0, 120);
  room.action(a, "race", 0, 130);
  assert.deepEqual(room.retired, ["Guest · retired"]);
  assert.equal(a.progress, -1);
  b.gone = 150;
  room.tick(19000, 0.033);
  assert.equal(room.drivers.get(b.id), b);
  b.gone = 0;
  b.power = 1;
  b.input = 19001;
  room.tick(19001, 0.033);
  assert.ok(b.distance > 0);
});
test("municipal tiles include water islands, courtyards, photo facades and separated crossings", () => {
  const { tiles } = JSON.parse(
    readFileSync("public/amsterdam/city.json", "utf8"),
  );
  const [points, edges, heights]: [number[][], number[][], number[]] =
    JSON.parse(gunzipSync(readFileSync("amsterdam-roads.gz")).toString());
  const directed = new Set(edges.map(([a, b]) => `${a}:${b}`));
  const locations = new Map(points.map((p, i) => [p.join(), i]));
  let water = 0,
    courtyards = 0,
    photos = 0,
    bridges = 0,
    tunnels = 0,
    oneWay = 0;
  for (const key of Object.keys(tiles)) {
    const t: Tile = JSON.parse(
      gunzipSync(readFileSync(`public/amsterdam/${key}.gz`)).toString(),
    );
    water += t.w.filter((r) => r.length > 1).length;
    courtyards += t.b.filter((r) => r.length > 2).length;
    photos += t.b.filter(
      ([, [[x, z]]]) => Math.hypot(x - 4198, z + 1391) < 100,
    ).length;
    for (const [x, z, X, Z, , , bridge, tunnel, y, Y, one] of t.r) {
      if (bridge && y >= 5 && Y >= 5) bridges++;
      if (tunnel && y <= -5 && Y <= -5) tunnels++;
      if (!one) continue;
      const a = locations.get(`${x},${z}`),
        b = locations.get(`${X},${Z}`);
      if (directed.has(`${a}:${b}`) && !directed.has(`${b}:${a}`)) oneWay++;
    }
  }
  for (const [name, count] of Object.entries({
    water,
    courtyards,
    photos,
    bridges,
    tunnels,
    oneWay,
  }))
    assert.ok(count > 0, name);
  for (const route of routes) {
    assert.deepEqual(
      route.nodes.map((i) => heights[i]),
      route.heights,
    );
    for (const [x, z] of route.path)
      assert.ok(tiles[`${Math.floor(x / 512)}_${Math.floor(z / 512)}`]);
  }
  assert.ok(routes[5].path[0][0] > 9000);
});
test("prefetch tracks direction and tile hashes match published data", () => {
  assert.ok(ahead([1, 1], 0, 38).includes("0_2"));
  assert.ok(ahead([1, 1], Math.PI, 38).includes("0_-3"));
  const { tiles } = JSON.parse(
    readFileSync("public/amsterdam/city.json", "utf8"),
  );
  for (const [key, hash] of Object.entries(tiles))
    assert.equal(
      createHash("sha256")
        .update(readFileSync(`public/amsterdam/${key}.gz`))
        .digest("hex")
        .slice(0, 16),
      hash,
    );
});
