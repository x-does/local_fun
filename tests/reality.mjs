// Use a disposable guest server. Drive the same line with seven bots on both builds.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
const dir = process.argv[2];
assert(dir, "Pass an output directory");
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
try {
  console.log(browser.version());
  for (const track of (process.env.TRACKS || "0,1,2,3,4,5")
    .split(",")
    .map(Number)) {
    const viewport = { width: 844, height: 390 };
    const p = await browser.newPage({
      viewport,
      hasTouch: true,
      isMobile: true,
      recordVideo: track === 0 ? { dir, size: viewport } : undefined,
    });
    if (process.env.MESH_STATS) await p.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype;
      const draw = gl.drawElementsInstanced;
      const totals = new Map();
      window.meshStats = totals;
      gl.drawElementsInstanced = function(mode, count, type, offset, instances) {
        if (mode === this.TRIANGLES && instances) {
          const key = count / 3;
          const record = totals.get(key) || {draws:0, instances:0};
          record.draws++;
          record.instances += instances;
          totals.set(key, record);
        }
        return draw.call(this, mode, count, type, offset, instances);
      };
    });
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error" && /shader|WebGL/i.test(m.text()))
        errors.push(m.text());
    });
    let state;
    p.on("websocket", (s) =>
      s.on("framereceived", ({ payload }) => {
        const m = JSON.parse(String(payload));
        if (m.type === "state") state = m.state;
      }),
    );
    await p.goto(process.env.KART_URL || "http://127.0.0.1:13658/games/kart/");
    await p.click("#create");
    await p.check("#online");
    await p.locator("#track label").nth(track).click();
    await p.fill("#bots", "7");
    await p.fill("#laps", "3");
    await p.click("#setup .primary");
    await p.click("#start");
    await p.waitForSelector("#stage");
    await p.waitForSelector("#pad");
    const touch = await p.context().newCDPSession(p);
    const centers = await p.locator("#pad button").evaluateAll((buttons) =>
      Object.fromEntries(
        buttons.map((b, id) => {
          const r = b.getBoundingClientRect();
          return [
            b.dataset.key,
            { id, x: r.x + r.width / 2, y: r.y + r.height / 2 },
          ];
        }),
      ),
    );
    // CDP touchEnd clears all contacts. Deliver a single pointerup to the
    // game's handler before ending the physical emulation sequence.
    if (track === 0) {
      const steering = centers.ArrowLeft,
        drift = centers.Space;
      const send = (type, touchPoints) =>
        touch.send("Input.dispatchTouchEvent", { type, touchPoints });
      await p.evaluate(() => {
        window.contacts = [];
        for (const type of ["pointerdown", "pointerup", "pointercancel"])
          document.addEventListener(
            type,
            (e) =>
              window.contacts.push([type, e.target.dataset.key, e.pointerId]),
            true,
          );
      });
      await send("touchStart", [steering]);
      await send("touchStart", [steering, drift]);
      const buttons = await p.evaluate(() => window.contacts.slice());
      assert.deepEqual(
        buttons.map((b) => b.slice(0, 2)),
        [
          ["pointerdown", "ArrowLeft"],
          ["pointerdown", "Space"],
        ],
      );
      await p
        .locator('[data-key="Space"]')
        .first()
        .dispatchEvent("pointerup", {pointerId: buttons[1][2], pointerType: "touch"});
      await p.waitForSelector('#pad [data-key="Space"].held', {state:"detached", timeout:1500});
      assert(await p.locator('#pad [data-key="ArrowLeft"].held').count());
      assert(
        await p
          .locator('#pad [data-key="ArrowLeft"]')
          .evaluate((el, id) => el.hasPointerCapture(id), buttons[0][2]),
      );
      await send("touchEnd", []);
    }
    let held = "",
      charged = false,
      fired = false;
    async function press(keys) {
      const signature = keys.join(",");
      if (held === signature) return;
      if (held)
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
      if (keys.length)
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: keys.map((k) => centers[k]),
        });
      held = signature;
    }
    const measure = track === 0 && !process.env.SHORT;
    async function reach(s) {
      const until = Date.now() + 60000;
      while (!state || state.cars[0].s < s) {
        assert(Date.now() < until, "Timed out at " + state?.cars[0].s);
        const car = state?.cars[0];
        if (car && car.s >= 12) {
          const distance = car.s % 900;
          // Cross the lane under drift, then steer back to the center.
          // Correct against snapshots so contact with bots cannot strand
          // a run on the shoulder. Use real inputs, never mutate game state.
          const drift = distance >= 58 && distance < 95;
          const target = drift ? 6 : 0;
          const error = target - car.x - car.steering * 1.1;
          const key =
            error < -0.7 ? "ArrowLeft" : error > 0.7 ? "ArrowRight" : "";
          const keys = key ? [key] : [];
          if (drift) keys.push("Space");
          if (car.item && !fired && !drift) keys.push("KeyE");
          if (car.firing) fired = true;
          await press(keys);
          if (car.charge > 0) charged = true;
        }
        await p.waitForTimeout(40);
      }
    }
    if (measure || process.env.MESH_STATS) {
      await p.evaluate(() => {
        window.framesMs = [];
        let last;
        requestAnimationFrame(function tick(t) {
          if (last) framesMs.push(t - last);
          last = t;
          requestAnimationFrame(tick);
        });
      });
    }
    await reach(1);
    if (process.env.MESH_STATS) await p.evaluate(() => {
      window.meshStats.clear();
      window.framesMs.length = 0;
    });
    assert.equal(state.cfg.track, track);
    assert.equal(state.cars.length, 8);
    await p.screenshot({ path: dir + "/grid-" + track + ".png" });
    await reach(140);
    assert(charged, "Steering and drift did not register");
    console.log("Turn", track, "lateral position", state.cars[0].x.toFixed(2));
    await p.screenshot({ path: dir + "/turn-" + track + ".png" });
    if (process.env.MESH_STATS) console.log(await p.evaluate(() => ({
      frames: framesMs.length,
      medianFPS: 1000 / framesMs.sort((a,b)=>a-b)[Math.floor(framesMs.length*.5)],
      p95: framesMs[Math.floor(framesMs.length*.95)],
      worst: framesMs.at(-1),
      over50: framesMs.filter(t=>t>50).length,
      meshes: Object.fromEntries(window.meshStats),
      requests: performance.getEntriesByType('resource').filter(r=>r.name.endsWith('.bin'))
        .map(r=>[r.name.split('/').pop(),r.encodedBodySize,Math.round(r.duration)]),
    })));
    if (measure) {
      for (const s of [140, 900, 1800, 2670]) {
        await reach(s);
        console.log(
          s,
          await p.evaluate(() => {
            const a = framesMs.splice(0).sort((a, b) => a - b);
            return {
              fps: (1000 * a.length) / a.reduce((x, y) => x + y, 0),
              p95: a[Math.floor(0.95 * a.length)],
              peak: a.at(-1),
              over50: a.filter((t) => t > 50).length,
            };
          }),
        );
      }
    }
    await press([]);
    if (measure) assert(fired, "Item button did not register");
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForTimeout(500);
    await p.screenshot({ path: dir + "/portrait-" + track + ".png" });
    await p.close();
    console.log("Captured", track);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
