import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
const failures: string[] = [];
try {
  const page = await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
  page.on("pageerror",e=>failures.push(e.message));
  await page.goto((process.env.KART_URL || "http://127.0.0.1:13200/games/kart/")+'?classic');
  await page.evaluate(()=>document.fonts.ready);
  async function check(id:string,actions:string,extraSizes:number[][] = []) {
    const sizes = [[390,844],[844,390],[320,568],[568,320],[360,640],[640,360],[412,740],[740,412],[375,667],[667,375],[812,320],[768,1024],[1024,768]];
    const report=[];
    for (const [width,height] of [...sizes,...extraSizes]) {
      await page.setViewportSize({width,height});
      const result = await page.evaluate(async ({id,actions})=>{
        await new Promise(requestAnimationFrame);
        const el=document.querySelector<HTMLElement>(id)!;
        const doc=document.documentElement;
        const dy=Math.max(0,doc.scrollHeight-innerHeight,el.scrollHeight-el.clientHeight);
        const dx=Math.max(0,doc.scrollWidth-innerWidth,el.scrollWidth-el.clientWidth);
        const misses=[...document.querySelectorAll<HTMLElement>(actions)].filter(b=>{
          const r=b.getBoundingClientRect();
          if(!r.width) return false;
          const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
          return r.top < -1 || r.bottom>innerHeight+1 || !b.contains(hit);
        }).map(b=>b.id||b.textContent?.trim().slice(0,12));
        return {dy,dx,misses};
      },{id,actions});
      if(result.dy>1||result.dx>1||result.misses.length) {
        report.push(`${width}: ${JSON.stringify(result)}`);
      }
    }
    console.log(id, report.length?report:"fits");
    failures.push(...report.map(r=>id+" "+r));
  }
  await check("#home","#create,#publicOpen,#quick,#joinOpen,#garageHome,#gear");
  await page.evaluate(()=>{
    for (const id of ["restart","rejoin"]) document.getElementById(id)!.hidden=false;
    document.getElementById("rejoin")!.textContent="Rejoin online · ABC123";
  });
  await check("#home","#restart,#rejoin");
  await page.tap("#joinOpen");
  await check("#joinPanel","#join button,#code");
  await page.tap("#join .back");
  await page.tap("#garageHome");
  await check("#garage","#garageCancel,#saveLook,#rotateKart,#driverTab,#garageOptions button");
  await page.tap("#garageCancel");
  await page.tap("#gear");
  await check("#settings","#control,#scale,#settings .back");
  await page.tap("#settings .back");
  await page.tap("#create");
  await check("#config","#setup .primary,#setup .back,#setup > fieldset label,#track label,#bots,#races");
  await page.selectOption("#races","3");
  await page.locator("#track label").nth(3).tap();
  await check("#config","#setup .primary,#decisions,#track label,#bots");
  await page.tap("#setup .primary");
  await page.waitForSelector("#steering");
  await check("#steering","#steeringMode,#drive");
  await page.click("#drive");
  await page.waitForSelector("#start");
  await page.evaluate(()=>{
    const roster=document.querySelector("#roster")!;
    for(let i=1;i<8;i++) roster.append(roster.firstElementChild!.cloneNode(true));
    document.getElementById("waiting")!.textContent="Waiting for Robin, Casey, Violet, Julian, Jenny, Frankie and Michelle to ready up.";
  });
  await check("#home","#start,#pit,#role,#garageLobby,#copy,#splitSetup,#lobby .exit",[[1081,741],[1366,768],[1440,900],[1920,1080]]);
  await page.tap("#splitSetup");
  await check("#splitDialog","#secondName,#splitPads,#splitSave,#splitDialog .back");
  await page.tap("#splitDialog .back");
  await page.tap("#qr");
  await check("#inviteZoom","#inviteZoom button");
  await page.tap("#inviteZoom button");
  await page.tap("#pit");
  await check("#pit-dialog",".pit-close,.pit-pick button,.pit-actions button");
  await page.tap('[data-action="cpu"]');
  await page.waitForSelector(".pit-grid");
  await check("#pit-dialog",".pit-close,.pit-grid button,.pit-actions button");
  await page.tap(".pit-close");
  await page.tap("#start");
  await page.waitForSelector("#pad");
  await page.tap("#gear");
  await check("#settings","#restartRace,#backLobby,#settings .exit,#settings .back,#control");
  await page.selectOption("#control","Tilt");
  await check("#settings","#calibrate,#sens,#settings .exit,#settings .back");
  await page.selectOption("#control","Manual");
  await page.tap("#settings .back");
  await check("#stage","#pad button,#gear,#map");
  // Measure simultaneous prompts in one frame, before the next game tick.
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({width, height: width === 320 ? 568 : 844});
    const overlaps = await page.evaluate(() => {
      const el = document.getElementById.bind(document) as (id: string) => HTMLElement;
      const hits: string[] = [];
      const pad = el("pad");
      pad.hidden = true;
      const speed = el("speed").getBoundingClientRect();
      if (speed.right > el("telemetry").getBoundingClientRect().left) hits.push("speed/telemetry");
      pad.hidden = false;
      const route = el("route"), feedback = el("feedback");
      const title = route.querySelector("b")!, detail = route.querySelector("small")!;
      const saved = [title.textContent, detail.textContent, feedback.textContent];
      const hidden = [route.hidden, feedback.hidden];
      route.hidden = feedback.hidden = false;
      title.textContent = "Magma Chamber";
      detail.textContent = "Right · Hold drift · 59 m";
      feedback.textContent = "Release for gold!";
      for (const [a,b] of [["route","feedback"],["route","lineGame"],["feedback","lineGame"]]) {
        const x = el(a).getBoundingClientRect(), y = el(b).getBoundingClientRect();
        if (!x.width || !y.width || (x.right > y.left && y.right > x.left && x.bottom > y.top && y.bottom > x.top))
          hits.push(`${a}/${b}`);
      }
      [title.textContent, detail.textContent, feedback.textContent] = saved;
      [route.hidden, feedback.hidden] = hidden;
      return hits;
    });
    failures.push(...overlaps.map(hit => `HUD ${width}: ${hit}`));
  }
  await page.evaluate(()=>{
    const el=document.getElementById.bind(document) as (id:string)=>HTMLElement;
    for(const id of ["cupBreak","results"]) {
      const dialog=el(id) as HTMLDialogElement;
      dialog.querySelectorAll<HTMLElement>("[hidden]").forEach(e=>e.hidden=false);
    }
    el("cupPhase").textContent="Party Cup / Race 1 of 3 · Moonlit Quay";
    el("cupTitle").textContent="Race 1 complete";
    el("cupClock").textContent="Choose directly or open a driver vote.";
    el("cupRules").textContent="Complete a line for turbo. Carry unfinished grids to the next race.";
    el("mapChoice").hidden=el("targetChoice").hidden=el("cast").hidden=el("prediction").hidden=true;
    el("catchupHelp").textContent="Boost for Luna & Rook · back of the field";
    el("nextRace").textContent="Start next race →";
    document.querySelectorAll(".cupRoutes button").forEach((b,i)=>b.prepend(document.querySelectorAll("#track svg")[i].cloneNode(true)));
    for(let i=0;i<8;i++) {
      const row=document.querySelector("#roster .row")!.cloneNode(true);
      el("scores").append(row);
      el("cupTable").append(row.cloneNode(true));
      if(i<3) el("podium").append(row.cloneNode(true));
    }
    el("reminder").textContent="Return to the lobby to race again.";
    el("medals").textContent="★ 3 / 3 · Team link · Sprint · Gold drift";
    (el("cupBreak") as HTMLDialogElement).showModal();
  });
  await check("#cupBreak","#cupEffect,#poll,#nextRace,#endCup,#cupBreak .exit,.cupRoutes button");
  await page.evaluate(()=>{
    for (const id of ["cast","prediction","targetChoice"]) document.getElementById(id)!.hidden=false;
    for (const id of ["catchupHelp","poll","endCup","nextRace"]) document.getElementById(id)!.hidden=true;
    document.getElementById("cast")!.textContent="Cast vote";
    document.getElementById("prediction")!.textContent="Leading · Tidal Vault · Catch-up boost Robin & Casey";
  });
  await check("#cupBreak","#cupEffect,#cast,#cupTarget,#cupBreak .exit,.cupRoutes button");
  await page.evaluate(()=>{
    document.querySelector<HTMLDialogElement>("#cupBreak")!.close();
    document.querySelector<HTMLDialogElement>("#results")!.showModal();
  });
  await check("#results","#replay,#again,#results .exit",[[1280,800],[1366,768]]);
  assert.deepEqual(failures,[]);
} finally { await browser.close(); }
