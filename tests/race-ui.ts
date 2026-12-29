import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { type State, pickups, shortcuts } from "../game.ts";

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
  await page.fill("#bots", "0");
  await page.click("#setup .primary");
  await page.click("#start");
  await page.waitForSelector("#stage");
  await page.click("#map");
  assert.equal(await page.getAttribute("#map", "aria-expanded"), "true");
  await page.waitForSelector("#mapKey");
  await page.click("#map");
  await page.waitForSelector("#mapKey", { state: "hidden" });
  await page.keyboard.down("w");

  let steering = "";
  async function steer(x: number) {
    const car = latest?.cars[0];
    const error = x - (car?.x ?? -3) - (car?.steering ?? 0) * 0.32;
    const goal = error < -0.3 ? "ArrowLeft" : error > 0.3 ? "ArrowRight" : "";
    if (goal === steering) return;
    if (steering) await page.keyboard.up(steering);
    if (goal) await page.keyboard.down(goal);
    steering = goal;
  }
  async function drive(
    x: number,
    done: (g: State) => boolean,
    timeout = 14000,
  ) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (latest && done(latest)) return latest;
      await steer(x);
      await page.waitForTimeout(35);
    }
    assert.fail(
      "Driving target not reached: " + JSON.stringify(latest?.cars[0]),
    );
  }

  const collected = await drive(pickups[0].x, (g) => !!g.cars[0].item);
  assert(collected.boxes[0] > collected.t);
  await page.waitForSelector("#inventory[data-item=Boost]");
  await page.waitForSelector("#raceCue:has-text('Boost loaded')");
  if (process.env.RACE_SHOT)
    await page.screenshot({ path: process.env.RACE_SHOT });
  await page.keyboard.down("e");
  await page.waitForSelector("#raceCue:has-text('Boost fired')");
  await page.keyboard.up("e");
  assert.equal(latest?.cars[0].item, "");

  const [gate, cannon] = shortcuts[0];
  await drive(0, (g) => g.cars[0].s > gate.s - 118);
  await drive(gate.x, (g) => g.cars[0].warp === 1);
  await page.waitForSelector("#raceCue:has-text('Rift jump')");
  await drive(0, (g) => g.cars[0].s > cannon.s - 116);
  await drive(cannon.x, (g) => !!g.cars[0].flight);
  await page.waitForSelector("#raceCue:has-text('Slingshot')");
  await drive(cannon.exit, (g) => !g.cars[0].flight);
  await page.waitForSelector("#raceCue:has-text('Slingshot landed')");
  assert.deepEqual(errors, []);
  console.log(
    "Online crate, item HUD and use, minimap, rift and slingshot passed",
  );
} finally {
  await browser.close();
}
