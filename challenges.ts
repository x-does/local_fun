import type { Driver, Input, State } from "./game.ts";

// Indices are stable for the whole race, including reconnects. Only the
// authority advances the challenges; renderers consume the same snapshots.
export type Side = {
  partner: number;
  rival: number;
  link: number;
  until: number;
  base: number;
  outcome: "" | "win" | "tie" | "loss" | "void";
  drift: boolean;
  solo?: boolean;
  missing?: number;
};
export const linkTicks = 120,
  duelTicks = 360;
export const paceSpeed = 40;
export const paceDistance = (paceSpeed * duelTicks) / 60;
export function newSide(): Side {
  return {
    partner: -1,
    rival: -1,
    link: 0,
    until: 0,
    base: 0,
    outcome: "",
    drift: false,
  };
}

function close(a: Driver, b: Driver) {
  return (
    Math.abs(a.s - b.s) <= 20 &&
    Math.abs(a.x - b.x) <= 10 &&
    a.v >= 22 &&
    b.v >= 22 &&
    !a.flight &&
    !b.flight &&
    !a.stun &&
    !b.stun
  );
}

// At most eight racers: search the small set of possible pairings only on
// acquisition. Prefer human teams, then total teams, then the smallest gaps.
function assign(cars: Driver[], pool: number) {
  type Match = { score: number; pair?: [number, number]; rest?: Match };
  const cache = new Map<number, Match>();
  function choose(mask: number): Match {
    if (!mask) return { score: 0 };
    const saved = cache.get(mask);
    if (saved) return saved;
    const i = 31 - Math.clz32(mask),
      a = cars[i];
    const rest = mask ^ (1 << i);
    let best = choose(rest);
    for (let j = 0; j < i; j++) {
      const b = cars[j];
      if (!(rest & (1 << j)) || !close(a, b)) continue;
      const next = choose(rest ^ (1 << j));
      const score =
        next.score +
        (!a.bot ? 10000 : !b.bot ? 1000 : 100) -
        Math.abs(a.s - b.s);
      if (score > best.score) best = { score, pair: [i, j], rest: next };
    }
    cache.set(mask, best);
    return best;
  }
  for (let m: Match | undefined = choose(pool); m?.pair; m = m.rest) {
    const [i, j] = m.pair;
    cars[i].side!.partner = j;
    cars[j].side!.partner = i;
  }
}

export function challenges(
  g: State,
  inputs: Map<string, Input>,
  finish: number,
) {
  const { cars, t } = g;
  const holdBots = t < 120 && cars.length > 1 && !cars[1].bot;
  const active = (c: Driver) => c.bot || inputs.has(c.id);
  const available = (c: Driver) =>
    !c.finish &&
    active(c) &&
    c.s >= 18 &&
    c.s < finish - 120 &&
    !c.side!.solo &&
    c.side!.partner < 0 &&
    c.side!.link < linkTicks;
  let pool = 0;
  for (let i = 0; i < cars.length; i++)
    if (available(cars[i]) && cars[i].v >= 22 && !(holdBots && cars[i].bot))
      pool |= 1 << i;
  if (pool & (pool - 1)) assign(cars, pool);
  for (const [i, a] of cars.entries()) {
    const x = a.side!,
      j = Math.max(x.partner, x.rival);
    // Unpaired racers chase a pace target for the same two reward slots.
    if (
      j < 0 &&
      !x.outcome &&
      !a.bot &&
      !a.finish &&
      active(a) &&
      (x.solo || (a.s >= (cars.length === 1 ? 35 : 270) && a.s < finish - 120))
    ) {
      x.solo = true;
      if (x.link < linkTicks) {
        x.link =
          a.v >= 30 && Math.abs(a.x) <= 9 && !a.flight
            ? x.link + 1
            : Math.max(0, x.link - 3);
        if (x.link === linkTicks) {
          a.score++;
          x.base = a.s;
          x.until = t + duelTicks;
        }
      }
    }
    if (
      x.solo &&
      x.link === linkTicks &&
      !x.outcome &&
      (t >= x.until || a.finish)
    ) {
      x.outcome = !active(a)
        ? "void"
        : a.s - x.base >= paceDistance
          ? "win"
          : "loss";
      if (x.outcome === "win") a.score++;
      x.until = t + 150;
    }
    if (j <= i) continue;
    const b = cars[j],
      y = b.side!;
    const connected = active(a) && active(b);
    if (x.partner >= 0) {
      if (!connected || a.finish || b.finish || !close(a, b)) {
        x.link = y.link =
          connected && !a.finish && !b.finish ? Math.max(0, x.link - 3) : 0;
        if (!x.link) x.partner = y.partner = -1;
        continue;
      }
      y.link = ++x.link;
      if (x.link < linkTicks) continue;
      a.score++;
      b.score++;
      x.partner = y.partner = -1;
      x.rival = j;
      y.rival = i;
      x.base = a.s;
      y.base = b.s;
      x.until = y.until = t + duelTicks;
      continue;
    }
    if (connected) delete x.missing;
    else x.missing ??= t;
    if (
      (x.missing === undefined || t - x.missing < 24) &&
      !a.finish &&
      !b.finish &&
      t < x.until
    )
      continue;
    // Compare ground gained, not the initial grid advantage. Reaching the
    // finish early ends the sprint for both; a dropped driver voids it.
    const lead = a.s - x.base - (b.s - y.base);
    x.rival = y.rival = -1;
    x.until = y.until = t + 150;
    if (!connected) x.outcome = y.outcome = "void";
    else if (Math.abs(lead) < 1) x.outcome = y.outcome = "tie";
    else {
      x.outcome = lead > 0 ? "win" : "loss";
      y.outcome = lead < 0 ? "win" : "loss";
      (lead > 0 ? a : b).score++;
    }
  }
}
