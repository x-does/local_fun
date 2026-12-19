import { test } from "node:test";
import assert from "node:assert/strict";
import { flip, newMemory, settle } from "../memory.ts";

const ordered = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6];

function game() {
  return { ...newMemory(), deck: [...ordered] };
}

test("a fresh board contains six pairs and twelve hidden tiles", () => {
  const m = newMemory();
  assert.deepEqual([...m.deck].sort(), ordered);
  assert.deepEqual(m.visible, Array(12).fill(0));
  assert.equal(m.first, -1);
  assert.equal(m.tries, 12);
  assert.equal(m.pauseUntil, 0);
});

test("only a second valid flip spends a try", () => {
  const m = game();
  assert.equal(flip(m, 0, 0), "first");
  const before = structuredClone(m);
  for (const i of [-1, 12, 0.5, NaN, 0]) {
    assert.equal(flip(m, i, 1), "invalid");
  }
  assert.equal(settle(m, 2000), false);
  assert.deepEqual(m, before);
  assert.equal(flip(m, 1, 2001), "match");
  assert.equal(m.tries, 11);
  assert.equal(m.first, -1);
  assert.equal(flip(m, 1, 2002), "invalid");
});

test("a miss blocks flips until settlement and preserves earlier matches", () => {
  const m = game();
  flip(m, 0, 0);
  flip(m, 1, 1);
  flip(m, 2, 2);
  assert.equal(flip(m, 4, 100), "miss");
  assert.equal(m.tries, 10);
  assert.equal(m.pauseUntil, 1200);
  assert.equal(settle(m, 1199), false);
  assert.equal(flip(m, 3, 1200), "invalid");
  assert.deepEqual(m.visible.slice(0, 5), [1, 1, 2, 0, 3]);
  assert.equal(settle(m, 1200), true);
  assert.deepEqual(m.visible.slice(0, 5), [1, 1, 0, 0, 0]);
  assert.equal(settle(m, 1201), false);
  assert.equal(flip(m, 2, 1201), "first");
});

test("completing the board wins even on the last try", () => {
  const m = game();
  m.tries = 6;
  for (let i = 0; i < 12; i += 2) {
    assert.equal(flip(m, i, i), "first");
    assert.equal(flip(m, i + 1, i + 1), i === 10 ? "won" : "match");
  }
  assert.equal(settle(m, 5000), false);
  assert.deepEqual(m.visible, ordered);
});

test("a final miss or incomplete match freezes the losing display", () => {
  for (const second of [1, 2]) {
    const m = game();
    m.tries = 1;
    flip(m, 0, 0);
    assert.equal(flip(m, second, 1), "lost");
    assert.equal(m.tries, 0);
    assert.equal(settle(m, 5000), false);
    assert.equal(flip(m, 3, 5001), "invalid");
    assert.equal(m.visible[0], 1);
    assert.equal(m.visible[second], ordered[second]);
  }
});
