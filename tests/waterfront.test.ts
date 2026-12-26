import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { unpackScenery } from "../waterfront.ts";

for (const [name, width, height, depth] of [
  ["palm", 8, 11.1, 8], ["scrub", 3.1, 1.4, 1.6],
  ["marina", 40, 20, 22], ["pickup", 2.2, 2, 5.35],
  ["van", 2.2, 2.2, 5.35], ["trailer", 2.2, 1.5, 5.35],
] as const) test(`${name} stays within its scenery footprint`, () => {
  const data = Uint8Array.from(readFileSync(new URL(`../assets/${name}.bin`, import.meta.url))).buffer;
  assert.throws(() => unpackScenery(data.slice(0,-2)));
  const mesh = unpackScenery(data);
  mesh.computeBoundingBox();
  const {min,max} = mesh.boundingBox!;
  assert.ok(max.x-min.x<=width && max.y-min.y<=height && max.z-min.z<=depth);
  assert.ok(name === "marina" ? min.y < 0 : Math.abs(min.y)<.01);
  const {normal,position,color}=mesh.attributes;
  assert.ok(color.array.every(v=>v>=0 && v<=1));
  assert.ok(mesh.index!.array.every(v=>v<position.count));
  for(let i=0;i<normal.count;i++)
    assert.ok(Math.abs(Math.hypot(normal.getX(i),normal.getY(i),normal.getZ(i))-1)<.01);
});
