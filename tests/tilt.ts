import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const width of [844, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: 1234 - width }, isMobile: true, hasTouch: true,
    });
    page.setDefaultTimeout(12000);
    page.on("dialog", d => d.accept());
    await page.addInitScript(() => {
      localStorage.setItem('pref:scale','0.5');
      const send = WebSocket.prototype.send;
      WebSocket.prototype.send = function (data) {
        const input = JSON.parse(String(data));
        if (input.type === "input") (window as any).turn = input.turn;
        send.call(this, data);
      };
      Object.defineProperty(DeviceOrientationEvent, "requestPermission", {
        value: async () => (window as any).allow ? "granted" : "denied",
      });
    });
    await page.goto(process.env.KART_URL!+'?classic');
    await page.click("#create");
    await page.check("#online");
    await page.click("#setup .primary");
    await page.selectOption("#steeringMode", "Tilt");
    await page.click("#drive");
    await page.waitForSelector('#steeringHelp:has-text("unavailable")');
    await page.evaluate(() => (window as any).allow = true);
    const sample = async (value: number) => page.evaluate(v => {
      window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", {
        beta: innerWidth > innerHeight ? v : 0, gamma: innerWidth > innerHeight ? 0 : v,
      }));
    }, value);
    await page.click("#drive");
    await page.waitForFunction(() => !!window.ondeviceorientation);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForSelector('#steeringHelp:has-text("unavailable")');
    await page.click('#drive');
    await page.waitForFunction(() => !!window.ondeviceorientation);
    await sample(12);
    // Keep delivering readings while the game loads the first scene and rematch.
    const stream = (angle: number | null) => page.evaluate(value => {
      clearInterval((window as any).sensor);
      if (value === null) return;
      let previous = -Infinity;
      (window as any).sensor = setInterval(() => {
        const now = performance.now();
        // A blocked renderer can miss an entire sensor interval. Supply a
        // neutral reading before the intended turn on startup or recovery.
        for (const v of now-previous >= 450 ? [12,value] : [value])
          window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', {beta:v, gamma:v}));
        previous = now;
      },80);
    }, angle);
    await stream(12);
    await page.click("#start");
    for (let race = 0; race < 2; race++) {
      await page.waitForSelector("#pad");
      assert.equal(await page.locator('#pad [data-key^="Arrow"]:visible').count(), 1);
      for (const angle of [26, 4, 12]) {
        await stream(angle);
        await page.waitForFunction(sign => Math.sign((window as any).turn) === sign, Math.sign(angle - 12));
      }
      await page.click("#gear");
      if (!race) {
        await stream(12);
        await page.click("#backLobby");
        await page.click("#start");
      }
    }
    // A returning driver may already be turning when motion resumes.
    await page.click("#backLobby");
    await page.waitForSelector("#start");
    await stream(null);
    await page.reload();
    await page.waitForSelector("#recenter");
    assert.equal(await page.inputValue("#steeringMode"), "Tilt");
    await page.evaluate(() => (window as any).allow = true);
    await page.click("#drive");
    await page.waitForFunction(() => !!window.ondeviceorientation);
    await sample(26);
    // Verify the stored 12° center before scene compilation can interrupt delivery.
    const lean = await page.locator('#tiltBar').evaluate(el => (el as HTMLElement).style.getPropertyValue('--lean'));
    assert(parseFloat(lean) > 40 && parseFloat(lean) < 55, `Unexpected restored steering: ${lean}`);
    await stream(12);
    await page.click("#start");
    await page.waitForSelector('#pad');
    await page.waitForFunction(() => (window as any).turn === 0);
    await stream(26);
    await page.waitForFunction(() => (window as any).turn > 0);
    await stream(null);
    // Loss of motion during a turn must release steering and restore touch.
    await page.waitForFunction(() => (window as any).turn === 0, undefined, { timeout: 5000 });
    await page.waitForSelector('[data-key="ArrowLeft"]');
    await page.waitForSelector('[data-key="ArrowRight"]');
    await sample(12);
    assert.equal(await page.locator('#tiltBar').evaluate(el => (el as HTMLElement).style.getPropertyValue('--lean')), '0%');
    await stream(4);
    await page.waitForFunction(() => (window as any).turn < 0);
    assert.equal(await page.isVisible('[data-key="ArrowLeft"]'), false);
    await stream(12);
    await page.waitForFunction(() => (window as any).turn === 0);
    await stream(null);
    await page.click("#gear");
    await page.selectOption("#control", "Manual");
    await page.click("#settings .back");
    await page.waitForSelector('[data-key="ArrowLeft"]');
    await page.waitForSelector('[data-key="ArrowRight"]');
    await page.close();
    console.log("Tilt steering passed at width", width);
  }
} finally {
  await browser.close();
}
