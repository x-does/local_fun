import { clamp, type State } from "./game.ts";

// Render on a continuous simulation clock. Packet arrival times are noisy, so
// correct the clock gradually instead of restarting it on every snapshot.
export class Motion {
  private samples: State[] = [];
  private time = 0;
  private previous?: number;
  private offset = 0;
  constructor(private local: boolean) {}
  push(state: State, now: number) {
    const last = this.samples.at(-1);
    if (last && state.t <= last.t) return;
    const offset = state.t - now * 0.06;
    if (!last || state.t - last.t > 18) {
      this.samples = [];
      this.previous = undefined;
      this.offset = offset;
    } else this.offset += clamp(offset - this.offset, -1, 1) * 0.08;
    // The local host mutates its simulation in place on the next tick.
    this.samples.push(
      this.local
        ? {
            ...state,
            cars: state.cars.map((c) => ({
              ...c,
              run: c.run && { ...c.run },
              side: c.side && { ...c.side },
              flight: c.flight && { ...c.flight },
            })),
            shots: state.shots.map((p) => ({ ...p })),
            boxes: [...state.boxes],
            cues: [...state.cues],
          }
        : state,
    );
    if (this.samples.length > 16) this.samples.shift();
  }
  sample(now: number) {
    const latest = this.samples.at(-1)!;
    const target = now * 0.06 + this.offset - (this.local ? 1.25 : 4);
    if (this.previous === undefined || now - this.previous > 250)
      this.time = target;
    else {
      const step = Math.max(0, now - this.previous) * 0.06;
      this.time +=
        step * (1 + clamp((target - this.time - step) * 0.06, -0.08, 0.08));
    }
    this.previous = now;
    this.time = clamp(this.time, this.samples[0].t, latest.t + 3);
    if (latest.done) return latest;
    let i = 0;
    while (i + 2 < this.samples.length && this.samples[i + 1].t <= this.time)
      i++;
    const a = this.samples[i],
      b = this.samples[i + 1];
    if (!b) return a;
    const weight = (this.time - a.t) / (b.t - a.t);
    const mix = (x: number, y: number) => x + (y - x) * weight;
    const cars = a.cars.map((from, index) => {
      const to = b.cars[index];
      if (from.warp !== to.warp) return weight < 1 ? from : to;
      if (weight > 1 && (to.finish || to.stun > 0)) return to;
      return {
        ...to,
        x: mix(from.x, to.x),
        s: mix(from.s, to.s),
        a: mix(from.a, to.a),
      };
    });
    const shots = a.shots.map((p) => ({
      ...p,
      x: p.x + Math.sin(p.a) * 0.7 * (this.time - a.t),
      s: p.s + Math.cos(p.a) * 0.7 * (this.time - a.t),
    }));
    return { ...a, t: this.time, cars, shots };
  }
}
