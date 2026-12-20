import type { Driver } from "./game.ts";

export const sunGates = [
  [
    { s: 110, x: -5 },
    { s: 410, x: 5 },
    { s: 726, x: 0 },
  ],
  [
    { s: 85, x: 5 },
    { s: 385, x: 0 },
    { s: 750, x: -5 },
  ],
  [
    { s: 76, x: 0 },
    { s: 288, x: -5 },
    { s: 600, x: 5 },
  ],
  [{ s: 74, x: 0 }, { s: 255, x: 5 }, { s: 620, x: -5 }],
  [{ s: 108, x: 5 }, { s: 451, x: -5 }, { s: 735, x: 0 }],
  [{ s: 94, x: -5 }, { s: 366, x: 5 }, { s: 595, x: 0 }],
];

export function collectSun(
  car: Driver,
  previous: number,
  track: number,
  length: number,
) {
  // Only driving through an arch counts; no reverse, jumps or teleport credit.
  if (car.sun === 7 || car.flight || car.s <= previous || car.s - previous > 2)
    return;
  const lap = Math.floor(car.s / length) * length;
  for (const [i, gate] of sunGates[track].entries()) {
    if (
      previous < lap + gate.s &&
      car.s >= lap + gate.s &&
      Math.abs(car.x - gate.x) <= 3.5
    )
      car.sun = (car.sun ?? 0) | (1 << i);
  }
}
export function suns(mask = 0) {
  return (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1);
}
