import type { Driver } from "./game.ts";

// Positions are metres along the lap. The road markings, map and simulation
// all use the same lane centers, including the alternating polar gate.
export const sectors = [
  { name: "Lantern Market", start: 460, end: 504, hint: "Left then right", sites: [156, 462, 508, 832] },
  { name: "Cooling Works", start: 558, end: 558, hint: "Either outer lane", sites: [204, 420, 552, 813] },
  { name: "Prism Garden", start: 350, end: 350, hint: "Hold a ready drift", sites: [110, 340, 564, 812] },
  { name: "Signal Station", start: 488, end: 488, hint: "Jump then center", sites: [180, 284, 486, 820] },
  { name: "Lock Channel", start: 480, end: 520, hint: "Stay centered", sites: [170, 395, 495, 819] },
  { name: "Polar Lights", start: 850, end: 850, hint: "Follow the light", sites: [140, 400, 618, 846] },
] as const;

export function polarLane(lap: number) {
  return lap % 2 === 0 ? -5 : 5;
}

export function sectorHint(track: number, lap: number, at: number) {
  if (track === 5) return polarLane(lap) < 0 ? "Left lane" : "Right lane";
  if (track === 0 && at >= sectors[0].start) return "Right lane";
  return sectors[track].hint;
}

// Some opponents race the marked line; the rest leave space for overtaking.
export function sectorLine(track: number, lap: number, at: number, index: number, relayMark: number) {
  const {start, end} = sectors[track];
  if (at < (track === 3 ? relayMark - 58 : start - 65) || at >= end) return;
  switch (track) {
    case 0: return {x: at < start ? -5 : 5, drift: false};
    case 1: return {x: index % 2 ? -6 : 6, drift: false};
    case 2: return {x: at < start - 17 ? 4 : -6, drift: at >= start - 17};
    case 3: return {x: 0, drift: at >= relayMark - 15 && at < relayMark + 1};
    case 4: return {x: 0, drift: false};
    case 5: return {x: polarLane(lap), drift: false};
  }
}

export function sectorRun(car: Driver, track: number, lap: number, from: number, at: number, ready: boolean) {
  const {start, end} = sectors[track];
  if (at < start || from >= end) return false;
  const valid = !car.flight && !car.braking && !car.stun && car.v >= 17 && at > from && at - from < 2;
  if (from < start) {
    if (car.sectorLap === lap) return false;
    // A missed approach cannot be farmed by reversing across the same strip.
    car.sectorLap = lap;
    car.sectorOpen = false;
    if (!valid) return false;
    switch (track) {
      case 0: car.sectorOpen = Math.abs(car.x + 5) <= 3; break;
      case 1: return Math.abs(Math.abs(car.x) - 6) <= 2.5;
      case 2: return ready;
      case 3: return car.relayLap === lap && Math.abs(car.x) <= 3;
      case 4: car.sectorOpen = Math.abs(car.x) <= 3; break;
      case 5: return Math.abs(car.x - polarLane(lap)) <= 3;
    }
  }
  if (car.sectorLap !== lap || !car.sectorOpen) return false;
  if (!valid || (track === 4 && Math.abs(car.x) > 3)) car.sectorOpen = false;
  if (at >= end && car.sectorOpen) {
    car.sectorOpen = false;
    return track === 4 || Math.abs(car.x - 5) <= 3;
  }
  return false;
}
