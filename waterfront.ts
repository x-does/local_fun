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
  // Normalized linear RGB16 preserves dark tones and halves the color stream.
  const linear = Uint16Array.from(rgb, (v) => srgb[v]);
  g.setAttribute("color", new T.BufferAttribute(linear, 3, true));
  g.setIndex(new T.BufferAttribute(new Uint16Array(data, offset, count), 1));
  g.computeBoundingSphere();
  return g;
}

const srgb = Uint16Array.from({ length: 256 }, (_, i) =>
  Math.round(65535 * new T.Color(i / 255, 0, 0).convertSRGBToLinear().r),
);
export const piers = [65, 189, 365, 569, 819];
export const bays = [8, 105, 163, 322, 522, 764];
export const inBay = (s: number, track: number) =>
  track === 0 && bays.some((start) => s >= start - 2 && s <= start + 31);

// Projected bounding diameter in drawing-buffer pixels. Leave a dead band
// on either side of the transition when the camera or resolution oscillates.
export function detailed(pixels: number, threshold: number, previous: boolean) {
  return pixels >= threshold * (previous ? 0.86 : 1.08);
}

type Batch = {
  near?: T.InstancedMesh;
  far?: T.InstancedMesh;
  threshold: number;
  requestNear?: () => void;
  instances: { matrix: T.Matrix4; bounds: T.Sphere; close: Set<string>; tint: T.Color }[];
};

// Compact the visible transforms per split camera. A single sphere around the
// whole circuit would submit every leaf and every parked wheel on every frame.
export class Waterfront extends T.Group {
  dirty = false;
  readonly reflectionSites: T.Vector4[] = [];
  private batches: Batch[] = [];
  private controller = new AbortController();
  private frustum = new T.Frustum();
  private projection = new T.Matrix4();
  private eyeSpace = new T.Vector3();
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
      const plant = name==='palm' || name==='scrub';
      for (const [i,m] of matrices.entries()) {
        if(plant) {
          const spread = 1+.17*Math.sin(i*37.41);
          m.scale(new T.Vector3(spread,1+.062*Math.cos(i*25.1),1/spread));
        }
        if(name==='palm' || name==='marina') {
          const p=new T.Vector3().setFromMatrixPosition(m);
          this.reflectionSites.push(new T.Vector4(p.x,p.y+(plant?8:6),p.z,plant?3.5:9));
        }
      }
      const batch: Batch = {
        threshold:
          name === "marina"
            ? 206
            : name === "palm"
              ? 92
              : name === "scrub"
                ? 29
                : 47,
        instances: [],
      };
      this.batches.push(batch);
      const load = async (level: "near" | "far") => {
        const { signal } = this.controller;
        const file = level === "near" ? name : `${name}-far`;
        try {
          const res = await fetch(
            new URL(`./assets/${file}.bin`, import.meta.url),
            { signal },
          );
          if (!res.ok) throw new Error(`Missing scenery: ${file}`);
          const data = await res.arrayBuffer();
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
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          this.dirty = true;
          if (name === "marina") mesh.layers.enable(1);
          mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
          mesh.instanceColor = new T.InstancedBufferAttribute(
            new Float32Array(matrices.length * 3), 3,
          ).setUsage(T.DynamicDrawUsage);
          mesh.count = 0;
          batch[level] = mesh;
          if (!batch.instances.length) {
            batch.instances = matrices.map((matrix,i) => ({
              matrix,
              tint: new T.Color().setRGB(1+.085*Math.sin(13*i),1+.072*Math.cos(4*i),1+.09*Math.sin(i*7.73))
                .multiplyScalar(plant ? .93+.13*Math.cos(i*41.7) : .955+.055*Math.sin(i*19.1)),
              close: new Set<string>(),
              bounds: g.boundingSphere!.clone().applyMatrix4(matrix),
            }));
          } else {
            for (const { bounds, matrix } of batch.instances)
              bounds.union(g.boundingSphere!.clone().applyMatrix4(matrix));
          }
          this.add(mesh);
        } catch (e) {
          if (!signal.aborted) console.warn(e);
          if (!signal.aborted && level === "far") batch.requestNear?.();
        }
      };
      batch.requestNear = () => {
        batch.requestNear = undefined;
        void load("near");
      };
      void load("far");
    }
  }
  prepare(
    camera: T.Camera,
    reduced: boolean,
    bake: boolean,
    height: number,
    seat: string,
  ) {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(
      this.projection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    const projection = height * camera.projectionMatrix.elements[5];
    for (const batch of this.batches) {
      const { near, far, instances, threshold } = batch;
      if (near) near.count = 0;
      if (far) far.count = 0;
      for (const { matrix, bounds, close, tint } of instances) {
        const distance = bounds.center.distanceTo(camera.position);
        const visible =
          distance <= (reduced ? 110 : 220) &&
          this.frustum.intersectsSphere(bounds);
        if (!bake && !visible) continue;
        // Off-axis objects near the edge of a wide phone view project larger
        // than their radial distance suggests. Use camera-space depth here.
        const depth = -this.eyeSpace
          .copy(bounds.center)
          .applyMatrix4(camera.matrixWorldInverse).z;
        const pixels = (projection * bounds.radius) / Math.max(0.01, depth);
        if (visible && pixels >= 0.8 * threshold) batch.requestNear?.();
        const high = visible && detailed(pixels, threshold, close.has(seat));
        if (high) close.add(seat);
        else close.delete(seat);
        const mesh = (high ? near : far) ?? far ?? near!;
        mesh.setColorAt(mesh.count,tint);
        mesh.setMatrixAt(mesh.count++, matrix);
      }
      for(const mesh of [near,far]) if (mesh?.count) {
        for (const attribute of [mesh.instanceMatrix, mesh.instanceColor!]) {
          attribute.clearUpdateRanges();
          attribute.addUpdateRange(0, mesh.count * attribute.itemSize);
          attribute.needsUpdate = true;
        }
      }
    }
  }
  cancel() {
    this.controller.abort();
  }
}
