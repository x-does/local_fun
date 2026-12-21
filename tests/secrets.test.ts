import assert from "node:assert/strict";
import { test } from "node:test";
import { boreTicks, flightTicks, idle, length, pose, secretEntries, settings, start, tick, tracks } from "../game.ts";
import { routePose, secretRoutes } from "../secret-routes.ts";

for (const [track, name] of tracks.entries()) {
  test(`${name}: optional shoulder launches, release and automatic fire`, () => {
    const mesh=secretRoutes(track);
    mesh.geometry.computeBoundingSphere();
    assert(Number.isFinite(mesh.geometry.boundingSphere!.radius));
    mesh.geometry.dispose();
    mesh.material.dispose();
    const [gate,pad]=secretEntries(track);
    for (const [entry, hold] of [[gate,0],[gate,12],[gate,53],[gate,90],[pad,1]] as const) {
      const g=start(settings({track,laps:3},"kart"),[{id:"A",name:"A",play:true,ready:true}]);
      const car=g.cars[0];
      g.t=100;
      Object.assign(car,{s:length+entry.s-.1,x:entry.x,v:32,item:"Shield"});
      const step=(drift:boolean)=>tick(g,new Map([[car.id,{...idle,gas:1,turn:1,drift}]]));
      step(hold>0);
      if (!hold) {
        assert(!car.flight && !car.found);
        continue;
      }
      if (entry===gate) {
        assert.equal(car.flight?.kind,"bore");
        for(let i=1;i<=Math.max(boreTicks, Math.min(hold,72));i++) step(i<hold);
        assert.equal(car.flight?.kind,"shot");
        assert.equal(car.flight.exit,7);
        assert.equal(car.flight.distance,hold===90?114:hold===53?107:70);
      } else assert.equal(car.flight?.kind,"jump");
      assert.equal(car.found,entry===gate?1:2);
      const f=car.flight!;
      const landing=routePose(f,f.t+flightTicks,track);
      const road=pose(f.s+f.distance,f.exit,track);
      assert(Math.hypot(landing.x-road.x,landing.y-road.y,landing.z-road.z)<.001);
      for(let i=0;i<flightTicks;i++) step(false);
      assert(!car.flight && car.boost && car.s<2*length);
      assert.equal(car.item,"Shield");
      assert.equal(car.s,f.s+f.distance);
      assert.equal(car.x,f.exit);
    }
  });
}
