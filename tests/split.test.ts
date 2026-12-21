import { test } from "node:test";
import assert from "node:assert/strict";
import { secondSeat, settings } from "../game.ts";
import { Room } from "../room.ts";

test("second seat belongs to host, displaces a bot, and shares one Cup ballot", () => {
  const room = new Room("host", settings({ races: 3, bots: 7, vote: true }, "kart"), () => {});
  room.add("host", "Host");
  room.add("guest", "Guest");
  const add = {type:"split",enabled:true,name:"Co-driver"};
  room.receive("guest", add);
  assert.equal(room.drivers(),2);
  room.receive("host", add);
  room.receive("guest", {type:"ready"});
  room.receive("host", {type:"start"});
  const seat = secondSeat("host");
  const g=room.game!;
  assert.equal(g.cars.length,8);
  assert.equal(g.cars.filter(c=>c.bot).length,5);
  room.receive("guest", {type:"input",second:{gas:1}});
  assert(!room.inputs.has(seat));
  room.receive("host", {type:"input",gas:0,second:{gas:1}});
  g.t=0;
  room.step();
  assert.equal(g.cars[0].v,0);
  assert(g.cars.find(c=>c.id===seat)!.v>0);
  g.cars.forEach((c,i)=>c.finish=10+i);
  room.step();
  assert.deepEqual(room.cup!.pause!.eligible,["host","guest"]);
  assert(room.cup!.pause!.targets.includes(seat));
  room.reset();
  assert(room.people.get(seat)?.ready);
  room.remove("host");
  assert(!room.people.has(seat));
  assert.equal(room.owner,"guest");
});

test("short item taps reach both seats once, without replaying held input", () => {
  const room = new Room("host", settings({chaos: true}, "kart"), () => {});
  room.add("host", "Host");
  room.receive("host", {type: "split", enabled: true, name: "Local"});
  room.receive("host", {type: "start"});
  const g = room.game!;
  g.t = 10;
  const [a, b] = g.cars;
  const input = (fire: boolean) => room.receive("host", {type: "input", fire, second: {fire}});
  a.item = b.item = "Shield";
  input(true);
  input(false);
  room.step();
  assert(a.shield && b.shield);
  room.step();
  input(true);
  room.step();
  a.item = b.item = "Boost";
  // A repeated held packet followed by release should not count as a new tap.
  input(true);
  input(false);
  room.step();
  assert.equal(a.item, "Boost");
  assert.equal(b.item, "Boost");
  input(true);
  room.step();
  assert(a.boost && b.boost);
  a.item = b.item = "Shield";
  input(false);
  input(true);
  input(false);
  room.step();
  assert.equal(a.item, "");
  assert.equal(b.item, "");
});

test("a full grid cannot add another local player",()=>{
  const room=new Room("0",settings({},"kart"),()=>{});
  for(let i=0;i<8;i++) room.add(String(i),"Driver");
  room.receive("0",{type:"split",enabled:true});
  assert.equal(room.drivers(),8);
});
