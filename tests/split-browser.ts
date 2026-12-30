import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--disable-background-timer-throttling"],
});
const root=process.env.KART_URL || "http://127.0.0.1:13200/games/kart/";
try {
  for (const lan of [true,false]) {
    const host=await browser.newPage({viewport:{width:960,height:540}});
    const guest=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
    const errors:string[]=[];
    for (const p of [host,guest]) {
      p.setDefaultTimeout(15000);
      p.on("pageerror",e=>errors.push(e.message));
      // Three simultaneous views share the software renderer on CI. Keep the
      // real HUD viewport sizes and use the game's low resolution setting.
      await p.addInitScript(() => localStorage.setItem('pref:scale', '0.5'));
      await p.goto(root+'?classic');
    }
    host.on("dialog",d=>d.accept());
    await host.click("#create");
    if (!lan) await host.check("#online");
    await host.click("#setup .primary");
    await host.click("#splitSetup");
    await host.fill("#secondName","Juniper");
    await host.click("#splitSave");
    await host.waitForSelector('#roster :text("Juniper")');
    await guest.click("#joinOpen");
    await guest.fill("#code",await host.innerText("#invite"));
    await guest.click("#join button");
    if(lan) await host.click("#requests button");
    await guest.click("#drive");
    await guest.click("#ready");
    await host.click("#start");
    await guest.waitForSelector("#pad");
    assert(!await guest.isVisible("#splitHud"));
    await host.waitForSelector("#secondMap");
    await host.waitForSelector('.seatRank :text("Juniper")');
    await host.bringToFront();
    // LAN simulation runs on the host. Do not spend the acceleration budget
    // compiling shaders and advancing the pre-race countdown.
    await host.waitForFunction(() => {
      const count = document.querySelector('.seatCount')?.textContent;
      return count === 'GO!' || count === '';
    }, undefined, {timeout: 30000});
    if (lan) await host.keyboard.down("ArrowUp");
    else await host.evaluate(()=>{
      Object.defineProperty(navigator,"getGamepads",{value(){return [{axes:[0],buttons:Array.from({length:8},(_,i)=>({value:Number(i===7)}))}];}});
    });
    await host.waitForFunction(()=>Number(document.querySelectorAll(".seatSpeed b")[1].textContent)>25);
    assert.equal(await host.locator(".seatSpeed b").first().innerText(),"0");
    await host.keyboard.down("w");
    await host.waitForFunction(()=>Number(document.querySelectorAll(".seatSpeed b")[0].textContent)>20);
    for (const [width,height] of [[960,540],[540,960]]) {
      await host.setViewportSize({width,height});
      const rect=await host.locator(".seatHud").last().boundingBox();
      assert.equal(rect!.x,width>height ? width/2 : 0);
      assert.equal(rect!.y,width>height ? 0 : height/2);
    }
    await host.click("#gear");
    await host.click("#backLobby");
    await host.click("#splitSetup");
    await host.click("#splitRemove");
    await host.waitForSelector("#role");
    assert.equal(await host.locator("#roster .row").count(),2);
    assert.deepEqual(errors,[]);
    await host.close();
    await guest.close();
    console.log(lan ? "LAN shared keyboard" : "Online emulated controller", "passed");
  }
} finally { await browser.close(); }
