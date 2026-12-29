import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ isMobile: true, hasTouch: true });
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  await p.goto((process.env.KART_URL || "http://127.0.0.1:13200/games/kart/")+'?classic');
  await p.evaluate(async () => {
    await document.fonts.ready;
    await document.querySelector("img")!.decode();
  });
  const sizes = [
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
    [768, 1024],
    [1280, 720],
    [1920, 1080],
  ];
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    const result = await p.evaluate(() => {
      const kart = document.querySelector("img")!.getBoundingClientRect();
      const hit = Array.from(document.querySelectorAll("h1,.menu,header"))
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return (
            r.left < kart.right &&
            r.right > kart.left &&
            r.bottom > kart.top &&
            r.top < kart.bottom
          );
        })
        .map((e) => e.tagName);
      return {
        hit,
        visible:
          kart.width > 0 &&
          kart.left >= 0 &&
          kart.right <= innerWidth + 1 &&
          kart.top >= 0 &&
          kart.bottom <= innerHeight + 1,
        overflow: document.documentElement.scrollWidth > innerWidth,
      };
    });
    console.log(width, result);
    if (!result.visible || result.overflow || result.hit.length)
      errors.push("art overlap " + width);
  }
  await p.tap("#quick");
  await p.click("#drive");
  await p.waitForSelector("#stage");
  await p.waitForFunction(() =>
    /\d\d km/.test(document.querySelector("#speed")!.textContent!),
  );
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    const hit = await p.evaluate(() => {
      const boxes = Array.from(
        document.querySelectorAll(
          "#map,#hud,#challenge:not([hidden]),#speed,#telemetry,#gear,#pad button:not([hidden])",
        ),
      ).map((e) => [e.id || e.textContent, e.getBoundingClientRect()] as const);
      return boxes.flatMap(([id, a], i) =>
        boxes
          .slice(i + 1)
          .filter(
            ([, r]) =>
              r.left < a.right &&
              r.right > a.left &&
              r.top < a.bottom &&
              r.bottom > a.top,
          )
          .map(([other]) => id + " and " + other),
      );
    });
    if (hit.length) errors.push(width + ": " + hit.join(","));
  }
  await p.click("#gear");
  await p.click("#settings .exit");
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
