import test from "node:test";
import assert from "node:assert/strict";
import {
  pixelRatio,
  FrameBudget,
  focalPixels,
  detailedCar,
} from "../amsterdam-budget.ts";

test("phone drawing buffer is bounded in both orientations without oversampling low DPI", () => {
  for (const [w, h] of [
    [390, 844],
    [844, 390],
    [430, 932],
    [1024, 1366],
  ]) {
    const r = pixelRatio(w, h, 3, true);
    assert.ok(w * h * r * r <= 1050001);
    assert.equal(r, pixelRatio(h, w, 3, true));
  }
  assert.equal(pixelRatio(390, 844, 1, true), 1);
  assert.equal(pixelRatio(1440, 900, 2, false), 2);
});
test("slow frames lower resolution gradually; pauses and short spikes do not", () => {
  const b = new FrameBudget();
  for (let i = 0; i < 30; i++) b.sample(1 / 30);
  b.sample(4);
  for (let i = 0; i < 30; i++) b.sample(1 / 30);
  assert.equal(b.scale, 1);
  for (let i = 0; i < 300; i++) b.sample(1 / 30);
  assert.ok(Math.abs(b.scale - 0.7) < 1e-6);
  for (let i = 0; i < 240; i++) b.sample(1 / 60);
  assert.ok(b.scale < 0.71);
  for (let i = 0; i < 1000; i++) b.sample(1 / 60);
  assert.equal(b.scale, 1);
});
test("car detail uses projected size, hysteresis and gameplay priority", () => {
  const px = (focalPixels(720) * 4) / 24;
  assert.equal(detailedCar(px, false, false), false);
  assert.equal(detailedCar(px, true, false), true);
  assert.equal(detailedCar(px, false, true), true);
  assert.equal(detailedCar(px * 2, false, false), true);
  assert.equal(detailedCar(px / 2, true, true), false);
});

import { sportsCar } from "../sports-car.ts";
test("moving city car keeps both axles and body in one shared vertex buffer", () => {
  const car = sportsCar("#bb1122", undefined, false, true);
  const axle = car.near.attributes.axle;
  assert.equal(axle.count, car.near.attributes.position.count);
  assert.equal(axle, car.far.attributes.axle);
  assert.deepEqual(new Set(axle.array), new Set([-1, 0, 1]));
  assert.ok(focalPixels(720, 74) < focalPixels(720));
});
