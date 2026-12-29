import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const root = process.env.KART_URL || "http://127.0.0.1:13962/games/kart/";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--disable-background-timer-throttling"],
});
try {
  for (const lan of [false, true]) {
    if (process.env.LAN && !lan) continue;
    const errors: string[] = [];
    const host = await browser.newPage({viewport:{width:800,height:500}});
    const context = await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
    let guest = await context.newPage();
    for (const p of [host, guest]) {
      p.setDefaultTimeout(15000);
      p.on("pageerror", e => errors.push(e.message));
      if (p === host && !lan) await p.addInitScript(() => {
        const open = WebSocket.prototype.send;
        WebSocket.prototype.send = function(data) {
          (window as any).disconnectFixture = () => this.close();
          return open.call(this, data);
        };
      });
      await p.goto(root+'?classic');
    }
    host.on("dialog", d => d.accept());
    await host.click("#create");
    if (!lan) await host.check("#online");
    await host.selectOption("#races", "3");
    await host.click("#setup .primary");
    await host.waitForSelector("#start");
    const code = await host.innerText("#invite");
    await guest.click("#joinOpen");
    await guest.fill("#code", code);
    await guest.click("#join button");
    if (lan) await host.click("#requests button");
    if (!lan) {
      await host.waitForSelector("#start:disabled");
      await host.evaluate(() => (window as any).disconnectFixture());
      await host.waitForSelector('#waiting:has-text("Reconnecting")');
      assert(await host.isDisabled("#role"));
      assert(await host.isEnabled("#lobby .exit"));
      await host.waitForSelector('#toast:has-text("Reconnected")');
      assert(await host.isEnabled("#role"));
      assert(await host.isDisabled("#start"), "guest still needs to ready up");
      assert.equal(await host.innerText("#invite"), code);
    }
    await guest.click("#drive");
    await guest.click("#ready");
    await host.waitForSelector("#start:enabled");
    await guest.reload();
    await guest.waitForSelector('#ready:text-is("Unready")');
    console.log(lan ? "LAN" : "online", "ready seat restored");
    await host.click("#start");
    await guest.waitForSelector("#stage:not(.tv)");
    await guest.close();
    guest = await context.newPage();
    guest.setDefaultTimeout(15000);
    guest.on("pageerror", e => errors.push(e.message));
    await guest.goto(root+'?classic');
    await guest.click("#rejoin");
    await guest.click("#drive");
    await guest.waitForSelector("#stage:not(.tv)");
    await guest.click("#gear");
    assert(!await guest.isVisible("#restartRace"));
    await guest.click("#settings .back");
    await guest.waitForFunction(() => Number(document.querySelector("#velocity")!.textContent)>30);
    await host.reload();
    await host.waitForSelector("#stage:not(.tv)");
    console.log("driver and host returned to race");
    await host.click("#gear");
    await host.click("#restartRace");
    await guest.waitForFunction(() => document.querySelector("#velocity")!.textContent === "0");
    await guest.click("#gear");
    await host.click("#gear");
    await host.click("#backLobby");
    await guest.waitForSelector('#ready:text-is("Ready")');
    assert(!await guest.isVisible("#settings"));
    assert.equal(await host.innerText("#invite"),code);
    assert.equal(await host.locator("#roster .row").count(),2);
    await guest.click("#ready");
    await host.click("#start");
    await guest.waitForSelector("#stage:not(.tv)");
    if (lan) {
      await host.click("#gear");
      await host.click("#settings .exit");
      await guest.waitForSelector("#intro");
    }
    assert.deepEqual(errors,[]);
    await host.close();
    await context.close();
    console.log("restart, lobby and second start passed");
  }
} finally {
  await browser.close();
}
