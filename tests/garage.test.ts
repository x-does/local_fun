import assert from "node:assert/strict";
import { test } from "node:test";
import { settings } from "../game.ts";
import { Room } from "../room.ts";
import { designCount, parts } from "../designs.ts";

test("garage has 27 independent karts and 27 drivers", () => {
  const looks = new Set<string>();
  for (let i = 0; i < designCount; i++) looks.add(parts(i).join(""));
  assert.equal(looks.size, 729);
});

test("lobby designs belong to each sender, bots to the host, and freeze on start", () => {
  const room = new Room("host", settings({ bots: 1 }, "kart"), () => {});
  room.add("host", "Host");
  room.add("guest", "Guest");
  room.receive("host", { type: "design", code: 728 });
  room.receive("host", { type: "design", code: 52, bot: 0 });
  room.receive("guest", { type: "design", code: 25, id: "host" });
  room.receive("guest", { type: "design", code: 0, bot: 0 });
  for (const code of [729, -1, 0.1, "1", null, {}])
    room.receive("guest", { type: "design", code });
  room.receive("guest", { type: "ready" });
  room.receive("host", { type: "start" });
  room.receive("guest", { type: "design", code: 0 });
  assert.deepEqual(room.game!.cars.map(c => c.design), [728, 25, 52]);
  assert.equal(room.people.get("guest")!.design, 25);
});
