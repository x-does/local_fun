import assert from "node:assert/strict";
import test from "node:test";
import { newArcade } from "../arcade.ts";
import { drop, dropCPU } from "../drop.ts";

function play(moves: string) {
  const a = newArcade();
  a.cells = Array(30).fill(0);
  for (const col of moves) assert.ok(drop(a, Number(col)));
  return a;
}

test("drops stack from the bottom and illegal moves preserve state", () => {
  const a = play("55555");
  assert.deepEqual(
    [29, 23, 17, 11, 5].map((i) => a.cells[i]),
    [1, 2, 1, 2, 1],
  );
  const before = structuredClone(a);
  for (const col of [-1, 6, 1.5, NaN, Infinity, 5]) {
    assert.equal(drop(a, col), false);
    assert.deepEqual(a, before);
  }
});

test("four across, down or on either diagonal ends play", () => {
  for (const moves of ["0515253", "01010121", "01123223343", "54432332212"]) {
    const a = play(moves);
    assert.equal(a.winner, moves.length % 2 ? 1 : 2);
    assert.equal(a.turn, a.winner - 1);
    const before = structuredClone(a);
    assert.equal(drop(a, 4), false);
    assert.equal(dropCPU(a), -1);
    assert.deepEqual(a, before);
  }
});

test("a filled board without four draws", () => {
  const a = play("032533251142122051413005354440");
  assert.equal(a.winner, 0);
});

test("CPU blocks threats but takes a win first, without changing the board", () => {
  const threat = play("05152");
  const before = structuredClone(threat);
  assert.equal(dropCPU(threat), 3);
  assert.deepEqual(threat, before);
  assert.equal(dropCPU(play("0515254")), 5);
});
