import { test } from "node:test";
import assert from "node:assert/strict";
import {
  flightTicks,
  idle,
  length,
  mapVector,
  pickupReset,
  pickups,
  pose,
  settings,
  shortcuts,
  start,
  tick,
  type Driver,
} from "../game.ts";
import { Motion } from "../motion.ts";

function race(track = 0, chaos = true) {
  const g = start(
    settings({ track, laps: 2, chaos }, "kart"),
    ["A", "B"].map((id) => ({ id, name: id, play: true, ready: true })),
  );
  g.t = 10;
  return g;
}

function approach(car: Driver, s: number, x: number) {
  Object.assign(car, { s: s - 0.21, x, v: 26, steering: 0 });
}

test("chase minimap maps the road's right shoulder to screen right on every circuit", () => {
  for (let track = 0; track < shortcuts.length; track++) {
    for (let s = 0; s < length; s += 7) {
      const center = pose(s, 0, track);
      const right = pose(s, 5, track);
      const left = pose(s, -5, track);
      const front = pose(s + 2, 0, track);
      assert(
        mapVector(right.x - center.x, right.z - center.z, center.a).x > 4.99,
      );
      assert(
        mapVector(left.x - center.x, left.z - center.z, center.a).x < -4.99,
      );
      assert(
        mapVector(front.x - center.x, front.z - center.z, center.a).y < -1.99,
      );
    }
  }
  assert.deepEqual(mapVector(2, 3, null), { x: 2, y: 3 });
});

test("collecting one crate takes it off the circuit for everyone, then it respawns", () => {
  const g = race();
  const [a, b] = g.cars;
  const pad = pickups[0];
  approach(a, pad.s, pad.x);
  approach(b, pad.s, pad.x);
  tick(g, new Map());
  assert.equal(g.boxes[0], g.t + pickupReset);
  assert(g.boxes.slice(1).every((time) => time === 0));
  assert.equal(a.item, "Boost");
  assert.equal(b.item, "");
  assert.equal(g.cues[0].kind, "pickup");
  const ready = g.boxes[0];

  tick(g, new Map([["A", { ...idle, fire: true }]]));
  assert.equal(a.item, "");
  assert.equal(g.cues.at(-1)?.kind, "Boost");
  assert(a.boost > 0);

  g.t = ready - 1;
  a.s = 80;
  approach(b, pad.s, pad.x);
  tick(g, new Map());
  assert(b.item);
  assert.equal(g.boxes[0], ready + pickupReset);
});

test("missing a crate, carrying an item, and competitive mode leave crates alone", () => {
  const g = race();
  const [a, b] = g.cars;
  approach(a, pickups[0].s, -10);
  approach(b, pickups[0].s, pickups[0].x);
  b.item = "Shield";
  tick(g, new Map());
  assert.equal(a.item, "");
  assert(g.boxes.every((time) => time === 0));
  assert.deepEqual(race(0, false).boxes, []);
});

test("rift gates and slingshots take the correct shoulder on all three circuits", () => {
  for (const [track, features] of shortcuts.entries()) {
    for (const feature of features) {
      const g = race(track);
      const [a] = g.cars;
      approach(a, feature.s, -feature.x);
      tick(g, new Map());
      assert.equal(a.warp, 0);
      assert.equal(a.flight, undefined);
      approach(a, feature.s, feature.x);
      tick(g, new Map());
      if (feature.kind === "portal") {
        assert.equal(a.warp, 1);
        assert(a.s > feature.s + feature.distance);
        assert.equal(a.x, feature.exit);
        assert.deepEqual(
          g.cues.map((cue) => cue.kind),
          ["portal", "arrive"],
        );
      } else {
        const flight = a.flight!;
        assert(flight);
        for (let i = 0; i < flightTicks; i++) tick(g, new Map());
        assert.equal(a.flight, undefined);
        assert.equal(a.s, flight.s + feature.distance);
        assert.equal(a.x, feature.exit);
        assert(a.boost > 0);
        assert(g.cues.some((cue) => cue.kind === "land"));
      }
      assert.equal(a.finish, 0);
    }
  }
});

test("portal snapshots do not interpolate through the skipped part of the track", () => {
  const g = race();
  const [a] = g.cars;
  const portal = shortcuts[0][0];
  const timeline = new Motion(true);
  approach(a, portal.s, portal.x);
  timeline.push(g, 0);
  tick(g, new Map());
  timeline.push(g, 1000 / 60);
  assert(timeline.sample(25).cars[0].s < portal.s);
  assert(timeline.sample(50).cars[0].s > portal.s + portal.distance);
});

test("lap timer records the split and best lap at the finish line", () => {
  const g = race();
  const [a] = g.cars;
  g.t = 1499;
  approach(a, length, 0);
  tick(g, new Map());
  assert.equal(a.lastLap, 1500);
  assert.equal(a.bestLap, 1500);
  assert.equal(g.cues.at(-1)?.kind, "lap");
  g.t = 3199;
  approach(a, 2 * length, 0);
  tick(g, new Map());
  assert.equal(a.finish, 3200);
  assert.equal(a.lastLap, 1700);
  assert.equal(a.bestLap, 1500);
});
