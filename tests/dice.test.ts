import assert from "node:assert/strict";
import test from "node:test";
import { newArcade } from "../arcade.ts";
import { dice, diceCPU } from "../dice.ts";

function table() {
  return { ...newArcade(), cells: [0, 0, 0, 0] };
}

test("rolls stack until bank; a bust passes and clears only the pot", (t) => {
  const a = table();
  const rolls = [0.99, 0.2, 0.5, 0];
  t.mock.method(Math, "random", () => rolls.shift()!);
  assert.ok(dice(a, 0));
  assert.ok(dice(a, 0));
  assert.deepEqual(a.cells, [0, 0, 8, 2]);
  assert.equal(a.turn, 0);
  assert.ok(dice(a, 1));
  assert.deepEqual(a.cells, [8, 0, 0, 2]);
  assert.equal(a.turn, 1);
  assert.ok(dice(a, 0));
  assert.deepEqual(a.cells, [8, 0, 4, 4]);
  assert.ok(dice(a, 0));
  assert.deepEqual(a.cells, [8, 0, 0, 1]);
  assert.equal(a.turn, 0);
});

test("only banking wins, at or above 20, and locks the table", (t) => {
  t.mock.method(Math, "random", () => 0.5);
  for (const turn of [0, 1]) {
    const a = table();
    a.turn = turn;
    a.cells[turn] = 16 + turn;
    assert.ok(dice(a, 0));
    assert.equal(a.winner, -1);
    assert.equal(diceCPU(a), 1);
    assert.ok(dice(a, 1));
    assert.equal(a.winner, turn + 1);
    assert.equal(a.cells[turn], 20 + turn);
    assert.equal(a.cells[2], 0);
    const finished = structuredClone(a);
    assert.equal(dice(a, 0), false);
    assert.equal(dice(a, 1), false);
    assert.deepEqual(a, finished);
  }
});

test("empty banks and invalid moves leave the table untouched", () => {
  const a = table();
  const before = structuredClone(a);
  for (const value of [1, -1, 0.5, 2, NaN, Infinity]) {
    assert.equal(dice(a, value), false);
    assert.deepEqual(a, before);
  }
});

test("CPU rolls from zero and banks a substantial pot", () => {
  const a = table();
  assert.equal(diceCPU(a), 0);
  a.cells[2] = 10;
  assert.equal(diceCPU(a), 1);
});
