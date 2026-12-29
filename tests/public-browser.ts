import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const url = process.env.KART_URL || "http://127.0.0.1:13200/games/kart/";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
const errors: string[] = [];
try {
  const page = async (hasTouch = false) => {
    const p = await browser.newPage({ hasTouch, viewport: { width: 390, height: 844 } });
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(18000);
    await p.goto(url+'?classic');
    return p;
  };
  const rooms = () => fetch(url + "api/rooms").then((r) => r.json());
  const privateHost = await page();
  await privateHost.click("#create");
  await privateHost.check("#online");
  await privateHost.click("#setup .primary");
  await privateHost.waitForSelector("#start");
  assert.deepEqual(await rooms(), []);
  const a = await page(),
    b = await page(),
    c = await page(true);
  const drivers = [a, b, c];
  const launches = drivers.map(driver => new Promise<void>(resolve => {
    driver.on('websocket', socket => {
      const onFrame = ({payload}: {payload: string | Buffer}) => {
        if (JSON.parse(String(payload)).type !== 'state') return;
        socket.off('framereceived', onFrame);
        resolve();
      };
      socket.on('framereceived', onFrame);
    });
  }));
  await a.click("#publicOpen");
  await a.click("#autoJoin");
  await a.waitForSelector("#practice");
  assert.equal((await rooms()).length, 1);
  await b.click("#publicOpen");
  await b.click("#publicList button");
  await c.click("#publicOpen");
  await c.click("#autoJoin");
  await c.waitForSelector("#steering");
  assert.equal(await c.isVisible("#lobby"), false, "setup must precede public matchmaking");
  await c.click("#drive");
  await a.waitForSelector('#capacity:has-text("3/8")');
  assert.equal(await a.isVisible("#practice"), false);
  for (const p of [a, b, c]) {
    assert.equal(
      await p.textContent("#invite"),
      await a.textContent("#invite"),
    );
    assert.equal(await p.isVisible("#start"), false);
  }
  // The ten-second matchmaking countdown and three simultaneous WebGL
  // initializations on a software renderer need independent deadlines.
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.all(launches),
      new Promise<never>((_, reject) => {
        deadline = setTimeout(() => reject(new Error('Missing public race state after countdown')), 18000);
      }),
    ]);
  } finally {
    clearTimeout(deadline);
  }
  await Promise.all(drivers.map(p => p.waitForSelector('#stage', {timeout: 30000})));
  assert.deepEqual(await rooms(), []);
  console.log(
    "Private isolation, directory join, auto join and three-driver launch passed",
  );
  await Promise.all([a, b, c].map((p) => p.close()));
  const solo = await page();
  await solo.click("#publicOpen");
  await solo.selectOption("#publicTrack", "5");
  await solo.click("#openGrid");
  await solo.waitForSelector("#practice");
  assert.equal((await rooms())[0].track, 5);
  assert.match(await solo.innerText("#capacity"), /7 bots/i);
  const code = await solo.textContent("#invite");
  await solo.reload();
  await solo.waitForSelector("#practice");
  assert.equal(await solo.textContent("#invite"), code);
  await solo.setViewportSize({width: 568, height: 320});
  assert.ok(await solo.isVisible("#capacity"));
  assert.match(await solo.textContent("#capacity") ?? "", /Starts in/);
  await solo.click("#practice");
  await solo.waitForSelector("#stage");
  assert.deepEqual(await rooms(), []);
  assert.deepEqual(errors, []);
  console.log("Chosen circuit and instant solo bot race passed");
} finally {
  await browser.close();
}
