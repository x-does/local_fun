import assert from "node:assert/strict";
import test from "node:test";
import { pose, settings, start, driftReady, driftGold } from "../game.ts";
import { frameBend, portraitLift } from "../presentation.ts";
import { circuits, length, tunnelLength } from '../game.ts';
import { TiltSteering } from "../tilt.ts";
import { TireTrails } from "../tire-trails.ts";
import { vehicle } from "../models.ts";
import * as T from "three";

test("tilt rejects tremor and nulls, preserves full lock and centers on rotation", () => {
  const wheel = new TiltSteering();
  assert.equal(wheel.sample(0, null, 40, 0, 3), undefined);
  wheel.sample(1, 7, 40, 0, 3);
  assert.equal(wheel.sample(2, 8, 40, 0, 3), 0);
  assert.equal(wheel.sample(3, 32, 40, 0, 3), 1);
  assert.equal(wheel.sample(4, -18, 40, 0, 3), -1);
  assert.equal(wheel.sample(5, null, 40, 270, 3), 0);
  assert.equal(wheel.sample(6, null, 15, 270, 3), 1);
  assert.equal(wheel.sample(7, 80, 40, 0, 3), 0);
  const wrapped = wheel.sample(8, -85, 40, 0, 3)!;
  assert(wrapped > 0 && wrapped < 0.6);
  assert.equal(wheel.read(510), 0);
  assert.equal(wheel.sample(511, 35, 40, 0, 3), 0);
  assert.equal(wheel.sample(512, 10, 40, 0, 3), -1);
  wheel.reset();
  assert.equal(wheel.sample(520, 25, 40, 0, 3), 0);
});

test('portrait camera clears every tunnel from approach through trailing eye exit', () => {
  circuits.forEach(({tunnel}, track) => {
    for (const lap of [0,1,2]) {
      const start = lap * length + tunnel;
      assert.equal(portraitLift(start - 45, track), 1.95);
      for (let s = start; s <= start + tunnelLength + 20; s++)
        assert.equal(portraitLift(s, track), 0);
    }
  });
});

test("portrait bend framing preserves camera distance and elevation across all circuits", () => {
  for (let track = 0; track < 6; track++)
    for (let s = 0; s < 900; s += 3) {
      const p = pose(s, 4, track),
        eye = pose(s - 17, 4, track),
        aim = pose(s + 18, 4, track);
      const radius = () => Math.hypot(eye.x - p.x, eye.z - p.z);
      const distance = radius(),
        y = eye.y,
        before = { ...eye };
      frameBend(eye, aim, p, s, 4, track, 0);
      assert.deepEqual(eye, before);
      frameBend(eye, aim, p, s, 4, track, 1);
      assert(Math.abs(radius() - distance) < 1e-8);
      assert.equal(eye.y, y);
      assert(Math.hypot(eye.x - before.x, eye.z - before.z) < distance * 0.156);
    }
});

test("tire marks follow charge tiers, fade, reset at portals and isolate split drivers", () => {
  const {
    cars: [a, b],
  } = start(
    settings({}, "kart"),
    ["a", "b"].map((id) => ({ id, name: id, play: true, ready: true })),
  );
  const trails = new TireTrails();
  a.charge = driftReady;
  trails.follow(a, 0, 0, true);
  a.s += 0.6;
  a.charge = driftGold;
  trails.follow(a, 0, 1, true);
  assert(trails.visible);
  const { color } = trails.geometry.attributes;
  assert(color.getZ(0) > 0.7 && color.getX(4) === 1);
  trails.follow(b, 0, 1, true);
  assert(!trails.visible);
  trails.follow(a, 0, 2, true);
  assert(trails.visible);
  a.warp++;
  trails.follow(a, 0, 3, true);
  assert(!trails.visible);
  trails.follow(a, 0, 4, true);
  a.charge = 0;
  trails.follow(a, 0, 5, true);
  a.charge = driftReady;
  trails.follow(a, 0, 6, true);
  assert(!trails.visible, "a new drift must not bridge the release gap");
  trails.follow(a, 0, 7, true);
  a.charge = 0;
  trails.follow(a, 0, 22, true);
  assert(!trails.visible);
  trails.follow(a, 0, 23, false);
  assert(!trails.visible);
});

test("both boost nozzles use a single fading mesh", () => {
  const jet = vehicle(0, false).getObjectByName("jet");
  assert(jet instanceof T.Mesh && !jet.visible && jet.material.forceSinglePass);
  const { position, color } = jet.geometry.attributes;
  assert.equal(position.count, color.count);
  assert.equal(color.getW(position.count - 1), 0);
});
