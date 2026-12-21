import test from "node:test";
import assert from "node:assert/strict";
import { Room } from "../room.ts";
import { settings } from "../game.ts";

test("public grids prevent host overrides and fill vacant seats at launch", () => {
  const room = new Room("a", settings({ bots: 7 }, "kart"), () => {});
  room.publicStart = Date.now() + 25000;
  room.add("a", "One");
  room.add("b", "Two");
  assert.ok(room.publicStart <= Date.now() + 10000);
  for (const type of ["role", "ready", "split", "practice", "start"])
    room.receive("a", { type, enabled: true });
  assert.equal(room.drivers(), 2);
  assert.ok(!room.game);
  room.startPublic();
  const grid = room.checkpoint().game!;
  assert.equal(grid.cars.filter((c) => c.bot).length, 6);
  room.receive("a", { type: "lobby", round: 0 });
  room.receive("a", { type: "restart", round: 0 });
  assert.equal(room.round, 0);
  assert.equal(room.game, grid);
});
