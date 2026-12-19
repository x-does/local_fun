import { type CueKind } from "./game.ts";

type Tone = [
  from: number,
  to: number,
  at: number,
  duration: number,
  wave?: OscillatorType,
];
const cues: Record<CueKind, Tone[]> = {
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
  hit: [[160, 62, 0, 0.32, "square"]],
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
export function playCue(audio: AudioContext, cue: CueKind, volume: number) {
  if (audio.state !== "running" || volume <= 0) return;
  for (const [from, to, at, duration, wave = "sine"] of cues[cue]) {
    const start = audio.currentTime + at;
    const oscillator = audio.createOscillator(),
      envelope = audio.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + duration);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(volume * 0.15, start + 0.015);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(envelope).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + duration);
  }
}
