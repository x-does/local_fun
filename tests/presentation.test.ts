import { test } from "node:test";
import assert from "node:assert/strict";
import { Resolution, ChaseSwing, followerOpacity } from "../presentation.ts";
import { sportsCar } from "../sports-car.ts";

test("buffer grows slowly, sheds load quickly and respects the ceiling", () => {
  const r = new Resolution();
  for (const fps of [60, 60, 45, 60, 60, 32, 55])
    assert.equal(r.update(fps, 1.5), 1);
  for (let i = 0; i < 20; i++) r.update(60, 1.5);
  assert.equal(r.scale, 1.5);
  assert.equal(r.update(45, 1), 1);
  assert.equal(r.update(24, 1), 0.75);
  for (let i = 0; i < 10; i++) r.update(30, 1);
  assert.equal(r.scale, 0.75);
  for (let i = 0; i < 4; i++) r.update(28, 1);
  assert.equal(r.scale, 0.75);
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

test("all indexed coupe triangles address finite normals and paint", () => {
  for (let design = 0; design < 729; design++) {
    const { geometry: g, far } = sportsCar("#ffffff", design);
    const n = g.attributes.position.count;
    assert.equal(g.attributes.color.count, n);
    assert.equal(g.attributes.normal.count, n);
    assert(g.attributes.normal.array.every(Number.isFinite));
    assert(g.index && g.index.count % 3 === 0 && g.index.count > n);
    assert(g.index.array.every((i) => i < n));
    assert.equal(far.attributes.position, g.attributes.position);
    assert.equal(far.attributes.color, g.attributes.color);
    assert(far.index && far.index.count <= 4500 && far.index.count % 3 === 0);
    assert(far.index.array.every((i) => i < n));
  }
});

test("only a nearby trailing kart in the sightline fades", () => {
  for (const [gap, x] of [
    [0, 0],
    [-2, 0],
    [4, 3],
    [8, 0],
  ])
    assert.equal(followerOpacity(gap, x), 1);
  const near = followerOpacity(4, 0);
  assert(near > 0 && near < 0.3);
  assert(followerOpacity(4, 2) > near);
  assert(followerOpacity(7, 0) > near);
});
