import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const lan of [false,true]) {
    const page=await browser.newPage({viewport:{width:720,height:480}});
    const errors:string[]=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.goto((process.env.KART_URL || "http://127.0.0.1:13962/games/kart/")+'?classic');
    await page.click("#create");
    if(!lan) await page.check("#online");
    await page.fill("#bots","0");
    await page.click("#setup .primary");
    await page.click("#start");
    await page.waitForSelector("#stage");
    for (const key of ["w","ArrowLeft","Space"]) await page.keyboard.down(key);
    await page.waitForSelector("#sight",{timeout:15000});
    await page.keyboard.up("ArrowLeft");
    await page.keyboard.up("Space");
    await page.waitForSelector("#sight",{state:"hidden"});
    await page.waitForSelector('#raceCue:has-text("landed")');
    assert.deepEqual(errors,[]);
    await page.close();
    console.log(lan?"LAN":"online","tunnel, charge HUD and landing passed");
  }
} finally { await browser.close(); }
