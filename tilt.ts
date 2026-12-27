import { clamp } from "./game.ts";

// DeviceOrientation reports gamma in [-90,90). A phone held upright can
// cross that seam without the driver turning the wheel through 180 degrees.
export class TiltSteering {
  private center = 0;
  private orientation?: number;
  private last = -Infinity;
  private turn = 0;

  reset() {
    this.orientation = undefined;
    this.last = -Infinity;
    this.turn = 0;
  }

  sample(
    now: number,
    gamma: number | null,
    beta: number | null,
    rotation: number,
    sensitivity: number,
  ) {
    const axis = rotation % 180 ? beta : gamma;
    if (axis === null || !Number.isFinite(axis)) return;
    const angle = axis * (rotation === 270 || rotation === 180 ? -1 : 1);
    if (this.orientation !== rotation || !this.fresh(now)) {
      this.orientation = rotation;
      this.center = angle;
    }
    const range = rotation % 180 ? 360 : 180;
    const delta = angle - this.center;
    const roll = delta - range * Math.round(delta / range);
    // Suppress hand tremor without adding a second time filter ahead of drive().
    const strength = clamp(
      (Math.abs(roll) - 1.4) / (75 / sensitivity - 1.4),
      0,
      1,
    );
    this.turn = Math.sign(roll) * strength * (0.76 + 0.24 * strength);
    this.last = now;
    return this.turn;
  }

  fresh(now: number) {
    return now - this.last < 500;
  }

  read(now: number) {
    return this.fresh(now) ? this.turn : 0;
  }
}
