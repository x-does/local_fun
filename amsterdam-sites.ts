// Local metres: positive across is left of the initial driving direction.
export function bridgePiers(road: number[], roads: number[][], key: string) {
  const [x, z, X, Z, , , bridge, , y0, y1] = road;
  const len = Math.hypot(X - x, Z - z);
  if (!bridge || Math.min(y0, y1) < 8 || len <= 65) return [];
  const spans = Math.ceil(len / 42),
    piers: number[] = [];
  for (let n = 1; n < spans; n++) {
    const u = x + ((X - x) * n) / spans,
      v = z + ((Z - z) * n) / spans;
    if (`${Math.floor(u / 512)}_${Math.floor(v / 512)}` !== key) continue;
    if (
      roads.some(([a, b, c, d, w, , , , low, high]) => {
        if (Math.min(low, high) > 2) return false;
        const dx = c - a,
          dz = d - b;
        const t = Math.max(
          0,
          Math.min(1, ((u - a) * dx + (v - b) * dz) / (dx * dx + dz * dz || 1)),
        );
        return Math.hypot(u - a - t * dx, v - b - t * dz) < w / 2 + 5;
      })
    )
      continue;
    piers.push((len * n) / spans);
  }
  return piers;
}
export const sites = [
  [2541.83, -324.19, 0.184063],
  [103.31, 693.12, 0.318121],
  [1206.16, -2678.21, -0.138885],
  [-4937.75, 393.99, -0.469513],
  [9226.29, 6405.33, -2.570255],
];
export function at(
  site: number,
  left: number,
  forward: number,
): [number, number] {
  const [x, z, a] = sites[site];
  return [
    x + left * Math.cos(a) + forward * Math.sin(a),
    z - left * Math.sin(a) + forward * Math.cos(a),
  ];
}
export const parking = [
  [1, 4.6, 4, 1.42],
  [1, 4.6, 7, 1.42],
  [1, 4.6, 10, 1.42],
  [1, -3.9, 6, 3.14],
  [1, -4, 23, 0],
  [2, 4.1, 16, 3.14],
  [2, -3.6, 19, 0],
  [2, -3.6, 25, 0],
  [2, -4.1, 34, 0],
  ...[-16, -10, -4, 2, 13, 19].map((u) => [4, u, 19.5, 1.54]),
].map(([site, left, forward, yaw]) => ({
  site,
  p: at(site, left, forward),
  a: sites[site][2] + yaw,
}));

export const planted = sites.map((_, site) => {
  const trees: [number, number][] = [];
  function row(u: number, v: number, count: number, step: number) {
    for (let i = 0; i < count; i++)
      trees.push(at(site, u + Math.sin(i * 17) * 0.35, v + i * step));
  }
  if (site === 1) row(5.1, 14, 9, 7);
  if (site === 2) {
    row(-7, 22, 5, 8);
    for (let j = 0; j < 3; j++) row(18 + j * 5, 32 + j * 3, 10, 5.2);
    row(8, 44, 7, 5.1);
  }
  if (site === 3) {
    for (let j = 0; j < 5; j++) row(-9 - j * 4, 2 + j * 3, 16, 5.6);
    row(-2.65, 5, 8, 8);
    row(10, 21, 10, 6);
  }
  if (site === 4)
    for (const u of [-5, 5]) {
      row(u * 1.14, 7.8, 1, 1);
      row(u * 2, 8, 1, 1);
    }
  return trees;
});

// The low floating structures on the Amstel were assigned default five-storey heights.
export function houseboat(x: number, z: number) {
  const u = (x - 103.31) * 0.95 - (z - 693.12) * 0.313,
    v = (x - 103.31) * 0.313 + (z - 693.12) * 0.95;
  return u > 8 && u < 22 && v > -27 && v < 34;
}

export function localRoad(x: number, z: number) {
  for (const [i, [a, b, yaw]] of sites.entries()) {
    if (Math.abs(x - a) > 65 || Math.abs(z - b) > 65) continue;
    const u = (x - a) * Math.cos(yaw) - (z - b) * Math.sin(yaw),
      v = (x - a) * Math.sin(yaw) + (z - b) * Math.cos(yaw);
    if (i === 0 && v > 0 && v < 31) return u > -1.95 && u < 1.4;
    if (i === 1 && v > 4 && v < 32) return Math.abs(u + 0.4) < 2.15;
    if (i === 3 && v > -4 && v < 15) {
      if (v < 10 && u > 1.65 && u < 3.65) return false;
      return u > -2.2 && u < 7.5;
    }
    if (i === 4 && v > 5 && v < 12) return Math.abs(u - 0.6) < 2.65;
  }
}
