import assert from "node:assert/strict";
import { test } from "node:test";
import { idle, length, pose, settings, start, tick, tracks } from "../game.ts";
import { districts, sectorPaint } from "../districts.ts";
import { sectors, sectorRun } from "../sectors.ts";

function race(track: number) {
  return start(settings({track, laps: 2}, "kart"), [
    {id:"a", name:"Driver", play:true, ready:true},
  ]);
}

for (const [track, name] of tracks.entries()) {
  test(`${name}: shoulders run forward and the sector and grandstands render`, () => {
    for (const x of [-15,15]) for (let s=0; s<length; s++) {
      const a = pose(s, x, track), b = pose(s+1, x, track);
      assert((b.x-a.x)*Math.sin(a.a) + (b.z-a.z)*Math.cos(a.a) > 0, `fold at ${s}m`);
    }
    const scenery = districts(track);
    assert.equal(scenery.children.length, 6);
    for (const mesh of [sectorPaint(track), ...scenery.children.map(g => g.children[0])]) {
      assert("geometry" in mesh);
      const geometry = mesh.geometry as import("three").BufferGeometry;
      geometry.computeBoundingSphere();
      assert(Number.isFinite(geometry.boundingSphere!.radius));
    }
  });

  test(`${name}: two real laps can earn one sector turbo each`, () => {
    const g = race(track), car = g.cars[0];
    const earned = new Set<number>();
    while (!g.done) {
      const at = car.s % length;
      const x = [at<460 ? -5 : 5, 6, at>332 ? -6 : 4, 0, 0, car.s<length ? -5 : 5][track];
      const turn = Math.max(-1, Math.min(1, (x-car.x)*1.5));
      const drift = track===2 && at>=332 && at<352 || track===3 && at>=372 && at<395;
      tick(g,new Map([[car.id, {...idle, gas:1, turn, drift}]]));
      for (const cue of g.cues) if (cue.kind === "sector" && cue.t === g.t) {
        assert(car.boost >= 72);
        earned.add(cue.id);
      }
    }
    assert(car.finish);
    assert.equal(earned.size, 2);
  });

  test(`${name}: missed gates cannot be retried by backing up`, () => {
    const car = race(track).cars[0];
    car.v = 42;
    car.x = 12;
    const {start,end} = sectors[track];
    assert(!sectorRun(car, track, 0, start-.2, start+.2, false));
    car.x = [-5,6,0,0,0,-5][track];
    car.relayLap = 0;
    assert(!sectorRun(car, track, 0, start-.2, start+.2, true));
    if (start !== end) {
      car.x = track === 0 ? 5 : 0;
      assert(!sectorRun(car, track, 0, end-.2, end+.2, true));
    }
  });
}

test("Lock Channel requires the whole line, not just its two endpoints", () => {
  const car = race(4).cars[0];
  car.v = 42;
  car.x = 0;
  sectorRun(car, 4, 0, 479.8, 480.2, false);
  car.x = 4;
  sectorRun(car, 4, 0, 500, 500.5, false);
  car.x = 0;
  assert(!sectorRun(car, 4, 0, 519.8, 520.2, false));
});
