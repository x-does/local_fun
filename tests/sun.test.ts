import assert from "node:assert/strict";
import { test } from "node:test";
import { length, settings, start, tick, idle } from "../game.ts";
import { collectSun, sunGates, suns } from "../sun.ts";

for (const [track, gates] of sunGates.entries()) {
  test(`Sun Run ${track}: distinct gates, independent karts, later lap recovery`, () => {
    const g = start(
      settings({ track, laps: 2 }, "kart"),
      ["a", "b"].map((id) => ({ id, name: id, play: true, ready: true })),
    );
    const [a, b] = g.cars;
    g.t = 0;
    const input = new Map([[a.id, { ...idle, gas: 1 }]]);
    for (const [i, gate] of gates.entries()) {
      a.x = gate.x;
      a.s = gate.s - 0.1;
      a.v = 40;
      tick(g, input);
      assert.equal(suns(a.sun), i + 1);
      assert.equal(suns(b.sun), 0);
    }
    assert.equal(a.sun, 7);
    assert.equal(a.score, 0);
    const gate = gates[0];
    b.x = gate.x;
    b.s = gate.s + 1;
    collectSun(b, gate.s - 40, track, length);
    collectSun(b, gate.s + 2, track, length);
    assert.equal(suns(b.sun), 0);
    b.s += length;
    collectSun(b, b.s - 1.5, track, length);
    collectSun(b, b.s - 1.5, track, length);
    assert.equal(suns(b.sun), 1);
  });
}
