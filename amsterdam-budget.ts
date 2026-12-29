// Keep the DOM HUD at native resolution. Only the WebGL drawing buffer scales.
export function pixelRatio(
  width: number,
  height: number,
  dpr: number,
  mobile: boolean,
) {
  return Math.min(
    dpr,
    2,
    mobile ? Math.sqrt(1050000 / Math.max(1, width * height)) : Infinity,
  );
}

// Frame intervals include CPU, GPU and browser scheduling. Ignore pauses and
// require sustained headroom before restoring resolution to avoid oscillation.
export class FrameBudget {
  scale = 1;
  private slow = 0;
  private fast = 0;
  sample(seconds: number) {
    if (seconds <= 0 || seconds > 0.15) {
      this.slow = this.fast = 0;
      return false;
    }
    this.slow =
      seconds > 0.024
        ? this.slow + seconds
        : Math.max(0, this.slow - 2 * seconds);
    this.fast =
      seconds < 0.019
        ? this.fast + seconds
        : Math.max(0, this.fast - 4 * seconds);
    const next =
      this.slow > 1.5
        ? Math.max(0.7, this.scale - 0.1)
        : this.fast > 5
          ? Math.min(1, this.scale + 0.1)
          : this.scale;
    if (Math.abs(next - this.scale) < 0.001) return false;
    this.scale = next;
    this.slow = this.fast = 0;
    return true;
  }
}

// 64 degree vertical FOV. Use physical render pixels, including after rotation.
export function focalPixels(height: number) {
  return height / (2 * Math.tan((32 * Math.PI) / 180));
}
export function detailedCar(pixels: number, near: boolean, rival: boolean) {
  return pixels > (near ? 90 : 112) * (rival ? 0.7 : 1);
}
