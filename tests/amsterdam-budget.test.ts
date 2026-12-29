import test from "node:test";
import assert from "node:assert/strict";
import { Triangle } from "three";
import { bayStyle, commuterGeometry, paints } from "../amsterdam-cars.ts";
import { streetSize } from "../amsterdam-contact.ts";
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
test("parking rows retain a mix of shapes and paint after reload", () => {
  const styles = Array.from({ length: 48 }, (_, i) =>
    bayStyle(-237.4 + i * 5, 220),
  );
  assert.deepEqual(
    styles,
    styles.map((_, i) => bayStyle(-237.4 + i * 5, 220.001)),
  );
  assert.equal(new Set(styles.map((s) => s % 2)).size, 2);
  assert.ok(new Set(styles.map((s) => (s >>> 1) % paints.length)).size >= 9);
});

test("commuter meshes fit their collision boxes and keep all four tyres grounded across detail levels", () => {
  let bytes = 0;
  const tri = new Triangle();
  for (const estate of [false, true]) {
    const levels = [true, false].map((near) => {
      const g = commuterGeometry(estate, near),
        index = g.index!;
      const { position: p, axle } = g.attributes;
      assert.ok(index.count / 3 <= (near ? 1350 : 320));
      bytes += index.array.byteLength;
      for (const attr of Object.values(g.attributes)) {
        bytes += attr.array.byteLength;
        assert.equal(attr.count, p.count);
        assert.ok(attr.array.every(Number.isFinite));
      }
      for (let i = 0; i < index.count; i += 3) {
        tri.setFromAttributeAndIndices(
          p,
          index.getX(i),
          index.getX(i + 1),
          index.getX(i + 2),
        );
        assert.ok(tri.getArea() > 1e-8);
      }
      g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      for (const v of [min, max]) {
        assert.ok(Math.abs(Math.abs(v.x) - streetSize.w) < 1e-6);
        assert.ok(Math.abs(Math.abs(v.z) - streetSize.l) < 0.002);
      }
      const grounded = new Set<string>();
      for (let i = 0; i < p.count; i++) {
        const z = axle.getX(i);
        if (!z) continue;
        const radius = Math.hypot(p.getY(i) - 0.325, p.getZ(i) - z);
        assert.ok(radius <= 0.325001);
        if (p.getY(i) === 0) grounded.add(`${Math.sign(p.getX(i))}:${z}`);
      }
      assert.equal(grounded.size, 4);
      return { grounded, height: max.y };
    });
    assert.deepEqual(levels[0].grounded, levels[1].grounded);
    assert.ok(Math.abs(levels[0].height - levels[1].height) < 0.04);
  }
  assert.ok(bytes < 310000);
});

test("moving city car keeps both axles and body in one shared vertex buffer", () => {
  const car = sportsCar("#bb1122", undefined, false, true);
  const axle = car.near.attributes.axle;
  assert.equal(axle.count, car.near.attributes.position.count);
  assert.equal(axle, car.far.attributes.axle);
  assert.deepEqual(new Set(axle.array), new Set([-2, -1, 0, 1, 2]));
  const p = car.near.attributes.position;
  const brakes = new Set<string>();
  for (let i = 0; i < axle.count; i++) {
    const tag = axle.getX(i);
    if (Math.abs(tag) !== 2) continue;
    brakes.add(`${Math.sign(p.getX(i))}:${tag}`);
    assert.ok(
      Math.hypot(p.getY(i) - 0.37, p.getZ(i) - Math.sign(tag) * 1.27) < 0.245,
    );
  }
  assert.equal(brakes.size, 4);
  assert.ok(focalPixels(720, 74) < focalPixels(720));
});
