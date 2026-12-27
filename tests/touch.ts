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
  await phone.click("#drive");
  await phone.waitForSelector("#start");
  await phone.evaluate(() => {
    const roster = document.querySelector("#roster")!;
    for (let i = 0; i < 7; i++)
      roster.append(roster.firstElementChild!.cloneNode(true));
  });
  assert(
    await phone.evaluate(() =>
      ["#waiting", "#start"].every(
        (s) =>
          document.querySelector(s)!.getBoundingClientRect().bottom <=
          innerHeight,
      ),
    ),
  );
  await phone.tap("#start");
  await phone.waitForSelector("#pad");
  await phone.waitForFunction(() =>
    /\d\d km/.test(document.querySelector("#speed")!.textContent!),
  );
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [768, 1024],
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
    const speed = await phone.locator("#speed").boundingBox();
    assert(
      speed && speed.x + speed.width < width * 0.43,
      "Keep speed clear of the chase kart",
    );
    assert.equal(await phone.isVisible("#inventory"), false);
    const go = await phone.locator("[data-key=ArrowUp]").boundingBox(),
      drift = await phone.locator("[data-key=Space]").boundingBox();
    assert(go && drift);
    await phone.mouse.move(go.x + go.width / 2, go.y + go.height / 2);
    await phone.mouse.down();
    await phone.waitForFunction(
      () => parseInt(document.querySelector("#speed")!.textContent!) > 70,
    );
    let turn = width === 390 ? "ArrowRight" : "ArrowLeft";
    await phone.mouse.move(
      drift.x + drift.width / 2,
      drift.y + drift.height / 2,
    );
    await phone.waitForSelector("[data-key=Space].held");
    // The race keeps moving during settings and rotation. If we start on
    // the outside shoulder, steer back across the road to charge the drift.
    const ready =
      '#driftMeter[data-tier="ready"], #driftMeter[data-tier="gold"]';
    await phone.keyboard.down(turn);
    try {
      await phone.waitForSelector(ready, { timeout: 1800 });
    } catch (error) {
      if (!(error instanceof Error) || error.name !== "TimeoutError")
        throw error;
      await phone.keyboard.up(turn);
      turn = turn === "ArrowRight" ? "ArrowLeft" : "ArrowRight";
      await phone.keyboard.down(turn);
      await phone.waitForSelector(ready);
    }
    await phone.mouse.up();
    await phone.keyboard.up(turn);
    await phone.waitForSelector("[data-key=Space].held", { state: "hidden" });
    await phone.tap('[data-key="ArrowLeft"]');
  }
  console.log(
    "Touch emulation: eight-slot phone host, auto-go, manual control hit targets in portrait and landscape passed",
  );
} finally {
  await browser.close();
}
