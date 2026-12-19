import * as T from "three";
import {
  colors,
  pose,
  point,
  length,
  ranking,
  clamp,
  drive,
  type State,
  type Input,
} from "./game.ts";
const block = new T.BoxGeometry(),
  up = new T.Vector3(0, 1, 0);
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
  for (const x of [-0.9, 0.9])
    for (const z of [-0.94, 0.94])
      box(car, "#0a111d", 0.48, 0.76, 0.82, x, 0.41, z);
  if (tank) {
    box(car, paint, 1.4, 0.4, 1.4, 0, 1.34, 0);
    box(car, "#bedddc", 0.35, 0.35, 2.3, 0, 1.34, 1.4);
  } else {
    box(car, paint, 2.1, 0.15, 0.45, 0, 1.12, -1.2);
    box(car, "#ff5533", 1.6, 0.15, 0.12, 0, 0.61, -1.4);
    box(car, "#8efaff", 1.4, 0.19, 0.15, 0, 0.66, 1.34);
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
  latest = 0;
  canvas: HTMLCanvasElement;
  map: HTMLCanvasElement;
  constructor(
    canvas: HTMLCanvasElement,
    map: HTMLCanvasElement,
    private g: State,
  ) {
    this.canvas = canvas;
    this.map = map;
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: "high-performance",
    });
    const tank = g.cfg.game === "tanks";
    this.scene.background = new T.Color("#246178");
    this.scene.fog = new T.FogExp2("#266276", 0.005);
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
    box(this.scene, "#0a3443", 1100, 0.1, 1100, 0, -2, 0);
    const sun = new T.Mesh(
      new T.SphereGeometry(30, 24, 16),
      new T.MeshBasicMaterial({ color: 0xffbb85, fog: false }),
    );
    sun.position.set(260, 62, 18);
    this.scene.add(sun);
    const road: number[] = [],
      tints: number[] = [];
    for (let s = 0; s < length; s += 3) {
      for (const [l, r, color] of [
        [-12, 12, "#132631"],
        [-11, -10, s % 12 < 6 ? "#ff7850" : "#fff0ce"],
        [10, 11, s % 12 < 6 ? "#ff7850" : "#fff0ce"],
        [-0.1, 0.1, s % 12 < 6 ? "#618291" : "#132631"],
        [
          -10,
          10,
          s === 0
            ? "#ffffff"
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
      add(x, h / 2 - 2, z, 15, h, 15, "#092335");
      for (let j = 0; j < 4; j++)
        add(x, h - 5 * j, z, 15.2, 0.36, 15.2, j % 2 ? "#ff975f" : "#52c3cb");
    }
    for (let i = 0; i < length; i += 9)
      for (const x of [-11.6, 11.6]) {
        const p = pose(i, x, t);
        add(p.x, 0.6, p.z, 0.4, 1.3, 0.4, x < 0 ? "#55ffe5" : "#ff7745");
      }
    blocks.count = n;
    this.scene.add(blocks);
  }
  update(g: State) {
    this.g = g;
    this.latest = performance.now();
  }
  render(now: number, id: string, input: Input) {
    const { renderer: r, cam, g } = this,
      tank = g.cfg.game === "tanks",
      w = innerWidth,
      h = innerHeight;
    this.frames++;
    if (now - this.last > 1000) {
      this.fps = Math.round((this.frames * 1000) / (now - this.last));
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
    const ticks =
      g.t > 0 && !g.done
        ? Math.min(6, Math.round((now - this.latest) * 0.06))
        : 0;
    g.cars.forEach((car, i) => {
      const c = { ...car },
        mesh = this.cars[i];
      if (!tank && !c.finish)
        for (let k = 0; k < ticks; k++) {
          if (i === me) drive(c, input, g.cfg);
          else c.s += c.v / 60;
        }
      const p = tank ? { x: c.x, z: c.s, a: 0 } : pose(c.s, c.x, t);
      const dest = new T.Vector3(p.x, tank ? 0.25 : 0, p.z);
      if (mesh.position.distanceToSquared(dest) > 25) mesh.position.copy(dest);
      else mesh.position.lerp(dest, 0.63);
      mesh.rotation.y = p.a + (tank ? c.a : -c.a);
      mesh.visible = c.stun <= 0 || Math.floor(g.t / 6) % 2 === 0;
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
      const target = new T.Vector3(
        back.x,
        side || finish ? 5 : this.motion ? 4.7 : 4.2,
        back.z,
      );
      if (cam.position.distanceToSquared(target) > 100)
        cam.position.copy(target);
      else cam.position.lerp(target, 0.5);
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
    ctx.strokeStyle = "#739baa";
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
    });
  }
  dispose() {
    this.scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.material.dispose();
        if (o.geometry !== block) o.geometry.dispose();
        if (o instanceof T.InstancedMesh) o.dispose();
      }
    });
    this.renderer.dispose();
  }
}
