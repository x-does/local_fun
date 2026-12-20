import * as T from "three";
import { colors, pose, type State } from "./game.ts";
import { sunGates } from "./sun.ts";

// Bake the enamel, highlights and faceted rays into one draw per arch.
function sunrise() {
  const positions: number[] = [],
    shades: number[] = [],
    indices: number[] = [];
  const amber = new T.Color(0xff782b),
    gold = new T.Color(0xffca32),
    light = new T.Color(0xfffac1);
  function vertex(angle: number, radius: number, color: T.Color) {
    positions.push(
      (3.5 + radius) * Math.cos(angle),
      (4 + radius) * Math.sin(angle),
      0,
    );
    shades.push(color.r, color.g, color.b);
    return positions.length / 3 - 1;
  }
  for (let i = 0; i <= 48; i++) {
    const a = (i * Math.PI) / 48;
    const n = vertex(a, 0, light);
    vertex(a, 0.13, light);
    vertex(a, 0.26, gold);
    vertex(a, 0.38, amber);
    vertex(a, 0.49, gold);
    vertex(a, 0.55, light);
    if (i)
      for (const j of [n, n + 1, n + 2, n + 4])
        indices.push(j - 6, j - 5, j, j, j - 5, j + 1);
  }
  for (let i = 1; i < 16; i++) {
    const a = (i * Math.PI) / 16,
      width = i % 2 ? 0.028 : 0.052;
    const n = vertex(a, 0.63, gold);
    vertex(a - width, 0.82, amber);
    vertex(a, i === 8 ? 1.95 : i % 2 ? 1.1 : 1.56, light);
    vertex(a + width, 0.82, gold);
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(shades, 3));
  geometry.setIndex(indices);
  return new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
}

function glow(geometry: T.BufferGeometry, intensity: (r: number) => number) {
  const points = geometry.getAttribute("position"),
    shades = [];
  for (let i = 0; i < points.count; i++) {
    const r = Math.hypot(points.getX(i), points.getY(i));
    shades.push(1, 0.55, 0.06, intensity(r));
  }
  geometry.setAttribute("color", new T.Float32BufferAttribute(shades, 4));
  return new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    forceSinglePass: true,
  });
}

export class SunGates {
  private gates: T.Mesh[] = [];
  private pad = new T.RingGeometry(0, 1, 40, 12);
  private shine = glow(this.pad, (r) =>
    Math.abs(r - 0.83) < 0.03 ? 1 : 0.7 * (1 - r),
  );
  private trails: T.InstancedMesh;
  private streak = new T.Object3D();

  constructor(scene: T.Scene, track: number) {
    const arch = sunrise();
    const pad = new T.Mesh(this.pad, this.shine);
    pad.rotation.x = -Math.PI / 2;
    pad.scale.set(4.2, 1.9, 1);
    pad.position.y = 0.12;
    arch.add(pad);
    for (const { s, x } of sunGates[track]) {
      const p = pose(s, x, track),
        gate = arch.clone();
      gate.position.set(p.x, p.y, p.z);
      gate.rotation.y = p.a;
      this.gates.push(gate);
      scene.add(gate);
    }

    // Two tapered ribbons per kart, fading from the rear wheels.
    const ribbon = new T.PlaneGeometry(0.46, 4);
    const points = ribbon.getAttribute("position");
    for (let i = 2; i < 4; i++) points.setX(i, points.getX(i) * 0.1);
    ribbon.translate(0, -2, 0);
    const material = glow(ribbon, (r) => Math.max(0, 1.1 - r * 0.28));
    ribbon.rotateX(Math.PI / 2);
    this.trails = new T.InstancedMesh(ribbon, material, colors.length * 2);
    this.trails.frustumCulled = false;
    this.trails.count = 0;
    scene.add(this.trails);
  }

  render(g: State, focus: number, cars: T.Group[]) {
    const mask = g.cars[focus]?.sun ?? 0;
    for (let i = 0; i < this.gates.length; i++)
      this.gates[i].visible = !(mask & (1 << i));
    this.shine.opacity = 0.88 + 0.12 * Math.sin(g.t * 0.08);

    let count = 0;
    const streak = this.streak;
    for (let i = 0; i < cars.length; i++) {
      if (g.cars[i].sun !== 7) continue;
      const car = cars[i];
      streak.quaternion.copy(car.quaternion);
      for (let side = -1; side <= 1; side += 2) {
        streak.position.set(side * 0.84, 0.31, -1.35);
        streak.position.applyQuaternion(car.quaternion).add(car.position);
        streak.scale.z = 1 + 0.1 * Math.sin(g.t * 0.25 + i + side);
        streak.updateMatrix();
        this.trails.setMatrixAt(count++, streak.matrix);
      }
    }
    this.trails.count = count;
    if (count) this.trails.instanceMatrix.needsUpdate = true;
  }
}
