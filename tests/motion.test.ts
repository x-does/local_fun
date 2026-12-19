import assert from "node:assert/strict";
import { test } from "node:test";
import { settings, start } from "../game.ts";
import { Motion } from "../motion.ts";

for (const local of [true, false])
  for (const hz of [60, 120, 144]) {
    test(`${local ? "Host" : "Network"}: steady motion at ${hz} Hz with uneven delivery`, () => {
      const timeline = new Motion(local);
      const g = start(settings({ bots: 1 }, "kart"), []);
      let tick = 0,
        last = 0;
      for (let f = 0; f < hz * 5; f++) {
        const now = (f * 1000) / hz;
        while (
          (tick * 1000) / 60 + (local ? tick % 4 : (tick % 5) * 3) <=
          now
        ) {
          g.t = tick;
          g.cars[0].s = tick * 0.7;
          timeline.push(local ? g : structuredClone(g), now);
          tick += local ? 1 : 3;
        }
        const s = timeline.sample(now).cars[0].s;
        if (f > hz)
          assert(
            Math.abs((s - last) * hz - 42) < 4,
            `uneven frame ${f}: ${s - last}`,
          );
        last = s;
      }
    });
  }
