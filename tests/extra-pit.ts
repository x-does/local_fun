import assert from "node:assert/strict";
import { chromium, type Page } from "playwright-core";

const root = process.env.KART_URL || "http://127.0.0.1:13100/games/kart/";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: [
    "--enable-unsafe-swiftshader",
    "--disable-background-timer-throttling",
  ],
});
const errors: string[] = [];

async function open(mobile: boolean) {
  const page = await browser.newPage({
    viewport: mobile
      ? { width: 320, height: 640 }
      : { width: 960, height: 720 },
    isMobile: mobile,
    hasTouch: mobile,
  });
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(root+'?classic');
  return page;
}

async function checkWidth(page: Page) {
  const widths = await page.locator("#pit-dialog[open]").evaluate((dialog) => ({
    page: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
    content: dialog.scrollWidth,
    dialog: dialog.clientWidth,
  }));
  assert.ok(widths.page <= widths.viewport, JSON.stringify(widths));
  assert.ok(widths.content <= widths.dialog, JSON.stringify(widths));
}

const move = (kind: string, value: number) =>
  `.pit-${kind} [data-value="${value}"][aria-disabled="false"]`;

try {
  const [host, guest] = await Promise.all([open(false), open(true)]);
  await host.fill("#name", "Racer");
  await host.click("#create");
  if (!process.env.PIT_LAN) await host.check("#online");
  await host.fill("#bots", "0");
  await host.click("#setup .primary");
  await host.waitForSelector("#role");
  await guest.click("#joinOpen");
  await guest.fill("#code", await host.innerText("#invite"));
  await guest.click("#join button");
  if (process.env.PIT_LAN) await host.click("#requests button");
  await guest.click("#drive");
  await guest.click("#ready");
  await guest.waitForSelector('#ready:text-is("Unready")');
  await host.click("#pit");
  await guest.click("#pit");

  async function join(kind: "drop" | "neon", count: number) {
    await host.click(`[data-kind="${kind}"]`);
    await host.click('[data-action="join"]');
    await guest.getByRole("button", { name: "Join game" }).click();
    await guest.waitForSelector(`.pit-${kind}`);
    assert.equal(
      await guest.locator(`.pit-${kind} [data-value]`).count(),
      count,
    );
    await checkWidth(guest);
  }

  async function leave() {
    await host.click('[data-action="leave"]');
    await guest.waitForSelector(".pit-pick");
  }

  await join("drop", 6);
  for (let i = 0; i < 7; i++) {
    if (i % 2) await guest.tap(move("drop", 1));
    else await host.click(move("drop", 0));
  }
  await host.waitForSelector('.pit-status:text-is("You win!")');
  await guest.waitForSelector('.pit-status:text-is("Racer wins!")');
  await checkWidth(guest);
  await guest.tap('[data-action="again"]');
  await guest.waitForSelector(move("drop", 0));
  await guest.waitForSelector('.pit-status:text-is("Your turn")');
  await leave();

  await join("neon", 9);
  await host.click(move("neon", 4));
  await guest.waitForSelector(move("neon", 0));
  await host.waitForSelector(
    '.pit-neon [data-value="4"][aria-disabled="true"]',
  );
  await leave();

  await guest.tap('[data-kind="dice"]');
  await guest.tap('[data-action="cpu"]');
  await guest.waitForSelector('.pit-players div:text-is("CPU")');
  await guest.waitForSelector(move("dice", 0));
  await checkWidth(guest);
  // Observe the roll from the other client, including a possible bust.
  await host.waitForSelector(".pit-dice");
  const before = await host.innerText("#pit-dialog");
  await guest.tap(move("dice", 0));
  await host.waitForFunction(
    (text) =>
      document.querySelector<HTMLElement>("#pit-dialog")!.innerText !== text,
    before,
  );
  await checkWidth(guest);
  assert.deepEqual(errors, []);
  console.log(
    process.env.PIT_LAN ? "LAN" : "Online",
    "drop, rematch, neon, CPU dice and mobile layout passed",
  );
} finally {
  await browser.close();
}
