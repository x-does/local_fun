import { chromium, type Page } from "playwright-core";
import assert from "node:assert/strict";
const root = "http://127.0.0.1:13100/games/kart/",
  tanks = "http://127.0.0.1:13101/games/tanks/";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: [
    "--enable-unsafe-swiftshader",
    "--disable-background-timer-throttling",
  ],
});
const errors: string[] = [];
async function open(url = root) {
  const p = await browser.newPage({ viewport: { width: 720, height: 460 } });
  p.setDefaultTimeout(12000);
  p.on("pageerror", (err) => {
    errors.push(err.message);
    console.error(err.message);
  });
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`);
  });
  await p.goto(url+'?classic');
  return p;
}
async function create(p: Page, mode: string) {
  await p.click("#create");
  if (mode === "online") await p.check("#online");
  if (p.url() === root) await p.fill("#laps", "1");
  await p.click("#setup .primary");
  await p.waitForSelector("#role");
  return p.innerText("#invite");
}
try {
  const host = await open(),
    guest = await open();
  const code = await create(host, "local");
  await guest.click("#joinOpen");
  await guest.fill("#code", code);
  await guest.click("#join button");
  await host.click("#requests button");
  await guest.click("#ready");
  await host.click("#role");
  await host.click("#start");
  await Promise.all([
    host.waitForSelector("#stage"),
    guest.waitForSelector("#stage"),
  ]);
  await guest.keyboard.down("w");
  await guest.waitForFunction(() =>
    /\d\d km/.test(document.querySelector("#speed")!.textContent!),
  );
  await host.click("#cam");
  await host.click("#gear");
  await host.click("#settings .exit");
  await host.close();
  await guest.waitForSelector("#intro");
  await guest.close();
  console.log("LAN approval, direct data, TV, drive, host exit passed");
  const race = await open();
  await race.click("#account");
  await race.fill("#user", "u" + Date.now());
  await race.fill("#password", "temporary-test-user");
  await race.click("[value=register]");
  await race.waitForSelector('#account:text-matches("^u[0-9]")');
  await create(race, "online");
  await race.click("#start");
  await race.waitForSelector("#stage");
  await race.reload();
  await race.waitForSelector("#stage");
  await race.keyboard.down("w");
  await race.keyboard.down("e");
  await race.waitForSelector("#results", { timeout: 70000 });
  const earned = await race.innerText("#medals");
  assert.match(earned, /★ [1-3] \/ 3 · Team link/);
  await race.click("#again");
  await race.waitForSelector("#start");
  await race.click("#pit");
  await race.waitForSelector(".pit-pick");
  await race.click(".pit-close");
  await race.click("#account");
  await race.waitForSelector("#profile[open]");
  assert.match(await race.innerText("#history"), /1 finishes/);
  assert(
    (await race.innerText("#history")).includes(
      `${earned.split(" / ")[0]} race stars`,
    ),
  );
  race.on("dialog", (d) => d.accept());
  await race.click("#delete");
  await race.waitForSelector('#account:text-is("Profile")');
  await race.close();
  console.log(
    "Online login, refresh, finish, rematch, storage, deletion passed",
  );
  const arena = await open(tanks);
  await create(arena, "online");
  await arena.click("#start");
  await arena.waitForSelector("#stage");
  await arena.keyboard.down("e");
  await arena.waitForFunction(() =>
    /8\d+s/.test(document.querySelector("#lap")!.textContent!),
  );
  await arena.close();
  console.log("Tank container passed");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
