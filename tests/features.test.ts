import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tracks, secretEntries} from '../game.ts';

test('release inventory: keep six named circuits, secret routes and lobby controls',()=>{
  assert.deepEqual(tracks,['Moonlit Quay','Ember Sound','Glass Islands','Relay Heights','Tidal Vault','Aurora Knot']);
  for (const i of tracks.keys()) assert.equal(secretEntries(i).length,2);
  const html=readFileSync('index.html','utf8');
  for(const id of ['garageHome','publicOpen','autoJoin','splitSetup','cupSetup','pit','calibrate','rejoin','restartRace','report'])
    assert.ok(html.includes(`id="${id}"`),id);
});
test('refuse wrong database before attempting to open a connection',()=>{
  for(const [KART_ENV,DB_NAME] of [['dev1','local_fun'],['st','local_fun_d1'],['invalid','local_fun']]) {
    const r=spawnSync(process.execPath,['--import','tsx','db.ts'],{env:{PATH:process.env.PATH,KART_ENV,DB_NAME},encoding:'utf8'});
    assert.notEqual(r.status,0);
    assert.match(r.stderr,/mismatched environment/);
  }
});
