import { parking } from "./amsterdam-sites.ts";
import { body, contact, streetBody } from "./amsterdam-contact.ts";
const parked = parking.map(({ p, a }) => streetBody(...p, a));
// Both peers derive the same street objects from the immutable road tiles.
export type Kind = "rider" | "cone" | "crate" | "barrel";
export const points = { rider: 100, cone: 10, crate: 25, barrel: 50 };
export type Item = {
  id: string;
  kind: Kind;
  x: number;
  z: number;
  a: number;
  span: number;
  phase: number;
};
export type Hit = [id: string, time: number];
const cache = new WeakMap<number[], Item[]>();
export function street(road: number[]) {
  const cached = cache.get(road);
  if (cached) return cached;
  const list: Item[] = [];
  cache.set(road, list);
  const [x, z, u, v, width, , bridge, tunnel, y, h] = road;
  const length = Math.hypot(u - x, v - z);
  if (length < 17 || width < 3 || bridge || tunnel || y || h) return list;
  const s = (u - x) / length,
    c = (v - z) / length,
    a = Math.atan2(s, c);
  const seed = Math.abs(Math.round(x * 37 + z * 131 + u * 19 + v * 73));
  const count = Math.ceil(length / 57),
    section = length / count;
  // Optional trailing values identify blocked section slots in the city bake.
  // Slots stay stable if either member of a rider/prop pair is absent.
  const omitted = road.slice(11);
  for (let i = 0; i < count; i++) {
    const key = `${x},${z},${u},${v},${i}`;
    const n = seed + i * 17,
      side = n % 2 ? 1 : -1;
    function add(kind: Kind, d: number, offset: number, span = 0) {
      if (omitted.includes(2 * i + (span ? 0 : 1))) return;
      // Test the whole swept cycle path, not just the first frame.
      // Move toward the lane in small steps and omit a blocked placement.
      const centre = d + span / 2;
      const blocked = (shift: number) => {
        const u = x + centre * s + c * shift,
          v = z + centre * c - s * shift;
        return parked.some(
          (car) =>
            Math.abs(car.x - u) < span / 2 + 4 &&
            Math.abs(car.z - v) < span / 2 + 4 &&
            contact(car, body(u, v, a, 0.46, span / 2 + (span ? 0.87 : 0.42))),
        );
      };
      while (blocked(offset)) {
        if (Math.abs(offset) < 0.3) return;
        offset -= Math.sign(offset) * 0.3;
      }
      list.push({
        id: key + kind,
        kind,
        x: x + d * s + c * offset,
        z: z + d * c - s * offset,
        a,
        span,
        phase: (n % 97) / 97,
      });
    }
    if (section >= 23)
      add("rider", i * section + 3, side * (width / 2 - 0.75), section - 6);
    const kind = (["cone", "crate", "barrel"] as const)[n % 3];
    add(kind, (i + 0.42) * section, -side * (width / 2 - 0.6));
  }
  return list;
}
export function pose(item: Item, seconds: number) {
  const { x, z, a, span, phase } = item;
  if (!span) return { x, z, a };
  const t = ((phase + (seconds * 1.35) / span) % 1) * 2 * Math.PI;
  const d = span * (1 - Math.cos(t)) * 0.5;
  return {
    x: x + Math.sin(a) * d,
    z: z + Math.cos(a) * d,
    a: a + (Math.sin(t) < 0 ? Math.PI : 0),
  };
}
