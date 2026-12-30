// city-surfaces.py encodes one character per road, preserving the road and
// traffic records used by the server. Positive offsets point left in XZ.
const alphabet =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
export function streetFinish(style: string) {
  const code = alphabet.indexOf(style);
  if (code < 0 || !style) throw Error("Invalid street finish");
  return {
    brick: !!(code & 1),
    leftWalk: !!(code & 2),
    rightWalk: !!(code & 4),
    leftLane: !!(code & 8),
    rightLane: !!(code & 16),
    motorway: !!(code & 32),
  };
}

// Find the intersection of offset lines at a bend. In either direction the
// two sides of the joint use the same cross section. Short edges and tight
// hairpins must never push a corner past the other end of its own segment.
export function bendJoins(
  segments: number[][],
  local?: (index: number) => boolean,
  transition?: (
    index: number,
    end: number,
    neighbor: number,
    reversed: boolean,
  ) => void,
  junction?: (index: number, end: number, radius: number) => void,
) {
  type End = {
    index: number;
    at: number;
    s: number;
    c: number;
    length: number;
  };
  const nodes = new Map<string, End[]>();
  const joins = segments.map((): (number | undefined)[] => [
    undefined,
    undefined,
  ]);
  for (const [index, [x, z, u, v]] of segments.entries()) {
    const length = Math.hypot(u - x, v - z);
    if (!length) continue;
    for (const at of [0, 1]) {
      const key = at ? `${u},${v}` : `${x},${z}`;
      let ends = nodes.get(key);
      if (!ends) nodes.set(key, (ends = []));
      const sign = at ? -1 : 1;
      ends.push({
        index,
        at,
        s: (sign * (u - x)) / length,
        c: (sign * (v - z)) / length,
        length,
      });
    }
  }
  for (const ends of nodes.values()) {
    if (junction && ends.length > 2) {
      const radius =
        Math.max(...ends.map((e) => segments[e.index][4] / 2)) + 0.4;
      for (const e of ends) junction(e.index, e.at, radius);
    }
    if (ends.length !== 2) continue;
    const [a, b] = ends;
    if (local && (!local(a.index) || !local(b.index))) continue;
    const dot = a.s * b.s + a.c * b.c;
    const ra = segments[a.index],
      rb = segments[b.index];
    if (
      dot > 0.15 ||
      ra.slice(6, 10).some(Boolean) ||
      rb.slice(6, 10).some(Boolean)
    )
      continue;
    if (ra[4] !== rb[4]) {
      const [wide, narrow] = ra[4] > rb[4] ? [a, b] : [b, a];
      if (
        transition &&
        dot < -0.985 &&
        wide.length > 14 &&
        ra[10] === rb[10] &&
        ra[4] * 0.5 <= rb[4] &&
        rb[4] * 0.5 <= ra[4]
      )
        transition(wide.index, wide.at, narrow.index, a.at === b.at);
      continue;
    }
    const slope = (a.c * b.s - a.s * b.c) / (1 - dot);
    const radius =
      ra.length === 5 ? [0.85, 1.42, 2.4][ra[4]] : ra[4] / 2 + 2.25;
    if (Math.abs(slope) * radius > 0.46 * Math.min(a.length, b.length))
      continue;
    joins[a.index][a.at] = slope;
    joins[b.index][b.at] = -slope;
  }
  return joins;
}
