import { test } from "node:test";
import assert from "node:assert/strict";
import { challenges, duelTicks, linkTicks } from "../challenges.ts";
import {
  idle,
  length,
  ranking,
  settings,
  start,
  tick,
  type Mode,
} from "../game.ts";

function race(humans = 2, bots = 0, mode: Mode = "kart") {
  const members = Array.from({ length: humans }, (_, i) => ({
    id: String(i),
    name: String(i),
    play: true,
    ready: true,
  }));
  const g = start(settings({ bots }, mode), members);
  g.t = 0;
  const inputs = new Map(members.map(({ id }) => [id, { ...idle, gas: 1 }]));
  const { cars } = g;
  if (mode === "kart")
    cars.forEach((c, i) => {
      c.s = 100 - i * 6;
      c.v = 30;
    });
  // Hold geometry fixed between checkpoints to isolate challenge timing from physics.
  function advance(ticks: number) {
    for (let i = 0; i < ticks; i++) {
      g.t++;
      challenges(g, inputs, g.cfg.laps * length);
    }
  }
  const scores = () => cars.map((c) => c.score);
  const outcomes = () => cars.map((c) => c.side!.outcome);
  return { g, cars, inputs, advance, scores, outcomes };
}

test("co-op prefers a human over a closer bot and releases a disconnected partner", () => {
  const {
    g,
    cars: [a, b, bot],
    inputs,
    scores,
  } = race(2, 1);
  bot.s = a.s;
  tick(g, inputs);
  assert.equal(a.side!.partner, 1);
  assert.equal(b.side!.partner, 0);
  assert.equal(bot.side!.partner, -1);
  inputs.delete(b.id);
  tick(g, inputs);
  for (const c of [a, b]) {
    assert.equal(c.side!.partner, -1);
    assert.equal(c.side!.link, 0);
  }
  assert.deepEqual(scores(), [0, 0, 0]);
});

test("a bot can complete co-op and race without a player input", () => {
  const {
    cars: [, bot],
    advance,
    scores,
    outcomes,
  } = race(1, 1);
  advance(linkTicks);
  assert.deepEqual(scores(), [1, 1]);
  bot.s += 3;
  advance(duelTicks);
  assert.deepEqual(outcomes(), ["loss", "win"]);
  assert.deepEqual(scores(), [1, 2]);
});

test("sprint rewards distance gained once and keeps race order by progress and finish time", () => {
  const {
    g,
    cars: [a, b],
    advance,
    scores,
    outcomes,
  } = race();
  advance(linkTicks - 1);
  assert.deepEqual(scores(), [0, 0]);
  advance(1);
  assert.deepEqual(scores(), [1, 1]);
  assert.equal(a.side!.rival, 1);
  assert.equal(b.side!.rival, 0);
  a.s += 150;
  b.s += 153;
  advance(duelTicks - 1);
  assert.deepEqual(outcomes(), ["", ""]);
  assert.deepEqual(scores(), [1, 1]);
  advance(1);
  assert.deepEqual(outcomes(), ["loss", "win"]);
  assert.deepEqual(scores(), [1, 2]);
  assert.equal(ranking(g)[0], a);
  advance(linkTicks + duelTicks);
  assert.deepEqual(scores(), [1, 2]);
  a.s = b.s = length;
  a.finish = g.t;
  b.finish = g.t + 1;
  assert.equal(ranking(g)[0], a);
});

test("equal gains tie even when the pair started apart", () => {
  const { cars, advance, scores, outcomes } = race();
  advance(linkTicks);
  for (const c of cars) c.s += 150;
  advance(duelTicks);
  assert.deepEqual(outcomes(), ["tie", "tie"]);
  assert.deepEqual(scores(), [1, 1]);
});

test("pair the whole group even when the nearest two would strand both outer drivers", () => {
  const { cars, advance } = race(4);
  cars.forEach((car, i) => (car.s = [300, 301, 281, 320][i]));
  advance(1);
  assert.deepEqual(
    cars.map((c) => c.side!.partner),
    [2, 3, 0, 1],
  );
});

test("gold drift counts during a stronger boost but not on lost input", () => {
  const {
    g,
    cars: [a, b],
    inputs,
  } = race();
  a.charge = b.charge = 90;
  a.boost = 90;
  inputs.delete(b.id);
  tick(g, inputs);
  assert.equal(a.score, 1);
  assert.equal(b.score, 0);
});

test("a short run to the finish cannot substitute for the full solo target", () => {
  const {
    g,
    cars: [a],
    inputs,
    advance,
  } = race(1);
  advance(linkTicks - 1);
  a.s = length - 0.6;
  advance(1);
  tick(g, inputs);
  tick(g, inputs);
  assert(a.finish);
  assert.equal(a.score, 1);
  assert.equal(a.side!.outcome, "loss");
});

test("disconnect voids a live sprint and reconnect cannot restart it", () => {
  const {
    cars: [a, b],
    inputs,
    advance,
    scores,
    outcomes,
  } = race();
  advance(linkTicks);
  a.s += 3;
  inputs.delete(b.id);
  advance(30);
  assert.deepEqual(outcomes(), ["void", "void"]);
  inputs.set(b.id, { ...idle, gas: 1 });
  advance(linkTicks + duelTicks);
  assert.deepEqual(scores(), [1, 1]);
  assert.deepEqual(outcomes(), ["void", "void"]);
});

test("only a strong drift release earns a star, once per driver", () => {
  const {
    g,
    cars: [a],
    inputs,
  } = race(2);
  inputs.delete("1");
  a.s = 0;
  const u = inputs.get(a.id)!;
  function drift(frames: number) {
    u.drift = true;
    for (let i = 0; i < frames; i++) {
      if (!u.turn || Math.abs(a.x) > 4) u.turn = a.x < 0 ? 1 : -1;
      tick(g, inputs);
    }
    u.drift = false;
    u.turn = 0;
    tick(g, inputs);
    assert(a.boost > 0);
    const duration = a.boost;
    for (let i = 0; i < duration; i++) tick(g, inputs);
    assert.equal(a.boost, 0);
  }
  drift(30);
  assert.equal(a.score, 0);
  assert.equal(a.side!.drift, false);
  drift(90);
  assert.equal(a.side!.drift, true);
  assert.equal(a.score, 1);
  drift(90);
  assert.equal(a.score, 1);
});

test("tank mode has no challenges or passive rewards", () => {
  const { g, cars, inputs, scores } = race(2, 0, "tanks");
  for (let i = 0; i < linkTicks + duelTicks; i++) tick(g, inputs);
  assert(cars.every((c) => c.side === undefined));
  assert.deepEqual(scores(), [0, 0]);
});

test("odd driver gets an independent pace trial and cannot collect duplicate team stars", () => {
  const {
    cars: [a, b, c],
    advance,
    scores,
  } = race(3);
  c.s = 300;
  advance(linkTicks);
  assert(c.side!.solo);
  assert.deepEqual(scores(), [1, 1, 1]);
  c.s += 245;
  advance(duelTicks);
  assert.equal(c.side!.outcome, "win");
  a.s = b.s = c.s;
  advance(linkTicks + duelTicks);
  assert.deepEqual(scores(), [1, 1, 2]);
});

test("a short input interruption does not decide a duel", () => {
  const {
    cars: [a, b],
    inputs,
    advance,
    outcomes,
  } = race();
  advance(linkTicks);
  inputs.delete(a.id);
  advance(10);
  inputs.set(a.id, { ...idle, gas: 1 });
  b.s += 5;
  advance(duelTicks);
  assert.deepEqual(outcomes(), ["loss", "win"]);
});

test("crossing the finish line settles the sprint before its deadline", () => {
  const {
    g,
    cars: [a, b],
    inputs,
    advance,
    scores,
    outcomes,
  } = race();
  advance(linkTicks);
  a.s = length - 0.1;
  b.s = length - 12;
  tick(g, inputs);
  assert.equal(a.finish, g.t);
  assert.deepEqual(outcomes(), ["win", "loss"]);
  assert.deepEqual(scores(), [2, 1]);
});
