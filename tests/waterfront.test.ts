import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { detailed, unpackScenery, Waterfront } from "../waterfront.ts";
import * as T from "three";

for (const [name, width, height, depth] of [
  ["palm", 8, 11.1, 8],
  ["scrub", 3.1, 1.4, 1.6],
  ["marina", 40, 20, 22],
  ["pickup", 2.2, 2, 5.35],
  ["van", 2.2, 2.2, 5.35],
  ["trailer", 2.2, 1.5, 5.35],
] as const)
  for (const suffix of ["", "-far"])
    test(`${name}${suffix} stays within its scenery footprint`, () => {
      const data = Uint8Array.from(
        readFileSync(
          new URL(`../assets/${name}${suffix}.bin`, import.meta.url),
        ),
      ).buffer;
      assert.throws(() => unpackScenery(data.slice(0, -2)));
      const mesh = unpackScenery(data);
      mesh.computeBoundingBox();
      const { min, max } = mesh.boundingBox!;
      assert.ok(
        max.x - min.x <= width &&
          max.y - min.y <= height &&
          max.z - min.z <= depth,
      );
      assert.ok(name === "marina" ? min.y < 0 : Math.abs(min.y) < 0.01);
      const { normal, position, color } = mesh.attributes;
      assert.ok(color.normalized && color.array instanceof Uint16Array);
      for (let i = 0; i < color.count; i++) {
        const linear = new T.Color().fromBufferAttribute(color, i);
        assert.ok(linear.toArray().every((v) => v >= 0 && v <= 1));
      }
      assert.ok(mesh.index!.array.every((v) => v < position.count));
      if (suffix) {
        const limit =
          name === "marina"
            ? 1500
            : name === "scrub"
              ? 80
              : name === "palm"
                ? 200
                : 500;
        assert.ok(mesh.index!.count <= limit * 3);
        const tri = new T.Triangle();
        for (let i = 0; i < mesh.index!.count; i += 3) {
          const [a, b, c] = mesh.index!.array.subarray(i, i + 3);
          tri.setFromAttributeAndIndices(position, a, b, c);
          assert.ok(tri.getArea() > 1e-8);
        }
      }
      for (let i = 0; i < normal.count; i++)
        assert.ok(
          Math.abs(
            Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1,
          ) < 0.01,
        );
    });

test("hysteresis retains the previous detail in the transition band", () => {
  assert.equal(detailed(100, 100, true), true);
  assert.equal(detailed(100, 100, false), false);
  assert.equal(detailed(85, 100, true), false);
  assert.equal(detailed(109, 100, false), true);
});

test("waterfront loads far first, falls back and cancels pending requests", async (t) => {
  const calls: string[] = [];
  const signals: AbortSignal[] = [];
  t.mock.method(console, "warn", () => {});
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    const file = url.pathname.split("/").pop()!;
    calls.push(file);
    signals.push(init.signal!);
    return file === "palm-far.bin"
      ? new Response(null, { status: 404 })
      : new Response(readFileSync(url));
  });
  const port = new Waterfront(1);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, ["palm-far.bin", "scrub-far.bin", "palm.bin"]);
  assert.equal(port.children.length, 2);
  const cam = new T.PerspectiveCamera(90, 2, 0.1, 550);
  cam.position.set(0, 100, 0);
  cam.lookAt(0, 0, 0);
  port.prepare(cam, false, true, 4000, "first");
  assert.ok(calls.includes("scrub.bin"));
  port.prepare(cam, false, false, 400, 'second');
  let active = 0;
  for (const mesh of port.children as T.InstancedMesh[]) {
    if (!mesh.count) continue;
    active += mesh.count;
    for (const attribute of [mesh.instanceMatrix, mesh.instanceColor!]) {
      assert.equal(attribute.usage, T.DynamicDrawUsage);
      assert.deepEqual(attribute.updateRanges, [{start:0, count:mesh.count*attribute.itemSize}]);
    }
  }
  assert(active > 0);
  port.cancel();
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(signals.every((s) => s.aborted));
  assert.equal(port.children.length, 2);
});
