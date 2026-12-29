// Capture the real production renderer for visual review. Run against a guest fixture.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { themes } from "../audio.ts";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
const errors: string[] = [];
try {
  for (const [index, track] of [0, 1, 2, 3, 4, 5, 0].entries()) {
    const mobile = index === 6;
    const page = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 960, height: 540 },
      hasTouch: mobile,
      isMobile: mobile,
    });
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (/WebGL.*(ERROR|INVALID)|Shader Error/i.test(m.text()))
        errors.push(m.text());
    });
    const save = (name: string) =>
      page.screenshot({ path: `${process.env.SHOTS || "/tmp"}/${name}.png` });
    await page.goto(
      (process.env.KART_URL || "http://127.0.0.1:13200/games/kart/")+'?classic',
    );
    await page.evaluate(() => document.fonts.ready);
    if (!track) await save(mobile ? "phone-home" : "home");
    await page.click("#create");
    await page.locator("#track label").nth(track).click();
    if (!track) await save(mobile ? "phone-setup" : "setup");
    await page.fill("#bots", "5");
    await page.click("#setup .primary");
    if (mobile) await page.click("#drive");
    // Compact landscape hides the music caption, but still shows the briefing.
    await page.waitForSelector("#briefing");
    assert((await page.textContent("#worldMusic"))?.includes(themes[track].title));
    await page.click("#start");
    await page.waitForSelector("#speed");
    if (!mobile) await save(track ? `grid${track}` : "grid");
    await page.keyboard.down("ArrowUp");
    await page.waitForFunction(
      () => parseInt(document.querySelector("#speed")!.textContent!) > 55,
    );
    await save(mobile ? "phone" : `track${track}`);
    if (!mobile) {
      await page.waitForFunction(
        () => parseInt(document.querySelector("#speed")!.textContent!) > 100,
      );
      await page.waitForTimeout(3200);
      await save(`bend${track}`);
    } else {
      await page.setViewportSize({ width: 844, height: 390 });
      await page.waitForTimeout(500);
      await save("landscape");
    }
    await page.click("#gear");
    await page.click("#settings .exit");
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
