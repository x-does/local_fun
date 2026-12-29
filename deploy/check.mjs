import assert from 'node:assert/strict';
import WebSocket from 'ws';

const [base, revision, mode] = process.argv.slice(2);
const origin = 'https://dev.xdoes.space';
const tracks = ['Moonlit Quay', 'Ember Sound', 'Glass Islands', 'Relay Heights', 'Tidal Vault', 'Aurora Knot'];
async function get(path) {
  const res = await fetch(base + path, {signal: AbortSignal.timeout(8000), redirect: 'error'});
  assert.equal(res.status, 200, path);
  return res;
}
const json = async path => (await get(path)).json();
const version = await json('version');
assert.equal(version.revision,revision);
assert.equal(version.game,'kart');
assert.deepEqual(version.tracks,tracks);
assert.equal(version.environment ?? 'prod',base.match(/kart-(st|dev[123])\//)?.[1] ?? 'prod');
assert.equal((await json('health')).ok, true);
assert.equal((await json('api/profile')).enabled, mode === 'backend');
assert.ok(Array.isArray(await json('api/records')));
assert.ok(Array.isArray(await json('api/rooms')));
const html = await (await get('')).text();
for (const id of ['autoJoin','publicOpen','garageHome','splitSetup','cupSetup','pit'])
  assert.ok(html.includes(`id="${id}"`), id);
const bundle = html.match(/src="\.\/(assets\/index-[\w-]+\.js)"/)[1];
const js = await (await get(bundle)).text();
const classic = js.match(/\.\/(client-[\w-]+\.js)/)?.[1];
const circuits = classic ? await (await get('assets/' + classic)).text() : js;
for (const track of tracks) assert.ok(js.includes(track) || circuits.includes(track), track);
if (classic) {
  const city = await json('amsterdam/city.json');
  assert.equal(city.events.length, 6);
  const [x,z] = city.events[0].path[0];
  await get(`amsterdam/${Math.floor(x/512)}_${Math.floor(z/512)}.gz`);
}

// Exercise automatic matchmaking only before this instance is publicly reachable.
const sockets = [];
function join(data) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(base.replace(/^http/, 'ws') + 'ws', {origin});
    sockets.push(ws);
    ws.on('error', reject);
    ws.once('open', () => ws.send(JSON.stringify({name:'Release check', ...data})));
    ws.once('message', raw => resolve(JSON.parse(raw)));
  });
}
const timeout = setTimeout(() => { throw Error('Room check timed out'); }, 15000);
try {
  const isolated = base.startsWith('http://127.0.0.1:');
  const host = await join(isolated ? {type:'match', track:5} : {type:'create', cfg:{track:5}});
  assert.equal(host.type, 'welcome');
  assert.equal(host.cfg.track, 5);
  assert.equal(host.publicGrid, isolated);
  if (isolated) {
    assert.ok((await json('api/rooms')).some(r => r.code === host.code && r.track === 5));
    assert.equal((await join({type:'match'})).code, host.code);
  }
  console.log(base, revision, bundle, mode, 'passed');
} finally {
  clearTimeout(timeout);
  for (const ws of sockets.reverse()) {
    if (ws.readyState === WebSocket.OPEN) ws.send('{"type":"leave"}');
    ws.close();
  }
}
