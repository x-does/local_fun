import { test } from "node:test";
import assert from "node:assert/strict";
import {
  flightTicks,
  circuits,
  relayMark,
  tunnelLength,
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
import { nextLandmark } from "../navigation.ts";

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

test("solo drivers can use every crate and collect the next one", () => {
  const g = race();
  g.cars.pop();
  const [car] = g.cars;
  for (const pad of pickups) {
    approach(car, pad.s, pad.x);
    tick(g, new Map());
    assert.equal(car.item, "Boost");
    tick(g, new Map([[car.id, { ...idle, fire: true }]]));
    assert.equal(car.item, "");
    assert(car.boost > 0);
  }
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

test("shortcut calls allow steering time at race and boost speeds", () => {
  for (const [track, features] of shortcuts.entries()) {
    const [car] = race(track).cars;
    car.sun = 7;
    for (const feature of features) {
      for (const speed of [42, 58]) {
        car.v = speed;
        const at = feature.s - 1.5 * speed;
        assert.equal(nextLandmark(track, at, car), feature);
        assert.equal(nextLandmark(track, at, car, false), feature);
      }
    }
  }
});

test("a nearer Sun Run arch gets priority until passed or collected", () => {
  const [car] = race(2).cars;
  car.v = 58;
  assert.equal(nextLandmark(2, 60, car)?.kind, "sun");
  assert.equal(nextLandmark(2, 77, car)?.kind, "portal");
  car.sun = 1;
  assert.equal(nextLandmark(2, 60, car)?.kind, "portal");
  car.v = -5;
  assert.equal(nextLandmark(2, 130, car), undefined);
});

test("rift gates and slingshots take the correct shoulder on every circuit", () => {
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
        assert.equal(a.shield, track === 5 ? 300 : 0);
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
        assert.equal(a.boost, track === 1 ? 95 : 34);
        assert(g.cues.some((cue) => cue.kind === "land"));
      }
      assert.equal(a.finish, 0);
    }
  }
});

test("crossovers separate the road decks and keep the grid level", () => {
  for (const track of [3, 4, 5]) {
    const upper = pose(225, 0, track), lower = pose(675, 0, track);
    assert(Math.hypot(upper.x - lower.x, upper.z - lower.z) < .01);
    assert(upper.y - lower.y > 12);
    assert.equal(pose(-10, 0, track).y, 0);
    for (let s = 0; s < length; s++)
      assert(Math.abs(pose(s, 0, track).y - pose(s+1, 0, track).y) < .25);
  }
});

test("relay jumps admit one following kart and expire after two seconds", () => {
  for (const delay of [1, 119, 120]) {
    const g = race(3, false);
    const [a, b] = g.cars;
    approach(a, relayMark, 0);
    tick(g, new Map([[a.id, { ...idle, drift:true }]]));
    assert(a.flight);
    g.t += delay - 1;
    approach(b, relayMark, 3);
    tick(g, new Map());
    assert.equal(!!b.flight, delay < 120);
    if (b.flight) assert.equal(g.relay, undefined);
  }
});

test("center turbo, undertow and crystal drift reward different lines", () => {
  for (const track of [0, 4]) {
    const g = race(track), [a,b] = g.cars;
    const s = circuits[track].tunnel + (track === 0 ? tunnelLength : 10);
    approach(a, s, 0);
    approach(b, s, 8);
    tick(g, new Map());
    if (track === 0) assert(a.boost && !b.boost);
    else assert(a.v > 24 && b.v === 24);
  }
  const charge = (track:number) => {
    const g = race(track), [a] = g.cars;
    approach(a, 50, 0);
    a.steering = 1;
    tick(g, new Map([[a.id, { ...idle, turn:1, drift:true }]]));
    return a.charge;
  };
  assert.equal(charge(2), charge(0)*2);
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
