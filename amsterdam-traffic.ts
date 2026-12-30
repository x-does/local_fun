import * as T from "three";
import { street, pose, type Item, type Hit } from "./amsterdam-street.ts";
import type { Tile } from "./amsterdam-scene.ts";

export function traffic(scene: T.Scene) {
  // Batch by primitive, including the animated pedals, wheels and debris.
  const material = new T.MeshLambertMaterial();
  function batch(g: T.BufferGeometry, n: number) {
    const m = new T.InstancedMesh(g, material, n);
    m.count = 0;
    m.frustumCulled = false;
    scene.add(m);
    return m;
  }
  const box = batch(new T.BoxGeometry(), 1024),
    wheel = batch(new T.TorusGeometry(0.32, 0.034, 6, 24), 128),
    sphere = batch(new T.SphereGeometry(0.5, 12, 8), 360),
    tube = batch(new T.CylinderGeometry(0.5, 0.5, 1, 10), 1400),
    cone = batch(new T.CylinderGeometry(0.045, 0.22, 0.71, 14), 64);
  const batches = [box, wheel, sphere, tube, cone];
  const root = new T.Object3D(),
    part = new T.Object3D(),
    matrix = new T.Matrix4(),
    color = new T.Color();
  function draw(
    m: T.InstancedMesh,
    tint: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    rx = 0,
    ry = 0,
  ) {
    part.position.set(x, y, z);
    part.scale.set(w, h, l);
    part.rotation.set(rx, ry, 0);
    part.updateMatrix();
    m.setMatrixAt(m.count, matrix.multiplyMatrices(root.matrix, part.matrix));
    m.setColorAt(m.count++, color.setHex(tint));
  }
  function bar(
    tint: number,
    x: number,
    y: number,
    z: number,
    Y: number,
    Z: number,
    w: number,
  ) {
    draw(
      tube,
      tint,
      x,
      (y + Y) / 2,
      (z + Z) / 2,
      w,
      Math.hypot(Y - y, Z - z),
      w,
      Math.atan2(Z - z, Y - y),
    );
  }
  const dark = 0x202432,
    metal = 0xa7b2b9;
  function bike(item: Item, time: number, small: boolean) {
    const coat = [0xfabe27, 0x259c97, 0xd95643, 0x5474ad][
      Math.floor(item.phase * 4)
    ];
    for (const z of [-0.54, 0.54]) {
      draw(wheel, dark, 0, 0.36, z, 1, 1, 1, 0, Math.PI / 2);
      if (!small)
        for (let j = 0; j < 3; j++)
          draw(
            tube,
            metal,
            0,
            0.36,
            z,
            0.012,
            0.6,
            0.012,
            time * 8 + (j * Math.PI) / 3,
          );
    }
    bar(dark, 0, 0.36, -0.54, 0.36, 0, 0.055);
    bar(dark, 0, 0.36, -0.54, 0.9, -0.15, 0.048);
    bar(dark, 0, 0.36, 0, 0.94, -0.15, 0.06);
    bar(coat, 0, 0.36, 0, 0.85, 0.39, 0.066);
    bar(dark, 0, 0.36, 0.54, 1.14, 0.32, 0.052);
    bar(coat, 0, 0.83, -0.12, 0.85, 0.39, 0.05);
    draw(box, metal, 0, 1.14, 0.32, 0.54, 0.04, 0.05);
    draw(sphere, dark, 0, 0.96, -0.16, 0.27, 0.12, 0.33);
    draw(sphere, coat, 0, 1.23, -0.035, 0.42, 0.67, 0.34, 0.34);
    draw(sphere, 0xbc845c, 0, 1.64, 0.1, 0.24, 0.31, 0.26);
    draw(sphere, dark, 0, 1.74, 0.09, 0.29, 0.19, 0.33);
    for (const side of [-1, 1]) {
      const y = 0.38 + 0.16 * side * Math.cos(time * 6),
        z = 0.16 * side * Math.sin(time * 6);
      bar(dark, side * 0.112, 0.99, -0.14, 0.69 + z, 0.22, 0.146);
      bar(0x364565, side * 0.112, 0.69 + z, 0.22, y, z, 0.107);
      if (!small) draw(sphere, 0xf1eddc, side * 0.112, y, z, 0.12, 0.09, 0.24);
      bar(coat, side * 0.18, 1.41, 0.03, 1.14, 0.32, 0.11);
    }
  }
  const frustum = new T.Frustum(),
    projection = new T.Matrix4(),
    bounds = new T.Sphere();
  let candidates: Item[] = [],
    lastX = Infinity,
    lastZ = Infinity,
    loaded = new Set<Tile>();
  return (
    chunks: Map<string, { data: Tile }>,
    x: number,
    z: number,
    time: number,
    hits: Hit[],
    active: boolean,
    camera: T.PerspectiveCamera,
    focal: number,
  ) => {
    for (const m of batches) m.count = 0;
    if (!active) return false;
    frustum.setFromProjectionMatrix(
      projection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    let riderNearby = false;
    if (
      Math.hypot(x - lastX, z - lastZ) > 12 ||
      loaded.size !== chunks.size ||
      Array.from(chunks.values()).some((c) => !loaded.has(c.data))
    ) {
      candidates = [];
      lastX = x;
      lastZ = z;
      loaded = new Set(Array.from(chunks.values(), (c) => c.data));
      const seen = new Set<string>();
      for (const { data } of chunks.values())
        for (const r of data.r) {
          if (
            Math.min(r[0], r[2]) > x + 130 ||
            Math.max(r[0], r[2]) < x - 130 ||
            Math.min(r[1], r[3]) > z + 130 ||
            Math.max(r[1], r[3]) < z - 130
          )
            continue;
          for (const obj of street(r))
            if (
              !seen.has(obj.id) &&
              Math.hypot(obj.x - x, obj.z - z) < 130 + obj.span
            ) {
              seen.add(obj.id);
              candidates.push(obj);
            }
        }
      const distance = (i: Item) => Math.hypot(i.x - x, i.z - z) - i.span / 2;
      candidates.sort((a, b) => distance(a) - distance(b));
    }
    const removed = new Map(hits);
    let count = 0;
    for (const i of candidates) {
      const hit = removed.get(i.id),
        t = hit === undefined ? -1 : Math.max(0, time - hit / 1000);
      if (t > 1.3) continue;
      const p = pose(i, hit === undefined ? time : hit / 1000);
      const distance = Math.hypot(p.x - x, p.z - z);
      if (distance > 105) continue;
      if (i.kind === "rider" && distance < 9 && t < 0) riderNearby = true;
      bounds.center.set(p.x, 1, p.z);
      bounds.radius = t >= 0 ? 4 : 1.75;
      if (!frustum.intersectsSphere(bounds)) continue;
      const small =
        distance > 16 &&
        focal * 1.8 < 44 * camera.position.distanceTo(bounds.center);
      if (++count > 60) break;
      root.position.set(p.x, 0.035, p.z);
      root.rotation.set(0, p.a, 0);
      root.updateMatrix();
      if (t >= 0) {
        const tint =
          i.kind === "crate"
            ? 0xba824a
            : i.kind === "barrel"
              ? 0x398ac1
              : i.kind === "cone"
                ? 0xff6722
                : 0xffcc36;
        for (let j = 0; j < 10; j++) {
          const size = (1 - t / 1.3) * 0.17;
          draw(
            box,
            tint,
            Math.sin(j * 2.4) * t * 2,
            Math.max(0.06, 0.6 + t * (2 + (j % 4)) - 5 * t * t),
            Math.cos(j * 2.4) * t * 2,
            size,
            size * 0.6,
            size * 1.6,
            t * 8 + j,
            t * 6,
          );
        }
      } else if (i.kind === "rider") {
        bike(i, time, small);
      } else if (i.kind === "cone") {
        draw(box, dark, 0, 0.05, 0, 0.54, 0.09, 0.54);
        draw(cone, 0xff5416, 0, 0.44, 0, 1, 1, 1);
        draw(tube, 0xfff6df, 0, 0.51, 0, 0.26, 0.115, 0.26);
      } else if (i.kind === "crate") {
        draw(box, 0xb07642, 0, 0.4, 0, 0.78, 0.8, 0.78);
        if (small) continue;
        for (const y of [0.09, 0.71])
          draw(box, 0xe3aa68, 0, y, 0, 0.84, 0.11, 0.84);
        for (const z of [-0.4, 0.4])
          draw(box, 0xe3aa68, 0, 0.4, z, 0.1, 0.63, 0.04);
      } else {
        draw(tube, 0x2475ad, 0, 0.46, 0, 0.68, 0.92, 0.68);
        if (small) continue;
        for (const y of [0.04, 0.32, 0.6, 0.91])
          draw(tube, metal, 0, y, 0, 0.71, 0.04, 0.71);
      }
    }
    for (const m of batches)
      if (m.count) {
        m.instanceMatrix.needsUpdate = true;
        m.instanceColor!.needsUpdate = true;
      }
    return riderNearby;
  };
}
