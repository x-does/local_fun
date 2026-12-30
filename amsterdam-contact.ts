import type { Point } from "./amsterdam-scene.ts";

export type Contact = { nx: number; nz: number; depth: number };
export const streetSize = { w: 0.924, l: 1.932 } as const;
export function streetBody(x: number, z: number, a: number) {
  return body(x, z, a, streetSize.w, streetSize.l);
}
export function body(x: number, z: number, a: number, w = 1.1, l = 2.1) {
  return { x, z, s: Math.sin(a), c: Math.cos(a), w, l };
}
type Body = ReturnType<typeof body>;

// First contact during a short network extrapolation. Project the entire car
// onto both sets of axes so even a reversing corner stops at a thin railing.
export function safeLead(
  car: Body,
  vx: number,
  vz: number,
  seconds: number,
  obstacles: Body[],
) {
  const reach = 2.4 + Math.hypot(vx, vz) * seconds;
  next: for (const b of obstacles) {
    const dx = b.x - car.x,
      dz = b.z - car.z;
    if (Math.max(Math.abs(dx), Math.abs(dz)) > reach + b.w + b.l) continue;
    let enter = -Infinity,
      exit = seconds;
    for (let i = 0; i < 4; i++) {
      const frame = i < 2 ? car : b;
      const x = i % 2 ? frame.s : frame.c,
        z = i % 2 ? frame.c : -frame.s;
      const d = dx * x + dz * z,
        speed = vx * x + vz * z;
      const radius =
        car.w * Math.abs(car.c * x - car.s * z) +
        car.l * Math.abs(car.s * x + car.c * z) +
        b.w * Math.abs(b.c * x - b.s * z) +
        b.l * Math.abs(b.s * x + b.c * z);
      if (Math.abs(speed) < 1e-8) {
        if (Math.abs(d) >= radius) continue next;
        continue;
      }
      const a = (d - radius) / speed,
        end = (d + radius) / speed;
      enter = Math.max(enter, Math.min(a, end));
      exit = Math.min(exit, Math.max(a, end));
      if (exit <= enter || exit <= 0) continue next;
    }
    if (enter >= 0) seconds = enter;
    else {
      const hit = contact(car, b);
      if (hit && vx * hit.nx + vz * hit.nz < 0) return 0;
    }
  }
  return seconds;
}

// Separating axes of two oriented rectangles. A wall is a zero-width box.
export function contact(a: Body, b: Body): Contact | undefined {
  const dx = a.x - b.x,
    dz = a.z - b.z;
  let depth = Infinity,
    nx = 0,
    nz = 0;
  for (let i = 0; i < 4; i++) {
    const frame = i < 2 ? a : b;
    const x = i % 2 ? frame.s : frame.c,
      z = i % 2 ? frame.c : -frame.s;
    const d = dx * x + dz * z;
    const span =
      a.w * Math.abs(a.c * x - a.s * z) +
      a.l * Math.abs(a.s * x + a.c * z) +
      b.w * Math.abs(b.c * x - b.s * z) +
      b.l * Math.abs(b.s * x + b.c * z);
    const overlap = span - Math.abs(d);
    if (overlap <= 0) return;
    if (overlap < depth) {
      depth = overlap;
      nx = d < 0 ? -x : x;
      nz = d < 0 ? -z : z;
    }
  }
  return { nx, nz, depth };
}
export function trunk(a: Body, [x, z]: Point, r: number): Contact | undefined {
  const dx = x - a.x,
    dz = z - a.z,
    u = dx * a.c - dz * a.s,
    v = dx * a.s + dz * a.c;
  const side = Math.max(-a.w, Math.min(a.w, u)) - u,
    front = Math.max(-a.l, Math.min(a.l, v)) - v;
  const dist = Math.hypot(side, front);
  if (dist >= r) return;
  if (!dist)
    return { nx: -a.s * Math.sign(v), nz: -a.c * Math.sign(v), depth: r };
  return {
    nx: (side * a.c + front * a.s) / dist,
    nz: (front * a.c - side * a.s) / dist,
    depth: r - dist,
  };
}
export function wallContact(a: Body, rings: Point[][]): Contact | undefined {
  let inside = false,
    best: Contact | undefined;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x, z] = ring[j],
        [u, v] = ring[i];
      if (z > a.z !== v > a.z && a.x < x + ((a.z - z) * (u - x)) / (v - z))
        inside = !inside;
      if (
        Math.min(x, u) > a.x + 2.4 ||
        Math.max(x, u) < a.x - 2.4 ||
        Math.min(z, v) > a.z + 2.4 ||
        Math.max(z, v) < a.z - 2.4
      )
        continue;
      const len = Math.hypot(u - x, v - z);
      if (!len) continue;
      const hit = contact(a, {
        x: (x + u) / 2,
        z: (z + v) / 2,
        s: (u - x) / len,
        c: (v - z) / len,
        w: 0,
        l: len / 2,
      });
      if (hit && (!best || hit.depth > best.depth)) best = hit;
    }
  return best ?? (inside ? { nx: 0, nz: 0, depth: 1 } : undefined);
}
