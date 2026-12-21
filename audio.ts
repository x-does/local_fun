import { circuits, fullCharge, length, tunnelLength, type CueKind, type State } from "./game.ts";

type Tone = [
  from: number,
  to: number,
  at: number,
  duration: number,
  wave?: OscillatorType,
];
const cues: Record<CueKind, Tone[]> = {
  sector: [[523, 659, 0, 0.13], [784, 1047, 0.09, 0.26, "triangle"]],
  pickup: [
    [540, 700, 0, 0.1],
    [800, 1160, 0.075, 0.23],
  ],
  Boost: [
    [125, 660, 0, 0.34, "triangle"],
    [420, 890, 0.065, 0.23],
  ],
  Pulse: [
    [380, 94, 0, 0.4, "triangle"],
    [860, 290, 0.035, 0.2, "sawtooth"],
  ],
  Shield: [
    [315, 465, 0, 0.45],
    [480, 720, 0.09, 0.43],
    [730, 960, 0.15, 0.4],
  ],
  drift: [
    [190, 420, 0, 0.27, "triangle"],
    [670, 910, 0.08, 0.19],
  ],
  hit: [
    [195, 43, 0, 0.32, "triangle"],
    [90, 36, 0.03, 0.38],
  ],
  block: [
    [910, 470, 0, 0.22],
    [1240, 760, 0.025, 0.3, "triangle"],
  ],
  portal: [[960, 185, 0, 0.29, "triangle"]],
  arrive: [
    [160, 730, 0, 0.32],
    [660, 1220, 0.1, 0.36],
  ],
  cannon: [
    [86, 270, 0, 0.44, "triangle"],
    [265, 760, 0.075, 0.48],
  ],
  land: [[156, 63, 0, 0.23, "triangle"]],
  emptyPulse: [[205, 132, 0, 0.14, "triangle"]],
  lap: [
    [440, 450, 0, 0.13],
    [554, 566, 0.11, 0.16],
    [660, 680, 0.23, 0.32],
  ],
};
const noiseSweep: Partial<Record<CueKind, [number, number, number]>> = {
  hit: [3200, 180, 0.28],
  land: [780, 100, 0.32],
  cannon: [2300, 160, 0.55],
  Boost: [380, 3500, 0.54],
  drift: [4200, 1600, 0.3],
  Pulse: [4200, 300, 0.5],
  portal: [3600, 270, 0.38],
  arrive: [490, 5100, 0.48],
  block: [6200, 2200, 0.15],
};
const pitch = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const chords = [
  [45, 52, 60, 64, 71],
  [41, 48, 57, 60, 64],
  [48, 55, 59, 64, 67],
  [43, 50, 59, 62, 69],
  [38, 45, 53, 60, 65],
  [40, 47, 56, 62, 67],
  [46, 53, 57, 62, 65],
  [43, 50, 55, 60, 65],
];
// Two-bar call and response. Each pair is a sixteenth-note slot and chord tone.
export const themes = [
  { title:"Pier Lights", bpm:112, key:0, order:[1,3,2,0,1,4,7,3], wave:"triangle",
    kick:[0,4,8,12], bass:[0,3,6,8,11,14], hook:[[0,2],[3,3],[6,4],[10,3],[14,2],[17,3],[20,4],[23,3],[26,1]], air:740 },
  { title:"Redline Foundry", bpm:142, key:-2, order:[0,0,6,5,0,4,6,5], wave:"sawtooth",
    kick:[0,3,6,8,10,14], bass:[0,2,3,6,8,10,12,14], hook:[[0,1],[2,1],[6,2],[7,1],[10,3],[12,2],[16,1],[19,2],[22,3],[26,4],[30,2]], air:185 },
  { title:"Refraction", bpm:122, key:3, order:[1,2,0,7,4,1,3,2], wave:"sine",
    kick:[0,6,8,12], bass:[0,6,10,14], hook:[[0,2],[2,3],[4,4],[6,3],[9,1],[12,3],[14,4],[16,3],[18,4],[20,3],[22,2],[25,4],[29,3]], air:2400 },
  { title:"Signal Rush", bpm:156, key:2, order:[4,0,1,3,4,0,6,7], wave:"square",
    kick:[0,6,10,13], bass:[0,1,5,7,10,11,14], hook:[[0,3],[1,4],[4,3],[7,2],[9,3],[12,1],[14,3],[16,4],[18,3],[21,2],[23,1],[26,2],[29,4],[31,3]], air:1120 },
  { title:"Below the Lock", bpm:98, key:-3, order:[4,7,0,4,6,1,7,5], wave:"triangle",
    kick:[0,7,10], bass:[0,5,7,10,13], hook:[[0,1],[5,3],[7,2],[11,1],[16,2],[19,3],[23,4],[28,2]], air:390 },
  { title:"Polar Orbit", bpm:128, key:5, order:[2,7,1,4,0,3,1,7], wave:"sine",
    kick:[0,4,8,12,15], bass:[2,6,10,14], hook:[[0,4],[4,3],[7,2],[10,3],[13,4],[16,2],[20,4],[24,3],[27,1],[30,2]], air:1650 },
  { title:"Basin Blitz", bpm:106, key:-5, order:[0,0,3,1,0,3,0,3], wave:"triangle",
    kick:[0,4,8,12], bass:[0,3,6,8,11,14], hook:[[0,2],[3,3],[7,4],[10,3],[14,2],[16,4],[19,3],[23,2],[26,1],[30,3]], air:0 },
] satisfies {title:string; bpm:number; key:number; order:number[]; wave:OscillatorType; kick:number[]; bass:number[]; hook:number[][]; air:number}[];

export class Soundtrack {
  private fx: GainNode;
  private music: GainNode;
  private noise: AudioBuffer;
  private motor: OscillatorNode;
  private rev: GainNode;
  private air: GainNode;
  private wind: BiquadFilterNode;
  private intro = false;
  private next = 0;
  private step = 0;
  private theme = -1;
  private driver = "";
  private cooldown = 0;
  private stun = 0;
  private skid = 0;
  constructor(readonly audio: AudioContext) {
    this.fx = audio.createGain();
    this.music = audio.createGain();
    this.fx.gain.value = this.music.gain.value = 0;
    this.fx.connect(audio.destination);
    this.music.connect(audio.destination);
    this.noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const breeze = audio.createBufferSource();
    breeze.buffer = this.noise;
    breeze.loop = true;
    this.wind = audio.createBiquadFilter();
    this.wind.type = "bandpass";
    this.air = audio.createGain();
    this.air.gain.value = 0;
    breeze.connect(this.wind).connect(this.air).connect(this.fx);
    breeze.start();
    this.motor = audio.createOscillator();
    this.motor.setPeriodicWave(
      audio.createPeriodicWave(
        new Float32Array(7),
        new Float32Array([0, 0.6, 0.35, 0.16, 0.28, 0.05, 0.1]),
      ),
    );
    this.rev = audio.createGain();
    this.rev.gain.value = 0;
    this.motor.connect(this.rev).connect(this.fx);
    this.motor.start();
  }

  private voice(
    bus: GainNode,
    start: number,
    duration: number,
    level: number,
    from: number,
    to = from,
    wave: OscillatorType | "noise" = "sine",
  ) {
    const env = this.audio.createGain();
    const end = start + duration;
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(
      level,
      start + Math.min(0.012, duration * 0.08),
    );
    env.gain.exponentialRampToValueAtTime(0.00001, end);
    env.connect(bus);
    if (wave === "noise") {
      const source = this.audio.createBufferSource(),
        filter = this.audio.createBiquadFilter();
      source.buffer = this.noise;
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(from, start);
      filter.frequency.exponentialRampToValueAtTime(to, end);
      source.connect(filter).connect(env);
      source.start(start, Math.random() * 0.3, duration);
    } else {
      const osc = this.audio.createOscillator();
      osc.type = wave;
      osc.frequency.setValueAtTime(from, start);
      osc.frequency.exponentialRampToValueAtTime(to, end);
      osc.connect(env);
      osc.start(start);
      osc.stop(end);
    }
  }

  chime(freq: number, duration: number) {
    const now = this.audio.currentTime;
    this.voice(this.fx, now, duration, 0.13, freq);
    this.voice(this.fx, now + 0.017, duration * 1.5, 0.04, freq * 1.5);
  }

  cue(kind: CueKind) {
    const now = this.audio.currentTime;
    for (const [from, to, delay, duration, wave] of cues[kind]) {
      this.voice(
        this.fx,
        now + delay,
        duration,
        wave === "sawtooth" ? 0.045 : 0.15,
        from,
        to,
        wave,
      );
      if (!noiseSweep[kind])
        this.voice(
          this.fx,
          now + delay + 0.04,
          duration * 1.6,
          0.035,
          from * 1.5,
          to * 1.5,
        );
    }
    const sweep = noiseSweep[kind];
    if (sweep)
      this.voice(this.fx, now, sweep[2], 0.32, sweep[0], sweep[1], "noise");
  }

  private arrange(theme: number, time: number, step: number) {
    const { order, key, bpm, wave, hook, kick, bass } = themes[theme];
    const bar = Math.floor(step / 16) % 8,
      beat = step % 16,
      unit = 15 / bpm;
    const chord = chords[order[bar]];
    const note = (degree: number, octave = 0) =>
      pitch(chord[degree] + key + 12 * octave);
    const bus = this.music;
    if (!this.intro && kick.includes(beat))
      this.voice(bus, time, theme === 4 ? .49 : .29, .31, theme === 1 ? 210 : 156, 43);
    if (!this.intro && (theme === 4 ? beat === 8 : beat % 8 === 4)) {
      this.voice(bus, time, 0.18, 0.18, 3500, 1200, "noise");
      this.voice(bus, time, 0.14, 0.12, 205, 127, "triangle");
    }
    if (!this.intro && (beat % (theme === 4 ? 4 : 2) === 1 || (bar === 7 && beat >= 12)))
      this.voice(
        bus,
        time,
        beat % 4 === 3 ? 0.12 : 0.057,
        0.09,
        8100,
        5700,
        "noise",
      );
    if (!this.intro && bass.includes(beat)) {
      const root = note(beat === 6 || beat === 14 ? 1 : 0, -1);
      this.voice(bus, time, unit * (theme === 4 ? 7 : 3.4), .29, root, root, theme === 4 ? "sine" : "triangle");
    }
    if (beat === 0 || beat === 10)
      for (const degree of [2, 3, 4]) {
        const f = note(degree);
        this.voice(bus, time, unit * (theme === 5 ? 20 : 10), 0.066, f, f * 1.003, "triangle");
      }
    const hit = hook.find(([slot]) => slot === step % 32);
    if (hit) {
      const lead = note(hit[1], [1,4,6].includes(theme) ? 0 : 1);
      const bright = wave === "square" || wave === "sawtooth";
      this.voice(bus,time,unit*(bright ? 2 : 5),bright ? .052 : .11,lead,lead,wave);
      this.voice(bus,time+unit*3,unit*4,.033,lead);
      if (theme === 2 || theme === 5)
        this.voice(bus,time,unit*(theme === 2 ? 2 : 8),.042,lead*(theme === 2 ? 2.01 : .5));
      if (bar >= 4) this.voice(bus,time,unit*4,.032,note(hit[1] === 4 ? 2 : 4));
    }
  }

  update(g: State | undefined, focus: number, music: number, fx: number) {
    const now = this.audio.currentTime;
    const c = g?.cars[focus];
    this.fx.gain.setTargetAtTime(fx, now, 0.015);
    if (
      !g ||
      !c ||
      g.done ||
      g.cup?.pause ||
      document.hidden ||
      this.audio.state !== "running"
    ) {
      if (this.theme !== -1) {
        this.music.gain.setTargetAtTime(0, now, 0.04);
        this.rev.gain.setTargetAtTime(0, now, 0.025);
        this.air.gain.setTargetAtTime(0, now, .05);
        this.theme = -1;
      }
      return;
    }
    const tank = g.cfg.game === "tanks",
      theme = tank ? 6 : g.cfg.track;
    if (this.intro !== (g.t < 0 && !tank)) {
      this.intro = g.t < 0 && !tank;
      this.step = 0;
      this.next = now + .015;
    }
    if (theme !== this.theme || this.next < now) {
      if (theme !== this.theme) {
        this.step = 0;
        this.driver = "";
      }
      this.theme = theme;
      this.next = now + 0.018;
    }
    const s = (c.s + length) % length;
    const tunnel = circuits[g.cfg.track].tunnel;
    const bore = c.flight?.kind === "bore";
    const inside = bore || (!tank && s >= tunnel && s < tunnel + tunnelLength);
    this.music.gain.setTargetAtTime(music * (this.intro ? .68 : inside ? .8 : 1), now, .05);
    // Audio-clock scheduling keeps the groove independent of render FPS.
    while (this.next < now + 0.15) {
      if (music) this.arrange(theme, this.next, this.step);
      this.next += 15 / themes[theme].bpm;
      this.step++;
    }
    const speed = Math.min(1, Math.abs(c.v) / (tank ? 0.24 : 50));
    this.wind.frequency.setTargetAtTime(inside ? 255 : themes[theme].air * (1 + speed*.45),now,.12);
    this.air.gain.setTargetAtTime(tank ? 0 : (.035 + speed*.045 + .014*Math.sin(now*1.6)) * (inside ? 2 : 1),now,.1);
    this.motor.frequency.setTargetAtTime(
      bore ? 124 + 420 * (c.flight?.power ?? 0) / fullCharge : tank ? 39 + speed * 27 : 53 + speed * 119 + (c.boost ? 36 : 0),
      now,
      0.07,
    );
    this.rev.gain.setTargetAtTime(
      bore ? .095 : c.finish || c.stun || !speed ? 0 : 0.035 + speed * 0.048,
      now,
      0.055,
    );
    if (fx && tank && c.id === this.driver) {
      if (c.cool > this.cooldown) this.cue("cannon");
      if (c.stun > this.stun) this.cue("hit");
    }
    if (
      fx &&
      !tank &&
      speed > 0.22 &&
      (c.charge || c.braking) &&
      now >= this.skid
    ) {
      this.voice(this.fx, now, 0.23, 0.11, 1650 + speed * 950, 1100, "noise");
      this.skid = now + 0.095;
    }
    this.driver = c.id;
    this.cooldown = c.cool;
    this.stun = c.stun;
  }
}
