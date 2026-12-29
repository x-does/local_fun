import type { Car } from "./amsterdam-scene.ts";

export function soundscape(ctx: AudioContext) {
  const master = ctx.createGain();
  master.gain.value = 0.45;
  master.connect(ctx.destination);
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate),
    samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  function voice(source: AudioScheduledSourceNode, cutoff: number) {
    const filter = ctx.createBiquadFilter(),
      level = ctx.createGain();
    filter.frequency.value = cutoff;
    level.gain.value = 0;
    source.connect(filter).connect(level).connect(master);
    source.start();
    return level.gain;
  }
  function air() {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    return src;
  }
  const motor = ctx.createOscillator(),
    bass = ctx.createOscillator();
  motor.type = "sawtooth";
  bass.type = "triangle";
  const whine = voice(motor, 520),
    rumble = voice(bass, 230),
    road = voice(air(), 1350),
    skid = voice(air(), 4700);
  function burst(freq: number, duration: number, level: number, tone = false) {
    const src = tone ? ctx.createOscillator() : air();
    if (src instanceof OscillatorNode) src.frequency.value = freq;
    const gain = voice(src, freq * 1.3),
      t = ctx.currentTime;
    gain.setValueAtTime(level, t);
    gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.stop(t + duration);
  }
  let gear = 0;
  let last: Car | undefined,
    bell = -10,
    near = false;
  return (
    car: Car,
    throttle: boolean,
    enabled: boolean,
    riderNearby: boolean,
  ) => {
    const t = ctx.currentTime,
      speed = Math.abs(car.v),
      load = throttle ? 1 : 0;
    master.gain.setTargetAtTime(enabled ? 0.45 : 0, t, 0.025);
    if (enabled && riderNearby && !near && t - bell > 4) {
      burst(1550, 0.65, 0.08, true);
      burst(2325, 0.35, 0.035, true);
      bell = t;
    }
    near = riderNearby;
    const shifts = [9, 16, 24, 33, 45];
    if (speed > shifts[gear] && gear < 4) gear++;
    while (gear > 0 && speed < shifts[gear - 1] - 2) gear--;
    const rpm =
      36 + (100 * speed) / shifts[gear] + load * 9 + (car.boosting ? 13 : 0);
    motor.frequency.setTargetAtTime(rpm * 2, t, 0.08);
    bass.frequency.setTargetAtTime(rpm, t, 0.07);
    whine.setTargetAtTime(car.wreck ? 0 : 0.036 + 0.043 * load, t, 0.08);
    rumble.setTargetAtTime(car.wreck ? 0 : 0.13 + 0.06 * load, t, 0.07);
    road.setTargetAtTime(
      car.lift
        ? 0
        : car.boosting
          ? 0.22
          : 0.016 + speed * (0.003 + 0.009 * car.grass),
      t,
      0.08,
    );
    skid.setTargetAtTime(
      car.lift
        ? 0
        : Math.min(0.13, Math.max(0, Math.abs(car.slip) - 0.55) * 0.08),
      t,
      0.04,
    );
    if (last && last.id === car.id) {
      if (last.lift && !car.lift && !car.wreck && last.vertical < -2)
        burst(105, 0.18, 0.32, true);
      if (car.wreck && !last.wreck) {
        burst(car.wreck === "water" ? 2300 : 330, 1.8, 1.2);
        burst(68, 1, 0.65, true);
      } else if (car.damage > last.damage) {
        burst(1240, 0.45, 0.75);
        burst(84, 0.23, 0.5, true);
      }
      if (car.score > last.score) {
        burst(1850, 0.29, 0.45);
        burst(car.hit === "rider" ? 1046 : 784, 0.32, 0.13, true);
      }
    }
    last = car;
  };
}
