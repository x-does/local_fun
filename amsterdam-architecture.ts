import { ShapeUtils, Vector2 } from "three";
import type { Point, Tile } from "./amsterdam-scene.ts";

type Roof = NonNullable<Tile["roofs"]>[number];
type Vertex = [number, number, number];
type Surface = (points: Vertex[], gable: boolean) => void;

// Match only exactly reversed edges in the same streamed district. A missing
// neighbour must never leave a hole, and the taller building keeps its parapet.
export function partyWalls(buildings: Tile["b"], heights: number[]) {
  const edges = new Map<string, number>();
  for (const [i, [, ring]] of buildings.entries()) {
    let a = ring[ring.length - 1];
    for (const b of ring) {
      edges.set(`${a[0]},${a[1]},${b[0]},${b[1]}`, heights[i]);
      a = b;
    }
  }
  return edges;
}

// The survey rectangle determines ridge direction and rise, never the outline.
// Emit the sloping skin and vertical returns in the original footprint.
export function pitchedRoof(
  ring: Point[],
  height: number,
  [rise, a, b, c, d]: Roof,
  emit: Surface,
  shape = 0,
) {
  const eave = ([x, z]: Point): Vertex => [x, height, z];
  const ridge = (p: Point, q: Point): Vertex => [
    (p[0] + q[0]) / 2,
    height + rise,
    (p[1] + q[1]) / 2,
  ];
  const start = ridge(a, b),
    end = ridge(d, c);
  const dx = end[0] - start[0],
    dz = end[2] - start[2];
  const across = ([x, z]: Point) => (x - start[0]) * dz - (z - start[2]) * dx;
  if (ring.length === 4) {
    // Convex quadrilaterals dominate the data. Use the actual end walls,
    // including the taper of narrow plots on the inside of a canal bend.
    const first =
      Math.abs(across(ring[0]) - across(ring[1])) >
      Math.abs(across(ring[1]) - across(ring[2]))
        ? 0
        : 1;
    const p = ring[first],
      q = ring[first + 1],
      r = ring[first + 2],
      s = ring[(first + 3) % 4];
    const mix = (a: Vertex, b: Vertex, t: number): Vertex => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ];
    const u = shape === 7 ? mix(eave(p), eave(q), 0.36) : ridge(p, q),
      v = shape === 7 ? mix(eave(s), eave(r), 0.36) : ridge(r, s);
    u[1] = v[1] = height + rise;
    if (shape === 6) {
      // Inset the ridge on both ends, keeping the hips on the surveyed plot.
      const f = Math.min(
        0.38,
        rise / Math.max(0.1, Math.hypot(u[0] - v[0], u[2] - v[2])),
      );
      const left = mix(u, v, f),
        right = mix(v, u, f);
      emit([eave(p), eave(s), right, left], false);
      emit([eave(r), eave(q), left, right], false);
      emit([eave(p), eave(q), left], false);
      emit([eave(r), eave(s), right], false);
      return;
    }
    emit([eave(p), eave(s), v, u], false);
    emit([eave(r), eave(q), u, v], false);
    emit([eave(p), eave(q), u], true);
    emit([eave(r), eave(s), v], true);
    return;
  }
  // Clip each triangle independently: a ridge can enter a concave building
  // more than once. Shared intersections are calculated in the same direction.
  const dist = ring.map((p) => {
    const side = across(p);
    return Math.abs(side) < 1e-7 ? 0 : side;
  });
  const low = Math.min(...dist),
    high = Math.max(...dist);
  const verts = ring.map(([x, z], i): Vertex => [
    x,
    height + rise * (1 - dist[i] / (dist[i] < 0 ? low : high)),
    z,
  ]);
  function cross(i: number, j: number): Vertex {
    if (i > j) [i, j] = [j, i];
    const t = dist[i] / (dist[i] - dist[j]);
    return [
      ring[i][0] + t * (ring[j][0] - ring[i][0]),
      height + rise,
      ring[i][1] + t * (ring[j][1] - ring[i][1]),
    ];
  }
  const triangles = ShapeUtils.triangulateShape(
    ring.map(([x, z]) => new Vector2(x, z)),
    [],
  );
  for (const tri of triangles) {
    const [p, q, r] = tri.map((i) => ring[i]);
    // Collinear survey points can leave a zero-area ear after triangulation.
    if (
      Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) <
      1e-8
    )
      continue;
    for (const sign of [-1, 1]) {
      const points: Vertex[] = [];
      let prev = tri[2];
      for (const i of tri) {
        if (dist[prev] * dist[i] < 0) points.push(cross(prev, i));
        if (sign * dist[i] >= 0) points.push(verts[i]);
        prev = i;
      }
      if (points.length >= 3) emit(points, false);
    }
  }
  function close(p: Vertex, q: Vertex) {
    const points: Vertex[] = [
      [p[0], height, p[2]],
      [q[0], height, q[2]],
    ];
    if (q[1] > height + 1e-6) points.push(q);
    if (p[1] > height + 1e-6) points.push(p);
    if (points.length > 2) emit(points, true);
  }
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    if (dist[i] * dist[j] < 0) {
      const top = cross(i, j);
      close(verts[i], top);
      close(top, verts[j]);
    } else close(verts[i], verts[j]);
  }
}

// Two URL-safe Base64 digits per footprint, in tools/city-architecture.py order.
const digits =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
export function buildingFinish(data: string | undefined, index: number) {
  const code = data
    ? digits.indexOf(data[index * 2]) |
      (digits.indexOf(data[index * 2 + 1]) << 6)
    : 0;
  if (code < 0) throw Error("Missing building finish");
  const use = [
    "unknown",
    "house",
    "apartments",
    "shop",
    "industrial",
    "shed",
    "office",
    "civic",
  ][code & 7];
  return {
    use,
    levels: (code >> 3) & 15,
    roof: (code >> 7) & 7,
    era: code >> 10,
  };
}

// Match photographic panels to their actual bay count and vertical rhythm.
// A three-storey suburban elevation stretched over five floors reads as a
// miniature building even if its outline and height are accurate.
export function photoFront(
  era: number,
  levels: number,
  width: number,
  seed: number,
) {
  if (width < 4.7 || width > 8.6) return undefined;
  if (era === 1 && levels === 4 && width <= 7.2) return [0, 3, 4, 5][seed % 4];
  if (era === 3 && levels === 3 && width >= 5.3) return 8 + (seed % 6);
  if (era === 2 && levels === 5 && width <= 6.5) return 1 + (seed % 2);
  return undefined;
}

export function wallStyle(
  finish: ReturnType<typeof buildingFinish>,
  height: number,
  seed: number,
) {
  const { use, era } = finish;
  if (use === "office" || use === "civic") return 2;
  if (era === 1) return seed % 5 === 0 ? 1 : 0;
  if (era === 2) return seed % 4 === 0 ? 2 : 1;
  if (era === 3) return seed % 3 === 0 ? 1 : 2;
  return height > 19 ? 1 + (seed % 2) : seed % 3;
}

// Use whole window bays. A door replaces one entire ground-floor opening,
// including its trim. Never span a corner, or add doors to short return walls.
export function facadePlan(
  span: number,
  h: number,
  style: number,
  seed: number,
  mappedLevels = 0,
) {
  const bays = Math.max(1, Math.round(span / [2.32, 2.7, 3.05][style]));
  const floors =
    mappedLevels ||
    Math.max(
      1,
      Math.min(
        Math.floor((h + 0.1) / 2.55),
        Math.round((h + 0.1) / (style === 2 ? 3.3 : 3.05)),
      ),
    );
  const width = span / bays,
    level = (h + 0.1) / floors;
  const doors: number[] = [];
  if (span >= 4.2 && h >= 4.6 && level >= 2.55) {
    const spacing = h >= 18 || style === 2 ? 8 : 4;
    const groups = Math.max(1, Math.round(bays / spacing));
    for (let i = 0; i < groups; i++) {
      const left = Math.round((i * bays) / groups),
        right = Math.round(((i + 1) * bays) / groups) - 1;
      const bay =
        h >= 18 || style === 2
          ? Math.floor((left + right) / 2)
          : seed % 2
            ? left
            : right;
      doors.push((bay + 0.5) * width);
    }
  }
  const sections =
    span >= 26 ? Math.max(2, doors.length || Math.round(bays / 6)) : 1;
  return { bays, floors, width, level, doors, sections };
}

// A POI describes the building, not the shop door. Prefer an exposed, street-
// facing wall parallel to the nearest carriageway, never a shared party wall.
export function shopWall(
  ring: Point[],
  roads: number[][],
  shared: Map<string, number>,
) {
  let best = Infinity,
    wall = -1;
  for (const [i, [x, z]] of ring.entries()) {
    const [u, v] = ring[(i + 1) % ring.length];
    const len = Math.hypot(u - x, v - z);
    if (len < 3.6 || shared.has(`${u},${v},${x},${z}`)) continue;
    const a = (x + u) / 2,
      b = (z + v) / 2;
    for (const [p, q, r, s, , , bridge, tunnel, y, h] of roads) {
      if (bridge || tunnel || Math.min(y, h) > 2) continue;
      const dx = r - p,
        dz = s - q,
        l = dx * dx + dz * dz;
      if (!l) continue;
      const t = Math.max(0, Math.min(1, ((a - p) * dx + (b - q) * dz) / l));
      const ex = p + t * dx - a,
        ez = q + t * dz - b;
      if (ex * (v - z) - ez * (u - x) >= 0) continue;
      const d = ex * ex + ez * ez;
      if (d > 65 * 65) continue;
      const score =
        d + 225 * (1 - ((u - x) * dx + (v - z) * dz) ** 2 / (len * len * l));
      if (score < best) {
        best = score;
        wall = i;
      }
    }
  }
  return wall;
}
