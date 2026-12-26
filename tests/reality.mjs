// Use a disposable guest server. Always drive the same starting lane with seven bots.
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
    async function reach(s) {
      const until = Date.now() + 60000;
      while (!state || state.cars[0].s < s) {
        assert(Date.now() < until, "Timed out at " + state?.cars[0].s);
        await p.waitForTimeout(40);
      }
    }
    await reach(1);
    assert.equal(state.cfg.track, track);
    assert.equal(state.cars.length, 8);
    await p.screenshot({ path: dir + "/grid-" + track + ".png" });
    await reach(140);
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
