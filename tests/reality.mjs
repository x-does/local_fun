// Use a disposable guest server. Drive the same line with seven bots on both builds.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
const dir = process.argv[2];
assert(dir, "Pass an output directory");
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
try {
  console.log(browser.version());
  for (const track of (process.env.TRACKS || "0,1,2,3,4,5")
    .split(",")
    .map(Number)) {
    const viewport = { width: 844, height: 390 };
    const p = await browser.newPage({
      viewport,
      hasTouch: true,
      isMobile: true,
      recordVideo: track === 0 ? { dir, size: viewport } : undefined,
    });
    p.on("pageerror", (e) => errors.push(e.message));
    let state;
    p.on("websocket", (s) =>
      s.on("framereceived", ({ payload }) => {
        const m = JSON.parse(String(payload));
        if (m.type === "state") state = m.state;
      }),
    );
    await p.goto(process.env.KART_URL || "http://127.0.0.1:13658/games/kart/");
    await p.click("#create");
    await p.check("#online");
    await p.locator("#track label").nth(track).click();
    await p.fill("#bots", "7");
    await p.fill("#laps", "3");
    await p.click("#setup .primary");
    await p.click("#start");
    await p.waitForSelector("#stage");
    await p.keyboard.down("w");
    let steering = "",
      drifting = false,
      charged = false;
    async function reach(s) {
      const until = Date.now() + 60000;
      while (!state || state.cars[0].s < s) {
        assert(Date.now() < until, "Timed out at " + state?.cars[0].s);
        const car = state?.cars[0];
        if (car && car.s >= 12) {
          const distance = car.s % 900;
          // Cross the lane under drift, then steer back to the center.
          // Correct against snapshots so contact with bots cannot strand
          // a run on the shoulder. Use real inputs, never mutate game state.
          const drift = distance >= 58 && distance < 95;
          const target = distance < 58 ? -3 : drift ? 4 : 0;
          const error = target - car.x - car.steering * 1.1;
          const key =
            error < -0.7 ? "ArrowLeft" : error > 0.7 ? "ArrowRight" : "";
          if (key !== steering) {
            if (steering) await p.keyboard.up(steering);
            if (key) await p.keyboard.down(key);
            steering = key;
          }
          if (drift !== drifting) {
            if (drift) await p.keyboard.down("Space");
            else await p.keyboard.up("Space");
            drifting = drift;
          }
          if (car.charge > 0) charged = true;
        }
        await p.waitForTimeout(40);
      }
    }
    await reach(1);
    assert.equal(state.cfg.track, track);
    assert.equal(state.cars.length, 8);
    await p.screenshot({ path: dir + "/grid-" + track + ".png" });
    await reach(140);
    assert(charged, "Steering and drift did not register");
    console.log("Turn", track, "lateral position", state.cars[0].x.toFixed(2));
    await p.screenshot({ path: dir + "/turn-" + track + ".png" });
    if (track === 0 && !process.env.SHORT) {
      await p.evaluate(() => {
        window.framesMs = [];
        let last;
        requestAnimationFrame(function tick(t) {
          if (last) framesMs.push(t - last);
          last = t;
          requestAnimationFrame(tick);
        });
      });
      for (const s of [900, 1800, 2670]) {
        await reach(s);
        console.log(
          s,
          await p.evaluate(() => {
            const a = framesMs.splice(0).sort((a, b) => a - b);
            return {
              fps: (1000 * a.length) / a.reduce((x, y) => x + y, 0),
              p95: a[Math.floor(0.95 * a.length)],
              peak: a.at(-1),
              over50: a.filter((t) => t > 50).length,
            };
          }),
        );
      }
    }
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForTimeout(500);
    await p.screenshot({ path: dir + "/portrait-" + track + ".png" });
    await p.close();
    console.log("Captured", track);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
