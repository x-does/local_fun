import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import type { State } from "../game.ts";
import { sunGates } from "../sun.ts";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  page.setDefaultTimeout(15000);
  const errors: string[] = [];
  let latest: State | undefined;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("websocket", (socket) => {
    socket.on("framereceived", ({ payload }) => {
      const msg = JSON.parse(String(payload));
      if (msg.type === "state") latest = msg.state;
    });
  });
  await page.goto((process.env.KART_URL || "http://127.0.0.1:13100/games/kart/")+'?classic');
  await page.click("#create");
  await page.check("#online");
  await page.click("#track label:first-child");
  await page.fill("#bots", "0");
  await page.click("#setup .primary");
  await page.click("#start");
  await page.waitForSelector("#stage");
  await page.keyboard.down("w");

  let steering = "";
  for (const [i, gate] of sunGates[0].entries()) {
    const deadline = Date.now() + 15000;
    while (!latest || latest.cars[0].s < gate.s) {
      const car = latest?.cars[0];
      if (Date.now() >= deadline)
        assert.fail(
          `Timed out driving to gate ${i + 1}: ${JSON.stringify(car)}`,
        );
      const error = gate.x - (car?.x ?? -3) - (car?.steering ?? 0) * 0.32;
      const goal = error < -0.3 ? "ArrowLeft" : error > 0.3 ? "ArrowRight" : "";
      if (goal !== steering) {
        if (steering) await page.keyboard.up(steering);
        if (goal) await page.keyboard.down(goal);
        steering = goal;
      }
      await page.waitForTimeout(35);
    }
    assert.equal(latest.cfg.track, 0);
    assert.equal(latest.cars.length, 1);
    assert.equal(latest.cars[0].sun, [1, 3, 7][i], `Gate ${i + 1} mask`);
  }
  await page.keyboard.up("w");
  if (steering) await page.keyboard.up(steering);
  await page.click("#map");
  assert.equal(await page.getAttribute("#map", "aria-expanded"), "true");
  await page.waitForSelector("#sunCount:has-text('Gold trail')");
  assert.deepEqual(errors, []);
  console.log("Online Sun Run masks and expanded map Gold trail passed");
} finally {
  await browser.close();
}
