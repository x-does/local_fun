import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Motion } from "./motion.ts";
import {
  colors,
  pose,
  point,
  length,
  ranking,
  clamp,
  type State,
} from "./game.ts";
const block = new T.BoxGeometry();
const palettes = [
  ["#190f3b", "#874598", "#ff7968", "#ffcb71", "#ffe5a0"],
  ["#320f36", "#bb3459", "#ff8746", "#ffce71", "#fff7cc"],
  ["#10133c", "#4947a6", "#be79cb", "#ffad9a", "#7affef"],
];
function sunset(track: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!,
    gradient = ctx.createLinearGradient(0, 0, 0, 512);
  palettes[track]
    .slice(0, 4)
    .forEach((color, i) =>
      gradient.addColorStop([0, 0.16, 0.29, 0.4][i], color),
    );
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 2, 512);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}
// Bake the little painted parts into one draw call per driver.
function bake(group: T.Group) {
  const parts = group.children.map((child) => {
    const mesh = child as T.Mesh<T.BufferGeometry, T.MeshLambertMaterial>;
    mesh.updateMatrix();
    const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrix);
    const count = geometry.getAttribute("position").count,
      colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) mesh.material.color.toArray(colors, 3 * i);
    geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
    mesh.material.dispose();
    if (mesh.geometry !== block) mesh.geometry.dispose();
    return geometry;
  });
  group.clear();
  group.add(
    new T.Mesh(
      mergeGeometries(parts),
      new T.MeshLambertMaterial({ vertexColors: true }),
    ),
  );
  parts.forEach((p) => p.dispose());
}
function box(
  parent: T.Object3D,
  color: string,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
) {
  const mesh = new T.Mesh(block, new T.MeshLambertMaterial({ color }));
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
function vehicle(i: number, tank: boolean) {
  const car = new T.Group(),
    paint = colors[i];
  box(car, paint, 1.8, 0.55, 2.7, 0, 0.54, 0);
  box(car, "#112433", 1.15, 0.62, 1.3, 0, 1, 0);
  for (const x of [-0.98, 0.98])
    for (const z of [-0.94, 0.94]) {
      const tire = new T.Mesh(
        new T.CylinderGeometry(0.44, 0.44, 0.53, 12),
        new T.MeshLambertMaterial({ color: "#171325" }),
      );
      tire.rotation.z = Math.PI / 2;
      tire.position.set(x, 0.44, z);
      car.add(tire);
      const hub = new T.Mesh(
        new T.CylinderGeometry(0.24, 0.24, 0.55, 10),
        new T.MeshLambertMaterial({ color: "#ffba42" }),
      );
      hub.rotation.z = Math.PI / 2;
      hub.position.copy(tire.position);
      car.add(hub);
    }
  if (tank) {
    box(car, paint, 1.4, 0.4, 1.4, 0, 1.34, 0);
    box(car, "#bedddc", 0.35, 0.35, 2.3, 0, 1.34, 1.4);
  } else {
    const helmet = new T.Mesh(
      new T.SphereGeometry(0.52, 16, 10),
      new T.MeshLambertMaterial({ color: "#fff1d2" }),
    );
    helmet.position.y = 1.56;
    car.add(helmet);
    const band = new T.Mesh(
      new T.CylinderGeometry(0.509, 0.52, 0.2, 16),
      new T.MeshLambertMaterial({ color: paint }),
    );
    band.position.y = 1.55;
    car.add(band);
    box(car, "#19305a", 0.84, 0.24, 0.25, 0, 1.58, 0.35);
    for (const side of [-1, 1]) {
      box(car, paint, 0.32, 0.4, 1.17, side * 0.69, 0.92, 0.16);
      box(car, "#261630", 0.12, 0.5, 0.13, side * 0.56, 0.9, -1.15);
      box(car, "#ffec9f", 0.1, 0.08, 0.51, side * 0.82, 1.19, -1.2);
    }
    box(car, "#231834", 1.8, 0.22, 0.21, 0, 0.26, -1.36);
    box(car, paint, 2.1, 0.15, 0.45, 0, 1.12, -1.2);
    box(car, "#ff5533", 1.6, 0.15, 0.12, 0, 0.61, -1.4);
    box(car, "#8efaff", 1.4, 0.19, 0.15, 0, 0.66, 1.34);
  }
  bake(car);
  if (!tank) {
    const exhaust = box(car, "#ffbe31", 0.65, 0.21, 1.7, 0, 0.45, -2.14);
    exhaust.name = "jet";
    exhaust.visible = false;
    const light = box(car, "#ff2424", 1.66, 0.19, 0.09, 0, 0.61, -1.49);
    light.name = "brake";
    light.visible = false;
  }
  return car;
}
export class View {
  scene = new T.Scene();
  cam = new T.PerspectiveCamera(62, 1, 0.2, 550);
  renderer: T.WebGLRenderer;
  cars: T.Group[] = [];
  shots: T.Mesh[] = [];
  scale = 0;
  adaptive = 1;
  motion = false;
  mode = 0;
  focus = 0;
  next = 0;
  last = 0;
  frames = 0;
  fps = 0;
  timeline: Motion;
  worst = 0;
  private peak = 0;
  private previous = 0;
  canvas: HTMLCanvasElement;
  map: HTMLCanvasElement;
  constructor(
    canvas: HTMLCanvasElement,
    map: HTMLCanvasElement,
    private g: State,
    local: boolean,
  ) {
    this.timeline = new Motion(local);
    this.canvas = canvas;
    this.map = map;
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: "high-performance",
    });
    const tank = g.cfg.game === "tanks";
    this.scene.background = tank ? new T.Color("#17142d") : sunset(g.cfg.track);
    this.scene.fog = new T.FogExp2("#aa527c", 0.005);
    this.scene.add(new T.HemisphereLight(0xfffaff, 0x699ec4, 1.9));
    const light = new T.DirectionalLight(0xffddaa, 1.65);
    light.position.set(-80, 120, 40);
    this.scene.add(light);
    this.cars = g.cars.map((_, i) => vehicle(i, tank));
    this.scene.add(...this.cars);
    if (tank) {
      box(this.scene, "#173246", 74, 0.5, 74, 0, 0, 0);
      const grid = new T.GridHelper(72, 18, 0x61dccc, 0x326074);
      grid.position.y = 0.26;
      this.scene.add(grid);
      for (const n of [-36, 36]) {
        box(this.scene, "#3debd4", 0.4, 1, 72, n, 0.5, 0);
        box(this.scene, "#ff8451", 72, 1, 0.4, 0, 0.5, n);
      }
    } else this.track();
  }
  track() {
    const t = this.g.cfg.track;
    box(this.scene, "#382151", 1100, 0.1, 1100, 0, -2, 0);
    const disc = document.createElement("canvas");
    disc.width = disc.height = 256;
    const ctx = disc.getContext("2d")!;
    ctx.fillStyle = palettes[t][4];
    ctx.beginPath();
    ctx.arc(128, 128, 127, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 7; i++) ctx.clearRect(0, 132 + i * 17, 256, 2 + i);
    const texture = new T.CanvasTexture(disc);
    texture.colorSpace = T.SRGBColorSpace;
    const sun = new T.Sprite(
      new T.SpriteMaterial({ map: texture, fog: false, depthWrite: false }),
    );
    sun.scale.setScalar(116);
    sun.position.set(342, 65, 112);
    this.scene.add(sun);
    const road: number[] = [],
      tints: number[] = [];
    for (let s = 0; s < length; s += 3) {
      for (const [l, r, color] of [
        [-12, 12, "#241d39"],
        [-11, -10, s % 12 < 6 ? "#ff7850" : "#fff0ce"],
        [10, 11, s % 12 < 6 ? "#ff7850" : "#fff0ce"],
        [-0.1, 0.1, s % 12 < 6 ? "#9683ad" : ""],
        [-9.6, -9.4, "#ffe294"],
        [9.4, 9.6, "#ffe294"],
        [
          -10,
          10,
          s === 0
            ? "#fff3d4"
            : this.g.cfg.chaos && (s + 1) % 150 === 64
              ? "#52ffcf"
              : "",
        ],
      ] as const) {
        if (!color) continue;
        const c = new T.Color(color);
        for (const [i, x] of [
          [s, l],
          [s, r],
          [s + 3, l],
          [s, r],
          [s + 3, r],
          [s + 3, l],
        ]) {
          const p = pose(i, x, t);
          road.push(p.x, l === -12 ? 0 : l === -10 ? 0.07 : 0.03, p.z);
          tints.push(c.r, c.g, c.b);
        }
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(road, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(tints, 3));
    this.scene.add(
      new T.Mesh(
        geo,
        new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
      ),
    );
    // One instanced draw for the skyline, illuminated windows and track markers.
    const blocks = new T.InstancedMesh(block, new T.MeshBasicMaterial(), 1400),
      o = new T.Object3D();
    let n = 0;
    function add(
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      color: string,
    ) {
      o.position.set(x, y, z);
      o.scale.set(w, h, d);
      o.updateMatrix();
      blocks.setMatrixAt(n, o.matrix);
      blocks.setColorAt(n++, new T.Color(color));
    }
    for (let i = 0; i < 180; i++) {
      const a = i * 2.4,
        r = 212 + 25 * Math.sin(i),
        h = 10 + ((i * 17) % 65),
        x = r * Math.sin(a),
        z = r * Math.cos(a);
      add(x, h / 2 - 2, z, 15, h, 15, "#211736");
      for (let j = 0; j < 4; j++)
        add(
          x,
          h - 5 * j,
          z,
          15.2,
          0.36,
          15.2,
          j % 2 ? "#ff975f" : palettes[t][4],
        );
    }
    for (let i = 0; i < length; i += 9)
      for (const x of [-11.6, 11.6]) {
        const p = pose(i, x, t);
        add(p.x, 0.6, p.z, 0.4, 1.3, 0.4, x < 0 ? palettes[t][4] : "#ff7745");
      }
    const gate = new T.Group();
    for (const x of [-11, 11]) {
      box(gate, "#251636", 0.7, 7, 0.8, x, 3.5, 0);
      box(gate, "#ffb22b", 0.76, 5, 0.85, x, 3, 0);
    }
    box(gate, "#18112d", 23, 2, 0.75, 0, 7, 0);
    for (let i = 0; i < 28; i++)
      for (let row = 0; row < 2; row++)
        if ((i + row) % 2)
          box(
            gate,
            "#fff0c8",
            0.8,
            0.8,
            0.8,
            i * 0.8 - 10.8,
            6.6 + row * 0.8,
            0,
          );
    bake(gate);
    const start = pose(0, 0, t);
    gate.position.set(start.x, 0, start.z);
    gate.rotation.y = start.a;
    this.scene.add(gate);
    for (let i = 0; i < length; i += 36) {
      const p = pose(i, -21, t);
      const height = 9 + 3 * Math.sin(i);
      add(p.x, height / 2 - 1, p.z, 0.52, height + 2, 0.52, "#1c1232");
      for (let j = 0; j < 7; j++) {
        const angle = (j * 2 * Math.PI) / 7;
        o.rotation.set(0, angle, 0);
        o.rotateX(0.34);
        add(
          p.x + 2 * Math.sin(angle),
          height - 0.5,
          p.z + 2 * Math.cos(angle),
          1.25,
          0.25,
          4.7,
          "#23133c",
        );
      }
      o.rotation.set(0, 0, 0);
    }
    if (this.g.cfg.chaos)
      for (let s = 65; s < length; s += 150) {
        for (const x of [-7, 0, 7]) {
          const p = pose(s, x, t);
          o.rotation.set(0.7, p.a, 0.7);
          add(p.x, 1.4, p.z, 1.15, 1.15, 1.15, "#55ffe0");
        }
      }
    blocks.count = n;
    this.scene.add(blocks);
  }
  update(g: State) {
    this.timeline.push(g, performance.now());
  }
  render(now: number, id: string) {
    this.g = this.timeline.sample(now);
    const { renderer: r, cam, g } = this,
      tank = g.cfg.game === "tanks",
      w = innerWidth,
      h = innerHeight;
    if (!this.last) this.last = this.previous = now;
    this.peak = Math.max(this.peak, now - this.previous);
    this.previous = now;
    this.frames++;
    if (now - this.last > 1000) {
      this.fps = Math.round((this.frames * 1000) / (now - this.last));
      this.worst = Math.round(this.peak);
      this.peak = 0;
      if (this.last)
        this.adaptive = clamp(
          this.adaptive + (this.fps < 40 ? -0.1 : this.fps > 56 ? 0.05 : 0),
          0.5,
          1,
        );
      this.frames = 0;
      this.last = now;
    }
    const scale = (this.scale || this.adaptive) * Math.min(1, 1500 / w);
    if (
      this.canvas.width !== Math.floor(w * scale) ||
      this.canvas.height !== Math.floor(h * scale)
    ) {
      r.setSize(w * scale, h * scale, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    }
    const me = g.cars.findIndex((c) => c.id === id),
      t = g.cfg.track;
    if (me >= 0 && this.mode === 0) this.focus = me;
    else if (this.mode >= 2) this.focus = (this.mode - 2) % g.cars.length;
    else if (g.t >= this.next) {
      const sorted = ranking(g);
      const battle = sorted.find(
        (c, i) => !c.finish && Math.abs(c.s - sorted[i + 1]?.s) < 8,
      );
      this.focus = g.cars.indexOf(
        battle || sorted.find((c) => !c.finish) || sorted[0],
      );
      this.next = g.t + 300;
    }
    g.cars.forEach((c, i) => {
      const mesh = this.cars[i];
      const p = tank ? { x: c.x, z: c.s, a: 0 } : pose(c.s, c.x, t);
      mesh.position.set(p.x, tank ? 0.25 : 0, p.z);
      mesh.rotation.y = p.a + (tank ? c.a : -c.a);
      if (!tank) {
        mesh.children[1].visible = c.boost > 0;
        mesh.children[2].visible = c.braking;
        mesh.rotation.z = -c.a * 0.11;
      }
      mesh.visible = !tank || c.stun <= 0 || Math.floor(g.t / 6) % 2 === 0;
    });
    for (let i = 0; i < Math.max(this.shots.length, g.shots.length); i++) {
      const p = g.shots[i],
        m =
          this.shots[i] ??
          (this.shots[i] = box(this.scene, "#ffce44", 0.8, 0.8, 0.8, 0, 0, 0));
      m.visible = !!p;
      if (p) m.position.set(p.x, 1, p.s);
    }
    const c = g.cars[this.focus];
    const fog = this.scene.fog as T.FogExp2;
    fog.density = tank || this.mode === 1 ? 0 : 0.005;
    if (cam.far < 1800) {
      cam.far = 1800;
      cam.updateProjectionMatrix();
    }
    if (tank || this.mode === 1) {
      cam.position.set(0, (tank ? 72 : 365) * Math.max(1, h / w), 0.1);
      cam.lookAt(0, 0, 0);
    } else {
      const side =
        me < 0 && !this.mode && !this.motion && Math.floor(g.t / 300) % 3 === 1;
      const finish =
        me < 0 && !this.mode && !this.motion && g.cfg.laps * length - c.s < 35;
      const back = pose(
          finish ? g.cfg.laps * length + 5 : c.s - (side ? -12 : 8),
          finish ? -12 : side ? 13 : c.x,
          t,
        ),
        front = pose(c.s + (side || finish ? 0 : 9), c.x, t);
      cam.position.set(
        back.x,
        side || finish ? 5 : this.motion ? 4.7 : 4.2,
        back.z,
      );
      cam.lookAt(front.x, 1.15, front.z);
    }
    r.render(this.scene, cam);
    if (this.frames % 3 === 0) this.drawMap();
  }
  drawMap() {
    const ctx = this.map.getContext("2d")!,
      { g } = this,
      tank = g.cfg.game === "tanks";
    ctx.clearRect(0, 0, 300, 300);
    ctx.lineWidth = 15;
    ctx.strokeStyle = "#a493be";
    ctx.beginPath();
    if (!tank)
      for (let i = 0; i <= length; i += 5) {
        const p = point(i, g.cfg.track);
        ctx.lineTo(150 + p.x * 0.78, 150 - p.z * 0.78);
      }
    ctx.stroke();
    g.cars.forEach((c, i) => {
      const p = tank ? { x: c.x * 3, z: -c.s * 3 } : point(c.s, g.cfg.track);
      ctx.fillStyle = colors[i];
      ctx.beginPath();
      ctx.arc(
        150 + p.x * 0.78,
        150 - p.z * 0.78,
        this.focus === i ? 11 : 7,
        0,
        7,
      );
      ctx.fill();
      ctx.strokeStyle = this.focus === i ? "#fff" : "#201329";
      ctx.lineWidth = this.focus === i ? 4 : 2;
      ctx.stroke();
    });
  }
  dispose() {
    if (this.scene.background instanceof T.Texture)
      this.scene.background.dispose();
    this.scene.traverse((o) => {
      if (o instanceof T.Sprite) {
        o.material.map?.dispose();
        o.material.dispose();
      }
      if (o instanceof T.Mesh) {
        o.material.dispose();
        if (o.geometry !== block) o.geometry.dispose();
        if (o instanceof T.InstancedMesh) o.dispose();
      }
    });
    this.renderer.dispose();
  }
}
