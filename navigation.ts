import { shortcuts, type Driver } from "./game.ts";
import { sunGates } from "./sun.ts";

// Allow time to read the call and steer from the center to the shoulder.
// Retain the short-range cue when coasting, without calling gates in reverse.
export function nextLandmark(track: number, at: number, car: Driver, includeSun = true) {
  if (car.v < 0 || car.finish || car.flight) return;
  const ahead = Math.max(47, car.v * 1.65);
  const shortcut = shortcuts[track].find(r => r.s > at && r.s - at <= ahead);
  if (includeSun) {
    const sun = sunGates[track].find((r, i) =>
      !((car.sun ?? 0) & (1 << i)) && r.s > at && r.s - at <= Math.max(62, ahead));
    if (sun && (!shortcut || sun.s < shortcut.s)) return { kind: "sun", ...sun } as const;
  }
  return shortcut;
}
