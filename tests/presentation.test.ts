import { test } from "node:test";
import assert from "node:assert/strict";
import { Resolution, ChaseSwing } from "../presentation.ts";
import { model } from "../models.ts";

test("buffer grows slowly, sheds load quickly and respects the ceiling", () => {
  const r = new Resolution();
  for (const fps of [60, 60, 45, 60, 60, 32, 55])
    assert.equal(r.update(fps, 1.5), 1);
  for (let i = 0; i < 20; i++) r.update(60, 1.5);
  assert.equal(r.scale, 1.5);
  assert.equal(r.update(45, 1), 1);
  assert.equal(r.update(24, 1), 0.75);
  for (let i = 0; i < 10; i++) r.update(30, 1);
  assert.equal(r.scale, 0.5);
});

test("chase swing is frame-rate independent and snaps after warps or pauses", () => {
  const a = new ChaseSwing(),
    b = new ChaseSwing();
  a.sample(0, 0, 0);
  b.sample(0, 0, 0);
  b.sample(50, 0, 1);
  const x = a.sample(100, 0, 1);
  assert(x > 0 && x < 1.2);
  assert(Math.abs(x - b.sample(100, 0, 1)) < 1e-8);
  assert.equal(a.sample(110, 1, -1), -1.2);
  assert.equal(a.sample(400, 1, 1), 1.2);
});

test("all indexed kart triangles address finite normals and paint", () => {
  for (const design of [0, 364, 728]) {
    const { geometry: g } = model("kart", undefined, 0, design);
    const n = g.attributes.position.count;
    assert.equal(g.attributes.color.count, n);
    assert.equal(g.attributes.normal.count, n);
    assert(g.attributes.normal.array.every(Number.isFinite));
    assert(g.index && g.index.count % 3 === 0 && g.index.count > n);
    assert(g.index.array.every((i) => i < n));
  }
});
