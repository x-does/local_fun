import {
  controls,
  secondSeat,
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
  defaultEffect,
  trailing,
  effects,
  newRun,
  scoreRace,
  tally,
  validPick,
  type Cup,
  type Choice,
} from "./cup.ts";
import { arcadeExpire, arcadeLeave, arcadeMove, memoryCheckpoint, newArcade, restoreMemory } from "./arcade.ts";
import { botDesigns, validDesign } from "./designs.ts";
export const clean = (s: unknown) =>
  String(s ?? "")
    .replace(/[^a-zA-Z0-9 _-]/g, "")
    .trim()
    .slice(0, 16) || "Guest";
export class Room {
  private fireTaps = new Set<string>();
  private recordInput(id: string, value: unknown) {
    const input = controls(value);
    if (input.fire && !this.inputs.get(id)?.fire) this.fireTaps.add(id);
    this.inputs.set(id, input);
    this.last.set(id, Date.now());
  }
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
  private grid?: State;
  // LAN authority lives in the host tab. Persist plain data, never transports
  // or held controls, so refreshing the host can restore the same race.
  checkpoint() {
    return {
      people: [...this.people.values()], cfg: this.cfg, round: this.round,
      game: this.game, grid: this.grid, cup: this.cup, deadline: this.deadline,
      ballot: this.ballot, lastDrag: this.lastDrag, lastLap: this.lastLap,
      bots: this.bots, trophies: [...this.trophies], arcade: this.arcade,
      memory: memoryCheckpoint(this.arcade),
    };
  }
  restore(data: ReturnType<Room["checkpoint"]>) {
    const { people, trophies, memory, ...saved } = data;
    Object.assign(this, saved);
    restoreMemory(this.arcade, memory);
    this.people = new Map(people.map(p => [p.id, p]));
    this.trophies = new Map(trophies);
    if (this.game && this.cup?.pause) this.game.cup = this.cup;
    this.info();
    if (this.game) this.snapshot();
  }
  // Session-only: no impact on the race or persistent leaderboard.
  trophies = new Map<string, number>();
  constructor(
    public owner: string,
    public cfg: Settings,
    public send: (msg: any) => void,
    public finish?: (g: State) => void,
  ) {}
  publicStart = 0;
  startPublic() {
    if (this.publicStart && !this.game && this.drivers()) this.launch();
  }
  info() {
    this.send({
      type: "room",
      publicWait: this.publicStart ? Math.max(0, this.publicStart - Date.now()) : undefined,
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
    if (this.people.size >= (this.people.has(secondSeat(this.owner)) ? 13 : 12)) return false;
    this.people.set(id, {
      id,
      name: clean(name),
      play: !this.game && this.drivers() < 8,
      ready: !!this.publicStart,
    });
    if (this.publicStart && this.people.size >= 2)
      this.publicStart = Math.min(this.publicStart, Date.now() + 10000);
    this.info();
    if (this.game?.done || this.cup?.pause) this.snapshot();
    return true;
  }
  remove(id: string) {
    if (id === this.owner && this.people.has(secondSeat(id))) this.remove(secondSeat(id));
    arcadeLeave(this.arcade, id);
    this.trophies.delete(id);
    this.people.delete(id);
    this.inputs.delete(id);
    this.fireTaps.delete(id);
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
    this.grid = undefined;
    this.cup = undefined;
    this.deadline = 0;
    this.lastDrag = "";
    this.arcade = { ...newArcade(), rev: this.arcade.rev + 1 };
    this.game = undefined;
    this.round++;
    this.fireTaps.clear();
    this.inputs.clear();
    this.last.clear();
    this.people.forEach((p) => (p.ready = !!p.localTo));
    this.info();
  }
  drivers() {
    return [...this.people.values()].filter((p) => p.play).length;
  }
  private launch(pick?: Choice) {
    const previous = this.game;
    const boost = pick?.effect === "catchup" ? trailing(this.cup!.pause!.targets) : [];
    if (pick) {
      this.round++;
      this.cfg = { ...this.cfg, track: pick.track };
    }
    this.fireTaps.clear();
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
      cup.launch = boost.length ? `Catch-up boost · ${g.cars.filter(c => boost.includes(c.id)).map(c => c.name).join(" & ")}` : undefined;
      for (const c of g.cars) {
        const s = cup.standings.find((s) => s.id === c.id);
        c.run = newRun(s?.board ?? 0);
        if (boost.includes(c.id)) c.run.effect = "boost";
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
    this.grid = structuredClone(g);
    this.snapshot();
  }
  private intermission(vote: boolean, lap = 0) {
    const cup = this.cup!,
      g = this.game!;
    const eligible = g.cars
      .filter((c) => !c.localTo && this.people.get(c.id)?.play)
      .map((c) => c.id);
    cup.stage++;
    const targets = ranking(g).reverse()
      .filter(c => (c.bot || this.people.get(c.id)?.play) && (!lap || !c.finish))
      .map(c => c.id);
    cup.pause = {
      lap,
      protectedId: this.lastDrag,
      mode: vote ? "vote" : "host",
      version: ++this.ballot,
      remaining: vote ? 25 : 0,
      picks: {},
      eligible,
      targets,
      result: {
        track: lap ? this.cfg.track : (this.cfg.track + 1) % tracks.length,
        effect: defaultEffect(targets),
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
    const boost = pick.effect === "catchup" ? trailing(cup.pause!.targets) : [];
    delete cup.pause;
    cup.stage++;
    const target = g.cars.find((c) => c.id === pick.target);
    this.lastDrag = pick.effect === "drag" ? pick.target : "";
    cup.launch = target
      ? `${effects[pick.effect]} · ${target.name}`
      : "Green flag";
    if (target) applyEffect(target, pick.effect, g.t);
    if (boost.length) {
      const recipients = g.cars.filter(c => boost.includes(c.id));
      for (const c of recipients) applyEffect(c, "boost", g.t);
      cup.launch = `Catch-up boost · ${recipients.map(c => c.name).join(" & ")}`;
    }
    this.deadline = 0;
    this.fireTaps.clear();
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
    if (this.publicStart) {
      if (m?.type === "practice" && this.people.size === 1) return this.startPublic();
      if (m?.type !== "input" && !(m?.type === "design" && m.bot === undefined)) return;
    }
    if (m?.type === "input") {
      if (this.game && this.game.cars.some((c) => c.id === id)) {
        this.recordInput(id, m);
        const second = secondSeat(id);
        if (id === this.owner && this.people.has(second) && m.second) {
          this.recordInput(second, m.second);
        }
      }
      return;
    }
    if (this.game) {
      if (id === this.owner && m?.round === this.round && !this.game.done && !this.cup?.pause) {
        if (m.type === "lobby") return this.reset();
        if (m.type === "restart" && this.grid) {
          this.round++;
          this.fireTaps.clear();
          this.inputs.clear();
          this.last.clear();
          this.lastLap = this.deadline = 0;
          this.game = structuredClone(this.grid);
          if (this.cup && this.game.cup) this.game.cup.stage = ++this.cup.stage;
          this.info();
          this.snapshot();
          return;
        }
      }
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
    if (m?.type === "split" && this.cfg.game === "kart" && id === this.owner) {
      const seat = secondSeat(id);
      if (m.enabled === false) {
        if (this.people.has(seat)) this.remove(seat);
        return;
      }
      if (m.enabled !== true || !p.play || (!this.people.has(seat) && this.drivers() >= 8)) return;
      this.people.set(seat, {
        id: seat, localTo: id, name: clean(m.name || "Player 2"), ready: true, play: true,
        design: validDesign(m.design) ? m.design : 157,
      });
      this.info();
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
      if (this.people.has(secondSeat(id))) return;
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
    // Both edges of a short tap may arrive between two simulation ticks.
    let frame = this.inputs;
    for (const id of this.fireTaps) {
      const input = this.inputs.get(id);
      if (!input) continue;
      // An intervening release may also have arrived between ticks.
      const car = g.cars.find(c => c.id === id);
      if (car) car.firing = false;
      if (!input.fire) {
        if (frame === this.inputs) frame = new Map(this.inputs);
        frame.set(id, { ...input, fire: true });
      }
    }
    this.fireTaps.clear();
    tick(g, frame);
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
