import test from "node:test";
import assert from "node:assert/strict";
import { directions } from "../amsterdam-gps.ts";
import { locate, trail, instruction } from "../amsterdam-navigation.ts";
import { Driver, routes } from "../amsterdam-server.ts";

test("drive between all six starts, including a new origin after missing a turn", async () => {
  const driver = new Driver();
  for (let i = 0; i < routes.length; i++) {
    driver.place(i);
    for (const [j, event] of routes.entries()) {
      if (i === j) continue;
      const path = await directions(
        driver.position,
        driver.height,
        driver.angle,
        j,
      );
      assert.ok(path && path.length > 1);
      const [x, z] = path[0];
      assert.ok(Math.hypot(x - driver.position[0], z - driver.position[1]) < 8);
      assert.deepEqual(path.at(-1), [...event.path[0], event.heights[0]]);
      for (let k = 1; k + 1 < path.length; k++) {
        const [u, v] = path[k - 1],
          [x, z] = path[k],
          [a, b] = path[k + 1];
        assert.ok(
          Math.cos(Math.atan2(x - u, z - v) - Math.atan2(a - x, b - z)) > -0.9,
          "unexpected reversal " + i + " to " + j,
        );
      }
    }
  }
  const [x, z] = routes[1].path[10],
    pin = routes[1].path[30];
  const reroute = await directions([x, z], routes[1].heights[10], 0, pin);
  assert.ok(reroute);
  assert.deepEqual(reroute.at(-1)?.slice(0, 2), pin);
  assert.equal(await directions([x, z], 0, 0, [19999, 19999]), null);
});
test("route guidance distinguishes stacked roads, arrival and a missed race gate", () => {
  const course = {
    path: [
      [0, 0],
      [0, 60],
      [20, 60],
      [20, 0],
      [0, 0],
      [0, 60],
    ] as [number, number][],
    heights: [0, 0, 3, 6, 6, 6],
  };
  const car = { p: [0, 50] as [number, number], a: 0, y: 0 };
  assert.equal(locate(course, car, 0).arrived, false);
  const above = locate(course, { ...car, y: 6 }, 0);
  assert.equal(above.index, 4);
  assert.equal(above.arrived, true);
  assert.equal(locate(course, { ...car, p: [0, 70] }, 0, true).behind, true);
  assert.ok(locate(course, { ...car, p: [-40, 20] }, 0).error > 16);
});
test("guidance stays anchored, climbs ramps and only covers the next 96 metres", () => {
  const course = {
    path: [
      [0, 0],
      [0, 500],
    ] as [number, number][],
    heights: [0, 50],
  };
  const first = trail(course, 0, 110),
    next = trail(course, 0, 111);
  assert.deepEqual(first[0], next[0]);
  assert.ok(first.length > 5 && first.length <= 11);
  for (const arrow of first) {
    assert.ok(arrow.z >= 116 && arrow.z < 206);
    assert.ok(Math.abs(arrow.y - arrow.z / 10) < 0.001);
  }
});
test("Docklands warns before the wall and keeps the turn until aligned", () => {
  const { path } = routes[0];
  assert.match(
    instruction(path, 0, { p: [2546, -306], a: 0.18, v: 12 }),
    /Brake.*Left/,
  );
  assert.match(
    instruction(path, 1, { p: [2550, -288], a: 0.18, v: 0 }),
    /Left now/,
  );
  assert.match(
    instruction(path, 1, { p: [2550, -288], a: 1.75, v: 6 }),
    /Right in/,
  );
});
