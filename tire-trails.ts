import * as T from "three";
import {
  clamp,
  driftReady,
  driftGold,
  elevation,
  pose,
  type Driver,
} from "./game.ts";

const steps = 14;
type Contact = {
  x: number;
  z: number;
  y: number;
  yaw: number;
  tick: number;
  charge: number;
};
type Trail = { warp: number; released: boolean; samples: Contact[] };

// One short strip per rear tire in a single draw. Store actual wheel contacts
// so the trails follow countersteering and keep their shape on bank transitions.
export class TireTrails extends T.Mesh<T.BufferGeometry, T.MeshBasicMaterial> {
  private history = new Map<string, Trail>();
  constructor() {
    const g = new T.BufferGeometry(),
      indices: number[] = [];
    for (let i = 0; i < steps; i++)
      for (const side of [0, 2]) {
        const n = i * 4 + side;
        indices.push(n, n + 1, n + 4, n + 1, n + 5, n + 4);
      }
    for (const [name, size] of [
      ["position", 3],
      ["color", 4],
    ] as const)
      g.setAttribute(
        name,
        new T.BufferAttribute(
          new Float32Array((steps + 1) * 4 * size),
          size,
        ).setUsage(T.DynamicDrawUsage),
      );
    g.setIndex(indices);
    super(
      g,
      new T.MeshBasicMaterial({
        transparent: true,
        vertexColors: true,
        side: T.DoubleSide,
        depthWrite: false,
        forceSinglePass: true,
      }),
    );
    this.visible = false;
    this.frustumCulled = false;
  }
  follow(car: Driver, track: number, tick: number, enabled: boolean) {
    this.visible = false;
    if (
      !enabled ||
      car.flight ||
      car.stun ||
      car.warp !== this.history.get(car.id)?.warp
    ) {
      this.history.delete(car.id);
      if (!enabled || car.flight || car.stun) return;
    }
    let trail = this.history.get(car.id);
    if (!trail)
      this.history.set(
        car.id,
        (trail = { warp: car.warp, released: false, samples: [] }),
      );
    const samples = trail.samples,
      last = samples.at(-1);
    if (
      last &&
      (tick < last.tick ||
        ((trail.released || tick - last.tick > 6) && car.charge > 0))
    )
      samples.length = 0;
    trail.released = car.charge <= 0;
    while (samples.length && tick - samples[0].tick > steps) samples.shift();
    if (car.charge > 0 && (!samples.length || tick - last!.tick >= 0.95)) {
      const p = pose(car.s, car.x, track),
        yaw = p.a - car.a;
      samples.push({
        x: p.x - 1.27 * Math.sin(yaw),
        z: p.z - 1.27 * Math.cos(yaw),
        y: elevation(car.s - 1.27, track) + 0.143,
        yaw,
        tick,
        charge: car.charge,
      });
      if (samples.length > steps + 1) samples.shift();
    }
    if (samples.length < 2) return;
    const { position, color } = this.geometry.attributes;
    let i = 0;
    for (const p of samples) {
      const fade = clamp(1 - (tick - p.tick) / steps, 0, 1);
      const gold = p.charge >= driftGold,
        ready = p.charge >= driftReady;
      const half = (ready ? 0.117 : 0.093) * (0.45 + 0.55 * fade);
      const dx = Math.cos(p.yaw),
        dz = Math.sin(p.yaw);
      for (const offset of [
        -0.91 - half,
        -0.91 + half,
        0.91 - half,
        0.91 + half,
      ]) {
        position.setXYZ(i, p.x + dx * offset, p.y, p.z - dz * offset);
        color.setXYZW(
          i++,
          gold ? 1 : 0.018,
          gold ? 0.55 : ready ? 0.88 : 0.022,
          ready && !gold ? 0.78 : 0.03,
          fade * (ready ? 0.86 : 0.56),
        );
      }
    }
    position.needsUpdate = color.needsUpdate = true;
    this.geometry.setDrawRange(0, 12 * (samples.length - 1));
    this.visible = true;
  }
}
