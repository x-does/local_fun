import assert from "node:assert/strict";
import { test } from "node:test";
import { arcadeMove, newArcade, type Arcade } from "../arcade.ts";

function send(a: Arcade, id: string, action: string, args = {}) {
  return arcadeMove(
    a,
    id,
    { type: "arcade", action, rev: a.rev, ...args },
    1000,
  );
}

function pair(kind: Arcade["kind"]) {
  const a = newArcade();
  assert(send(a, "a", "join", { kind }));
  assert(send(a, "b", "join"));
  const before = structuredClone(a);
  assert(!send(a, "c", "move", { value: 0 }));
  assert(!send(a, "a", "move", { value: 0, rev: a.rev - 1 }));
  assert.deepEqual(a, before);
  return a;
}

function play(a: Arcade, ...values: number[]) {
  for (const value of values)
    assert(send(a, a.seats[a.turn], "move", { value }));
}

test("drop stacks five high, rejects full columns and resolves four in a row", () => {
  const a = pair("drop");
  for (const value of [-1, 6, 1.5]) assert(!send(a, "a", "move", { value }));
  play(a, 5, 5, 5, 5, 5);
  assert(!send(a, "b", "move", { value: 5 }));
  play(a, 0, 0, 1, 1, 2, 2, 3);
  assert.equal(a.winner, 2);
  assert(!send(a, "c", "again"));
  assert(send(a, "b", "again"));
  assert.deepEqual(a.cells, Array(30).fill(0));
  play(a, 0, 1, 0, 1, 0, 1, 0);
  assert.equal(a.winner, 1);
});

test("dice requires banking to win and a bust passes the turn", (t) => {
  const a = pair("dice");
  const roll = t.mock.method(Math, "random", () => 0.7); // five
  assert(!send(a, "a", "move", { value: 2 }));
  play(a, 0, 0, 0, 1);
  assert.equal(a.turn, 1);
  roll.mock.mockImplementationOnce(() => 0);
  play(a, 0);
  assert.equal(a.turn, 0);
  play(a, 0);
  assert.equal(a.winner, -1);
  play(a, 1);
  assert.equal(a.winner, 1);
  assert(send(a, "a", "again"));
  play(a, 0, 1);
  assert.equal(a.winner, -1);
});

test("CPU replies in drop and dice; leaving clears each game", (t) => {
  const a = newArcade();
  assert(send(a, "a", "cpu", { kind: "drop" }));
  play(a, 5);
  assert.equal(a.cells[29], 1);
  assert.equal(a.cells.filter((v) => v === 2).length, 1);
  assert.equal(a.turn, 0);
  assert(send(a, "a", "leave"));
  assert.deepEqual(a, { ...newArcade(), rev: a.rev });
  assert(send(a, "a", "cpu", { kind: "dice" }));
  const roll = t.mock.method(Math, "random", () => 0);
  roll.mock.mockImplementationOnce(() => 0.7);
  play(a, 0, 1);
  assert(roll.mock.callCount() >= 2);
  assert.equal(a.turn, 0);
  assert(send(a, "a", "leave"));
  assert.deepEqual(a, { ...newArcade(), rev: a.rev });
});

test("neon needs two humans and alternates for ten toggles", () => {
  const solo = newArcade();
  assert(!send(solo, "a", "cpu", { kind: "neon" }));
  assert(send(solo, "a", "join", { kind: "neon" }));
  assert(!send(solo, "a", "cpu"));
  assert(!send(solo, "a", "move", { value: 0 }));
  const a = pair("neon");
  const start = a.cells.slice();
  assert.equal(start.length, 9);
  assert(!send(a, "a", "move", { value: 9 }));
  // Keep opposite corners different after the first press to avoid solving.
  const cell = start[0] === start[8] ? 0 : 4;
  play(a, cell);
  assert.notEqual(a.cells[cell], start[cell]);
  assert.equal(a.left, 9);
  assert(!send(a, "a", "move", { value: cell }));
  play(a, cell);
  assert.deepEqual(a.cells, start);
  for (let i = 0; i < 4; i++) play(a, cell, cell);
  assert.equal(a.winner, 0);
  assert(send(a, "b", "again"));
  assert.equal(a.left, 10);
  assert.equal(a.winner, -1);
});
