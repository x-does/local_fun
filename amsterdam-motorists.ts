import { nearby, surface, Vehicle } from "./amsterdam-physics.ts";
import { streetBody } from "./amsterdam-contact.ts";
import type { Point } from "./amsterdam-scene.ts";

// Follow legal road directions, on the right of two-way streets. Only use
// level streets: bridge decks and tunnels remain clear of ambient traffic.
function lane(r: number[], reverse: boolean) {
  if (r[4] < 3.2 || r[6] || r[7] || r[8] || r[9] || (reverse && r[10])) return;
  const [x, z, u, v] = reverse ? [r[2], r[3], r[0], r[1]] : r;
  const length = Math.hypot(u - x, v - z);
  if (length < 0.5) return;
  const s = (u - x) / length,
    c = (v - z) / length;
  const offset = r[10] || r[4] < 5 ? 0 : Math.min(1.7, r[4] / 4);
  return { x, z, u, v, length, s, c, offset };
}
type Lane = NonNullable<ReturnType<typeof lane>>;
function onward(l: Lane) {
  let best: Lane | undefined,
    score = -0.25;
  for (const r of nearby(l.u, l.v)?.roads ?? []) {
    const next = lane(r, r[0] !== l.u || r[1] !== l.v);
    if (!next || next.x !== l.u || next.z !== l.v) continue;
    const dot = l.s * next.s + l.c * next.c;
    if (dot > score) {
      best = next;
      score = dot;
    }
  }
  return best;
}
export class Motorist extends Vehicle {
  override readonly footprint = streetBody;
  stopped = 0;
  pause = 0;
  constructor(
    public serial: number,
    public road: Lane,
    d: number,
  ) {
    super();
    const { x, z, s, c, offset } = road;
    this.position = [x + s * d - c * offset, z + c * d + s * offset];
    this.angle = Math.atan2(s, c);
    this.speed = 7;
  }
  override impact(force: number) {
    if (force > 1) this.pause = 2;
  }
  drive(dt: number, others: Vehicle[]) {
    const [x, z] = this.position;
    // After a hit keep the impulse, including sideways and reverse motion.
    // The motorist yields toward its right verge before rejoining the lane.
    if (this.pause > 0) {
      this.pause = Math.max(0, this.pause - dt);
      const [vx, vz] = this.velocity();
      const a = this.angle;
      const side = this.pause > 1 ? 2.4 : 0;
      const dx = dt * (vx - side * Math.cos(a)),
        dz = dt * (vz + side * Math.sin(a));
      if (!this.move(dx, dz)) this.move(vx * dt, vz * dt);
      this.speed *= Math.exp(-2 * dt);
      this.lateral *= Math.exp(-2 * dt);
      return;
    }
    let l = this.road;
    let distance = (l.u - x) * l.s + (l.v - z) * l.c;
    for (let i = 0; distance < 2.8 && i < 6; i++) {
      const n = onward(l);
      if (!n) break;
      this.road = l = n;
      distance = (l.u - x) * l.s + (l.v - z) * l.c;
    }
    const a = Math.atan2(l.u - x - l.c * l.offset, l.v - z + l.s * l.offset);
    const turn = Math.atan2(Math.sin(a - this.angle), Math.cos(a - this.angle));
    const s = Math.sin(this.angle),
      c = Math.cos(this.angle);
    let target =
      distance < 2.8 ? 0 : Math.abs(turn) > 0.25 ? 4 : 8 + (this.serial % 4);

    let yieldRight = 0;
    for (const o of others) {
      if (o === this || Math.abs(o.height) > 1.5) continue;
      const dx = o.position[0] - x,
        dz = o.position[1] - z;
      const ahead = dx * s + dz * c;
      const side = dx * c - dz * s;
      if (
        ahead > 0 &&
        ahead < 28 &&
        Math.abs(side) < 2.35 &&
        Math.cos(o.angle - this.angle) < -0.5
      ) {
        yieldRight = Math.max(yieldRight, Math.min(1.8, 2.45 - side));
      }
      if (ahead > 0 && Math.abs(side) < 2.35)
        target = Math.min(target, Math.max(0, (ahead - 6) * 1.4));
    }
    this.speed += Math.max(-12 * dt, Math.min(3 * dt, target - this.speed));
    const angle = this.angle + Math.max(-dt * 1.35, Math.min(dt * 1.35, turn));
    if (yieldRight) {
      const offset = yieldRight * dt;
      const verge = surface(
        x - c * offset,
        z + s * offset,
        0,
        angle,
        undefined,
        streetBody,
      );
      if (verge?.paved && !verge.water && !verge.height) {
        this.position = [x - c * offset, z + s * offset];
      }
    }
    const u = this.position[0] + this.speed * dt * Math.sin(angle),
      v = this.position[1] + this.speed * dt * Math.cos(angle);
    const ground = surface(u, v, 0, angle, undefined, streetBody);
    if (
      !ground ||
      ground.water ||
      !ground.paved ||
      Math.abs(ground.height) > 0.1
    )
      this.speed = 0;
    else if (this.speed > 0) {
      this.angle = angle;
      this.position = [u, v];
    }
    this.lateral = 0;
    this.stopped = this.speed < 0.2 ? this.stopped + dt : 0;
  }
}
export class StreetFleet {
  cars: Motorist[] = [];
  private serial = 0;
  private spawnIn = 0;
  private cursor = 0;
  update(dt: number, drivers: Vehicle[]) {
    if (!drivers.length) {
      this.cars.length = 0;
      return;
    }
    const range = ([x, z]: Point) =>
      Math.min(
        ...drivers.map((d) => Math.hypot(d.position[0] - x, d.position[1] - z)),
      );
    this.spawnIn -= dt;
    if (this.spawnIn <= 0) {
      this.spawnIn = 0.5;
      this.cars = this.cars.filter(
        (c) =>
          range(c.position) < 175 && (c.stopped < 5 || range(c.position) < 45),
      );
      const d = drivers[this.cursor++ % drivers.length];
      const [x, z] = d.position;
      if (this.cars.length < Math.min(12, 5 * drivers.length)) {
        for (let i = 0; i < 8; i++) {
          const a = d.angle + (((this.cursor * 8 + i) * 2.39996) % 3.8) - 1.9;
          const roads =
            nearby(x + Math.sin(a) * 84, z + Math.cos(a) * 84)?.roads ?? [];
          let added = false;
          for (const r of roads) {
            const l = lane(r, !r[10] && (this.serial + i) % 2 === 0);
            if (!l || l.length < 5 || !onward(l)) continue;
            const along = Math.max(
              2,
              Math.min(
                l.length - 2,
                (x + Math.sin(a) * 84 - l.x) * l.s +
                  (z + Math.cos(a) * 84 - l.z) * l.c,
              ),
            );
            const candidate = new Motorist(this.serial, l, along);
            const [u, v] = candidate.position;
            if (
              range(candidate.position) < 54 ||
              Math.hypot(x - u, z - v) > 123 ||
              this.cars.some(
                (c) => Math.hypot(c.position[0] - u, c.position[1] - v) < 24,
              )
            )
              continue;
            const g = surface(u, v, 0, candidate.angle, undefined, streetBody);
            if (!g?.paved || g.water || g.height) continue;
            this.cars.push(candidate);
            this.serial++;
            added = true;
            break;
          }
          if (added) break;
        }
      }
    }
    const all = [...drivers, ...this.cars];
    for (const c of this.cars) c.drive(dt, all);
  }
  snapshot() {
    return this.cars.map((c) => [
      c.serial,
      Math.round(c.position[0] * 100),
      Math.round(c.position[1] * 100),
      Math.round(c.angle * 1000),
      Math.round(c.speed * 10),
    ]);
  }
}
