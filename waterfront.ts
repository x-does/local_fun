import * as T from "three";
import { length, point, pose } from "./game.ts";
import { besideBore } from "./coast.ts";

// Positions and split normals are exported in Y-up metres followed by packed
// sRGB paint and a 16-bit index. All materials share one vertex-colour draw.
export function unpackScenery(data: ArrayBuffer) {
  const [n, count] = new Uint32Array(data, 0, 2);
  const offset = 8 + Math.ceil((27 * n) / 4) * 4;
  if (
    !n ||
    n > 65535 ||
    !count ||
    count % 3 ||
    offset + 2 * count !== data.byteLength
  )
    throw new Error("Invalid scenery mesh");
  const g = new T.BufferGeometry();
  g.setAttribute(
    "position",
    new T.BufferAttribute(new Float32Array(data, 8, n * 3), 3),
  );
  g.setAttribute(
    "normal",
    new T.BufferAttribute(new Float32Array(data, 8 + 12 * n, n * 3), 3),
  );
  const rgb = new Uint8Array(data, 8 + 24 * n, n * 3);
  const linear = Float32Array.from(rgb, (v) => srgb[v]);
  g.setAttribute("color", new T.BufferAttribute(linear, 3));
  g.setIndex(new T.BufferAttribute(new Uint16Array(data, offset, count), 1));
  g.computeBoundingSphere();
  return g;
}

const srgb = Float32Array.from(
  { length: 256 },
  (_, i) => new T.Color(i / 255, 0, 0).convertSRGBToLinear().r,
);
export const piers = [65, 189, 365, 569, 819];
export const bays = [8, 105, 163, 322, 522, 764];
export const inBay = (s: number, track: number) =>
  track === 0 && bays.some((start) => s >= start - 2 && s <= start + 31);

// Compact the visible transforms per split camera. A single sphere around the
// whole circuit would submit every leaf and every parked wheel on every frame.
export class Waterfront extends T.Group {
  dirty=false;
  private batches: {
    mesh: T.InstancedMesh;
    instances: { matrix: T.Matrix4; bounds: T.Sphere }[];
  }[] = [];
  private controller = new AbortController();
  private frustum = new T.Frustum();
  private projection = new T.Matrix4();
  constructor(track: number) {
    super();
    const path = Array.from({ length: length / 3 }, (_, i) =>
      point(i * 3, track),
    );
    const placements = new Map<string, T.Matrix4[]>();
    function place(
      name: string,
      s: number,
      x: number,
      y: number,
      rotation: number,
      scale: number,
      clearance: number,
    ) {
      const p = pose(s, x, track);
      if (
        besideBore(s, x, track) ||
        path.some((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < clearance ** 2)
      )
        return;
      const m = new T.Matrix4().makeRotationY(p.a + rotation);
      m.scale(new T.Vector3(scale, scale, scale)).setPosition(p.x, y, p.z);
      if (!placements.has(name)) placements.set(name, []);
      placements.get(name)!.push(m);
    }
    if (track === 0) {
      for (const [k, start] of bays.entries())
        for (let i = 0; i < 8; i++) {
          if (i === 2 || i === 5) continue;
          const name = [
            "pickup",
            "van",
            "trailer",
            "pickup",
            "van",
            "pickup",
            "trailer",
          ][(i + 3 * k) % 7];
          place(
            name,
            start + i * 3.6 + 1.8,
            -18,
            0.13,
            (i % 2 ? 0.5 : -0.5) * Math.PI + 0.04 * Math.sin(i + k),
            0.96,
            17.8,
          );
        }
      for (const s of piers)
        place("marina", s, -39, -1.05, -Math.PI / 2, 1, 37);
    }
    if (track < 3) {
      for (let i = 0; i < 68; i++) {
        const s = i * 13.2 + 4 + 3 * Math.sin(i * 17);
        if (!inBay(s, track))
          place(
            "palm",
            s,
            -20.3 + Math.sin(i * 11),
            0.06,
            i * 2.4,
            0.74 + (0.49 * ((i * 17) % 23)) / 23,
            18.5,
          );
      }
      for (let i = 0; i < 185; i++) {
        const s = i * 4.85 + 1.2 * Math.sin(i * 3);
        if (!inBay(s, track))
          place(
            "scrub",
            s,
            -20 + 1.4 * Math.cos(i * 13),
            0.04,
            Math.PI / 2 + 0.5 * Math.sin(i),
            0.65 + ((i * 19) % 31) / 40,
            18,
          );
      }
    }
    for (const [name, matrices] of placements) {
      const url = new URL(`./assets/${name}.bin`, import.meta.url);
      const { signal } = this.controller;
      fetch(url, { signal })
        .then((res) => {
          if (!res.ok) throw new Error(`Missing scenery: ${name}`);
          return res.arrayBuffer();
        })
        .then((data) => {
          if (signal.aborted) return;
          const g = unpackScenery(data);
          const mesh = new T.InstancedMesh(
            g,
            new T.MeshLambertMaterial({
              vertexColors: true,
              side: T.DoubleSide,
            }),
            matrices.length,
          );
          mesh.frustumCulled = false;
          mesh.castShadow=true;
          mesh.receiveShadow=true;
          this.dirty=true;
          if (name === "marina") mesh.layers.enable(1);
          mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
          const instances = matrices.map((matrix) => ({
            matrix,
            bounds: g.boundingSphere!.clone().applyMatrix4(matrix),
          }));
          this.batches.push({ mesh, instances });
          this.add(mesh);
        })
        .catch((e) => {
          if (!signal.aborted) console.warn(e);
        });
    }
  }
  prepare(camera: T.Camera, reduced: boolean, bake=false) {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(
      this.projection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    for (const { mesh, instances } of this.batches) {
      mesh.count = 0;
      for (const { matrix, bounds } of instances) {
        if (
          !bake && (!this.frustum.intersectsSphere(bounds) ||
          bounds.center.distanceToSquared(camera.position) >
            (reduced ? 110 : 220) ** 2)
        )
          continue;
        mesh.setMatrixAt(mesh.count++, matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  cancel() {
    this.controller.abort();
  }
}
