import * as T from "three";
import type { Car, Point } from "./amsterdam-scene.ts";

// Stop the camera arm short of the first wall, including the near-plane corners.
export type Wall = [number, number, number, number, number];
export function clearance(
  walls: Wall[],
  x: number,
  z: number,
  y: number,
  a: number,
  length: number,
) {
  const dx = -Math.sin(a),
    dz = -Math.cos(a);
  for (const [u, v, w, h, top] of walls) {
    if (y > top || y < 0) continue;
    const det = dx * h - dz * w;
    if (Math.abs(det) < 1e-8) continue;
    const t = ((u - x) * h - (v - z) * w) / det,
      along = ((u - x) * dz - (v - z) * dx) / det;
    if (t > 0 && along >= 0 && along <= 1)
      length = Math.min(length, Math.max(0.35, t - 0.6));
  }
  return length;
}
export function collectWalls(
  rings: Point[][],
  height: number,
  x: number,
  z: number,
  walls: Wall[],
) {
  for (const ring of rings)
    for (let i = 0; i < ring.length; i++) {
      const [a, b] = ring[i],
        [c, d] = ring[(i + 1) % ring.length];
      if (
        Math.min(a, c) > x + 24 ||
        Math.max(a, c) < x - 24 ||
        Math.min(b, d) > z + 24 ||
        Math.max(b, d) < z - 24
      )
        continue;
      walls.push([a, b, c - a, d - b, height]);
    }
}

// Wheels rotate around fixed axles in the motion shader. Keep the tyres and
// surrounding arch rigid, then blend into the deformable panels beyond them.
export function panelFlex(geometry: T.BufferGeometry) {
  const { position, axle } = geometry.attributes;
  const flex = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    if (axle?.getX(i)) continue;
    const radial = Math.hypot(
      position.getY(i) - 0.37,
      Math.abs(position.getZ(i)) - 1.27,
    );
    const inside = Math.max(0, 0.74 - Math.abs(position.getX(i)));
    flex[i] = T.MathUtils.smoothstep(radial + inside, 0.48, 0.84);
  }
  return flex;
}

export function damageEffects(car: T.Mesh, scene: T.Scene) {
  const geometry = car.geometry,
    p = geometry.getAttribute("position"),
    colors = geometry.getAttribute("color");
  const flex = panelFlex(geometry);
  const original = p.array.slice(),
    paint = colors.array.slice();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  const cloud = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  cloud.addColorStop(0, "#ffffffef");
  cloud.addColorStop(0.45, "#ffffff88");
  cloud.addColorStop(1, "#ffffff00");
  ctx.fillStyle = cloud;
  ctx.fillRect(0, 0, 96, 96);
  const map = new T.CanvasTexture(canvas);
  const particles = new T.InstancedMesh(
    new T.PlaneGeometry(2, 2),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
    96,
  );
  particles.frustumCulled = false;
  scene.add(particles);
  const matrix = new T.Matrix4(),
    scale = new T.Vector3(),
    color = new T.Color();
  let previous = 0;
  return {
    dispose() {
      scene.remove(particles);
      map.dispose();
      particles.geometry.dispose();
      particles.material.dispose();
      particles.dispose();
    },
    update(c: Car, now: number, camera: T.Camera) {
      const water = c.wreck === "water",
        damage = water ? previous : c.damage || 0,
        fire = c.wreck === "fire",
        t = c.elapsed || 0;
      if (previous !== damage) {
        const level = damage / 100;
        for (let i = 0; i < p.count; i++) {
          const x = original[i * 3],
            y = original[i * 3 + 1],
            z = original[i * 3 + 2];
          const crease = Math.sin(13 * x + 5 * y) * Math.cos(8 * z + 2 * x);
          const end = Math.min(1, (c.dents?.[z > 0 ? 0 : 1] ?? damage) / 70);
          const side = Math.min(1, (c.dents?.[x > 0 ? 2 : 3] ?? 0) / 70);
          const crush = flex[i] * end * Math.max(0, Math.abs(z) - 1.12);
          const dent =
            flex[i] *
            side *
            Math.max(0, Math.abs(x) - 0.46) *
            Math.max(0, 1 - Math.abs(z) * 0.48);
          p.setXYZ(
            i,
            x * (1 - 0.12 * crush) -
              Math.sign(x) * dent * (0.65 + 0.25 * crease),
            Math.max(
              0,
              y +
                crush * (0.14 + crease * 0.17) -
                level ** 3 * Math.max(0, y - 0.85) * 0.65,
            ),
            z - Math.sign(z) * crush * (0.46 + 0.14 * crease),
          );
          const soot = 1 - level * (0.32 + 0.54 * Math.abs(crease));
          colors.setXYZ(
            i,
            paint[3 * i] * soot,
            paint[3 * i + 1] * soot,
            paint[3 * i + 2] * soot,
          );
        }
        p.needsUpdate = colors.needsUpdate = true;
        geometry.computeVertexNormals();
        previous = damage;
      }
      particles.visible = water ? t < 1.5 : damage >= 45;
      if (!particles.visible) return;
      particles.position.copy(car.position);
      particles.position.y = c.y + 0.1;
      if (!c.wreck) {
        particles.position.x += 1.35 * Math.sin(c.a);
        particles.position.z += 1.35 * Math.cos(c.a);
      }
      particles.count = c.wreck ? 96 : 16;
      particles.material.opacity = water
        ? Math.max(0, 1 - t * 0.65)
        : fire
          ? Math.min(1, 3.5 - t)
          : 0.36;
      for (let i = 0; i < particles.count; i++) {
        const angle = i * 2.4,
          phase = ((fire ? t : now * 0.001) * 0.65 + i * 0.371) % 1;
        let radius = 0.35 * phase,
          h = 1 + phase * 2,
          size = (0.28 + phase * 0.7) * Math.sin(Math.PI * phase);
        color.setHex(damage > 70 ? 0x292831 : 0x757984);
        if (water) {
          radius = 0.5 + t * (1 + (i % 6) * 0.45);
          h = t * (3 + (i % 5) - 7 * t);
          size = 0.05 + 0.035 * (i % 4);
          color.setHex(i % 2 ? 0xb7e6f4 : 0xf3ffff);
        } else if (fire) {
          radius = (0.15 + (i % 7) * 0.32) * Math.min(1, t * 4);
          h = 0.35 + phase * (2 + t * 1.6);
          size =
            (0.65 + phase * 0.85) *
            Math.min(1, 0.25 + t * 6) *
            Math.sin(Math.PI * phase);
          if (i >= 36 && t < 1.65) {
            h = 0.3 + phase * 2.7;
            radius *= 0.8;
            size *= Math.min(1, 1.65 - t);
            color.setHex(
              phase > 0.55 ? 0xff4908 : phase > 0.3 ? 0xff9d0a : 0xfff2ae,
            );
          }
        }
        matrix
          .makeRotationFromQuaternion(camera.quaternion)
          .scale(scale.set(size, size * (water ? 2.6 : 1.2), size))
          .setPosition(Math.cos(angle) * radius, h, Math.sin(angle) * radius);
        particles.setMatrixAt(i, matrix);
        particles.setColorAt(i, color);
      }
      particles.instanceMatrix.needsUpdate = true;
      particles.instanceColor!.needsUpdate = true;
    },
  };
}
