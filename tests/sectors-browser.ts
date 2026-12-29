import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { tracks, type State } from "../game.ts";
import { sectors } from "../sectors.ts";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const [track, sector] of sectors.entries()) {
    const page = await browser.newPage({viewport: {width: 800, height: 480}});
    const errors: string[] = [];
    let latest: State | undefined;
    let earned = false;
    page.on("pageerror", e => errors.push(e.message));
    page.on("websocket", ws => ws.on("framereceived", ({payload}) => {
      const m = JSON.parse(String(payload));
      if (m.type !== "state") return;
      latest = m.state;
      earned ||= m.state.cues.some((e: {kind: string}) => e.kind === "sector");
    }));
    await page.goto((process.env.KART_URL || "http://127.0.0.1:13200/games/kart/")+'?classic');
    await page.click("#create");
    await page.check("#online");
    await page.locator("#track label").nth(track).click();
    await page.fill("#bots", "0");
    await page.fill("#laps", "1");
    await page.click("#setup .primary");
    await page.click("#start");
    await page.waitForSelector("#stage");
    const prompt = page.waitForSelector('#route[data-kind="sector"]', {timeout: 39000})
      .then(() => true, () => false);
    await page.keyboard.down("w");
    let turn = "", drift = false;
    const deadline = Date.now() + 39000;
    while (!earned && Date.now() < deadline) {
      const c = latest?.cars[0];
      if (c) {
        if (c.s > sector.end + 4) break;
        const x = [c.s < 460 ? -5 : 5, 6, c.s < 330 ? 5 : -7, 0, 0, -5][track];
        const error = x - c.x - c.steering * .6;
        const direction = error > .65 ? "d" : error < -.65 ? "a" : "";
        if (turn !== direction) {
          if (turn) await page.keyboard.up(turn);
          if (direction) await page.keyboard.down(direction);
          turn = direction;
        }
        const hold = track === 2 && c.s > 330 || track === 3 && c.s > 365 && c.s < 405;
        if (hold !== drift) {
          if (hold) await page.keyboard.down("Space");
          else await page.keyboard.up("Space");
          drift = hold;
        }
      }
      await page.waitForTimeout(30);
    }
    assert(earned, `${sector.name}: ${JSON.stringify(latest?.cars[0])}`);
    assert(await prompt, `Missing ${sector.name} prompt`);
    await page.waitForSelector('#mission:has-text("Sector turbo")', {timeout: 3000});
    assert.deepEqual(errors, []);
    console.log(tracks[track], sector.name, "prompt and turbo passed");
    await page.waitForSelector("#results[open]", {timeout: 30000});
    assert.doesNotMatch(await page.innerText("#scores"), /DNF/);
    await page.click("#results .exit");
    await page.close();
  }
} finally {
  await browser.close();
}
