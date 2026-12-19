import {
  controls,
  start,
  tick,
  type Input,
  type Member,
  type Settings,
  type State,
} from "./game.ts";
import { arcadeExpire, arcadeLeave, arcadeMove, newArcade } from "./arcade.ts";
export const clean = (s: unknown) =>
  String(s ?? "")
    .replace(/[^a-zA-Z0-9 _-]/g, "")
    .trim()
    .slice(0, 16) || "Guest";
export class Room {
  people = new Map<string, Member>();
  inputs = new Map<string, Input>();
  last = new Map<string, number>();
  game?: State;
  round = 0;
  arcade = newArcade();
  // Session-only: no impact on the race or persistent leaderboard.
  trophies = new Map<string, number>();
  constructor(
    public owner: string,
    public cfg: Settings,
    public send: (msg: any) => void,
    public finish?: (g: State) => void,
  ) {}
  info() {
    this.send({
      type: "room",
      active: !!this.game,
      round: this.round,
      people: [...this.people.values()],
      owner: this.owner,
      cfg: this.cfg,
      arcade: !this.game && this.cfg.game === "kart" ? this.arcade : undefined,
      trophies: this.trophies.size
        ? Object.fromEntries(this.trophies)
        : undefined,
    });
  }
  add(id: string, name: string) {
    if (this.people.size >= 12) return false;
    this.people.set(id, {
      id,
      name: clean(name),
      play: !this.game && this.drivers() < 8,
      ready: false,
    });
    this.info();
    return true;
  }
  remove(id: string) {
    arcadeLeave(this.arcade, id);
    this.trophies.delete(id);
    this.people.delete(id);
    this.inputs.delete(id);
    this.last.delete(id);
    if (this.owner === id) this.owner = this.people.keys().next().value ?? "";
    // Disconnected online drivers are removed only after the reconnect grace period.
    // Do not strand late joiners watching an abandoned race, or end a bot showcase.
    if (
      this.game &&
      !this.game.done &&
      !this.drivers() &&
      this.game.cars.some((c) => !c.bot)
    ) {
      this.reset();
      return;
    }
    this.info();
  }
  reset() {
    this.arcade = { ...newArcade(), rev: this.arcade.rev + 1 };
    this.game = undefined;
    this.round++;
    this.inputs.clear();
    this.last.clear();
    this.people.forEach((p) => (p.ready = false));
    this.info();
  }
  drivers() {
    return [...this.people.values()].filter((p) => p.play).length;
  }
  receive(id: string, m: any) {
    const p = this.people.get(id);
    if (!p) return;
    if (m?.type === "input") {
      if (this.game && this.game.cars.some((c) => c.id === id)) {
        this.inputs.set(id, controls(m));
        this.last.set(id, Date.now());
      }
      return;
    }
    if (this.game) {
      if (this.game.done && m?.type === "again" && id === this.owner) {
        this.reset();
      }
      return;
    }
    if (m?.type === "arcade" && this.cfg.game === "kart" && p.play) {
      const now = Date.now();
      if (
        arcadeExpire(this.arcade, now) ||
        arcadeMove(this.arcade, id, m, now)
      ) {
        const { winner, seats } = this.arcade;
        if (m.action === "move" && winner > 0) {
          for (const [i, who] of seats.entries()) {
            if (who !== "cpu" && (winner === 3 || winner === i + 1))
              this.trophies.set(who, (this.trophies.get(who) ?? 0) + 1);
          }
        }
        this.info();
      }
      return;
    }
    if (m?.type === "role" && (p.play || this.drivers() < 8)) {
      p.play = !p.play;
      if (!p.play) arcadeLeave(this.arcade, id);
    } else if (m?.type === "ready") p.ready = !p.ready;
    else if (
      m?.type === "start" &&
      id === this.owner &&
      (this.drivers() || this.cfg.bots)
    ) {
      if (
        [...this.people.values()].some((p) => p.play && p.id !== id && !p.ready)
      )
        return;
      this.game = start(this.cfg, [...this.people.values()]);
      this.arcade = { ...newArcade(), rev: this.arcade.rev + 1 };
      this.snapshot();
      return;
    } else return;
    this.info();
  }
  snapshot() {
    this.send({ type: "state", round: this.round, state: this.game });
  }
  step() {
    const g = this.game;
    if (!g && this.arcade.expires && arcadeExpire(this.arcade, Date.now()))
      this.info();
    if (!g || g.done) return;
    for (const [id, t] of this.last)
      if (Date.now() - t > 600) this.inputs.delete(id);
    tick(g, this.inputs);
    if (g.t % 3 === 0 || g.done) this.snapshot();
    if (g.done) this.finish?.(g);
  }
}
export function clock(step: () => void) {
  let prev = performance.now();
  return setInterval(() => {
    const now = performance.now();
    prev = Math.max(prev, now - 200);
    while (now - prev >= 1000 / 60) {
      prev += 1000 / 60;
      step();
    }
  }, 8);
}
