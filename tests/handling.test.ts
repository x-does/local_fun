import { test } from "node:test";
import assert from "node:assert/strict";
import { start, settings, tick, idle, point, length, driftTier } from "../game.ts";
function race() {
  const g = start(
    settings({ laps: 3, chaos: true }, "kart"),
    ["A", "B"].map((id) => ({ id, name: id, play: true, ready: true })),
  );
  g.t = 0;
  const [a, b] = g.cars;
  function run(n: number, input: Partial<typeof idle>) {
    const commands = new Map([["A", { ...idle, ...input }]]);
    for (let i = 0; i < n; i++) tick(g, commands);
  }
  return { g, a, b, run };
}
test("rapid untargeted Pulse attempts stay within the LAN snapshot budget", () => {
  const g = start(
    settings({ chaos: true }, "kart"),
    Array.from({ length: 8 }, (_, i) => ({
      id: String(i).padStart(12, "0"),
      name: "Player".repeat(2),
      play: true,
      ready: true,
    })),
  );
  g.t = 0;
  const inputs = new Map(
    g.cars.map((c, i) => {
      c.item = "Pulse";
      c.s = 50 + 90 * i;
      return [c.id, { ...idle }];
    }),
  );
  for (let i = 0; i < 180; i++) {
    for (const u of inputs.values()) u.fire = i % 2 === 0;
    tick(g, inputs);
    assert(
      Buffer.byteLength(
        JSON.stringify({
          type: "broadcast",
          data: { type: "state", round: 0, state: g },
        }),
      ) < 32768,
    );
  }
  assert(
    g.cars.every(
      (c) =>
        c.item === "Pulse" &&
        g.cues.some((e) => e.who === c.id && e.kind === "emptyPulse"),
    ),
  );
});

test("constant speed covers consistent ground through all turns and lap seams", () => {
  for (let track = 0; track < 3; track++)
    for (let s = -1; s < length; s++) {
      const a = point(s, track),
        b = point(s + 1, track);
      assert(Math.abs(Math.hypot(a.x - b.x, a.z - b.z) - 1) < 0.002);
    }
});
test("progressive launch, coasting, stop before reverse and throttle recovery", () => {
  const { a, run } = race();
  run(60, { gas: 1 });
  assert(a.v > 19 && a.v < 26);
  const v = a.v;
  run(12, {});
  assert(a.v < v && a.v > v - 2);
  run(30, { gas: -1 });
  assert.equal(a.v, 0);
  run(25, { gas: -1 });
  assert(a.v < 0);
  run(30, { gas: 1 });
  assert(a.v > 0);
});
test("drift requires steering, charges on turn and boosts only on release", () => {
  const { a, run } = race();
  a.v = 33;
  run(50, { gas: 1, drift: true });
  assert.equal(a.charge, 0);
  run(1, { gas: 1, turn: 1, drift: true });
  assert(a.steering > 0 && a.steering < 0.5);
  run(26, { gas: 1, turn: 1, drift: true });
  assert(a.charge > 32);
  assert.equal(a.boost, 0);
  run(10, { gas: 1 });
  assert(a.boost > 0 && a.v > 42);
  run(1, { gas: -1 });
  assert.equal(a.boost, 0);
});
test("drift prompts predict release even during a stronger boost", () => {
  for (const [charge, tier] of [[31.9, "idle"], [32, "ready"], [74.9, "ready"], [75, "gold"]] as const) {
    const { a, g, run } = race();
    Object.assign(a, { charge, boost: 90, v: 40 });
    assert.equal(driftTier(a), tier);
    run(1, { gas: 1 });
    assert.equal(g.cues.some(e => e.kind === "drift"), tier !== "idle");
    assert.equal(a.score, tier === "gold" ? 1 : 0);
    assert.equal(a.boost, 89);
    assert.equal(driftTier(a), "idle");
  }
});
test("Pulse waits out temporary immunity but converts when the last rival finishes", () => {
  const { a, b, run } = race();
  a.item = "Pulse";
  b.immunity = 60;
  run(1, { fire: true });
  assert.equal(a.item, "Pulse");
  b.finish = 1;
  run(1, {});
  assert.equal(a.item, "Boost");
  run(1, { fire: true });
  assert(a.boost > 0);
});

test("Pulse waits for a target, shield absorbs one hit, held fire does not waste another item", () => {
  const { a, b, run } = race();
  a.item = "Pulse";
  b.s = 60;
  run(1, { fire: true });
  assert.equal(a.item, "Pulse");
  run(1, {});
  b.s = 9;
  b.shield = 180;
  run(1, { fire: true });
  assert.equal(b.shield, 0);
  assert.equal(b.stun, 0);
  assert.equal(a.item, "");
  a.item = "Boost";
  run(5, { fire: true });
  assert.equal(a.item, "Boost");
  run(1, {});
  run(1, { fire: true });
  assert(a.boost > 0);
});
