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
    const u = ridge(p, q),
      v = ridge(r, s);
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

// Use whole window bays. A door replaces one entire ground-floor opening,
// including its trim. Never span a corner, or add doors to short return walls.
export function facadePlan(
  span: number,
  h: number,
  style: number,
  seed: number,
) {
  const bays = Math.max(1, Math.round(span / [2.32, 2.7, 3.05][style]));
  const floors = Math.max(1, Math.round(h / (style === 2 ? 3.5 : 3.1)));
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
