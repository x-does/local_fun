import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    isMobile: true, hasTouch: true, viewport: {width: 568, height: 320},
  });
  page.setDefaultTimeout(12000);
  await page.addInitScript(() => localStorage.setItem('pref:control', 'Tilt'));
  await page.goto(process.env.TANK_URL || "http://127.0.0.1:13201/games/tanks/");
  assert.equal(await page.inputValue('#control'), 'Auto-go');
  assert.equal(await page.evaluate(() => {
    for (const beta of [0, 35]) window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', {beta, gamma:0}));
    return window.ondeviceorientation === null && localStorage.getItem('pref:control') === 'Tilt';
  }), true, 'kart tilt must not activate tank steering or lose its preference');
  await page.tap("#create");
  if (process.env.ONLINE) await page.check("#online");
  await page.fill("#bots", "0");
  await page.tap("#setup .primary");
  await page.tap("#start");
  await page.waitForSelector('#lap:text-is("90s")');
  for (const [width, height] of [[568,320], [844,390], [390,844], [320,568]]) {
    await page.setViewportSize({width, height});
    const buttons = await page.locator("#pad button:visible").evaluateAll(nodes =>
      nodes.filter(node => {
        const r = node.getBoundingClientRect();
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === node;
      }).map(node => node.getAttribute('aria-label') || node.textContent?.trim()));
    assert.deepEqual(buttons, ["Steer left", "Steer right", "Back", "Go", "Fire"]);
    const score = await page.locator("#speed").boundingBox();
    assert(score && (width < height || score.x + score.width < width / 2 - 20));
  }
  await page.waitForSelector('#lap:text-is("89s")');
  await page.tap('[data-key="KeyE"]');
  await page.waitForSelector('#unit:has-text("Reloading")');
  await page.waitForSelector('#unit:has-text("Ready")');
  console.log("Tank touch controls, timer, firing and recovery passed");
} finally {
  await browser.close();
}
