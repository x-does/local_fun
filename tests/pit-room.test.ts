import { test } from "node:test";
import assert from "node:assert/strict";
import { settings } from "../game.ts";
import { Room } from "../room.ts";

function lobby(mode: "kart" | "tanks" = "kart") {
  const events: any[] = [];
  const room = new Room("host", settings({}, mode), (m) =>
    events.push(structuredClone(m)),
  );
  room.add("host", "Host");
  room.add("guest", "Guest");
  return { room, events };
}

function arcade(
  room: Room,
  id: string,
  action: "join" | "cpu" | "leave" | "move" | "again",
  options: {
    kind?: "grid" | "take" | "neon" | "memory";
    value?: number;
    rev?: number;
  } = {},
) {
  room.receive(id, {
    type: "arcade",
    action,
    rev: room.arcade.rev,
    ...options,
  });
}

test("LAN host refresh preserves the first flip without broadcasting the deck", () => {
  const { room } = lobby();
  arcade(room, "host", "join", {kind: "memory"});
  arcade(room, "guest", "join");
  arcade(room, "host", "move", {value: 0});
  const saved = JSON.parse(JSON.stringify(room.checkpoint()));
  const pair = saved.memory.deck.indexOf(saved.memory.deck[0], 1);
  const restored = lobby();
  restored.room.restore(saved);
  arcade(restored.room, "host", "move", {value: pair});
  assert.equal(restored.room.arcade.left, 11);
  assert.equal(restored.room.arcade.cells.filter(Boolean).length, 2);
  assert.equal(restored.room.arcade.cells[0], restored.room.arcade.cells[pair]);
  assert(!JSON.stringify(restored.events).includes('"deck"'));
});

function playCell(room: Room, value: number) {
  const rev = room.arcade.rev;
  arcade(room, room.arcade.seats[room.arcade.turn], "move", { value });
  assert.ok(room.arcade.rev > rev);
  assert.ok([1, 2].includes(room.arcade.cells[value]));
}

test("kart lobby publishes seats and rejects unknown players, stale messages and bystanders", () => {
  const { room, events } = lobby();
  room.add("third", "Third");
  const empty = structuredClone(room.arcade);
  assert.deepEqual(events.at(-1).arcade, empty);
  arcade(room, "unknown", "join", { kind: "grid" });
  assert.deepEqual(room.arcade, empty);

  arcade(room, "host", "join", { kind: "grid" });
  assert.equal(room.arcade.kind, "grid");
  assert.deepEqual(room.arcade.seats, ["host"]);
  assert.deepEqual(events.at(-1).arcade, room.arcade);
  const waiting = structuredClone(room.arcade);
  arcade(room, "guest", "join", { rev: empty.rev });
  assert.deepEqual(room.arcade, waiting);
  arcade(room, "guest", "join");
  assert.deepEqual(room.arcade.seats, ["host", "guest"]);

  const full = structuredClone(room.arcade);
  arcade(room, "third", "join");
  arcade(room, "third", "move", { value: 0 });
  arcade(room, "third", "leave");
  assert.deepEqual(room.arcade, full);
  for (const id of full.seats)
    arcade(room, id, "move", { value: 0, rev: waiting.rev });
  assert.deepEqual(room.arcade, full);
  playCell(room, 0);
  assert.deepEqual(events.at(-1).arcade, room.arcade);
});

test("grid rematch resets the board and rejects moves from the previous game", () => {
  const { room } = lobby();
  arcade(room, "host", "join", { kind: "grid" });
  arcade(room, "guest", "join");
  for (const cell of [0, 3, 1, 4, 2]) playCell(room, cell);
  assert.ok([1, 2].includes(room.arcade.winner));
  const finished = structuredClone(room.arcade);
  assert.equal(room.trophies.get("host"), 1);
  assert.equal(room.trophies.has("guest"), false);
  arcade(room, "host", "again");
  assert.ok(room.arcade.rev > finished.rev);
  assert.equal(room.arcade.winner, -1);
  assert.deepEqual(room.arcade.cells, Array(9).fill(0));
  const fresh = structuredClone(room.arcade);
  for (const id of fresh.seats)
    arcade(room, id, "move", { value: 0, rev: finished.rev });
  assert.deepEqual(room.arcade, fresh);
  assert.equal(room.trophies.get("host"), 1);
  playCell(room, 0);
});

test("ready and owner start take priority over the arcade, which stays closed midrace", () => {
  const { room, events } = lobby();
  arcade(room, "guest", "cpu", { kind: "take" });
  assert.equal(room.arcade.kind, "take");
  assert.ok(room.arcade.left > 0);
  assert.equal(room.arcade.seats.length, 2);
  assert.ok(room.arcade.seats.includes("guest"));
  room.receive("host", { type: "start" });
  assert.equal(room.game, undefined);
  room.receive("guest", { type: "ready" });
  assert.equal(room.people.get("guest")?.ready, true);
  room.receive("host", { type: "start" });
  assert.ok(room.game);
  assert.deepEqual(room.arcade.seats, []);
  const closed = structuredClone(room.arcade);
  arcade(room, "host", "join", { kind: "grid" });
  arcade(room, "guest", "cpu", { kind: "take" });
  assert.deepEqual(room.arcade, closed);
  room.info();
  assert.ok(events.at(-1).arcade == null);
});

test("leaving or disconnecting releases arcade seats", () => {
  const { room, events } = lobby();
  arcade(room, "guest", "join", { kind: "take" });
  assert.equal(room.arcade.kind, "take");
  assert.deepEqual(room.arcade.seats, ["guest"]);
  arcade(room, "guest", "leave");
  assert.deepEqual(room.arcade.seats, []);
  arcade(room, "host", "join", { kind: "grid" });
  arcade(room, "guest", "join");
  assert.equal(room.arcade.seats.length, 2);
  room.remove("guest");
  assert.deepEqual(room.arcade.seats, []);
  assert.deepEqual(events.at(-1).arcade, room.arcade);
});

test("step expires an idle seat and broadcasts the new revision", (t) => {
  const { room, events } = lobby();
  arcade(room, "guest", "join", { kind: "grid" });
  const { expires, rev } = room.arcade;
  assert.ok(expires > Date.now());
  let now = expires - 1;
  t.mock.method(Date, "now", () => now);
  room.step();
  assert.deepEqual(room.arcade.seats, ["guest"]);
  now = expires + 1;
  room.step();
  assert.deepEqual(room.arcade.seats, []);
  assert.ok(room.arcade.rev > rev);
  assert.deepEqual(events.at(-1).arcade, room.arcade);
});

test("a co-op solve rewards both seats exactly once and persists through race reset", (t) => {
  const { room, events } = lobby();
  t.mock.method(Math, "random", () => 0);
  arcade(room, "host", "join", { kind: "neon" });
  arcade(room, "guest", "join");
  for (const value of [0, 1, 2, 3])
    arcade(room, room.arcade.seats[room.arcade.turn], "move", { value });
  assert.equal(room.arcade.winner, 3);
  arcade(room, "host", "move", { value: 4 });
  room.reset();
  assert.deepEqual(events.at(-1).trophies, { host: 1, guest: 1 });
  room.remove("guest");
  assert.deepEqual(events.at(-1).trophies, { host: 1 });
});

test("tanks never advertises or accepts arcade games", () => {
  const { room, events } = lobby("tanks");
  const initial = structuredClone(room.arcade);
  arcade(room, "host", "join", { kind: "grid" });
  arcade(room, "guest", "cpu", { kind: "take" });
  room.info();
  assert.deepEqual(room.arcade, initial);
  assert.ok(events.at(-1).arcade == null);
});
