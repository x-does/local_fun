import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const errors: string[] = [];
  const host = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  const guest = await browser.newPage({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
  });
  for (const p of [host, guest]) {
    p.setDefaultTimeout(22000);
    p.on("pageerror", (e) => errors.push(e.message));
  }
  const downloads: string[] = [];
  host.on("request", (req) => {
    if (req.url().includes(".gz?")) downloads.push(req.url());
  });
  await host.goto(process.env.KART_URL || "http://127.0.0.1:13651/games/kart/");
  await host.waitForSelector('#citySpeed:has-text("km/h")');
  const invite = host.url();
  assert.match(invite, /room=/);
  assert.ok(downloads.length > 0 && downloads.length < 20);
  const first = downloads[0];
  downloads.length = 0;
  await host.reload();
  await host.waitForSelector('#citySpeed:has-text("km/h")');
  assert.ok(!downloads.includes(first));
  await guest.goto(invite);
  await guest.waitForSelector('#citySpeed:has-text("km/h")');
  await guest.tap("#friends");
  await guest.waitForSelector('#roster:has-text("·")');
  await guest.tap("#closePanel");
  await host.tap("#mini");
  await host.tap("#routes button:last-child");
  await host.waitForSelector('#enterRace:has-text("Weesp")');
  await host.tap("#enterRace");
  await host.waitForSelector('#status:has-text("Weesp")');
  await guest.keyboard.down("ArrowUp");
  await guest.waitForFunction(
    () => parseInt(document.querySelector("#citySpeed")!.textContent!) > 5,
  );
  await guest.keyboard.up("ArrowUp");
  await guest.tap("#more");
  await guest.click('a[href="?classic"]');
  await guest.waitForSelector("#create");
  assert.deepEqual(errors, []);
  console.log(
    "Amsterdam spawn, persisted district, room invite, fast travel, race and free roam passed",
  );
} finally {
  await browser.close();
}
