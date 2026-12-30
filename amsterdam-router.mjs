// The map graph stays off both the phone and the simulation thread.
import { parentPort } from "node:worker_threads";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
const [points, edges, heights] = JSON.parse(
  gunzipSync(readFileSync("amsterdam-roads.gz")),
);
const routes = JSON.parse(readFileSync("public/amsterdam/city.json")).events;
const n = points.length;
const out = Array.from({ length: n }, () => []),
  incoming = Array.from({ length: n }, () => []);
for (const [a, b] of edges) {
  out[a].push(b);
  incoming[b].push(a);
}
// Only snap to streets with a way both to and from the race network.
function reachable(graph) {
  const seen = new Uint8Array(n),
    stack = [routes[0].nodes[0]];
  while (stack.length) {
    const i = stack.pop();
    if (seen[i]) continue;
    seen[i] = 1;
    for (const j of graph[i]) if (!seen[j]) stack.push(j);
  }
  return seen;
}
const from = reachable(out),
  to = reachable(incoming);
const roads = edges.filter(([a, b]) => from[a] && to[b]);
function nearest([x, z], height, angle) {
  let best = Infinity,
    match;
  for (const [a, b] of roads) {
    const [u, v] = points[a],
      [p, q] = points[b];
    if (
      Math.min(u, p) > x + 200 ||
      Math.max(u, p) < x - 200 ||
      Math.min(v, q) > z + 200 ||
      Math.max(v, q) < z - 200
    )
      continue;
    const dx = p - u,
      dz = q - v;
    const t = Math.max(
      0,
      Math.min(1, ((x - u) * dx + (z - v) * dz) / (dx * dx + dz * dz || 1)),
    );
    const X = u + t * dx,
      Z = v + t * dz,
      y = heights[a] + t * (heights[b] - heights[a]);
    const d = (X - x) ** 2 + (Z - z) ** 2;
    const score =
      d +
      (height === undefined
        ? 0
        : ((height - y) * 6) ** 2 +
          5 * (1 - Math.cos(angle - Math.atan2(dx, dz))));
    if (score < best && d < 200 ** 2) {
      best = score;
      match = { a, b, t, point: [X, Z, y] };
    }
  }
  return match;
}
const dist = new Float64Array(n + 2),
  prev = new Int32Array(n + 2);
function distance(a, b) {
  return Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1]);
}
function shortest(start, end) {
  const queue = [];
  function insert(i, g) {
    dist[i] = g;
    const item = { i, g, f: g + distance(i, end) };
    let j = queue.length;
    while (j && queue[(j - 1) >> 1].f > item.f) {
      queue[j] = queue[(j - 1) >> 1];
      j = (j - 1) >> 1;
    }
    queue[j] = item;
  }
  dist.fill(Infinity);
  insert(start, 0);
  while (queue.length) {
    const { i, g } = queue[0],
      last = queue.pop();
    if (queue.length) {
      let j = 0;
      while (2 * j + 1 < queue.length) {
        let k = 2 * j + 1;
        if (k + 1 < queue.length && queue[k + 1].f < queue[k].f) k++;
        if (queue[k].f >= last.f) break;
        queue[j] = queue[k];
        j = k;
      }
      queue[j] = last;
    }
    if (i === end) {
      const ids = [i];
      while (ids.at(-1) !== start) ids.push(prev[ids.at(-1)]);
      return ids.reverse().map((k) => [...points[k], heights[k]]);
    }
    if (g > dist[i]) continue;
    for (const j of out[i]) {
      const cost = g + distance(i, j);
      if (cost < dist[j]) {
        prev[j] = i;
        insert(j, cost);
      }
    }
  }
}
function route({ p, y, a, target }) {
  const src = nearest(p, y, a);
  if (!src) return null;
  const dest = Array.isArray(target) ? nearest(target) : null;
  if (Array.isArray(target) && !dest) return null;
  // Split the current street and destination street at their projections.
  // Both ends are usable on two-way streets. A one-way street only permits
  // travel in the mapped direction, except within 1 m of a junction.
  const start = n,
    end = dest ? n + 1 : routes[target].nodes[0];
  points[start] = src.point.slice(0, 2);
  heights[start] = src.point[2];
  out[start] = [src.b];
  const reversible = out[src.b].includes(src.a);
  if (reversible || src.t * distance(src.a, src.b) < 1) out[start].push(src.a);
  const links = [];
  if (dest) {
    points[end] = dest.point.slice(0, 2);
    heights[end] = dest.point[2];
    links.push(dest.a);
    if (
      out[dest.b].includes(dest.a) ||
      (1 - dest.t) * distance(dest.a, dest.b) < 1
    )
      links.push(dest.b);
    const same = src.a === dest.a && src.b === dest.b;
    const opposite = src.a === dest.b && src.b === dest.a;
    if ((same && (reversible || dest.t >= src.t)) || opposite)
      out[start].push(end);
  }
  for (const node of links) out[node].push(end);
  try {
    const path = shortest(start, end);
    return (
      path?.filter(
        ([x, z], i) =>
          i === path.length - 1 ||
          Math.hypot(x - path[i + 1][0], z - path[i + 1][1]) > 0.5,
      ) ?? null
    );
  } finally {
    for (const node of links) out[node].pop();
  }
}
parentPort.on("message", (m) =>
  parentPort.postMessage({ id: m.id, path: route(m) }),
);
