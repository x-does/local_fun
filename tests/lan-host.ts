import { chromium } from "playwright-core";
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: [
    "--enable-unsafe-swiftshader",
    "--disable-background-timer-throttling",
  ],
});
const p = await browser.newPage({ viewport: { width: 640, height: 400 } });
p.on("pageerror", (e) => console.error(e.message));
await p.goto(process.env.LAN_URL!+'?classic');
await p.fill("#name", "HP");
await p.click("#create");
await p.fill("#laps", "1");
await p.fill("#bots", "0");
await p.click("#setup .primary");
await p.click("#role");
console.log(await p.innerText("#invite"));
await p.evaluate(() => {
  setInterval(() => {
    document.querySelector<HTMLButtonElement>("#requests button")?.click();
    const btn = document.querySelector<HTMLButtonElement>("#start");
    if (
      btn &&
      !btn.disabled &&
      document.querySelector("#stage")?.hasAttribute("hidden")
    )
      btn.click();
    if (document.querySelector("#results[open]"))
      document.querySelector<HTMLButtonElement>("#again")?.click();
  }, 600);
});
setTimeout(() => browser.close(), 900000);
