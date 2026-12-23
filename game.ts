import { challenges, newSide, type Side } from "./challenges.ts";
import { collectSun } from "./sun.ts";
import { sectorLine, sectorRun } from "./sectors.ts";
import { botDesigns, botNames, paints } from "./designs.ts";
import {
  applyEffect,
  rewards,
  tileCrossing,
  type Run,
  type Cup,
} from "./cup.ts";
export const colors = [
  "#40f7df",
  "#ff7655",
  "#ffda64",
  "#9f93ff",
  "#ff7dc8",
  "#8eda60",
  "#55adff",
  "#ffb278",
];
export const circuits = [
  { name: "Moonlit Quay", perk: "Slipstream", tip: "Cross the tunnel exit in the center lane for turbo.", tunnel: 345 },
  { name: "Ember Sound", perk: "Afterburner", tip: "Take the left slingshot for a longer landing boost.", tunnel: 444 },
  { name: "Glass Islands", perk: "Crystal drift", tip: "Drift through bends to charge your turbo twice as fast.", tunnel: 501 },
  { name: "Relay Heights", perk: "Twin launch", tip: "Hold drift on the pink strip to launch. One follower can jump for 2 seconds.", tunnel: 516 },
  { name: "Tidal Vault", perk: "Undertow", tip: "Stay between the red lights inside the tunnel. The edges drain speed.", tunnel: 342 },
  { name: "Aurora Knot", perk: "Prism shield", tip: "Take either rift for a five-second shield against pulses.", tunnel: 735 },
];
export const tracks = circuits.map(c => c.name);
export const courseVersion = 5;
export const length = 900;
export const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));
const layouts = [
  [153, 111, 21, 12, 3],
  [122, 147, 25, -13, 2],
  [139, 128, -18, 10, 4],
];
function rawPoint(s: number, track: number) {
  const a = (s / length) * Math.PI * 2;
  // Mirror the two halves so the overpass and underpass meet at 1/4 and 3/4 lap.
  if (track === 3) return { x: 155 * Math.cos(a), z: 84 * Math.sin(2 * a) };
  if (track === 4) return { x: 74 * Math.sin(2 * a) + 13 * Math.sin(4 * a), z: -165 * Math.cos(a) };
  if (track === 5) {
    const u = 154 * Math.cos(a) + 7 * Math.cos(5 * a), v = 82 * Math.sin(2 * a);
    return { x: u - v, z: u + v };
  }
  const [width, depth, bay, sweep, rhythm] = layouts[track];
  return {
    x: width * Math.sin(a) + bay * Math.sin(rhythm * a),
    z: depth * Math.cos(a) + sweep * Math.sin(2 * a) + (track === 2 ? 6 : 10) * Math.cos(3 * a),
  };
}
// Reparameterize by distance so the same speed doesn't surge on the lobes.
const paths = tracks.map((_, track) => {
  const steps = length * 4,
    arc = [0];
  let prev = rawPoint(0, track);
  for (let i = 1; i <= steps; i++) {
    const p = rawPoint(i / 4, track);
    arc.push(arc[i - 1] + Math.hypot(p.x - prev.x, p.z - prev.z));
    prev = p;
  }
  const scale = length / arc[steps];
  let i = 1;
  return Array.from({ length: steps }, (_, j) => {
    const distance = j / 4 / scale;
    while (arc[i] < distance) i++;
    const p = rawPoint(
      (i - 1 + (distance - arc[i - 1]) / (arc[i] - arc[i - 1])) / 4,
      track,
    );
    return { x: p.x * scale, z: p.z * scale };
  });
});
export function point(s: number, track: number) {
  const path = paths[track],
    pos = (((s % length) + length) % length) * 4,
    i = Math.floor(pos),
    f = pos - i;
  const p = path[i],
    q = path[(i + 1) % path.length];
  return { x: p.x + (q.x - p.x) * f, z: p.z + (q.z - p.z) * f };
}
export function elevation(s: number, track: number) {
  if (track < 3) return 0;
  const d = Math.abs(((s % length + length) % length) - length / 4);
  return 7 * (1 + Math.cos(Math.PI * clamp((d - 33) / 93, 0, 1)));
}
export function pose(s: number, x: number, track: number) {
  const p = point(s, track),
    q = point(s + 1, track),
    back = point(s - 1, track),
    a = Math.atan2(q.x - back.x, q.z - back.z);
  return { x: p.x - x * Math.cos(a), y: elevation(s, track), z: p.z + x * Math.sin(a), a };
}
export function bend(s: number, t: number) {
  let d = pose(s + 7, 0, t).a - pose(s, 0, t).a;
  return Math.sin(d);
}
export function mapVector(x: number, z: number, heading: number | null) {
  if (heading === null) return { x, y: z };
  const cos = Math.cos(heading),
    sin = Math.sin(heading);
  return { x: -x * cos + z * sin, y: -x * sin - z * cos };
}
export const roadEdge = 9;
export const driftReady = 32, driftGold = 75;
export const driftMinSpeed = 14;
export function driftTier(c: Driver) {
  if (c.finish || c.flight || c.stun > 0 || c.braking || Math.abs(c.x) > roadEdge)
    return "idle";
  return c.charge >= driftGold ? "gold" : c.charge >= driftReady ? "ready" : "idle";
}
export const shoulder = 14;
export const pickupReset = 330;
export const pickups = [46, 183, 339, 496, 644, 793].flatMap((s) =>
  [-6, 0, 6].map((x) => ({ s, x })),
);
export const shortcuts = [
  [
    { kind: "portal", s: 225, x: -11.8, distance: 45, exit: -4 },
    { kind: "cannon", s: 565, x: 12, distance: 56, exit: -2 },
  ],
  [
    { kind: "cannon", s: 153, x: -12, distance: 60, exit: 2 },
    { kind: "portal", s: 615, x: 11.8, distance: 48, exit: 4 },
  ],
  [
    { kind: "portal", s: 145, x: 11.8, distance: 47, exit: 4 },
    { kind: "cannon", s: 405, x: -12, distance: 58, exit: 2 },
    { kind: "portal", s: 723, x: -11.8, distance: 45, exit: -4 },
  ],
  [
    { kind: "portal", s: 120, x: 12, distance: 51, exit: 3 },
    { kind: "cannon", s: 741, x: -12, distance: 66, exit: 0 },
  ],
  [
    { kind: "cannon", s: 204, x: 12, distance: 65, exit: -3 },
    { kind: "portal", s: 333, x: -12, distance: 74, exit: 0 },
    { kind: "cannon", s: 541, x: -12, distance: 64, exit: 4 },
  ],
  [
    { kind: "portal", s: 165, x: -12, distance: 56, exit: -3 },
    { kind: "cannon", s: 435, x: 12, distance: 68, exit: 2 },
    { kind: "portal", s: 705, x: 12, distance: 47, exit: 3 },
  ],
] as const;
export const relayMark = 390, tunnelLength = 54;
export const flightTicks = 54;
// First entrance is a concealed cannon run, second is a shorter open jump.
export const secrets = [
  { name: "Smuggler’s Pier", jump: "Wake jump", s: 93, side: -1, pad: 669, height: 24 },
  { name: "Magma Chamber", jump: "Blast vent", s: 249, side: -1, pad: 705, height: 38 },
  { name: "Prism Hollow", jump: "Shard spring", s: 210, side: 1, pad: 630, height: 32 },
  { name: "Signal Conduit", jump: "Maglev kick", s: 255, side: -1, pad: 594, height: 29 },
  { name: "Pressure Lock", jump: "Geyser", s: 705, side: 1, pad: 78, height: 36 },
  { name: "Star Chamber", jump: "Comet tail", s: 231, side: -1, pad: 525, height: 42 },
];
export const boreLength = 48, boreTicks = 48, fullCharge = 60;
export function secretEntries(track: number) {
  const {s, pad, side} = secrets[track];
  return [{s, x:side*12}, {s:pad, x:-side*12}];
}
const entrances = secrets.map((_,t) => secretEntries(t));
export function borePose(progress: number, track: number, offset = 0) {
  const {s, side} = secrets[track];
  const v = clamp(progress, 0, 1);
  const p = pose(s + v*boreLength, side*(12+12*Math.sin(v*Math.PI/2)) + offset, track);
  p.y += 6*v*v;
  return p;
}
export function shotRange(power: number) {
  return 60 + Math.round(54 * power / fullCharge);
}
export type Item = "Boost" | "Pulse" | "Shield";
export type CueKind =
  | Item
  | "pickup"
  | "drift"
  | "hit"
  | "block"
  | "portal"
  | "arrive"
  | "cannon"
  | "land"
  | "emptyPulse"
  | "sector"
  | "lap";
export type Cue = {
  id: number;
  t: number;
  kind: CueKind;
  who: string;
  s: number;
  x: number;
  item?: Item;
};
export type Mode = "kart" | "tanks";
export type Settings = {
  races?: number;
  vote?: boolean;
  lapBreaks?: boolean;
  game: Mode;
  track: number;
  laps: number;
  bots: number;
  difficulty: number;
  chaos: boolean;
};
export function settings(v: any, game: Mode): Settings {
  const int = (k: string, max: number, min = 0) =>
    Number.isInteger(v?.[k]) ? clamp(v[k], min, max) : min;
  return {
    game,
    races: game === "kart" && [3, 5].includes(v?.races) ? v.races : 1,
    vote: game === "kart" && v?.vote === true,
    lapBreaks: game === "kart" && v?.lapBreaks === true,
    track: int("track", tracks.length - 1),
    laps: int("laps", 5, 1),
    bots: int("bots", 7),
    difficulty: int("difficulty", 2),
    chaos: !!v?.chaos,
  };
}
export type Input = {
  turn: number;
  gas: number;
  drift: boolean;
  fire: boolean;
};
export const idle: Input = { turn: 0, gas: 0, drift: false, fire: false };
export function controls(v: any): Input {
  const axis = (n: number) => (Number.isFinite(n) ? clamp(n, -1, 1) : 0);
  return {
    turn: axis(v?.turn),
    gas: axis(v?.gas),
    fire: !!v?.fire,
    drift: !!v?.drift,
  };
}
export type Member = {
  localTo?: string;
  design?: number;
  id: string;
  name: string;
  play: boolean;
  ready: boolean;
  bot?: boolean;
};
export const secondSeat = (host: string) => `${host}:p2`;
export function kartColor(member: Member, index: number) {
  return member.design === undefined ? colors[index] : paints[member.design % 3];
}
export type Driver = Member & {
  run?: Run;
  side?: Side;
  sun?: number;
  x: number;
  s: number;
  v: number;
  a: number;
  boost: number;
  charge: number;
  item: Item | "";
  cool: number;
  finish: number;
  sectorLap?: number;
  sectorOpen?: boolean;
  relayLap?: number;
  score: number;
  stun: number;
  braking: boolean;
  steering: number;
  stopped: number;
  firing: boolean;
  shield: number;
  immunity: number;
  warp: number;
  lapStart: number;
  lastLap: number;
  bestLap: number;
  found?: number;
  flight?: { t: number; s: number; x: number; distance: number; exit: number;
    kind?: "bore" | "shot" | "jump"; power?: number; released?: boolean };
};
export type State = {
  relay?: { owner: string; until: number; entry: number };
  cup?: Cup;
  cfg: Settings;
  t: number;
  cars: Driver[];
  shots: { x: number; s: number; a: number; id: string }[];
  done: boolean;
  event: string;
  until: number;
  boxes: number[];
  cues: Cue[];
  cueId: number;
};
export function start(cfg: Settings, members: Member[], bots = botDesigns()): State {
  const all = members.filter((m) => m.play);
  for (let i = 0; i < cfg.bots && all.length < 8; i++)
    all.push({
      id: `bot${i}`,
      name: botNames[i],
      design: cfg.game === "kart" ? bots[i] : undefined,
      bot: true,
      ready: true,
      play: true,
    });
  const cars = all.map((m, i): Driver => {
    const a = (i * Math.PI * 2) / all.length,
      tank = cfg.game === "tanks";
    return {
      ...m,
      side: tank ? undefined : newSide(),
      x: tank ? Math.sin(a) * 26 : i % 2 ? 3 : -3,
      s: tank ? Math.cos(a) * 26 : -Math.floor(i / 2) * 4,
      v: 0,
      a: tank ? a + Math.PI : 0,
      braking: false,
      steering: 0,
      stopped: 0,
      firing: false,
      shield: 0,
      immunity: 0,
      boost: 0,
      charge: 0,
      item: "",
      cool: 0,
      finish: 0,
      score: 0,
      stun: 0,
      warp: 0,
      lapStart: 0,
      lastLap: 0,
      bestLap: 0,
    };
  });
  return {
    cfg,
    t: -180,
    cars,
    shots: [],
    done: false,
    event: "",
    until: 0,
    boxes: cfg.game === "kart" && cfg.chaos ? pickups.map(() => 0) : [],
    cues: [],
    cueId: 0,
  };
}
export function ranking(g: State) {
  return [...g.cars].sort((a, b) =>
    g.cfg.game === "tanks"
      ? b.score - a.score
      : a.finish || b.finish
        ? (a.finish || Infinity) - (b.finish || Infinity)
        : b.s - a.s,
  );
}
function announce(g: State, event: string) {
  g.event = event;
  g.until = g.t + 105;
}
function cue(g: State, c: Driver, kind: CueKind, item?: Item) {
  // Repeated failed shots should neither drown out other cues nor grow
  // a broadcast beyond the 32 KiB transport limit.
  if (
    kind === "emptyPulse" &&
    g.cues.some((e) => e.who === c.id && e.kind === kind && g.t - e.t < 36)
  )
    return;
  if (g.cues.length >= 96) g.cues.shift();
  g.cues.push({ id: ++g.cueId, t: g.t, kind, who: c.id, s: c.s, x: c.x, item });
}
function advanceFlight(g: State, c: Driver, u: Input) {
  const flight = c.flight!;
  if (flight.kind === "bore") {
    const ticks = g.t - flight.t;
    const progress = Math.min(1, ticks / boreTicks);
    if (!u.drift) flight.released = true;
    if (!flight.released) flight.power = Math.min(fullCharge, ticks);
    flight.exit = clamp(flight.exit + u.turn * .28, -7, 7);
    c.s = flight.s + boreLength * progress;
    c.v = progress < 1 ? 60 : 0;
    if (ticks >= boreTicks && (flight.released || ticks >= fullCharge + 12)) {
      c.flight = {kind:"shot", t:g.t, s:c.s, x:c.x, distance:shotRange(flight.power!), exit:flight.exit};
      cue(g,c,"cannon");
    }
    return;
  }
  const age = Math.min(1, (g.t - flight.t) / flightTicks);
  c.s = flight.s + flight.distance * age;
  c.x = flight.x + (flight.exit - flight.x) * age * age;
  c.v = flight.distance * (60 / flightTicks);
  c.a *= 0.88;
  if (age === 1) {
    if (flight.kind) c.v = Math.min(c.v, 58);
    c.flight = undefined;
    c.boost = Math.max(c.boost, g.cfg.track === 1 ? 95 : 34);
    c.immunity = Math.max(c.immunity, 32);
    cue(g, c, "land");
  }
}
export function drive(c: Driver, u: Input, cfg: Settings) {
  // 60 Hz simulation. Ease into a turn; unwind faster when counter-steering.
  const curve = bend(c.s, cfg.track),
    off = Math.abs(c.x) > roadEdge;
  c.steering += (u.turn - c.steering) * (u.turn * c.steering <= 0 ? 0.35 : 0.22);
  c.braking = u.gas < -0.05;
  let release = 0;
  const slip = u.drift && c.v > driftMinSpeed && !c.braking && !off && c.stun <= 0;
  if (slip) {
    if (Math.abs(c.steering) > 0.2)
      c.charge = Math.min(100, c.charge + (cfg.track === 2 ? 3.2 : 1.6) * Math.abs(c.steering));
    else c.charge = Math.max(0, c.charge - 0.35);
  } else {
    const tier = driftTier(c);
    if (!u.drift && tier !== "idle") {
      release = c.charge;
      c.boost = Math.max(c.boost, tier === "gold" ? 65 : 38);
    }
    c.charge = 0;
  }
  if (c.braking) {
    c.boost = 0;
    if (c.v > 0) c.v = Math.max(0, c.v + u.gas * 0.88);
    else if (++c.stopped > 22) c.v = Math.max(-8, c.v + u.gas * 0.24);
  } else {
    c.stopped = 0;
    const top = c.stun > 0 ? 22 : c.boost > 0 ? (off ? 37 : 58) : off ? 31 : 42;
    const throttle = c.boost > 0 ? 1 : Math.max(0, u.gas);
    if (c.v < 0) c.v = Math.min(0, c.v + 0.6);
    else if (c.v > top)
      c.v = Math.max(top, c.v - (off || c.stun > 0 ? 0.66 : 0.43));
    else if (c.v > top * throttle) c.v = Math.max(top * throttle, c.v - 0.14);
    else
      c.v = Math.min(
        top * throttle,
        c.v + throttle * (c.boost > 0 ? 1.12 : 0.45 - (0.23 * c.v) / top),
      );
  }
  const grip = clamp(c.v / 9, -1, 1);
  const lateral = c.steering * (slip ? 15.75 : 12.5) * grip;
  const push =
    clamp((curve * c.v * Math.abs(c.v)) / 42, -10, 10) * (slip ? 0.52 : 0.85);
  c.x = clamp(c.x + (lateral + push) / 60, -shoulder, shoulder);
  c.s = Math.max(-15, c.s + c.v / 60);
  c.a += (c.steering * grip * (slip ? 0.47 : 0.19) - c.a) * 0.24;
  return release;
}
export const tankReload = 32;
export const battleTicks = 90 * 60;
const botReload = [210, 145, 90];
function tank(g: State, c: Driver, u: Input) {
  if (c.stun > 0) return;
  // The overhead camera looks down with +Z toward the bottom of the screen.
  c.a -= u.turn * 0.054;
  c.v = u.gas * 0.24;
  c.x = clamp(c.x + Math.sin(c.a) * c.v, -34, 34);
  c.s = clamp(c.s + Math.cos(c.a) * c.v, -34, 34);
  if (u.fire && c.cool <= 0) {
    g.shots.push({ x: c.x, s: c.s, a: c.a, id: c.id });
    c.cool = c.bot ? botReload[g.cfg.difficulty] : tankReload;
  }
}
function ai(g: State, c: Driver, i: number): Input {
  if (g.cfg.game === "tanks") {
    const level = g.cfg.difficulty;
    const other = g.cars[(i + 1) % g.cars.length],
      distance = Math.hypot(other.x - c.x, other.s - c.s),
      a = Math.atan2(other.x - c.x, other.s - c.s) - c.a;
    return {
      ...idle,
      turn: clamp(-Math.atan2(Math.sin(a), Math.cos(a)) * (3 + level * 1.5), -1, 1),
      // Keep space to aim instead of driving through a stationary opponent.
      gas: distance > 14 ? 0.24 + 0.1 * level : distance < 9 ? -0.25 : 0,
      fire: other !== c && g.t >= (3 - level) * 20 + i * 5 &&
        Math.cos(a) > 0.99 && other.immunity <= 0,
    };
  }
  const lap = Math.floor(c.s / length);
  const line = (i + lap) % 3 < g.cfg.difficulty ? sectorLine(g.cfg.track, lap, c.s % length, i, relayMark) : undefined;
  return {
    ...idle,
    drift: line?.drift ?? false,
    gas: 0.67 + 0.12 * g.cfg.difficulty + 0.06 * Math.sin(i + g.t / 130),
    turn: clamp(
      ((line?.x ?? ((i % 3) - 1) * 3) - c.x) * 0.5 - bend(c.s, g.cfg.track) * 2,
      -1,
      1,
    ),
    fire: !!c.item && g.t % 23 === i,
  };
}
export function pulseTarget(source: Driver, rival: Driver) {
  return rival !== source && !rival.finish && !rival.flight &&
    rival.immunity <= 0 && Math.abs(rival.s - source.s) < 35;
}

export function raceTicksLeft(g: State) {
  const first = Math.min(...g.cars.map(c => c.finish || Infinity));
  // The full 20-second grace period is playable, including its last tick.
  return Math.max(0, Math.min(18000, first + 1201) - g.t);
}

export function tick(g: State, inputs: Map<string, Input>) {
  if (g.done || ++g.t < 0) return;
  const { cfg, cars } = g;
  while (g.cues.length && g.cues[0].t < g.t - 85) g.cues.shift();
  for (const [i, c] of cars.entries()) {
    if (c.finish) continue;
    const u = c.bot ? ai(g, c, i) : (inputs.get(c.id) ?? idle);
    if (c.cool > 0) c.cool--;
    if (c.stun > 0) c.stun--;
    if (c.boost > 0) c.boost--;
    if (c.shield > 0) c.shield--;
    if (c.immunity > 0) c.immunity--;
    if (cfg.game === "tanks") {
      tank(g, c, u);
      continue;
    }
    const previousS = c.s;
    // A Pulse cannot be spent once the last rival has finished.
    if (c.item === "Pulse" && !cars.some(b => b !== c && !b.finish))
      c.item = "Boost";
    if (c.run && g.t === 0) applyEffect(c, c.run.effect);
    const airborne = !!c.flight;
    if (airborne) advanceFlight(g, c, u);
    else {
      const release = drive(c, u, cfg);
      if (release && (c.bot || inputs.has(c.id))) {
        cue(g, c, "drift");
        if (release >= driftGold && c.side && !c.side.drift) {
          c.side.drift = true;
          c.score++;
        }
      }
      const lapStart = Math.floor(c.s / length) * length;
      if (u.drift && !c.braking && !c.stun && c.v >= 17) {
        for (const [i, gate] of entrances[cfg.track].entries()) {
          const entry = lapStart + gate.s;
          if (previousS >= entry || c.s < entry || Math.abs(c.x - gate.x) > 2.5) continue;
          c.found = (c.found ?? 0) | (1 << i);
          c.charge = c.steering = c.a = 0;
          c.s = entry;
          c.x = gate.x;
          c.flight = i === 0
            ? {kind:"bore", t:g.t, s:entry, x:c.x, distance:boreLength, exit:0, power:0}
            : {kind:"jump", t:g.t, s:entry, x:c.x, distance:72, exit:0};
          cue(g,c,i === 0 ? "portal" : "cannon");
          break;
        }
      }
      const tunnel = lapStart + circuits[cfg.track].tunnel;
      if (cfg.track === 0 && c.v >= 17 && previousS < tunnel + tunnelLength && c.s >= tunnel + tunnelLength && Math.abs(c.x) <= 3) {
        c.boost = Math.max(c.boost, 64);
        cue(g, c, "Boost");
      }
      if (cfg.track === 4 && c.s >= tunnel && c.s < tunnel + tunnelLength && Math.abs(c.x) > 6) {
        c.v = Math.min(c.v, 24);
        c.boost = 0;
      }
      const entry = lapStart + relayMark;
      if (cfg.track === 3 && previousS < entry && c.s >= entry && c.v >= 17) {
        const shared = g.relay && g.relay.entry === entry && g.relay.until > g.t;
        if (shared ? g.relay!.owner !== c.id : u.drift) {
          c.relayLap = lapStart / length;
          g.relay = shared ? undefined : { owner: c.id, until: g.t + 120, entry };
          c.flight = { t: g.t, s: c.s, x: c.x, distance: 68, exit: 0 };
          c.charge = 0;
          cue(g, c, "cannon");
        }
      }
      for (const feature of shortcuts[cfg.track]) {
        const entry = lapStart + feature.s;
        if (
          c.v < 17 ||
          previousS > entry + 2.8 ||
          c.s < entry - 2.8 ||
          Math.abs(c.x - feature.x) > 2.9
        )
          continue;
        cue(g, c, feature.kind);
        c.charge = 0;
        if (feature.kind === "portal") {
          c.s += feature.distance;
          c.x = feature.exit;
          c.a = c.steering = 0;
          c.warp++;
          if (cfg.track === 5) c.shield = 300;
          c.boost = Math.max(c.boost, 52);
          c.immunity = Math.max(c.immunity, 48);
          cue(g, c, "arrive");
        } else {
          c.flight = {
            t: g.t,
            s: c.s,
            x: c.x,
            distance: feature.distance,
            exit: feature.exit,
          };
        }
        break;
      }
      collectSun(c, previousS, cfg.track, length);
      if (sectorRun(c, cfg.track, lapStart / length, previousS - lapStart,
        c.s - lapStart, driftTier(c) !== "idle")) {
        c.boost = Math.max(c.boost, 72);
        cue(g, c, "sector");
      }
      if (cfg.chaos && !c.item && !c.flight && c.s - previousS < 2)
        for (const [id, pad] of pickups.entries()) {
          if (g.boxes[id] > g.t || Math.abs(c.x - pad.x) > 2.65) continue;
          const s = lapStart + pad.s;
          if (
            Math.min(previousS, c.s) > s + 1.4 ||
            Math.max(previousS, c.s) < s - 1.4
          )
            continue;
          const behind = cars.some((b) => b.s - c.s > 40);
          const loot: Item[] = ["Boost", "Pulse", "Shield"];
          c.item = behind || cars.length === 1
            ? "Boost"
            : loot[(id + i + Math.floor(s / length)) % loot.length];
          g.boxes[id] = g.t + pickupReset;
          cue(g, c, "pickup", c.item);
          break;
        }
    }
    if (c.run) tileCrossing(g, c, previousS, length);
    if (c.item && u.fire && !c.firing && !c.braking && !c.flight) {
      const targets = cars.filter(b => pulseTarget(c, b));
      if (c.item !== "Pulse" || targets.length) {
        if (c.item === "Boost") {
          c.boost = 95;
          c.stun = 0;
        }
        if (c.item === "Shield") {
          c.shield = 300;
          c.stun = 0;
        }
        if (c.item === "Pulse")
          for (const b of targets) {
            if (b.shield > 0) {
              b.shield = 0;
              cue(g, b, "block");
            } else {
              b.stun = 45;
              b.boost = 0;
              cue(g, b, "hit");
            }
            b.immunity = 120;
          }
        announce(g, `${c.name} · ${c.item}`);
        cue(g, c, c.item);
        c.item = "";
      } else cue(g, c, "emptyPulse");
    }
    c.firing = u.fire;
    for (const b of cars.slice(0, i))
      if (
        !c.flight &&
        !b.flight &&
        !b.finish &&
        Math.abs(c.s - b.s) < 3 &&
        Math.abs(c.x - b.x) < 2
      ) {
        const dx = c.x > b.x ? 0.15 : -0.15;
        c.x = clamp(c.x + dx, -shoulder, shoulder);
        b.x = clamp(b.x - dx, -shoulder, shoulder);
      }
    if (
      previousS >= 0 &&
      Math.floor(previousS / length) < Math.floor(c.s / length)
    ) {
      c.lastLap = g.t - c.lapStart;
      c.bestLap = Math.min(c.bestLap || Infinity, c.lastLap);
      c.lapStart = g.t;
      if (c.s < cfg.laps * length) cue(g, c, "lap");
    }
    if (c.s >= cfg.laps * length) {
      c.finish = g.t;
      announce(g, `${c.name} finished!`);
    }
  }
  if (cfg.game === "kart") challenges(g, inputs, cfg.laps * length);
  if (g.cup) rewards(g);
  g.shots = g.shots.filter((p) => {
    p.x += Math.sin(p.a) * 0.7;
    p.s += Math.cos(p.a) * 0.7;
    const hit = cars.find(
      (c) =>
        c.id !== p.id && c.stun <= 0 && c.immunity <= 0 && Math.hypot(p.x - c.x, p.s - c.s) < 2,
    );
    if (hit) {
      const shooter = cars.find((c) => c.id === p.id)!;
      shooter.score++;
      hit.stun = 24;
      hit.immunity = 90;
      announce(g, `${shooter.name} tagged ${hit.name}`);
      return false;
    }
    return Math.max(Math.abs(p.x), Math.abs(p.s)) < 36;
  });
  g.done =
    cfg.game === "tanks"
      ? g.t >= battleTicks || cars.some((c) => c.score >= 10)
      : cars.every((c) => c.finish > 0) || raceTicksLeft(g) === 0;
}
