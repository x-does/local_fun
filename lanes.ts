import * as T from "three";
import { pose, type Driver } from "./game.ts";
import { tiles } from "./cup.ts";

// Reuse a single feathered texture for each of the nine lane markers.
export class Lanes {
  private pads: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>[] = [];
  constructor(scene: T.Scene, track: number) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d")!;
    const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 63);
    glow.addColorStop(0, "#ffffffaa");
    glow.addColorStop(0.65, "#ffffff48");
    glow.addColorStop(1, "#ffffff00");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = "white";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    for (const radius of [37, 48]) {
      ctx.beginPath();
      ctx.arc(64, 64, radius, 0.35, Math.PI * 2 - 0.35);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(64, 64, 13, 0, 2 * Math.PI);
    ctx.fillStyle = "white";
    ctx.fill();
    const map = new T.CanvasTexture(canvas),
      plane = new T.PlaneGeometry(6.6, 9);
    for (const s of tiles)
      for (let i = 0; i < 3; i++) {
        const p = pose(s, (i - 1) * 6, track);
        const pad = new T.Mesh(
          plane,
          new T.MeshBasicMaterial({
            map,
            color: [0xff9073, 0x55ffe0, 0xd590ff][i],
            transparent: true,
            depthWrite: false,
            blending: T.AdditiveBlending,
          }),
        );
        pad.position.set(p.x, p.y + 0.16, p.z);
        pad.rotation.set(-Math.PI / 2, p.a, 0, "YXZ");
        scene.add(pad);
        this.pads.push(pad);
      }
  }
  render(car: Driver, t: number) {
    const r = car.run!;
    for (let i = 0; i < this.pads.length; i++) {
      const pad = this.pads[i];
      pad.visible = !r.bingo && Math.floor(i / 3) === r.next % 3;
      if (pad.visible)
        pad.material.opacity =
          r.board & (1 << i) ? 0.18 : 0.86 + 0.14 * Math.sin(t * 0.09);
    }
  }
  dispose() {
    this.pads[0].material.map?.dispose();
  }
}
