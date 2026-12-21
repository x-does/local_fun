import { test } from "node:test";
import assert from "node:assert/strict";
import { Room } from "../room.ts";
import { settings, length, idle, tick } from "../game.ts";
import { tiles, tileCrossing, rewards } from "../cup.ts";

function party(cfg = {}) {
  const room = new Room(
    "tv",
    settings({ races: 3, laps: 1, ...cfg }, "kart"),
    () => {},
  );
  room.add("tv", "TV");
  room.receive("tv", { type: "role" });
  for (const id of ["a", "b", "c"]) {
    room.add(id, id);
    room.receive(id, { type: "ready" });
  }
  room.receive("tv", { type: "start" });
  const send = (id: string, type: string, opts = {}) =>
    room.receive(id, {
      type,
      round: room.round,
      version: room.cup?.pause?.version,
      ...opts,
    });
  const finish = () => {
    room.game!.t = 1000;
    room.game!.cars.forEach((c, i) => (c.finish = 900 + i));
    room.step();
  };
  return { room, send, finish };
}
test("TV host can open a poll; only current drivers vote, once each, and a new track starts directly", () => {
  const { room, send, finish } = party();
  finish();
  const pick = { track: 2, effect: "boost", target: "b" };
  send("a", "poll");
  assert.equal(room.cup?.pause?.mode, "host");
  send("a", "pick", pick);
  assert.deepEqual(room.cup?.pause?.picks, {});
  send("tv", "poll");
  room.add("late", "Late");
  const p = room.cup!.pause!;
  for (const id of ["late", "tv", "unknown"]) send(id, "pick", pick);
  send("a", "pick", { ...pick, version: p.version - 1 });
  send("b", "pick", { ...pick, target: "late" });
  send("a", "pick", { ...pick, track: 6 });
  send("c", "pick", { ...pick, effect: "hacked" });
  assert.deepEqual(p.picks, {});
  send("a", "pick", pick);
  send("a", "pick", { ...pick, track: 0 });
  send("b", "pick", pick);
  send("tv", "next");
  assert.equal(p.result.track, 1);
  assert.equal(room.round, 0);
  send("c", "pick", pick);
  send("b", "next");
  assert.equal(room.round, 0);
  send("tv", "next");
  assert.equal(room.cfg.track, 2);
  assert.equal(room.round, 1);
  assert.equal(room.game!.cars.length, 3);
  assert.equal(room.game!.t, -180);
  for (let i = 0; i < 180; i++) room.step();
  assert.equal(room.game!.cars[1].boost, 75);
  assert.equal(room.game!.cars[0].boost, 0);
  assert.equal(room.cup!.standings[0].points, 12);
  finish();
  send("tv", "next");
  finish();
  assert.equal(room.cup!.standings[0].points, 36);
  assert(!room.cup!.pause);
  send("tv", "again");
  assert(!room.cup && !room.game);
});
test("host can pick the sixth circuit and rotate back to the first", () => {
  const {room, send, finish} = party();
  finish();
  send("tv", "pick", {track:5, effect:"none", target:""});
  send("tv", "next");
  assert.equal(room.cfg.track, 5);
  finish();
  assert.equal(room.cup!.pause!.result.track, 0);
});
test("timed lap poll freezes positions and time, resumes with a single penalty, protects repeat targets", (t) => {
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  const { room, send } = party({ vote: true, lapBreaks: true, laps: 3 });
  const g = room.game!,
    a = g.cars[0];
  g.t = 200;
  a.s = length - 0.1;
  a.v = 40;
  room.step();
  const frozen = structuredClone(g.cars);
  assert.equal(g.cup?.pause?.lap, 2);
  const vote = { track: 0, effect: "drag", target: "a" };
  send("b", "pick", { ...vote, track: 2 });
  assert.deepEqual(g.cup!.pause!.picks, {});
  send("b", "pick", vote);
  now += 24000;
  room.step();
  assert.deepEqual(g.cars, frozen);
  now += 1000;
  room.step();
  assert.equal(a.stun, 105);
  assert.equal(g.t, 201);
  for (let i = 0; i < 120; i++) room.step();
  assert.equal(a.s, frozen[0].s);
  a.s = 2 * length - 0.1;
  room.step();
  send("b", "pick", vote);
  assert.equal(g.cup!.pause!.lap, 3);
  assert.deepEqual(g.cup!.pause!.picks, {});
  now += 25000;
  room.step();
  assert(!g.cup?.pause);
  assert.equal(room.cfg.track, 0);
});
test("unfinished lane marks survive the race and one line gives exactly one turbo and bonus", () => {
  const { room, send, finish } = party();
  function cross(i: number, x: number) {
    const g = room.game!,
      a = g.cars[0];
    a.x = x;
    a.s = tiles[i] + 0.2;
    tileCrossing(g, a, a.s - 0.4, length);
  }
  cross(0, -6);
  cross(1, 0);
  cross(2, 11);
  assert.equal(room.game!.cars[0].stun, 24);
  finish();
  send("tv", "next");
  const a = room.game!.cars[0];
  assert.equal(a.run!.board, 17);
  cross(0, -6);
  cross(1, 0);
  cross(2, 6);
  assert.equal(a.boost, 100);
  assert(a.run!.bingo);
  finish();
  assert.equal(room.cup!.standings[0].gained, 14);
  send("tv", "next");
  assert.equal(room.game!.cars[0].run!.board, 0);
  for (let i = 0; i < 180; i++) room.step();
  assert.equal(room.game!.cars[0].shield, 300);
});
test("default launch helps the last two in a full grid, including a DNF", () => {
  const {room, send, finish} = party({bots: 3});
  room.game!.t = 3000;
  room.game!.cars.forEach((c,i) => c.finish = [0,950,900,930,940,920][i]);
  room.step();
  send("tv", "next");
  for(let i=0;i<180;i++) room.step();
  assert.deepEqual(room.game!.cars.map(c => c.boost), [75,75,0,0,0,0]);
  finish();
  send("tv", "pick", {effect:"none", track:0, target:""});
  send("tv", "next");
  assert(room.game!.cars.every(c => c.run?.effect === "none"));
});
test("host restart restores the current Cup grid and rejects stale or guest aborts", () => {
  const {room, send, finish} = party();
  finish();
  send("tv", "next");
  const before = structuredClone(room.cup!.standings);
  const round = room.round;
  room.game!.t = 420;
  send("a", "restart");
  assert.equal(room.game!.t, 420);
  send("tv", "restart");
  assert.equal(room.game!.t, -180);
  assert.equal(room.game!.cup!.race, 2);
  assert.deepEqual(room.cup!.standings, before);
  send("tv", "lobby", {round});
  assert(room.game);
  send("tv", "lobby");
  assert(!room.game && !room.cup);
  assert.equal(room.drivers(), 3);
});
test("co-op shield and duel turbo are one-shot and limited to cups", () => {
  const { room } = party();
  const g = room.game!,
    [a, b] = g.cars;
  const inputs = new Map([a, b].map((c) => [c.id, { ...idle, gas: 1 }]));
  while (!a.run!.linked && g.t < 360) tick(g, inputs);
  assert.equal(a.shield, 300);
  assert.equal(b.shield, 300);
  a.shield = 0;
  rewards(g);
  assert.equal(a.shield, 0);
  inputs.get(b.id)!.gas = 0.8;
  while (!a.side!.outcome && g.t < 800) tick(g, inputs);
  assert.equal(a.boost, 75);
  a.boost = 0;
  rewards(g);
  assert.equal(a.boost, 0);
  assert.equal(settings({ races: 3 }, "tanks").races, 1);
});
test("a departing driver is removed from ballots and the host cannot replay a stale decision", () => {
  const { room, send, finish } = party({ vote: true });
  finish();
  send("a", "pick", { track: 2, effect: "shield", target: "b" });
  room.remove("b");
  assert.deepEqual(room.cup!.pause!.picks, {});
  room.remove("tv");
  assert.equal(room.owner, "a");
  send("a", "endCup", { version: 0 });
  assert(room.game);
  send("a", "endCup");
  assert(!room.game);
});
