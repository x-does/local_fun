import test from "node:test";
import assert from "node:assert/strict";
import { CityRoom, Driver, routes } from "../amsterdam-server.ts";
import { ahead } from "../amsterdam-scene.ts";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

test("all six directed courses complete and finishers keep driving", () => {
  assert.equal(routes.length, 6);
  for (const [i, r] of routes.entries()) {
    const room = new CityRoom(),
      a = new Driver(),
      b = new Driver(),
      spectator = new Driver();
    for (const d of [a, b, spectator]) room.drivers.set(d.id, d);
    for (const d of [a, b]) {
      room.action(d, "travel", i, 0);
      room.action(d, "race", i, 0);
    }
    room.action(a, "travel", (i + 1) % 6, 1);
    assert.equal(a.event, i);
    a.power = 1;
    let clock = 12000;
    for (; a.progress >= 0 && clock < 400000; clock += 33) {
      a.input = clock;
      room.tick(clock, 0.033);
    }
    assert.equal(a.progress, -1, r.name);
    assert.equal(room.results.length, 1);
    assert.equal(room.event, i);
    assert.equal(spectator.progress, -1);
    const finish = a.position;
    room.tick(clock, 0.033);
    assert.notDeepEqual(a.position, finish);
    b.gone = clock;
    room.tick(clock + 21000, 0.033);
    assert.equal(room.event, -1);
    room.action(a, "travel", i, clock + 22000);
    room.action(a, "race", i, clock + 22000);
    assert.equal(a.progress, 0);
  }
});
test("prefetch tracks direction and tile hashes match published data", () => {
  assert.ok(ahead([1, 1], 0, 38).includes("0_2"));
  assert.ok(ahead([1, 1], Math.PI, 38).includes("0_-3"));
  const { tiles } = JSON.parse(
    readFileSync("public/amsterdam/city.json", "utf8"),
  );
  for (const [key, hash] of Object.entries(tiles))
    assert.equal(
      createHash("sha256")
        .update(readFileSync(`public/amsterdam/${key}.gz`))
        .digest("hex")
        .slice(0, 16),
      hash,
    );
});
