import { tracks, type Driver, type State } from "./game.ts";
import { linkTicks } from "./challenges.ts";

export const tiles = [315, 525, 830];
export const lines = [
  0b001001001, 0b010010010, 0b100100100, 0b100010001, 0b001010100, 7, 56, 448,
];
export const effects = {
  catchup: "Catch-up boost",
  none: "No modifier",
  boost: "Launch boost",
  shield: "Shield",
  drag: "Heavy start",
};
export type Effect = keyof typeof effects;
export type Run = {
  earned?: boolean;
  slowedUntil?: number;
  board: number;
  next: number;
  bingo: boolean;
  linked: boolean;
  sprint: boolean;
  effect: Effect;
  notice: string;
  until: number;
};
export type Standing = {
  id: string;
  name: string;
  points: number;
  gained: number;
  board: number;
  lines: number;
  wins: number;
  links: number;
  duels: number;
  drifts: number;
};
export type Choice = { track: number; effect: Effect; target: string };
export type Break = {
  lap: number;
  protectedId: string;
  mode: "host" | "vote";
  version: number;
  remaining: number;
  picks: Record<string, Choice>;
  result: Choice;
  eligible: string[];
  targets: string[];
};
export type Cup = {
  race: number;
  total: number;
  standings: Standing[];
  pause?: Break;
  launch?: string;
  resume?: number;
  stage: number;
};
export function trailing(targets: string[]) {
  return targets.slice(0, targets.length >= 4 ? 2 : targets.length >= 2 ? 1 : 0);
}
export function defaultEffect(targets: string[]): Effect {
  return targets.length > 1 ? "catchup" : "none";
}
export function targeted(effect: string) {
  return effect !== "none" && effect !== "catchup";
}

export function applyEffect(c: Driver, effect: Effect, t = 0) {
  if (effect === "boost") c.boost = Math.max(c.boost, 75);
  if (effect === "shield") c.shield = Math.max(c.shield, 480);
  if (effect === "drag") {
    c.boost = 0;
    c.stun = Math.max(c.stun, 105);
    c.run!.slowedUntil = t + 105;
  }
}

export function newRun(board: number): Run {
  return {
    board,
    next: 0,
    bingo: false,
    linked: false,
    sprint: false,
    effect: "none",
    notice: "",
    until: 0,
  };
}
function tell(c: Driver, t: number, notice: string) {
  c.run!.notice = notice;
  c.run!.until = t + 90;
}
export function tileCrossing(
  g: State,
  c: Driver,
  prev: number,
  length: number,
) {
  const r = c.run!;
  if (r.bingo || r.next >= g.cfg.laps * 3) return;
  const row = r.next % 3,
    at = tiles[row] + Math.floor(r.next / 3) * length;
  if (c.s < at) return;
  r.next++;
  if (prev >= at || c.flight || c.s - prev > 2) return;
  if (Math.abs(c.x) > 9) {
    if (!c.shield) {
      c.stun = Math.max(c.stun, 24);
      tell(c, g.t, "Miss · 0.4s slow");
    }
    return;
  }
  const bit = 1 << (row * 3 + (c.x < -3 ? 0 : c.x > 3 ? 2 : 1));
  if (r.board & bit) {
    tell(c, g.t, "Already marked");
    return;
  }
  r.board |= bit;
  if (lines.some((line) => (r.board & line) === line)) {
    r.bingo = true;
    c.boost = Math.max(c.boost, 100);
    tell(c, g.t, "Line! Turbo + 2 pts");
  } else tell(c, g.t, "Tile claimed");
}
export function rewards(g: State) {
  for (const c of g.cars) {
    const r = c.run!,
      side = c.side!;
    if (!r.linked && side.link === linkTicks) {
      r.linked = true;
      c.shield = Math.max(c.shield, 300);
      tell(c, g.t, side.solo ? "Clean line · Shield" : "Team shield · 5s");
    }
    if (!r.sprint && side.outcome === "win") {
      r.sprint = true;
      c.boost = Math.max(c.boost, 75);
      tell(c, g.t, "Sprint won · Turbo");
    }
    if (r.earned && g.t === 0) {
      c.shield = Math.max(c.shield, 300);
      tell(c, g.t, "Ace · 5s shield");
    }
  }
}

export function scoreRace(cup: Cup, order: Driver[]) {
  for (const s of cup.standings) s.gained = 0;
  order.forEach((c, i) => {
    let s = cup.standings.find((s) => s.id === c.id);
    if (!s) {
      s = {
        id: c.id,
        name: c.name,
        points: 0,
        gained: 0,
        board: 0,
        lines: 0,
        wins: 0,
        links: 0,
        duels: 0,
        drifts: 0,
      };
      cup.standings.push(s);
    }
    const r = c.run!;
    s.board = r.bingo ? 0 : r.board;
    if (!c.finish) return;
    s.gained = [12, 10, 8, 6, 5, 4, 3, 2][i] + c.score + (r.bingo ? 2 : 0);
    s.points += s.gained;
    if (i === 0) s.wins++;
    if (r.bingo) s.lines++;
    if (r.linked && !c.side?.solo) s.links++;
    if (r.sprint && !c.side?.solo) s.duels++;
    if (c.side?.drift) s.drifts++;
  });
  cup.standings.sort(
    (a, b) => b.points - a.points || b.wins - a.wins || b.lines - a.lines,
  );
}

export function validPick(p: Choice, targets: string[]) {
  return (
    p &&
    Number.isInteger(p.track) &&
    p.track >= 0 &&
    p.track < tracks.length &&
    typeof p.effect === "string" &&
    Object.hasOwn(effects, p.effect) &&
    (targeted(p.effect) ? targets.includes(p.target) : p.target === "")
  );
}
export function tally(p: Break, fallback: number): Choice {
  // Vote on an effect and recipient together, so no one gets an unrequested penalty.
  const votes = Object.values(p.picks);
  function winner<T>(items: T[], tie: T) {
    const counts = new Map<T, number>();
    for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
    const sorted = [...counts].sort((a, b) => b[1] - a[1]);
    return sorted.length && sorted[0][1] !== sorted[1]?.[1]
      ? sorted[0][0]
      : tie;
  }
  const track = winner(
    votes.map((v) => v.track),
    fallback,
  );
  const action = winner(
    votes.map((v) => `${v.effect}:${v.target}`),
    "",
  );
  const choice = votes.find((v) => `${v.effect}:${v.target}` === action);
  return {
    track,
    effect: choice?.effect ?? defaultEffect(p.targets),
    target: choice?.target ?? "",
  };
}
