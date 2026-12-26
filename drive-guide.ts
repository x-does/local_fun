import * as T from "three";
import { clamp, pose, type Driver } from "./game.ts";

// Lay the ribbon on the actual curved surface. Each split camera reuses the
// same small dynamic buffer and projects its own driver's lane.
export class DriveGuide extends T.Mesh<T.BufferGeometry, T.MeshBasicMaterial> {
  constructor() {
    const geometry = new T.BufferGeometry();
    const colors = [],
      indices = [];
    for (let i = 0; i <= 16; i++) {
      const fade = Math.min(1, (16 - i) / 5);
      for (const x of [-1, -0.9, 0.9, 1]) {
        colors.push(0.002, 0.15, 1, Math.abs(x) === 1 ? 0 : 0.63 * fade);
      }
      if (i < 16)
        for (let j = 0; j < 3; j++) {
          const a = i * 4 + j;
          indices.push(a, a + 1, a + 4, a + 1, a + 5, a + 4);
        }
    }
    geometry.setIndex(indices);
    geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 4));
    geometry.setAttribute(
      "position",
      new T.BufferAttribute(new Float32Array(68 * 3), 3).setUsage(
        T.DynamicDrawUsage,
      ),
    );
    super(
      geometry,
      new T.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        side: T.DoubleSide,
        depthWrite: false,
        forceSinglePass: true,
      }),
    );
    this.frustumCulled = false;
    this.renderOrder = -1;
  }
  follow(car: Driver, track: number) {
    const position = this.geometry.getAttribute("position");
    const span = 15 + clamp(car.v * 0.22, 0, 12);
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      const x = car.x + (clamp(car.x, -7.7, 7.7) - car.x) * u * u * (3 - 2 * u);
      const p = pose(car.s + span * u, x, track);
      const dx = Math.cos(p.a),
        dz = Math.sin(p.a);
      for (let j = 0; j < 4; j++) {
        const offset = (j < 2 ? -1 : 1) * (j === 0 || j === 3 ? 1.12 : 1);
        position.setXYZ(
          i * 4 + j,
          p.x - dx * offset,
          p.y + 0.115,
          p.z + dz * offset,
        );
      }
    }
    position.needsUpdate = true;
  }
}
