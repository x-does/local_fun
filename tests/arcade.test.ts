import { test } from "node:test";
import assert from "node:assert/strict";
import {
  arcadeExpire,
  arcadeLeave,
  arcadeMove,
  newArcade,
  type Arcade,
} from "../arcade.ts";

function send(a: Arcade, id: string, action: string, args = {}, now = 1000) {
  return arcadeMove(
    a,
    id,
    { type: "arcade", action, rev: a.rev, ...args },
    now,
  );
}

function pair(kind: Arcade["kind"] = "grid") {
  const a = newArcade();
  assert(send(a, "a", "join", { kind }));
  assert(send(a, "b", "join"));
  return a;
}

function moves(a: Arcade, ...values: number[]) {
  for (const value of values) {
    const rev = a.rev;
    assert(send(a, a.seats[a.turn], "move", { value }));
    assert.equal(a.rev, rev + 1);
  }
}

test("only fresh legal actions change the board or extend the deadline", () => {
  const a = newArcade();
  assert(!send(a, "a", "join", { kind: "other" }));
  assert(!send(a, "cpu", "join"));
  assert.deepEqual(a, newArcade());
  assert(send(a, "a", "join"));
  assert(!send(a, "a", "join"));
  assert(!send(a, "a", "move", { value: 0 }));
  assert(!send(a, "b", "cpu"));
  assert(!send(a, "b", "join", { kind: "take" }));
  assert(send(a, "b", "join"));
  moves(a, 0);
  const snapshot = structuredClone(a);
  for (const id of ["c", "d"]) {
    for (const action of ["move", "join", "cpu", "leave", "again"])
      assert(!send(a, id, action, { value: 1 }, 2000));
    assert(!arcadeLeave(a, id));
  }
  assert(!send(a, "a", "move", { value: 1 }));
  assert(!send(a, "b", "again"));
  assert(!send(a, "b", "move", { value: 1, rev: 2 }));
  assert(!send(a, "b", "leave", { rev: "3" }));
  assert(!send(a, "b", "move", { value: 1, type: "other" }));
  assert(!arcadeMove(a, "b", null, 2000));
  for (const value of [0, -1, 9, 1.5, "1", null, undefined, NaN])
    assert(!send(a, "b", "move", { value }, 2000));
  assert.deepEqual(a, snapshot);
});

test("grid resolves either winner and draws, then rematches with the same seats", () => {
  const a = pair();
  moves(a, 0, 3, 1, 4, 2);
  assert.equal(a.winner, 1);
  assert(!send(a, "b", "move", { value: 5 }));
  assert(!send(a, "c", "again"));
  assert(send(a, "b", "again"));
  assert.deepEqual(a.seats, ["a", "b"]);
  assert.deepEqual(a.cells, Array(9).fill(0));
  assert.equal(a.turn, 0);
  moves(a, 1, 0, 2, 4, 3, 8);
  assert.equal(a.winner, 2);
  assert(send(a, "a", "again"));
  moves(a, 0, 1, 2, 4, 3, 5, 7, 6, 8);
  assert.equal(a.winner, 0);
  assert(send(a, "b", "again"));
});

test("take allows 1–3 up to the remaining pile, last wins", () => {
  const a = pair("take");
  assert.equal(a.left, 13);
  moves(a, 3, 3, 3, 3);
  for (const value of [-1, 0, 1.5, 2, 3, 4, "1"])
    assert(!send(a, "a", "move", { value }));
  moves(a, 1);
  assert.equal(a.left, 0);
  assert.equal(a.winner, 1);
  assert(send(a, "b", "again"));
  assert.equal(a.left, 13);
  assert.deepEqual(a.seats, ["b", "a"]);
  moves(a, 1, 2, 2, 3, 2, 3);
  assert.equal(a.winner, 2);
});

test("CPU replies immediately, can lose both games and can win take", () => {
  const a = newArcade();
  assert(send(a, "a", "join"));
  assert(send(a, "a", "cpu"));
  assert.deepEqual(a.seats, ["a", "cpu"]);
  moves(a, 0, 7, 6, 8);
  assert.equal(a.winner, 1);
  assert.equal(a.cells.filter(Boolean).length, 7);
  assert(send(a, "a", "leave"));
  assert(send(a, "b", "cpu", { kind: "take" }));
  moves(a, 1, 3, 3, 3);
  assert.equal(a.winner, 1);
  assert(send(a, "b", "again"));
  moves(a, 3, 3, 3);
  assert.equal(a.winner, 2);
  assert.equal(a.left, 0);
});

test("expiry and departures release both seats without reusing revisions", () => {
  const a = newArcade();
  assert(!arcadeExpire(a, 1000));
  assert(send(a, "a", "join"));
  const deadline = a.expires;
  assert(!arcadeExpire(a, deadline - 1));
  assert(!send(a, "b", "join", {}, deadline));
  assert(arcadeExpire(a, deadline));
  assert.deepEqual(a, { ...newArcade(), rev: 2 });
  assert(!send(a, "a", "join", { rev: 0 }));
  assert(send(a, "a", "join"));
  assert(send(a, "b", "join", {}, 2000));
  assert(a.expires > deadline);
  assert(arcadeLeave(a, "b"));
  assert.deepEqual(a, { ...newArcade(), rev: 5 });
  assert(send(a, "a", "cpu", { kind: "take" }));
  moves(a, 3, 3, 3);
  assert(arcadeExpire(a, a.expires));
  assert.deepEqual(a, { ...newArcade(), rev: 10 });
});

test("shared memory keeps the deck private, alternates attempts and awards a team win", () => {
  const a = newArcade();
  assert(!send(a, "a", "cpu", { kind: "memory" }));
  assert(send(a, "a", "join", { kind: "memory" }));
  assert(!send(a, "a", "cpu"));
  assert(send(a, "b", "join"));
  assert(!JSON.stringify(a).includes("deck"));
  const seen = new Map<number, number[]>();
  let now = 1000;
  function attempt(i: number, j: number) {
    const player = a.seats[a.turn];
    assert(send(a, player, "move", { value: i }, now));
    assert(!send(a, player, "move", { value: i }, now));
    assert(send(a, player, "move", { value: j }, now));
    for (const k of [i, j]) {
      const face = a.cells[k];
      assert(face);
      if (!seen.has(face)) seen.set(face, []);
      seen.get(face)!.push(k);
    }
    if (a.paused) {
      assert(
        !send(a, a.seats[a.turn], "move", { value: a.cells.indexOf(0) }, now),
      );
      now += 1100;
      assert(arcadeExpire(a, now));
    }
    if (a.winner === -1) assert.notEqual(player, a.seats[a.turn]);
  }
  for (let i = 0; i < 12; i += 2) attempt(i, i + 1);
  for (const [i, j] of seen.values()) if (!a.cells[i]) attempt(i, j);
  assert.equal(a.winner, 3);
  assert(send(a, "a", "again", {}, now));
  assert.deepEqual(a.cells, Array(12).fill(0));
  assert.equal(a.left, 12);
});
