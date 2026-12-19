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
export const tracks = ["Moonlit Quay", "Ember Sound", "Glass Islands"];
export const length = 900;
export const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));
function rawPoint(s: number, track: number) {
  const a = (s / length) * Math.PI * 2,
    r =
      135 +
      [18, 25, 16][track] * Math.sin((track + 3) * a) +
      9 * Math.cos(2 * a);
  return { x: r * Math.sin(a), z: r * Math.cos(a) };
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
export function pose(s: number, x: number, track: number) {
  const p = point(s, track),
    q = point(s + 1, track),
    back = point(s - 1, track),
    a = Math.atan2(q.x - back.x, q.z - back.z);
  return { x: p.x - x * Math.cos(a), z: p.z + x * Math.sin(a), a };
}
export function bend(s: number, t: number) {
  let d = pose(s + 7, 0, t).a - pose(s, 0, t).a;
  return Math.sin(d);
}
export type Mode = "kart" | "tanks";
export type Settings = {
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
    track: int("track", 2),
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
  id: string;
  name: string;
  play: boolean;
  ready: boolean;
  bot?: boolean;
};
export type Driver = Member & {
  x: number;
  s: number;
  v: number;
  a: number;
  boost: number;
  charge: number;
  item: string;
  pick: number;
  cool: number;
  finish: number;
  score: number;
  stun: number;
  braking: boolean;
  steering: number;
  stopped: number;
  firing: boolean;
  shield: number;
  immunity: number;
};
export type State = {
  cfg: Settings;
  t: number;
  cars: Driver[];
  shots: { x: number; s: number; a: number; id: string }[];
  done: boolean;
  event: string;
  until: number;
};
export function start(cfg: Settings, members: Member[]): State {
  const all = members.filter((m) => m.play);
  for (let i = 0; i < cfg.bots && all.length < 8; i++)
    all.push({
      id: `bot${i}`,
      name: ["Pip", "Moss", "Echo", "Volt", "Luna", "Rook", "Koi"][i],
      bot: true,
      ready: true,
      play: true,
    });
  const cars = all.map((m, i) => {
    const a = (i * Math.PI * 2) / all.length,
      tank = cfg.game === "tanks";
    return {
      ...m,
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
      pick: 0,
      cool: 0,
      finish: 0,
      score: 0,
      stun: 0,
    };
  });
  return { cfg, t: -180, cars, shots: [], done: false, event: "", until: 0 };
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
export function drive(c: Driver, u: Input, cfg: Settings) {
  // 60 Hz simulation. Ease into a turn; unwind faster when counter-steering.
  const curve = bend(c.s, cfg.track),
    off = Math.abs(c.x) > 9;
  c.steering += (u.turn - c.steering) * (u.turn * c.steering <= 0 ? 0.32 : 0.2);
  c.braking = u.gas < -0.05;
  const slip = u.drift && c.v > 14 && !c.braking && !off && c.stun <= 0;
  if (slip) {
    if (Math.abs(c.steering) > 0.2)
      c.charge = Math.min(100, c.charge + 1.6 * Math.abs(c.steering));
    else c.charge = Math.max(0, c.charge - 0.35);
  } else {
    if (!u.drift && !c.braking && !off && c.stun <= 0 && c.charge > 32)
      c.boost = Math.max(c.boost, c.charge >= 75 ? 65 : 38);
    c.charge = 0;
  }
  if (c.braking) {
    c.boost = 0;
    if (c.v > 0) c.v = Math.max(0, c.v + u.gas * 0.88);
    else if (++c.stopped > 22) c.v = Math.max(-8, c.v + u.gas * 0.24);
  } else {
    c.stopped = 0;
    const top = c.stun > 0 ? 22 : off ? 26 : c.boost > 0 ? 58 : 42;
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
  const lateral = c.steering * (slip ? 15 : 11.5) * grip;
  const push =
    clamp((curve * c.v * Math.abs(c.v)) / 42, -10, 10) * (slip ? 0.52 : 0.85);
  c.x = clamp(c.x + (lateral + push) / 60, -10, 10);
  c.s = Math.max(-15, c.s + c.v / 60);
  c.a += (c.steering * grip * (slip ? 0.47 : 0.19) - c.a) * 0.24;
}
function tank(g: State, c: Driver, u: Input) {
  if (c.stun > 0) return;
  c.a += u.turn * 0.054;
  c.v = u.gas * 0.24;
  c.x = clamp(c.x + Math.sin(c.a) * c.v, -34, 34);
  c.s = clamp(c.s + Math.cos(c.a) * c.v, -34, 34);
  if (u.fire && c.cool <= 0) {
    g.shots.push({ x: c.x, s: c.s, a: c.a, id: c.id });
    c.cool = 32;
  }
}
function ai(g: State, c: Driver, i: number): Input {
  if (g.cfg.game === "tanks") {
    const other = g.cars[(i + 1) % g.cars.length],
      a = Math.atan2(other.x - c.x, other.s - c.s) - c.a;
    return {
      ...idle,
      turn: clamp(Math.atan2(Math.sin(a), Math.cos(a)) * 6, -1, 1),
      gas: 0.34,
      fire: Math.cos(a) > 0.99,
    };
  }
  return {
    ...idle,
    gas: 0.67 + 0.12 * g.cfg.difficulty + 0.06 * Math.sin(i + g.t / 130),
    turn: clamp(
      (((i % 3) - 1) * 3 - c.x) * 0.5 - bend(c.s, g.cfg.track) * 2,
      -1,
      1,
    ),
    fire: !!c.item && g.t % 23 === i,
  };
}
export function tick(g: State, inputs: Map<string, Input>) {
  if (g.done || ++g.t < 0) return;
  const { cfg, cars } = g;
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
    drive(c, u, cfg);
    if (cfg.chaos && c.s > c.pick * 150 + 65) {
      if (!c.item) {
        const behind = cars.some((b) => b.s - c.s > 40);
        c.item = behind
          ? "Boost"
          : ["Boost", "Pulse", "Shield", "Boost"][(c.pick + i) % 4];
      }
      c.pick++;
    }
    if (c.item && u.fire && !c.firing && !c.braking) {
      const targets = cars.filter(
        (b) =>
          b !== c && !b.finish && Math.abs(b.s - c.s) < 35 && b.immunity <= 0,
      );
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
            if (b.shield > 0) b.shield = 0;
            else {
              b.stun = 45;
              b.boost = 0;
            }
            b.immunity = 120;
          }
        announce(g, `${c.name} · ${c.item}`);
        c.item = "";
      }
    }
    c.firing = u.fire;
    for (const b of cars.slice(0, i))
      if (!b.finish && Math.abs(c.s - b.s) < 3 && Math.abs(c.x - b.x) < 2) {
        const dx = c.x > b.x ? 0.15 : -0.15;
        c.x = clamp(c.x + dx, -10, 10);
        b.x = clamp(b.x - dx, -10, 10);
      }
    if (c.s >= cfg.laps * length) {
      c.finish = g.t;
      announce(g, `${c.name} finished!`);
    }
  }
  g.shots = g.shots.filter((p) => {
    p.x += Math.sin(p.a) * 0.7;
    p.s += Math.cos(p.a) * 0.7;
    const hit = cars.find(
      (c) =>
        c.id !== p.id && c.stun <= 0 && Math.hypot(p.x - c.x, p.s - c.s) < 2,
    );
    if (hit) {
      const shooter = cars.find((c) => c.id === p.id)!;
      shooter.score++;
      hit.stun = 60;
      announce(g, `${shooter.name} tagged ${hit.name}`);
      return false;
    }
    return Math.max(Math.abs(p.x), Math.abs(p.s)) < 36;
  });
  const first = Math.min(...cars.map((c) => c.finish || Infinity));
  g.done =
    cfg.game === "tanks"
      ? g.t >= 5400 || cars.some((c) => c.score >= 10)
      : cars.every((c) => c.finish > 0) || g.t - first > 1200 || g.t >= 18000;
}
