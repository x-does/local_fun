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
    p.on("console", (msg) => {
      if (msg.text().includes("Shader Error")) errors.push(msg.text());
    });
    p.on("pageerror", (e) => errors.push(e.message));
  }
  const downloads: string[] = [];
  async function metrics(page: typeof host, label: string) {
    const sample = await page.evaluate(async () => {
      const ready = performance.now();
      const frames: number[] = [];
      let prev = ready;
      for (let i = 0; i < 20; i++) {
        const now = await new Promise<number>((resolve) =>
          requestAnimationFrame(resolve),
        );
        if (i) frames.push(now - prev);
        prev = now;
      }
      frames.sort((a, b) => a - b);
      const memory = (
        performance as Performance & { memory?: { usedJSHeapSize: number } }
      ).memory;
      return {
        viewport: [innerWidth, innerHeight],
        readyMs: Math.round(ready),
        medianFrameMs: Math.round(frames[9]),
        heapBytes: memory?.usedJSHeapSize,
        storageBytes: (await navigator.storage?.estimate())?.usage,
      };
    });
    console.log("Emulated Chromium", label, sample);
  }
  host.on("request", (req) => {
    if (req.url().includes(".gz?")) downloads.push(req.url());
  });
  await host.goto(process.env.KART_URL || "http://127.0.0.1:13651/games/kart/");
  await host.waitForSelector('#citySpeed:has-text("km/h")');
  const invite = host.url();
  assert.match(invite, /room=/);
  assert.ok(downloads.length > 0 && downloads.length < 20);
  await metrics(host, "cold");
  const first = downloads[0];
  downloads.length = 0;
  await host.reload();
  await host.waitForSelector('#citySpeed:has-text("km/h")');
  assert.ok(!downloads.includes(first));
  await metrics(host, "repeat");
  await host.tap("#more");
  await host.tap("#sound");
  assert.equal(await host.textContent("#sound"), "Sound: off");
  await host.tap("#sound");
  await host.tap("#closePanel");
  await host.keyboard.down("w");
  await host.waitForFunction(() =>
    /\+|^[1-9]/.test(document.querySelector("#points")?.textContent || ""),
  );
  await host.keyboard.up("w");
  await host.keyboard.press("r");
  await host.waitForSelector('#citySpeed:text-is("0 km/h")');
  // Measure before accelerating. Waiting for locator stability on a slow
  // software GPU can consume the whole approach to the first intersection.
  const jump = await host.locator("#jump").boundingBox();
  assert.ok(jump);
  await host.evaluate(() => {
    const condition = document.querySelector("#condition")!;
    const seen = new MutationObserver(() => {
      if (condition.textContent === "AIRBORNE") {
        condition.setAttribute("data-jumped", "yes");
        seen.disconnect();
      }
    });
    seen.observe(condition, { childList: true });
  });
  await host.keyboard.down("w");
  await host.waitForFunction(
    () => parseInt(document.querySelector("#citySpeed")!.textContent!) >= 20,
  );
  await host.touchscreen.tap(jump.x + jump.width / 2, jump.y + jump.height / 2);
  await host.waitForSelector('#condition[data-jumped="yes"]');
  await host.waitForSelector('#condition:text-is("AMSTERDAM")');
  await host.keyboard.up("w");
  await host.keyboard.press("r");
  await host.waitForSelector('#citySpeed:text-is("0 km/h")');
  await host.keyboard.down("w");
  await host.waitForFunction(
    () => parseInt(document.querySelector("#citySpeed")!.textContent!) >= 25,
  );
  await host.keyboard.down("Space");
  await host.keyboard.down("d");
  await host.waitForSelector("#drift.sliding");
  await host.keyboard.up("Space");
  await host.keyboard.up("d");
  await host.keyboard.up("w");
  await host.keyboard.press("r");
  await host.waitForSelector("#drift:not(.sliding)");
  await guest.addInitScript(() => {
    for (const key of ["indexedDB", "localStorage", "sessionStorage"])
      Object.defineProperty(window, key, {
        get() {
          throw new DOMException("Storage blocked", "SecurityError");
        },
      });
  });
  let interrupted = false;
  await guest.route("**/*.gz?*", async (route) => {
    if (!interrupted) {
      interrupted = true;
      await route.abort();
    } else await route.continue();
  });
  let leaked = false;
  guest.on("websocket", (ws) =>
    ws.on("framereceived", ({ payload }) => {
      if (String(payload).includes('"gps":')) leaked = true;
    }),
  );
  await guest.goto(invite);
  await guest.waitForSelector('#citySpeed:has-text("km/h")');
  assert.ok(interrupted);
  await metrics(guest, "storage blocked, interrupted district");
  await guest.tap("#friends");
  await guest.waitForSelector('#roster:has-text("·")');
  await guest.tap("#closePanel");
  await host.tap("#mini");
  assert.ok(
    await host
      .locator("#big")
      .evaluate(
        (node: HTMLCanvasElement) =>
          node.getContext("2d")!.getImageData(0, 0, 1, 1).data[3] === 255,
      ),
  );
  await host.tap("#zoomMap");
  assert.equal(
    await host.getAttribute("#zoomMap", "aria-label"),
    "Show whole city",
  );
  await host.tap("#zoomMap");
  assert.equal(
    await host.getAttribute("#zoomMap", "aria-label"),
    "Zoom to driver",
  );
  await host.tap("#driveThere");
  await host.tap("#routes button:nth-child(2)");
  await host.waitForSelector('#status:has-text("km left")');
  assert.equal(leaked, false);
  await host.tap("#mini");
  await host.tap("#clearRoute");
  await host.waitForSelector('#status:has-text("km left")', {
    state: "hidden",
  });
  await host.tap("#mini");
  await host.tap("#fastTravel");
  await host.tap("#routes button:last-child");
  await host.waitForSelector('#enterRace:has-text("Weesp")');
  // The host occupies the centre of the gate. The guest should finish travel
  // from the offset arrival slot without waiting out the 15 s timeout.
  await guest.tap("#mini");
  await guest.tap("#fastTravel");
  await guest.tap("#routes button:last-child");
  await guest.waitForSelector('#enterRace:has-text("Weesp")', {
    timeout: 14000,
  });
  await host.tap("#enterRace");
  await host.waitForSelector('#status:has-text("Weesp")');
  await guest.keyboard.down("ArrowUp");
  await guest.waitForFunction(
    () => parseInt(document.querySelector("#citySpeed")!.textContent!) > 5,
  );
  await guest.keyboard.up("ArrowUp");
  await guest.keyboard.down("ArrowDown");
  await guest.waitForSelector('#citySpeed:has-text("R ")');
  await guest.keyboard.up("ArrowDown");
  await guest.keyboard.press("r");
  await guest.waitForFunction(
    () => document.querySelector("#citySpeed")?.textContent === "0 km/h",
  );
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
