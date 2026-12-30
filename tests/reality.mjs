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
    const tilt = !!process.env.TILT;
    const lap = !!process.env.FULL_LAP;
    const landscape = process.env.SMALL ? {width:667,height:375} : { width: 844, height: 390 };
    const viewport = tilt ? {width:landscape.height,height:landscape.width} : landscape;
    const p = await browser.newPage({
      viewport,
      hasTouch: true,
      isMobile: true,
      recordVideo: track === 0 ? { dir, size: viewport } : undefined,
    });
    if (process.env.MESH_STATS || lap) await p.addInitScript(() => {
      // GPU queries are optional (privacy settings and software adapters).
      // Sample every eighth frame and read asynchronously to avoid stalls.
      window.gpuMs = [];
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(...args) {
        const ctx = get.apply(this,args);
        if (args[0]==='webgl2' && !window.gpuContext && ctx) {
          const ext = ctx.getExtension('EXT_disjoint_timer_query_webgl2');
          if (ext) window.gpuContext = {ctx,ext};
        }
        return ctx;
      };
      const raf = window.requestAnimationFrame.bind(window);
      let pending, frame=0, last=-1, drew=false;
      const gl = WebGL2RenderingContext.prototype;
      const upload = gl.bufferSubData;
      window.uploadBytes=window.peakTriangles=0;
      gl.bufferSubData = function(target,offset,data,start=0,length=0) {
        if (this.canvas.id==='view' && target===gl.ARRAY_BUFFER)
          window.uploadBytes += length ? length*data.BYTES_PER_ELEMENT : data.byteLength-start*(data.BYTES_PER_ELEMENT||1);
        return upload.apply(this,arguments);
      };
      let triangles=0,stamp=-1;
      for (const [method,index,instances] of [['drawElements',1],['drawArrays',2],['drawElementsInstanced',1,4],['drawArraysInstanced',2,3]]) {
        const draw=gl[method];
        gl[method]=function(...args) {
          if (this.canvas.id==='view' && args[0]===gl.TRIANGLES) {
            const now=document.timeline.currentTime;
            if(stamp!==now) {stamp=now;triangles=0;}
            triangles+=args[index]/3*(instances?args[instances]:1);
            window.peakTriangles=Math.max(window.peakTriangles,triangles);
          }
          return draw.apply(this,args);
        };
      }
      const elements = gl.drawElements;
      gl.drawElements = function(...args) {
        if (this===window.gpuContext?.ctx) drew=true;
        return elements.apply(this,args);
      };
      window.requestAnimationFrame = fn => raf(t=>{
        if (!window.gpuContext || last===t) return fn(t);
        const {ctx,ext} = window.gpuContext;
        if (pending && ctx.getQueryParameter(pending,ctx.QUERY_RESULT_AVAILABLE)) {
          if (!ctx.getParameter(ext.GPU_DISJOINT_EXT)) window.gpuMs.push(ctx.getQueryParameter(pending,ctx.QUERY_RESULT)/1e6);
          ctx.deleteQuery(pending);
          pending=undefined;
        }
        if (pending) return fn(t);
        if (frame%8) { last=t; frame++; return fn(t); }
        drew=false;
        pending=ctx.createQuery();
        ctx.beginQuery(ext.TIME_ELAPSED_EXT,pending);
        try { return fn(t); } finally {
          ctx.endQuery(ext.TIME_ELAPSED_EXT);
          if (drew) { last=t; frame++; }
          else { ctx.deleteQuery(pending); pending=undefined; }
        }
      });
      const draw = gl.drawElementsInstanced;
      const totals = new Map();
      window.meshStats = totals;
      function recordDraw(mode,count,instances) {
        if (mode === gl.TRIANGLES && instances) {
          const key = count / 3;
          const record = totals.get(key) || {draws:0, instances:0};
          record.draws++;
          record.instances += instances;
          totals.set(key, record);
        }
      }
      const arrays=gl.drawArraysInstanced;
      gl.drawArraysInstanced = function(mode,first,count,instances) {
        recordDraw(mode,count,instances);
        return arrays.call(this,mode,first,count,instances);
      };
      gl.drawElementsInstanced = function(mode, count, type, offset, instances) {
        recordDraw(mode,count,instances);
        return draw.call(this, mode, count, type, offset, instances);
      };
    });
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error" && /shader|WebGL/i.test(m.text()))
        errors.push(m.text());
    });
    let state, raceSocket, peakTilt=0, driftSent=false, charged=false;
    p.on('websocket', socket => socket.on('framesent', ({payload}) => {
      const command=JSON.parse(String(payload));
      if (state?.cars[0]?.s >= 58 && command.type==='input' && command.drift) driftSent=true;
    }));
    p.on("websocket", (s) =>
      s.on("framereceived", ({ payload }) => {
        const m = JSON.parse(String(payload));
        if (m.type === "state") {
          raceSocket = s;
          state = m.state;
          if (state.cars[0]?.charge>0) charged=true;
          if(tilt && state.cars[0]?.s>58) peakTilt=Math.max(peakTilt,state.cars[0].steering);
        }
      }),
    );
    // Follow live snapshots even while Playwright is blocked on a screenshot.
    if (tilt) await p.addInitScript(() => {
      window.WebSocket = class extends WebSocket {
        constructor(...args) {
          super(...args);
          this.addEventListener('message', ({data}) => {
            if (!window.phoneSensor || typeof data !== 'string') return;
            const m = JSON.parse(data);
            if (m.type !== 'state') return;
            const car = m.state.cars[0];
            if (!car || car.s < 12) return;
            const distance = car.s % 900;
            const target = distance >= 58 && distance < 95 ? 6 : 0;
            const error = target - car.x - car.steering * 1.1;
            window.phoneGamma = Math.max(-34, Math.min(34, error * 18));
          });
        }
      };
    });
    await p.goto((process.env.KART_URL || "http://127.0.0.1:13658/games/kart/")+'?classic');
    await p.click("#create");
    await p.check("#online");
    await p.locator("#track label").nth(track).click();
    await p.fill("#bots", "7");
    await p.fill("#laps", "3");
    await p.click("#setup .primary");
    if (tilt) await p.selectOption('#steeringMode','Tilt');
    await p.click('#drive');
    if (tilt) {
      await p.waitForFunction(()=>typeof window.ondeviceorientation==='function');
      // Sensor delivery must continue while Playwright captures the grid.
      await p.evaluate(() => {
        window.phoneGamma = 0;
        let last = -Infinity;
        function sample() {
          const now = performance.now();
          for (const gamma of now-last >= 450 ? [0, window.phoneGamma] : [window.phoneGamma])
            window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',{beta:35,gamma}));
          last = now;
        }
        sample();
        window.phoneSensor = setInterval(sample,40);
      });
    }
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
    if (track === 0 && !tilt) {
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
    const measure = !lap && track === 0 && !process.env.SHORT;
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
          const keys = key && !tilt ? [key] : [];
          if (drift || (tilt && car.s < 95)) keys.push("Space");
          else if (car.item && !fired) keys.push("KeyE");
          if (car.firing) fired = true;
          await press(keys);
        }
        await p.waitForTimeout(40);
      }
    }
    if (measure || process.env.MESH_STATS || lap) {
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
    // Start the real touch before capture. Steering into the turn charges it.
    if (tilt) await press(['Space']);
    await reach(1);
    if (process.env.MESH_STATS || lap) await p.evaluate(() => {
      window.uploadBytes=window.peakTriangles=0;
      window.meshStats.clear();
      window.gpuMs.length = 0;
      window.framesMs.length = 0;
    });
    assert.equal(state.cfg.track, track);
    assert.equal(state.cars.length, 8);
    await p.screenshot({ path: dir + "/grid-" + track + ".png" });
    if(tilt) {
      await reach(85);
      console.log('Peak steering',peakTilt.toFixed(3));
      assert(peakTilt>.35,'tilt did not steer');
      await p.screenshot({path:dir+'/drift-'+track+'.png'});
    }
    await reach(140);
    assert(driftSent, 'Drift touch did not produce an input command');
    assert(charged, `Drift command sent but no charge detected on circuit ${track}`);
    console.log("Turn", track, "lateral position", state.cars[0].x.toFixed(2));
    await p.screenshot({ path: dir + "/turn-" + track + ".png" });
    if (lap) {
      // Optional captures are separate from benchmark runs to avoid readback stalls.
      if (process.env.FRAMING && tilt) {
        const checkpoints = [[[399, 'exit']], [[498, 'exit']], [[555, 'exit'], [702, 'bend']],
          [[192, 'crest'], [570, 'exit']], [[396, 'exit']], [[789, 'exit']]];
        for (const [at, name] of checkpoints[track]) {
          await reach(at);
          await p.screenshot({path:`${dir}/${name}-${track}.png`});
        }
      }
      await reach(900);
      console.log('Lap distance',state.cars[0].s.toFixed(1));
    }
    if (process.env.MESH_STATS || lap) console.log(await p.evaluate(() => ({
      resolution: [document.querySelector('#view').width,document.querySelector('#view').height],
      peakTriangles, arrayUploadBytesPerFrame: Math.round(uploadBytes/framesMs.length),
      frames: framesMs.length,
      gpuSamples: gpuMs.length,
      gpuMedianMs: gpuMs.sort((a,b)=>a-b)[Math.floor(gpuMs.length*.5)],
      gpuP95Ms: gpuMs[Math.floor(gpuMs.length*.95)],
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
    if (tilt) await p.evaluate(() => {
      clearInterval(window.phoneSensor);
      window.phoneSensor = null;
    });
    if (measure) assert(fired, "Item button did not register");
    await p.setViewportSize({ width: viewport.height, height: viewport.width });
    await p.waitForTimeout(500);
    if (tilt) {
      const steer = (center, turn) => p.evaluate(([center, turn]) => {
        const emit = beta => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',{beta,gamma:0}));
        let last = -Infinity;
        function sample() {
          const now = performance.now();
          if (now-last >= 450) emit(center);
          if (turn !== undefined) emit(turn);
          last = now;
        }
        sample();
        if (turn !== undefined) window.landscapeSensor = setInterval(sample,40);
      }, [center, turn]);
      const stop = () => p.evaluate(() => clearInterval(window.landscapeSensor));
      // Sensor expiry uses wall time, but the server eases steering over ticks.
      // Check both the outgoing command and the resulting race snapshot.
      const steering = (event, accepts) => raceSocket.waitForEvent(event, {
        timeout: 10000,
        predicate: ({payload}) => {
          const m=JSON.parse(String(payload));
          return event==='framesent' ? m.type==='input' && accepts(m.turn)
            : m.type==='state' && accepts(m.state.cars[0].steering);
        },
      });
      await Promise.all([steering('framesent', x=>x>.5), steering('framereceived', x=>x>.5), steer(0,35)]);
      await stop();
      await p.waitForFunction(()=>document.getElementById('tiltBar').hidden,undefined,{timeout:2000});
      await steering('framesent', x=>x===0);
      await steering('framereceived', x=>Math.abs(x)<.15);
      await steer(-35);
      assert.equal(await p.locator('#tiltBar').evaluate(el=>el.style.getPropertyValue('--lean')), '0%');
      await Promise.all([steering('framesent', x=>x<-.5), steering('framereceived', x=>x<-.5), steer(-35,-65)]);
      await stop();
    }
    await p.screenshot({ path: `${dir}/${tilt?'landscape':'portrait'}-${track}.png` });
    await p.close();
    console.log("Captured", track);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
