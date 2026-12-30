import { chromium } from 'playwright-core';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const origin='https://dev.xdoes.space';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium', args:['--enable-unsafe-swiftshader']});
try {
  const password=fs.readFileSync(process.env.HOME+'/.config/kart/tester.txt','utf8').trim().split(' ').at(-1);
  const p=await browser.newPage({httpCredentials:{origin,username:'tester',password},viewport:{width:390,height:844}});
  p.setDefaultTimeout(15000);
  await p.goto(origin+'/games/kart-dev/');
  await p.waitForSelector('article:nth-child(5)');
  const slots=await p.evaluate(async()=> (await (await fetch('status.json')).json()).slots);
  for(const [env,v] of Object.entries(slots)) {
    if(env==='prod') continue;
    await p.goto(origin+v.path+'?classic');
    await p.click('#gear');
    await p.waitForSelector('#build:not(:empty)');
    assert.equal(await p.textContent('#build'),env+' · '+v.revision.slice(0,8));
    await p.keyboard.press('Escape');
    await p.click('#create');
    assert.equal(await p.locator('#track label').count(),6);
    await p.check('#online');
    await p.click('#setup .primary');
    await p.waitForSelector('#start');
    console.log(env,'phone layout, settings, six selectors, WebSocket lobby passed');
  }
} finally { await browser.close(); }
