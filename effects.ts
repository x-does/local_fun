import * as T from "three";
import { componentGeometry } from './finishes.ts';
import {
  pickups,
  pickupReset,
  pose,
  type CueKind,
  type State,
} from "./game.ts";

export const cueColors: Record<CueKind, string> = {
  pickup: "#74ffe1",
  Boost: "#ffc568",
  Pulse: "#ff81cb",
  Shield: "#84ecff",
  drift: "#ffa36a",
  sector: "#79ffe0",
  hit: "#ff6d82",
  block: "#92eaff",
  portal: "#55ffe8",
  arrive: "#55ffe8",
  cannon: "#ffcf74",
  land: "#ffe2a8",
  emptyPulse: "#ffc4e3",
  lap: "#fff2bd",
};

export class RaceEffects {
  private crates = new T.InstancedMesh(
    new T.TorusGeometry(0.79, 0.055, 5, 20),
    new T.MeshBasicMaterial({ color: "#94ffed" }),
    pickups.length,
  );
  private cores = new T.InstancedMesh(
    componentGeometry('pickup'),
    new T.MeshStandardMaterial({
      color: "#56ffdc",
      emissive: "#106e75",
      roughness: .23,
      flatShading: true,
    }),
    pickups.length,
  );
  private dummy = new T.Object3D();
  private slots: T.Group[] = [];
  private anchors: ReturnType<typeof pose>[];
  private rings: T.Mesh<T.RingGeometry, T.MeshBasicMaterial>[] = [];

  constructor(
    private scene: T.Scene,
    private track: number,
    chaos: boolean,
  ) {
    this.anchors = chaos ? pickups.map(({ s, x }) => pose(s, x, track)) : [];
    if (chaos) {
      this.crates.frustumCulled = this.cores.frustumCulled = false;
      scene.add(this.crates, this.cores);
    }
    const ring = new T.RingGeometry(0.58, 1, 48, 6);
    const points = ring.getAttribute("position"),
      shades = [];
    for (let i = 0; i < points.count; i++) {
      const r = Math.hypot(points.getX(i), points.getY(i));
      shades.push(
        1,
        1,
        1,
        Math.max(0, 1 - Math.abs(r - 0.93) / (r > 0.93 ? 0.07 : 0.35)) ** 2,
      );
    }
    ring.setAttribute("color", new T.Float32BufferAttribute(shades, 4));
    const spark = new T.TetrahedronGeometry(0.32);
    spark.setAttribute(
      "color",
      new T.Float32BufferAttribute(
        new Float32Array(spark.getAttribute("position").count * 4).fill(1),
        4,
      ),
    );
    for (let i = 0; i < 10; i++) {
      const fx = new T.Group();
      const material = new T.MeshBasicMaterial({
        transparent: true,
        vertexColors: true,
        forceSinglePass: true,
        opacity: 0,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
        fog: false,
      });
      const wave = new T.Mesh(ring, material);
      fx.add(wave);
      for (let j = 0; j < 5; j++) fx.add(new T.Mesh(spark, material));
      fx.visible = false;
      this.slots.push(fx);
      scene.add(fx);
    }
  }

  gate(s: number, x: number, portal: boolean) {
    const p = pose(s, x, this.track);
    const ring = new T.Mesh(
      new T.RingGeometry(
        portal ? 1.86 : 1.3,
        portal ? 2.02 : 1.55,
        24,
        1,
        0,
        Math.PI * 1.62,
      ),
      new T.MeshBasicMaterial({
        color: portal ? "#62edd9" : "#ffd078",
        side: T.DoubleSide,
        transparent: true,
        opacity: 0.74,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    ring.position.set(p.x, p.y + (portal ? 2.18 : 0.3), p.z);
    ring.rotation.set(portal ? 0 : -Math.PI / 2, portal ? p.a : 0, 0, "YXZ");
    this.rings.push(ring);
    this.scene.add(ring);
  }

  render(g: State) {
    const { t } = g;
    let visible = 0;
    for (const [i, p] of this.anchors.entries()) {
      if ((g.boxes?.[i] ?? 0) > Math.max(0, t)) continue;
      const respawn = g.boxes?.[i] ?? 0;
      const grow =
        respawn >= pickupReset ? Math.min(1, (t - respawn + 1) / 18) : 1;
      const bob = Math.sin(t * 0.065 + i);
      this.dummy.position.set(p.x, p.y + .96 + bob * .11, p.z);
      this.dummy.rotation.set(0.18 + bob * 0.12, t * 0.032 + i, 0.16);
      this.dummy.scale.setScalar(grow*.84);
      this.dummy.updateMatrix();
      this.crates.setMatrixAt(visible, this.dummy.matrix);
      this.cores.setMatrixAt(visible++, this.dummy.matrix);
    }
    if (this.anchors.length) {
      this.crates.count = this.cores.count = visible;
      this.crates.instanceMatrix.needsUpdate =
        this.cores.instanceMatrix.needsUpdate = true;
    }
    this.rings.forEach((m, i) => {
      m.rotation.z = t * (i % 2 ? 0.047 : -0.035);
      m.material.opacity = 0.58 + 0.15 * Math.sin(t * 0.11 + i);
    });

    let slot = 0;
    const cues = g.cues ?? [];
    for (let i = cues.length - 1; i >= 0 && slot < this.slots.length; i--) {
      const cue = cues[i];
      if (cue.kind === "emptyPulse") continue;
      const age = (t - cue.t) / (cue.kind === "Pulse" ? 37 : 29);
      if (age < 0 || age > 1) continue;
      const fx = this.slots[slot++];
      const p = pose(cue.s, cue.x, this.track);
      const vertical = cue.kind === "portal" || cue.kind === "arrive";
      fx.visible = true;
      fx.position.set(p.x, p.y + (vertical ? 2.3 : 0.3), p.z);
      fx.rotation.set(0, vertical ? p.a : 0, 0);
      const wave = fx.children[0] as T.Mesh<
        T.BufferGeometry,
        T.MeshBasicMaterial
      >;
      wave.material.color.set(cueColors[cue.kind]);
      wave.material.opacity = (1 - age) * 0.96;
      wave.rotation.x = vertical ? 0 : -Math.PI / 2;
      const radius =
        cue.kind === "portal"
          ? 3 * (1 - age)
          : 0.8 + age * (cue.kind === "Pulse" ? 21 : vertical ? 4 : 6);
      wave.scale.setScalar(radius);
      for (let j = 1; j < fx.children.length; j++) {
        const part = fx.children[j];
        const a = j * 2.4 + age,
          arc = Math.sin(age * Math.PI);
        part.position.set(
          Math.sin(a) * radius,
          vertical
            ? Math.cos(a) * radius
            : 0.4 + arc * (cue.kind === "lap" ? 6 : 1 + j * 0.35),
          vertical ? arc : Math.cos(a) * radius,
        );
        const width = 1 - age * 0.85;
        part.scale.set(width * 0.55, width * 0.6, width * 2.7);
        part.rotation.set(-arc, a, age * 5);
      }
    }
    for (; slot < this.slots.length; slot++) this.slots[slot].visible = false;
  }

  dispose() {
    // When chaos is off these meshes were never added to the scene.
    if (!this.anchors.length)
      for (const m of [this.crates, this.cores]) {
        m.geometry.dispose();
        m.material.dispose();
        m.dispose();
      }
  }
}
