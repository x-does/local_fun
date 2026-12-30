import type { Point, Car } from "./amsterdam-scene.ts";
// Read ahead across short map segments so the braking point does not
// depend on how many intermediate nodes the map author placed.
export function bend(path: Point[], progress: number, [x, z]: Point) {
  if (progress < 0 || progress + 2 >= path.length) return;
  const [a, b] = path[progress + 1];
  let distance = Math.hypot(a - x, b - z);
  for (let i = progress + 1; i + 1 < path.length && distance < 108; i++) {
    const [u, v] = path[i - 1],
      [p, q] = path[i],
      [r, s] = path[i + 1];
    let heading = Math.atan2(r - p, s - q);
    for (
      let j = i + 1;
      j + 1 < path.length && Math.hypot(path[j][0] - p, path[j][1] - q) < 10;
      j++
    ) {
      heading = Math.atan2(
        path[j + 1][0] - path[j][0],
        path[j + 1][1] - path[j][1],
      );
    }
    const angle = heading - Math.atan2(p - u, q - v);
    const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
    if (Math.abs(turn) > 0.44) return { distance, turn };
    distance += Math.hypot(r - p, s - q);
  }
}
export type Course = { path: Point[]; heights: number[] };
export function locate(
  { path, heights }: Course,
  { p: [x, z], y, a }: Pick<Car, "p" | "y" | "a">,
  cursor: number,
  locked = false,
) {
  let index = cursor,
    offset = 0,
    error = Infinity;
  for (
    let i = locked ? cursor : Math.max(0, cursor - 3);
    i < Math.min(path.length - 1, cursor + (locked ? 1 : 24));
    i++
  ) {
    const [u, v] = path[i],
      dx = path[i + 1][0] - u,
      dz = path[i + 1][1] - v;
    const t = Math.max(
      0,
      Math.min(1, ((x - u) * dx + (z - v) * dz) / (dx * dx + dz * dz || 1)),
    );
    const distance = Math.hypot(
      x - u - t * dx,
      z - v - t * dz,
      5 * (y - heights[i] - t * (heights[i + 1] - heights[i])),
    );
    if (distance < error) {
      index = i;
      error = distance;
      offset = t * Math.hypot(dx, dz);
    }
  }
  const next = path[index + 1] ?? path[index];
  const behind = (next[0] - x) * Math.sin(a) + (next[1] - z) * Math.cos(a) < -5;
  const [X, Z] = path.at(-1)!;
  const arrived =
    Math.hypot(X - x, Z - z) < 18 && Math.abs(y - heights.at(-1)!) < 2;
  return { index, offset, error, behind, arrived };
}
export type Arrow = {
  x: number;
  z: number;
  y: number;
  angle: number;
  pitch: number;
};
export function trail(
  { path, heights }: Course,
  index: number,
  offset: number,
) {
  const marks: Arrow[] = [];
  let ahead = 0;
  // Anchor arrows to the road so they stay still as the camera moves.
  for (let i = index; i + 1 < path.length && ahead < 96; i++) {
    const [x, z] = path[i],
      dx = path[i + 1][0] - x,
      dz = path[i + 1][1] - z,
      dy = heights[i + 1] - heights[i];
    const length = Math.hypot(dx, dz);
    for (
      let d = Math.max(0, Math.ceil((6 + offset - ahead) / 9) * 9);
      d < length && ahead + d - offset < 96;
      d += 9
    ) {
      if (
        marks.length &&
        Math.hypot(
          marks.at(-1)!.x - x - (d * dx) / length,
          marks.at(-1)!.z - z - (d * dz) / length,
        ) < 5
      )
        continue;
      const t = d / length;
      marks.push({
        x: x + t * dx,
        z: z + t * dz,
        y: heights[i] + t * dy,
        angle: Math.atan2(dx, dz),
        pitch: -Math.atan2(dy, length),
      });
    }
    ahead += length - offset;
    offset = 0;
  }
  return marks;
}

export function cornerSpeed(turn: number) {
  return Math.max(7, 9 / Math.abs(turn));
}

export function instruction(
  path: Point[],
  index: number,
  car: Pick<Car, "p" | "a" | "v">,
) {
  const [x, z] = car.p,
    [u, v] = path[index],
    [X, Z] = path[index + 1];
  const delta = Math.atan2(X - u, Z - v) - car.a;
  const angle = Math.atan2(Math.sin(delta), Math.cos(delta));
  const direction = (turn: number) =>
    Math.abs(turn) > 2.6 ? "↶ U-turn" : turn > 0 ? "↰ Left" : "↱ Right";
  // Projection can switch streets while the car still faces the far wall.
  if (Math.abs(angle) > 0.83) return direction(angle) + " now";
  const corner = bend(path, index, [x, z]);
  if (!corner) return "↑ Continue";
  const target = cornerSpeed(corner.turn);
  // Allow for reaction time and the distance covered while turning in.
  const slow =
    car.v > target + 1 &&
    corner.distance < 8 + 0.85 * car.v + (car.v ** 2 - target ** 2) / 19;
  return (
    (slow ? "Brake · " : "") +
    direction(corner.turn) +
    (corner.distance < Math.max(6, car.v * 0.65)
      ? " now"
      : " in " + Math.round(corner.distance) + " m")
  );
}
