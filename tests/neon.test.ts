import assert from "node:assert/strict";
import test from "node:test";
import { newArcade } from "../arcade.ts";
import { neon, neonStart } from "../neon.ts";

function game(cells = Array<number>(9).fill(0), left = 10) {
  return { ...newArcade(), cells, left };
}

test("starts are mixed and solvable within the shared budget", () => {
  // Independent row-major masks for the nine crosses.
  const masks = [11, 23, 38, 89, 186, 308, 200, 464, 416];
  for (let n = 0; n < 32; n++) {
    const cells = neonStart();
    assert.equal(cells.length, 9);
    assert.deepEqual(new Set(cells), new Set([0, 1]));
    const start = parseInt(cells.join(""), 2);
    let states = new Set([start]);
    for (let taps = 0; taps < 10 && !states.has(511); taps++) {
      states = new Set([...states].flatMap((s) => masks.map((m) => s ^ m)));
    }
    assert.ok(states.has(511));
  }
});

test("corner and center taps alternate turns without wrapping rows", () => {
  const a = game();
  assert.ok(neon(a, 2));
  assert.deepEqual(a.cells, [0, 1, 1, 0, 0, 1, 0, 0, 0]);
  assert.deepEqual([a.turn, a.left, a.winner], [1, 9, -1]);
  assert.ok(neon(a, 4));
  assert.deepEqual(a.cells, [0, 0, 1, 1, 1, 0, 0, 1, 0]);
  assert.deepEqual([a.turn, a.left, a.winner], [0, 8, -1]);
});

test("lighting the last tiles takes precedence over exhaustion", () => {
  const win = game([1, 0, 1, 0, 0, 0, 1, 0, 1], 1);
  const loss = game(undefined, 1);
  assert.ok(neon(win, 4));
  assert.ok(neon(loss, 4));
  assert.equal(win.winner, 3);
  assert.equal(loss.winner, 0);
  for (const a of [win, loss]) {
    const before = structuredClone(a);
    assert.equal(neon(a, 0), false);
    assert.deepEqual(a, before);
  }
});

test("invalid taps leave the entire game untouched", () => {
  const a = game();
  const before = structuredClone(a);
  for (const value of [-1, 9, 1.5, NaN, Infinity]) {
    assert.equal(neon(a, value), false);
    assert.deepEqual(a, before);
  }
});
