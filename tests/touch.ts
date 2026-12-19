import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const phone = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  phone.setDefaultTimeout(15000);
  await phone.goto("http://127.0.0.1:13200/games/kart/");
  await phone.tap("#create");
  await phone.fill("#bots", "7");
  await phone.tap("#setup .primary");
  await phone.tap("#start");
  await phone.waitForSelector("#pad");
  await phone.waitForFunction(() =>
    /\d\d km/.test(document.querySelector("#speed")!.textContent!),
  );
  for (const [width, height] of [
    [390, 844],
    [844, 390],
  ]) {
    await phone.setViewportSize({ width, height });
    await phone.tap("#gear");
    await phone.selectOption("#control", "Manual");
    await phone.tap("#settings .back");
    const misses = await phone.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>("#pad button"))
        .filter((b) => {
          const r = b.getBoundingClientRect();
          return (
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) !==
            b
          );
        })
        .map((b) => b.textContent),
    );
    assert.deepEqual(misses, []);
    await phone.tap('[data-key="ArrowLeft"]');
  }
  console.log(
    "Touch emulation: eight-slot phone host, auto-go, manual control hit targets in portrait and landscape passed",
  );
} finally {
  await browser.close();
}
