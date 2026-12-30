import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
const errors: string[] = [];
try {
  for (const mode of ["quick", "online", "lan"]) {
    const host = await browser.newPage({ viewport: {width: 390, height: 844} });
    const guest = await browser.newPage();
    for (const p of [host, guest]) {
      p.setDefaultTimeout(10000);
      p.on("pageerror", e => errors.push(e.message));
      await p.goto((process.env.KART_URL || "http://127.0.0.1:13200/games/kart/")+'?classic');
    }
    await host.click("#garageHome");
    for (const tab of ["kartTab", "driverTab"]) {
      await host.click("#" + tab);
      const groups = host.locator("#garageOptions fieldset:visible");
      assert.equal(await groups.count(), 3);
      for (let j = 0; j < 3; j++) await groups.nth(j).locator("button").nth(2).click();
    }
    await host.click("#rotateKart");
    await host.selectOption("#garageSeat", {index: 1});
    await host.click("#kartTab");
    await host.click("button:text-is('Mint')");
    await host.click("#saveLook");
    await host.reload();
    await host.click("#garageHome");
    assert.equal(await host.getAttribute("button:text-is('Violet')", "aria-pressed"), "true");
    await host.click("#garageCancel");
    if (mode === "quick") await host.click("#quick");
    else {
      await host.click("#create");
      if (mode === "online") await host.check("#online");
      await host.click("#setup .primary");
      await host.waitForSelector("#garageLobby");
      await guest.click("#joinOpen");
      await guest.fill("#code", await host.innerText("#invite"));
      await guest.click("#join button");
      if (mode === "lan") await host.click("#requests button");
      await guest.click("#garageLobby");
      assert.equal(await guest.isVisible("#garageSeat"), false);
      await guest.click("button:text-is('Mint')");
      await guest.click("#saveLook");
      await guest.click("#ready");
      await host.waitForFunction(() => getComputedStyle(document.querySelectorAll("#roster b")[1]).color === "rgb(64, 247, 223)");
      await host.click("#start");
      await guest.waitForSelector("#stage");
    }
    await host.waitForSelector("#stage");
    await host.waitForFunction(() => getComputedStyle(document.querySelector("#place")!).color === "rgb(170, 145, 255)");
    await host.close();
    await guest.close();
    console.log(mode, "garage passed");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
