import { circuits, clamp, length, pose, tunnelLength } from "./game.ts";

// The portal lip sits at 8.81 m. Keep the extra portrait lift outside
// the tunnel until the trailing eye (up to 17.7 m behind) is clear.
export function portraitLift(s: number, track: number) {
  const at = ((s % length) + length) % length - circuits[track].tunnel;
  const outside = Math.max(-at, at - tunnelLength - 24);
  const u = clamp((outside - 4) / 36, 0, 1);
  return 1.95 * u * u * (3 - 2 * u);
}

// Orbit both anchors around the driver. This keeps the car's screen position
// stable and the horizon level while revealing an approaching bend.
export function frameBend(back: ReturnType<typeof pose>, front: ReturnType<typeof pose>,
  target: ReturnType<typeof pose>, s:number, x:number, track:number, strength:number) {
  if(strength<=0) return;
  const ahead=pose(s+32,clamp(x,-4,4),track);
  const a=Math.atan2(ahead.x-target.x,ahead.z-target.z)-Math.atan2(front.x-back.x,front.z-back.z);
  const yaw=clamp(Math.atan2(Math.sin(a),Math.cos(a))*.53,-.155,.155)*strength;
  const sin=Math.sin(yaw), cos=Math.cos(yaw);
  for(const p of [back,front]) {
    const dx=p.x-target.x, dz=p.z-target.z;
    p.x=target.x+dx*cos+dz*sin;
    p.z=target.z+dz*cos-dx*sin;
  }
}

// Require sustained headroom before growing the drawing buffer. A single
// compilation stall or a backgrounded tab shouldn't start a resize cycle.
export class Resolution {
  scale = 1;
  private good = 0;
  private slow = 0;
  update(fps: number, ceiling: number) {
    this.scale = Math.min(this.scale, ceiling);
    this.good = fps >= 57 ? this.good + 1 : 0;
    // Hold detail on power-saving browsers paced at 30 Hz.
    this.slow = fps < 29 || (fps > 31 && fps < 43) ? this.slow + 1 : 0;
    if (this.slow >= 2 || fps < 27) {
      this.scale = Math.max(0.75, this.scale - (fps < 27 ? 0.25 : 0.125));
      this.slow = 0;
    } else if (this.good >= 3) {
      this.scale = Math.min(ceiling, this.scale + 0.125);
      this.good = 0;
    }
    return this.scale;
  }
}

// Filter only the camera's lateral swing. Driver pose and input stay live.
// Each split-screen driver owns a separate history.
export class ChaseSwing {
  private last = -Infinity;
  private warp = -1;
  private value = 0;
  sample(now: number, warp: number, angle: number) {
    const target = clamp(angle * 3.6, -1.2, 1.2);
    const dt = now - this.last;
    if (this.warp !== warp || dt > 200 || dt < 0) this.value = target;
    else this.value += (target - this.value) * (1 - Math.exp(-dt / 85));
    this.last = now;
    this.warp = warp;
    return this.value;
  }
}

// Fade only the body of a close follower in the chase sightline. Keep a
// visible silhouette so the player can still judge a pass in progress.
export function followerOpacity(behind: number, lateral: number) {
  const overlap = clamp((2.8 - Math.abs(lateral)) / 1.8, 0, 1);
  const depth = clamp(behind / 1.5, 0, 1) * clamp((8 - behind) / 3, 0, 1);
  return 1 - 0.8 * overlap * depth;
}
