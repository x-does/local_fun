import { length, relayMark, shortcuts, type Driver } from "./game.ts";
import { sectorHint, sectors } from "./sectors.ts";
import { sunGates } from "./sun.ts";

export function sectorCall(track: number, car: Driver) {
  if (car.finish || car.flight || car.v < 0 || car.s < 0) return;
  const lap = Math.floor(car.s / length), at = car.s % length;
  const {name, start, end} = sectors[track];
  if (at >= end || (car.sectorLap === lap && !car.sectorOpen)) return;
  if (track === 3 && car.relayLap !== lap) {
    if (at >= relayMark) return;
    if (relayMark - at <= 65) return {name, hint: "Drift → center", distance: Math.ceil(relayMark - at)};
    return;
  }
  const distance = Math.ceil((at < start ? start : end) - at);
  if (distance > Math.max(55, car.v * 1.8)) return;
  return {name, hint: track === 3 ? "Center lane" : sectorHint(track, lap, at), distance};
}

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
