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
  for (let i = 0; i < count; i++) {
    const key = `${x},${z},${u},${v},${i}`;
    const n = seed + i * 17,
      side = n % 2 ? 1 : -1;
    function add(kind: Kind, d: number, offset: number, span = 0) {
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
