import { test } from "node:test";
import assert from "node:assert/strict";
import { settings, start, tick, controls, ranking, shoulder, raceTicksLeft } from "../game.ts";
import { Room } from "../room.ts";
test("six circuits finish with seven bots and a driver; no off-track escapes", () => {
  for (let track = 0; track < 6; track++) {
    const g = start(
      settings({ track, laps: 3, bots: 7, chaos: true }, "kart"),
      [{ name: "Player", id: "1", ready: true, play: true }],
    );
    const inputs = new Map([["1", controls({ gas: 1, fire: true })]]);
    for (let i = 0; i < 19000 && !g.done; i++) {
      tick(g, inputs);
      assert(g.cars.every((c) => Math.abs(c.x) <= shoulder));
    }
    assert(g.done);
    assert.equal(g.cars.length, 8);
    assert(ranking(g)[0].finish > 0);
    assert(g.t < 18000);
  }
});
test("the finish clock matches both the grace period and five-minute limit", () => {
  for (const [first, deadline] of [[1500, 2701], [17900, 18000], [0, 18000]]) {
    const g = start(settings({bots: 0}, "kart"), ["A", "B"].map(id => ({
      id, name: id, play: true, ready: true,
    })));
    g.cars[0].finish = first;
    g.t = deadline - 2;
    tick(g, new Map());
    assert(!g.done);
    assert.equal(raceTicksLeft(g), 1);
    tick(g, new Map());
    assert(g.done);
    assert.equal(raceTicksLeft(g), 0);
  }
});

test("authority rejects forged state, non-owner starts, unready starts and excess drivers", () => {
  const r = new Room("0", settings({}, "kart"), () => {});
  for (let i = 0; i < 10; i++) r.add(String(i), "x");
  assert.equal(r.drivers(), 8);
  r.receive("0", { type: "start" });
  assert(!r.game);
  for (let i = 1; i < 8; i++) r.receive(String(i), { type: "ready" });
  r.receive("2", { type: "start" });
  assert(!r.game);
  r.receive("0", { type: "start" });
  r.receive("1", { type: "input", turn: Infinity, gas: 300, s: 9999 });
  assert.deepEqual(r.inputs.get("1"), {
    gas: 1,
    turn: 0,
    drift: false,
    fire: false,
  });
  r.remove("0");
  assert.equal(r.owner, "1");
});
test("an upward-facing tank steers and shoots toward the pressed direction", () => {
  for (const turn of [-1, 1]) {
    const g = start(settings({bots: 0}, "tanks"), [
      {name: "Player", id: "1", ready: true, play: true},
    ]);
    g.t = 0;
    for (let i = 0; i < 29; i++) tick(g, new Map([["1", controls({turn})]]));
    tick(g, new Map([["1", controls({gas: 1, fire: true})]]));
    assert(g.cars[0].x * turn > 0);
    assert(g.shots[0].x * turn > g.cars[0].x * turn);
  }
});

test("tank difficulty changes combat pace without locking players in repeated stuns", () => {
  const durations = [0, 1, 2].map(difficulty => {
    const g = start(settings({bots: 5, difficulty}, "tanks"), [
      {name: "Player", id: "1", ready: true, play: true},
    ]);
    let stunned = 0;
    while (!g.done) {
      tick(g, new Map());
      if (g.cars[0].stun) stunned++;
    }
    assert(stunned > 0 && stunned < g.t / 4);
    return g.t;
  });
  assert(durations[0] > durations[1] && durations[1] > durations[2]);
});

test("a recovering tank can shoot back without being tagged again", () => {
  const g = start(settings({bots: 0}, "tanks"), ["a", "b"].map(id => ({
    name: id, id, ready: true, play: true,
  })));
  g.t = 0;
  const [a, b] = g.cars;
  const shot = { x: a.x, s: a.s - 0.7, a: 0, id: b.id };
  g.shots.push({...shot});
  tick(g, new Map());
  assert(a.stun > 0);
  while (a.stun) tick(g, new Map());
  g.shots.push({...shot});
  tick(g, new Map([[a.id, controls({fire: true, gas: 1})]]));
  assert.equal(b.score, 1);
  assert(a.v > 0 && g.shots.some(s => s.id === a.id));
});

test("tank game scores and reaches a terminal state", () => {
  const g = start(settings({ bots: 4 }, "tanks"), []);
  while (!g.done) tick(g, new Map());
  assert(ranking(g)[0].score > 0);
  assert(g.t <= 5400);
});
test("last driver leaving returns spectators to a playable lobby without saving a finish", () => {
  const events: any[] = [];
  const room = new Room(
    "tv",
    settings({ bots: 1 }, "kart"),
    (m) => events.push(m),
    () => assert.fail("abandoned race recorded"),
  );
  room.add("tv", "Host");
  room.receive("tv", { type: "role" });
  room.add("driver", "Driver");
  room.receive("driver", { type: "ready" });
  room.receive("tv", { type: "start" });
  room.add("late", "Late");
  assert.equal(room.people.get("late")?.play, false);
  room.remove("driver");
  assert.equal(events.at(-1).active, false);
  assert.equal(room.game, undefined);
  room.receive("late", { type: "role" });
  room.receive("late", { type: "ready" });
  room.receive("tv", { type: "start" });
  assert.equal(events.at(-1).round, 1);
  assert.equal(events.at(-1).state.cars[0].id, "late");
});
