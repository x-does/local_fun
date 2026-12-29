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

async function play(mode: "LAN" | "online") {
  const [host, guest] = await Promise.all([open(false), open(true)]);
  await host.fill("#name", "Racer");
  await host.click("#create");
  if (mode === "online") await host.check("#online");
  await host.fill("#bots", "0");
  await host.click("#setup .primary");
  await host.waitForSelector("#role");
  await guest.click("#joinOpen");
  await guest.fill("#code", await host.innerText("#invite"));
  await guest.click("#join button");
  if (mode === "LAN")
    await host
      .locator("#requests")
      .getByRole("button", { name: "Accept" })
      .click();
  await guest.click("#drive");
  await guest.click("#ready");
  await guest.waitForSelector('#ready:text-is("Unready")');

  await host.click("#pit");
  await host.click('[data-kind="grid"]');
  await host.click('[data-action="join"]');
  await guest.click("#pit");
  await guest.getByRole("button", { name: "Join game" }).click();
  await guest.waitForSelector(".pit-grid");
  await checkWidth(guest);

  for (const [page, square] of [
    [host, 0],
    [guest, 3],
    [host, 1],
    [guest, 4],
    [host, 2],
  ] as const) {
    await page.waitForSelector('.pit-status:text-is("Your turn")');
    await page.click(`.pit-grid [data-value="${square}"]`);
  }
  await host.waitForSelector('.pit-status:text-is("You win!")');
  await guest.waitForSelector('.pit-status:text-is("Racer wins!")');
  for (const page of [host, guest])
    assert.deepEqual(await page.locator(".pit-grid .winning").evaluateAll(
      cells => cells.map(cell => cell.getAttribute("data-value"))), ["0", "1", "2"]);
  await checkWidth(guest);
  await guest.click('[data-action="again"]');
  await host.waitForSelector('.pit-status:text-is("Your turn")');
  await guest.waitForSelector('.pit-status:text-is("Racer’s turn")');
  assert.equal(await guest.locator(".pit-grid .winning").count(), 0);
  for (const page of [host, guest])
    assert.equal(await page.locator('.pit-grid [data-mark="0"]').count(), 9);
  await host.click('[data-action="leave"]');
  await host.waitForSelector(".pit-pick");
  await host.click('[data-kind="memory"]');
  await host.click('[data-action="join"]');
  await guest.getByRole("button", { name: "Join game" }).click();
  await guest.waitForSelector(".pit-memory");
  await checkWidth(guest);
  assert.equal(await guest.locator('.pit-memory [data-face="0"]').count(), 12);
  await host.click('.pit-memory [data-value="0"]');
  await guest.waitForSelector(
    '.pit-memory [data-value="0"]:not([data-face="0"])',
  );
  if (mode === "LAN") {
    await host.reload();
    await host.click("#pit");
    await host.waitForSelector('.pit-memory [data-value="0"]:not([data-face="0"])');
  }
  await host.click('.pit-memory [data-value="1"]');
  await guest.waitForSelector('.pit-status:has-text("Your turn · 11 tries")');
  await guest.tap('.pit-memory [data-value="2"]');
  await host.waitForSelector(
    '.pit-memory [data-value="2"]:not([data-face="0"])',
  );
  await guest.tap('.pit-memory [data-value="3"]');
  await host.waitForSelector('.pit-status:has-text("Your turn · 10 tries")');
  await host.evaluate(() => {
    for (const i of [4, 5])
      document
        .querySelector<HTMLButtonElement>(`.pit-memory [data-value="${i}"]`)!
        .click();
  });
  await guest.waitForSelector('.pit-status:has-text("Your turn · 9 tries")');
  await host.click('[data-action="leave"]');
  await guest.waitForSelector(".pit-pick");
  await host.click(".pit-close");

  await guest.click('[data-kind="take"]');
  await guest.click('[data-action="cpu"]');
  await guest.waitForSelector('.pit-players div:text-is("CPU")');
  await checkWidth(guest);
  // Leave the CPU a multiple of four on each turn.
  for (const [left, amount] of [
    [13, 1],
    [11, 3],
    [7, 3],
    [3, 3],
  ]) {
    await guest.waitForSelector(
      `.pit-take strong:text-is("${left} coins left")`,
    );
    await guest.click(`.pit-moves [data-value="${amount}"]`);
    if (left === 13) await guest.waitForSelector('.pit-rule:text-is("You took 1 · CPU took 1")');
  }
  await guest.waitForSelector('.pit-status:text-is("You win!")');
  assert.equal(await guest.innerText(".pit-rule"), "You took 3");
  await guest.click('[data-action="again"]');
  await guest.waitForSelector('.pit-rule:has-text("Take the last coin to win")');
  await guest.click('[data-action="leave"]');
  await guest.waitForSelector(".pit-pick");
  await checkWidth(guest);

  await guest.click('[data-action="cpu"]');
  await guest.waitForSelector("#pit-dialog[open] .pit-take");
  await host.click("#start");
  for (const page of [host, guest]) {
    await page.waitForSelector("#stage");
    await page.waitForSelector("#pit-dialog", { state: "hidden" });
    assert.equal(await page.locator("#pit-dialog[open]").count(), 0);
  }
  await Promise.all([guest.close(), host.close()]);
  console.log(`${mode} pit games, mobile layout and race start passed`);
}

try {
  await play("LAN");
  await play("online");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
