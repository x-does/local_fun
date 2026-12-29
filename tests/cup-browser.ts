import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const root = process.env.KART_URL || "http://127.0.0.1:13100/games/kart/";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: [
    "--enable-unsafe-swiftshader",
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
  ],
});
const errors: string[] = [];
try {
  const host = await browser.newPage({ viewport: { width: 820, height: 520 } });
  const guest = await browser.newPage({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    isMobile: true,
  });
  const pages = [host, guest];
  for (const p of pages) {
    p.setDefaultTimeout(13000);
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    await p.goto(root+'?classic');
  }
  await host.click("#create");
  if (!process.env.LAN) await host.check("#online");
  await host.selectOption("#races", "3");
  await host.fill("#bots", "0");
  await host.fill("#laps", process.env.LAP ? "2" : "1");
  if (process.env.LAP) await host.check("#lapBreaks");
  await host.click("#setup .primary");
  await host.waitForSelector("#role");
  await host.click("#role");
  await guest.click("#joinOpen");
  await guest.fill("#code", await host.innerText("#invite"));
  await guest.click("#join button");
  if (process.env.LAN) await host.click("#requests button");
  await guest.click("#drive");
  await guest.click("#ready");
  await host.click("#start");
  for (let n = 1; n <= 3; n++) {
    await guest.waitForSelector(`#raceTrack:text-is("Cup ${n}/3")`);
    await guest.waitForSelector("#lineGame");
    if (n === 1 && process.env.LAP) {
      await guest.waitForSelector('#cupTitle:has-text("Lap 2")', {
        timeout: 60000,
      });
      await host.selectOption("#cupEffect", "shield");
      await host.click("#nextRace");
      await guest.waitForSelector('#cupLaunch:has-text("Shield")');
      await guest.waitForSelector("#cupLaunch", { state: "hidden" });
      await guest.waitForSelector('#lap:has-text("Lap 2")');
      await guest.waitForFunction(
        () => parseInt(document.querySelector("#speed")!.textContent!) > 70,
      );
      console.log("Lap freeze and resume passed");
      break;
    }
    await guest.waitForSelector("#cupBreak[open]", { timeout: 65000 });
    await host.waitForSelector("#cupBreak[open]");
    assert.equal(await guest.locator("#cupTable strong").count(), 1);
    console.log(n, await guest.innerText("#cupTable"));
    if (n === 3) {
      await guest.waitForSelector('#cupTitle:has-text("wins the cup")');
      await host.click("#endCup");
      await guest.waitForSelector("#ready");
      break;
    }
    if (n === 1) {
      await host.click("#poll");
      await guest.waitForSelector("#cast");
      assert(!(await host.isVisible("#cast")));
      await guest.locator(".cupRoutes button").nth(2).click();
      await guest.selectOption("#cupEffect", "boost");
      assert(
        await guest
          .locator("#cupBreak")
          .evaluate((e) => e.scrollWidth <= e.clientWidth),
      );
      await guest.click("#cast");
      await host.waitForSelector('#prediction:has-text("Glass Islands")');
      await guest.waitForSelector('#cast:has-text("Vote saved")');
      await guest.locator(".cupRoutes button").nth(4).click();
      assert.equal(await guest.textContent("#cast"), "Save changed vote");
      await guest.locator(".cupRoutes button").nth(2).click();
      assert.match(await guest.innerText("#cast"), /vote saved/i);
    } else {
      await host.locator(".cupRoutes button").nth(1).click();
      await host.selectOption("#cupEffect", "drag");
    }
    await host.click("#nextRace");
    await guest.waitForSelector(
      `#cupLaunch:has-text("${n === 1 ? "Launch boost" : "Heavy start"}")`,
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
