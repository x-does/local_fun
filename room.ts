import {
  controls,
  tracks,
  start,
  tick,
  ranking,
  length,
  type Input,
  type Member,
  type Settings,
  type State,
} from "./game.ts";
import {
  applyEffect,
  effects,
  newRun,
  scoreRace,
  tally,
  validPick,
  type Cup,
  type Choice,
} from "./cup.ts";
import { arcadeExpire, arcadeLeave, arcadeMove, newArcade } from "./arcade.ts";
import { botDesigns, validDesign } from "./designs.ts";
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
  cup?: Cup;
  private deadline = 0;
  private ballot = 0;
  private lastDrag = "";
  private lastLap = 0;
  arcade = newArcade();
  private bots = botDesigns();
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
      designs: this.cfg.game === "kart" ? this.bots.slice(0, this.cfg.bots) : undefined,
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
    if (this.game?.done || this.cup?.pause) this.snapshot();
    return true;
  }
  remove(id: string) {
    arcadeLeave(this.arcade, id);
    this.trophies.delete(id);
    this.people.delete(id);
    this.inputs.delete(id);
    this.last.delete(id);
    if (this.owner === id) this.owner = this.people.keys().next().value ?? "";
    const pause = this.cup?.pause;
    if (pause) {
      pause.eligible = pause.eligible.filter((x) => x !== id);
      pause.targets = pause.targets.filter((x) => x !== id);
      delete pause.picks[id];
      for (const [voter, pick] of Object.entries(pause.picks))
        if (pick.target === id) delete pause.picks[voter];
      pause.result = tally(
        pause,
        pause.lap ? this.cfg.track : (this.cfg.track + 1) % tracks.length,
      );
    }
    // Disconnected online drivers are removed only after the reconnect grace period.
    // Do not strand late joiners watching an abandoned race, or end a bot showcase.
    if (
      this.game &&
      (!this.game.done || !!pause) &&
      !this.drivers() &&
      this.game.cars.some((c) => !c.bot)
    ) {
      this.reset();
      return;
    }
    this.info();
    if (this.game?.done || pause) this.snapshot();
  }
  reset() {
    this.cup = undefined;
    this.deadline = 0;
    this.lastDrag = "";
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
  private launch(pick?: Choice) {
    const previous = this.game;
    if (pick) {
      this.round++;
      this.cfg = { ...this.cfg, track: pick.track };
    }
    this.inputs.clear();
    this.last.clear();
    this.deadline = 0;
    const g = (this.game = start(this.cfg, [...this.people.values()], this.bots));
    if ((this.cfg.races ?? 1) > 1) {
      const cup = (this.cup ??= {
        race: 0,
        total: this.cfg.races!,
        standings: [],
        stage: 0,
      });
      this.lastLap = 0;
      cup.stage++;
      cup.race++;
      delete cup.pause;
      delete cup.launch;
      this.lastDrag = pick?.effect === "drag" ? pick.target : "";
      for (const c of g.cars) {
        const s = cup.standings.find((s) => s.id === c.id);
        c.run = newRun(s?.board ?? 0);
        const prior = previous?.cars.find((old) => old.id === c.id);
        if (prior?.finish && (prior.run?.bingo || prior.score === 3))
          c.run.earned = true;
        if (pick?.target === c.id) {
          c.run.effect = pick.effect;
          cup.launch = `${effects[pick.effect]} · ${c.name}`;
        }
      }
      // Only include the full table and ballots in reliable results packets.
      g.cup = { ...cup, standings: [] };
    }
    this.arcade = { ...newArcade(), rev: this.arcade.rev + 1 };
    this.snapshot();
  }
  private intermission(vote: boolean, lap = 0) {
    const cup = this.cup!,
      g = this.game!;
    const eligible = g.cars
      .filter((c) => this.people.get(c.id)?.play)
      .map((c) => c.id);
    cup.stage++;
    cup.pause = {
      lap,
      protectedId: this.lastDrag,
      mode: vote ? "vote" : "host",
      version: ++this.ballot,
      remaining: vote ? 25 : 0,
      picks: {},
      eligible,
      targets: g.cars
        .filter((c) => c.bot || eligible.includes(c.id))
        .map((c) => c.id),
      result: {
        track: lap ? this.cfg.track : (this.cfg.track + 1) % tracks.length,
        effect: "none",
        target: "",
      },
    };
    g.cup = cup;
    this.deadline = vote ? Date.now() + 25000 : 0;
  }
  private proceed(pick: Choice) {
    if (!this.cup?.pause?.lap) return this.launch(pick);
    const g = this.game!,
      cup = this.cup;
    delete cup.pause;
    cup.stage++;
    const target = g.cars.find((c) => c.id === pick.target);
    this.lastDrag = pick.effect === "drag" ? pick.target : "";
    cup.launch = target
      ? `${effects[pick.effect]} · ${target.name}`
      : "Green flag";
    if (target) applyEffect(target, pick.effect, g.t);
    this.deadline = 0;
    this.inputs.clear();
    this.last.clear();
    g.cup = { ...cup, standings: [], resume: 120 };
    this.snapshot();
  }
  private decide(id: string, m: any) {
    const p = this.cup?.pause;
    if (!p || m?.round !== this.round || m.version !== p.version) return;
    if (this.deadline && Date.now() >= this.deadline)
      return this.proceed(p.result);
    if (
      m.type === "poll" &&
      id === this.owner &&
      p.mode === "host" &&
      p.eligible.length
    ) {
      this.intermission(true, p.lap);
    } else if (m.type === "pick") {
      if (p.mode === "host" ? id !== this.owner : !p.eligible.includes(id))
        return;
      const choice: Choice = {
        track: m.track,
        effect: m.effect,
        target: m.target,
      };
      if (
        !validPick(choice, p.targets) ||
        (p.lap && choice.track !== this.cfg.track) ||
        (choice.effect === "drag" && choice.target === this.lastDrag)
      )
        return;
      p.picks[id] = choice;
      p.result = tally(p, p.lap ? this.cfg.track : (this.cfg.track + 1) % tracks.length);
    } else if (
      m.type === "next" &&
      id === this.owner &&
      (p.mode === "host" || p.eligible.every((v) => p.picks[v]))
    )
      return this.proceed(p.result);
    else return;
    this.snapshot();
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
      if (this.cup?.pause) {
        if (
          m?.type === "endCup" &&
          id === this.owner &&
          m.round === this.round &&
          m.version === this.cup.pause.version
        )
          this.reset();
        else this.decide(id, m);
      } else if (this.game.done && m?.type === "again" && id === this.owner) {
        this.reset();
      }
      return;
    }
    if (m?.type === "design" && this.cfg.game === "kart") {
      if (!validDesign(m.code)) return;
      if (m.bot === undefined) p.design = m.code;
      else if (id === this.owner && Number.isInteger(m.bot) && m.bot >= 0 && m.bot < this.cfg.bots)
        this.bots[m.bot] = m.code;
      else return;
      this.info();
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
      this.launch();
      return;
    } else return;
    this.info();
  }
  snapshot() {
    this.send({ type: "state", round: this.round, state: this.game });
  }
  step() {
    const g = this.game;
    const p = this.cup?.pause;
    if (p && this.deadline) {
      const remaining = Math.ceil((this.deadline - Date.now()) / 1000);
      if (remaining <= 0) return this.proceed(p.result);
      if (remaining !== p.remaining) {
        p.remaining = remaining;
        this.snapshot();
      }
    }
    if (!g && this.arcade.expires && arcadeExpire(this.arcade, Date.now()))
      this.info();
    if (!g || g.done || p) return;
    if (g.cup?.resume) {
      if (--g.cup.resume === 0) {
        g.cup.stage = ++this.cup!.stage;
        this.snapshot();
      } else if (g.cup.resume % 15 === 0) this.snapshot();
      return;
    }
    for (const [id, t] of this.last)
      if (Date.now() - t > 600) this.inputs.delete(id);
    tick(g, this.inputs);
    if (
      this.cup &&
      this.cfg.lapBreaks &&
      !g.done &&
      this.lastLap + 1 < this.cfg.laps &&
      g.cars.some((c) => c.s >= (this.lastLap + 1) * length)
    ) {
      this.lastLap++;
      this.intermission(!!this.cfg.vote && !!this.drivers(), this.lastLap + 1);
      this.snapshot();
      return;
    }
    if (g.done && this.cup) {
      scoreRace(this.cup, ranking(g));
      g.cup = this.cup;
      if (this.cup.race < this.cup.total)
        this.intermission(!!this.cfg.vote && !!this.drivers());
    }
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
