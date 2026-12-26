import * as T from "three";
import {
  asphalt,
  besideBore,
  coasts,
  flotilla,
  headlands,
  roadside,
  tunnel,
  turnBoards,
} from "./coast.ts";
import {
  block,
  bake,
  box,
  vehicle,
  trackFeature,
  landmark,
  model,
} from "./models.ts";
import { Resolution, ChaseSwing, followerOpacity } from "./presentation.ts";
import { Motion } from "./motion.ts";
import { World } from "./worlds.ts";
import { districts, sectorPaint } from "./districts.ts";
import { sectors } from "./sectors.ts";
import { routePose, secretRoutes } from "./secret-routes.ts";
import { RaceEffects } from "./effects.ts";
import { SunGates } from "./sun-gates.ts";
import { Lanes } from "./lanes.ts";
import { sunGates } from "./sun.ts";
import {
  kartColor,
  elevation,
  relayMark,
  pose,
  point,
  length,
  ranking,
  mapVector,
  shortcuts,
  flightTicks,
  borePose,
  boreTicks,
  secretEntries,
  secondSeat,
  shotRange,
  clamp,
  type State,
} from "./game.ts";
function chaseFov(aspect: number) {
  return 62 + clamp((1 - aspect) * 23, 0, 16);
}

// Three normally culls one sphere around the entire batch. For detailed props
// spread around the circuit, compact only the visible transforms per camera.
function cullInstances(batch: T.InstancedMesh) {
  const frustum = new T.Frustum();
  const clip = new T.Matrix4();
  batch.geometry.computeBoundingSphere();
  const instances = Array.from({ length: batch.count }, (_, i) => {
    const matrix = new T.Matrix4();
    batch.getMatrixAt(i, matrix);
    return { matrix, bounds: batch.geometry.boundingSphere!.clone().applyMatrix4(matrix) };
  });
  batch.frustumCulled = false;
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const visible: number[] = [];
  return (camera: T.Camera) => {
    camera.updateMatrixWorld();
    clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(clip);
    let count = 0;
    let changed = false;
    for (let i = 0; i < instances.length; i++) {
      const { matrix, bounds } = instances[i];
      if (!frustum.intersectsSphere(bounds)) continue;
      if (visible[count] !== i) {
        batch.setMatrixAt(count, matrix);
        visible[count] = i;
        changed = true;
      }
      count++;
    }
    batch.count = count;
    if (changed) batch.instanceMatrix.needsUpdate = true;
  };
}
function sunset(track: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 4096;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!,
    gradient = ctx.createLinearGradient(0, 0, 0, 512);
  coasts[track].sky.forEach((color, i) =>
    gradient.addColorStop([0, 0.16, 0.29, 0.4][i], color),
  );
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, 512);
  if (track === 5 || track === 2) {
    for (let x = 0; x < canvas.width; x += 2) {
      const a = x * Math.PI * 2 / canvas.width;
      const y = 110 + 28 * Math.sin(6*a) + 10 * Math.cos(13*a);
      const curtain = ctx.createLinearGradient(0, y-85, 0, y);
      curtain.addColorStop(0, "#7262f500");
      curtain.addColorStop(.85, track === 5 ? "#70ffbf90" : "#8ddaff55");
      curtain.addColorStop(1, "#abffe200");
      ctx.globalAlpha=.72+.25*Math.sin(a*143);
      ctx.fillStyle=curtain;
      ctx.fillRect(x,y-85,2,85);
    }
    ctx.globalAlpha=1;
  }
  for (let i = 0; i < [60,130,22,44,160,12][track]; i++) {
    const x = (i * 317) % canvas.width,
      y = 54 + ((i * 47) % 115),
      w = 36 + ((i * 59) % 161);
    ctx.fillStyle = i % 2 ? "#ffd7bc36" : "#ffafbb28";
    for (let left = x; left + w > 0; left -= canvas.width) {
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(left + w * 0.69, y - 2 - (i % 6));
      ctx.lineTo(left + w, y - 2);
      ctx.lineTo(left + w * 0.4, y + 2);
      ctx.fill();
    }
  }
  for (let i = 1; i <= 720; i++) {
    const x = (i * 719) % canvas.width,
      // Leave a gutter for clamped sky UVs above steep bridge approaches.
      // Stars in the top mip rows otherwise stretch into vertical streaks.
      y = 8 + (i * i * 31) % 113;
    ctx.fillStyle = `rgba(255,244,215,${0.85 - y / 165})`;
    ctx.fillRect(x, y, i % 9 ? 1 : 2, 1);
    if (!(i % 9)) ctx.fillRect(x + 0.5, y - 1, 1, 3);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = T.RepeatWrapping;
  // Map the warm band to the horizon, independent of chase pitch and FOV.
  const dome = new T.SphereGeometry(1350, 96, 48);
  const uv = dome.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, 1 - uv.getX(i), 0.6 + (uv.getY(i) - 0.5) * 3.5);
  return new T.Mesh(dome, new T.MeshBasicMaterial({
    map: texture, side: T.BackSide, fog: false, depthWrite: false,
  }));
}
function kartMarker(role: "partner" | "rival") {
  const icon = document.createElement("canvas");
  icon.width = icon.height = 96;
  const ctx = icon.getContext("2d")!;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (role === "partner") {
    for (const y of [19, 51]) {
      ctx.moveTo(15, y);
      ctx.lineTo(48, y + 24);
      ctx.lineTo(81, y);
    }
  } else {
    ctx.moveTo(48, 12);
    ctx.lineTo(84, 48);
    ctx.lineTo(48, 84);
    ctx.lineTo(12, 48);
    ctx.closePath();
  }
  ctx.strokeStyle = "#201329";
  ctx.lineWidth = 20;
  ctx.stroke();
  ctx.strokeStyle = role === "partner" ? "#3debd4" : "#ff7569";
  ctx.lineWidth = 11;
  ctx.stroke();
  const map = new T.CanvasTexture(icon);
  map.colorSpace = T.SRGBColorSpace;
  const marker = new T.Sprite(
    new T.SpriteMaterial({ map, fog: false, depthWrite: false }),
  );
  marker.center.y = 0;
  marker.visible = false;
  return marker;
}
export class View {
  private sectorLanes: T.Mesh[] = [];
  private cullPalms?: (camera: T.Camera) => void;
  private world?: World;
  private launch?: T.Group;
  private sky?: ReturnType<typeof sunset>;
  scene = new T.Scene();
  cam = new T.PerspectiveCamera(62, 1, 0.2, 550);
  renderer: T.WebGLRenderer;
  cars: T.Group[] = [];
  shots: T.Mesh[] = [];
  private aim?: T.Group;
  private shadows: T.InstancedMesh;
  private reflections?: T.InstancedMesh;
  private surface?: T.Texture;
  private shadow = new T.Object3D();
  scale = 0;
  private resolution = new Resolution();
  private swings: ChaseSwing[] = [];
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
  private lastMap = -Infinity;
  private mapHeading: number | null = null;
  private mapPath = new Path2D();
  private bridgePath = new Path2D();
  private mapScale = 1;
  private effects?: RaceEffects;
  private sun?: SunGates;
  private lanes?: Lanes;
  private partner?: T.Sprite;
  private rival?: T.Sprite;
  canvas: HTMLCanvasElement;
  map: HTMLCanvasElement;
  constructor(
    canvas: HTMLCanvasElement,
    map: HTMLCanvasElement,
    private g: State,
    local: boolean,
    renderer?: T.WebGLRenderer,
  ) {
    this.timeline = new Motion(local);
    this.cam.aspect = innerWidth / innerHeight;
    this.cam.fov = g.cfg.game === "tanks" ? 62 : chaseFov(this.cam.aspect);
    this.cam.updateProjectionMatrix();
    this.canvas = canvas;
    this.map = map;
    this.renderer =
      renderer ??
      new T.WebGLRenderer({
        canvas,
        antialias: false,
        powerPreference: "high-performance",
      });
    const tank = g.cfg.game === "tanks";
    this.scene.background = new T.Color("#17142d");
    if (!tank) this.scene.add((this.sky = sunset(g.cfg.track)));
    this.scene.fog = new T.FogExp2(coasts[g.cfg.track].haze, 0.0052);
    this.scene.add(new T.HemisphereLight(0xfffaff, 0x699ec4, 1.9));
    const light = new T.DirectionalLight(0xffddaa, 1.65);
    light.position.set(-80, 120, 40);
    this.scene.add(light);
    this.swings = g.cars.map(() => new ChaseSwing());
    this.cars = g.cars.map((c, i) => vehicle(i, tank, c.design));
    this.scene.add(...this.cars);
    const disc = new T.RingGeometry(0, 1, 24, 4);
    const shade = [],
      points = disc.getAttribute("position");
    for (let i = 0; i < points.count; i++) {
      const r = Math.hypot(points.getX(i), points.getY(i));
      shade.push(0.007, 0.002, 0.018, Math.pow(Math.max(0, 1 - r * r), 2) * 0.94);
    }
    disc.setAttribute("color", new T.Float32BufferAttribute(shade, 4));
    disc.rotateX(-Math.PI / 2);
    this.shadows = new T.InstancedMesh(
      disc,
      new T.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
      }),
      this.cars.length,
    );
    this.shadows.frustumCulled = false;
    this.scene.add(this.shadows);
    if (tank) {
      this.aim = new T.Group();
      const ring = new T.Mesh(
        new T.RingGeometry(2.6, 2.95, 40),
        new T.MeshBasicMaterial({ color: 0xffe684 }),
      );
      ring.rotation.x = -Math.PI / 2;
      this.aim.add(ring);
      for (let z = 4; z <= 12; z += 2)
        box(this.aim, "#fff4be", 0.28, 0.08, 1.15, 0, 0, z);
      this.scene.add(this.aim);
      box(this.scene, "#173246", 74, 0.5, 74, 0, 0, 0);
      const grid = new T.GridHelper(72, 18, 0x61dccc, 0x326074);
      grid.position.y = 0.26;
      this.scene.add(grid);
      for (const n of [-36, 36]) {
        box(this.scene, "#3debd4", 0.4, 1, 72, n, 0.5, 0);
        box(this.scene, "#ff8451", 72, 1, 0.4, 0, 0.5, n);
      }
      const arena = new T.Group();
      for (let side = 0; side < 4; side++) {
        const a = (side * Math.PI) / 2;
        for (let i = -8; i <= 8; i++) {
          const x = 37 * Math.sin(a) + i * 4 * Math.cos(a),
            z = 37 * Math.cos(a) - i * 4 * Math.sin(a);
          box(arena, "#33254a", 3.9, 1.3, 1.5, x, 0.55, z).rotation.y = a;
          box(
            arena,
            side % 2 ? "#44ffda" : "#ff8849",
            i % 3 ? 2.9 : 1,
            0.12,
            0.43,
            x,
            1.25,
            z,
          ).rotation.y = a;
        }
      }
      bake(arena);
      this.scene.add(arena);
    } else {
      const rim = new T.DirectionalLight(coasts[g.cfg.track].rim, 0.94);
      rim.position.set(65, 24, -45);
      this.scene.add(rim);
      const reflection = this.shadows.material as T.MeshBasicMaterial;
      const glow = disc.clone();
      const color = glow.getAttribute("color");
      for (let j = 0; j < color.count; j++) color.setXYZ(j, 1, 1, 1);
      const additive = reflection.clone();
      additive.blending = T.AdditiveBlending;
      additive.opacity = 0.46;
      this.reflections = new T.InstancedMesh(glow, additive, this.cars.length);
      this.reflections.frustumCulled = false;
      this.reflections.renderOrder = 1;
      this.scene.add(this.reflections);
      this.effects = new RaceEffects(this.scene, g.cfg.track, g.cfg.chaos);
      this.sun = new SunGates(this.scene, g.cfg.track);
      if (g.cup) this.lanes = new Lanes(this.scene, g.cfg.track);
      this.partner = kartMarker("partner");
      this.rival = kartMarker("rival");
      this.scene.add(this.partner, this.rival);
      this.track();
      let radius = 0;
      for (let s = 0; s < length; s += 3) {
        const p = point(s, g.cfg.track);
        radius = Math.max(radius, Math.hypot(p.x, p.z));
        if (s === 0) this.mapPath.moveTo(p.x, p.z);
        else this.mapPath.lineTo(p.x, p.z);
        if (elevation(s, g.cfg.track) === 14) this.bridgePath.lineTo(p.x, p.z);
      }
      this.mapPath.closePath();
      this.mapScale = 132 / (radius + 12);
    }
  }
  track() {
    const t = this.g.cfg.track;
    const coast = coasts[t];
    this.world = new World(this.scene,t);
    this.sectorLanes = [sectorPaint(t)];
    if (t === 5) this.sectorLanes.push(sectorPaint(t, 1));
    this.scene.add(districts(t), ...this.sectorLanes);
    this.scene.add(headlands(t), turnBoards(t), roadside(t), tunnel(t), secretRoutes(t));
    if (t < 3) this.scene.add(flotilla(t));
    if (t === 3) {
      const p = pose(relayMark, 0, t);
      const strip = new T.Group();
      for (let i = 0; i < 4; i++) box(strip, coast.rim, 20, .04, .65, 0, .13, -i * 1.6);
      bake(strip);
      strip.position.set(p.x, p.y, p.z);
      strip.rotation.y = p.a;
      this.launch = new T.Group();
      box(this.launch, "#46ffe2", 21, .22, 4, 0, .15, 2);
      this.launch.position.copy(strip.position);
      this.launch.rotation.set(-.22, p.a, 0, "YXZ");
      this.scene.add(strip, this.launch);
    }
    box(this.scene, coast.sea, 1300, 0.1, 1300, 0, -1.65, 0);
    const disc = document.createElement("canvas");
    disc.width = disc.height = 512;
    const ctx = disc.getContext("2d")!;
    const halo = ctx.createRadialGradient(256, 256, 110, 256, 256, 256);
    halo.addColorStop(0, coast.light + "aa");
    halo.addColorStop(1, coast.light + "00");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 512, 512);
    ctx.translate(128, 128);
    const glow = ctx.createLinearGradient(0, 0, 0, 256);
    glow.addColorStop(0, "#fffada");
    glow.addColorStop(0.52, coast.light);
    glow.addColorStop(1, coast.sky[2]);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(128, 128, 127, 0, Math.PI * 2);
    ctx.fill();
    if (t === 0 || t === 5) {
      ctx.globalCompositeOperation = "destination-out";
      ctx.beginPath();
      ctx.arc(174,100,107,0,Math.PI*2);
      ctx.fill();
    } else if (t === 3 || t === 1) {
      for (let i = 0; i < 7; i++) ctx.clearRect(0, 132 + i * 17, 256, 2 + i);
    } else if (t === 2) {
      ctx.strokeStyle = coast.light;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(128,128,220,38,-.3,0,Math.PI*2);
      ctx.stroke();
    }
    const texture = new T.CanvasTexture(disc);
    texture.colorSpace = T.SRGBColorSpace;
    const sun = new T.Sprite(
      new T.SpriteMaterial({ map: texture, fog: false, depthWrite: false }),
    );
    sun.scale.setScalar([205,320,235,272,168,190][t]);
    sun.position.set(317, 46, 212);
    this.scene.add(sun);
    const road: number[] = [],
      uv: number[] = [],
      tints: number[] = [];
    // A continuous guide through corners, baked into the road draw. Keep
    // the whole width driveable and the brighter pickup markings distinct.
    const pavement = ["#605574", "#745461", "#535f88", "#584069", "#3e6777", "#636ca0"][t];
    const guide = new T.Color(pavement).lerp(new T.Color("#429aff"), .32);
    for (let s = 0; s < length; s += 3) {
      for (const [l, r, color] of [
        [-15, 15, ["#281e39", "#321b30", "#202647", "#351c49", "#102f41", "#243252"][t]],
        [-10.2, -1.65, pavement],
        [-1.65, -1.35, pavement],
        [-1.35, 1.35, pavement],
        [1.35, 1.65, pavement],
        [1.65, 10.2, pavement],
        [-14.75, -14.55, coast.rim],
        [14.55, 14.75, coast.light],
        [-11, -10, s % 12 < 6 ? coast.rim : "#fff0ce"],
        [10, 11, s % 12 < 6 ? coast.rim : "#fff0ce"],
        [-0.1, 0.1, s % 12 < 6 ? "#a2c5e1" : ""],
        [-9.2, -9, coast.light],
        [9, 9.2, coast.light],
        [-10, 10, s === 0 ? "#18142e" : ""],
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
          road.push(
            p.x,
            p.y + (l === -15 ? -0.07 : color === pavement ? 0 : l === -10 ? 0.07 : 0.03),
            p.z,
          );
          const tint = color === pavement && Math.abs(x) === 1.35 ? guide : c;
          tints.push(tint.r, tint.g, tint.b);
          if (color === pavement) uv.push((x + 10.2) / 20.4, i / 18);
          else uv.push(0.5, 0);
        }
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(road, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    this.surface = asphalt(t);
    geo.setAttribute("color", new T.Float32BufferAttribute(tints, 3));
    this.scene.add(
      new T.Mesh(
        geo,
        new T.MeshBasicMaterial({
          map: this.surface,
          vertexColors: true,
          side: T.DoubleSide,
        }),
      ),
    );
    // One instanced draw for the skyline, illuminated windows and track markers.
    const blocks = new T.InstancedMesh(block, new T.MeshLambertMaterial(), 2100),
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
    for (let i = 0; i < [86, 44, 0, 76, 24, 12][t]; i++) {
      const a = i * 2.4,
        r = 234 + (63 * (1 + Math.sin(i * 5.3))) / 2,
        h = 9 + ((i * 17) % (t === 1 ? 36 : 25)),
        x = r * Math.sin(a),
        z = r * Math.cos(a);
      if (Math.cos(a - 0.98) > 0.84) continue;
      const span = 10 + (i % 11);
      add(x, h / 2 - 2, z, span, h, span, i % 3 ? "#291c3c" : "#462644");
      add(x, h - 1.5, z, span * 0.63, 2.5, span * 0.64, "#271831");
      for (let j = 0; j < 3; j++)
        add(
          x,
          h - 3.1 * (j + 1),
          z,
          span + 0.18,
          0.27,
          span + 0.18,
          j % 2 ? "#ff975f" : coast.light,
        );
    }
    for (let i = 0; i < length; i += 9)
      for (const x of [-15.2, 15.2]) {
        if (besideBore(i,x,t)) continue;
        const p = pose(i, x, t);
        add(p.x, p.y + 0.32, p.z, 0.45, 1, 0.45, "#261d3d");
        add(p.x, p.y + 0.96, p.z, 0.46, 0.28, 0.46, x < 0 ? coast.rim : coast.light);
        if (p.y > 1 && Math.abs(i - 225) > 40 && i % 27 === 0)
          add(p.x, p.y/2 - 1, p.z, 2, p.y + 2, 2, "#322345");
      }
    const gate = new T.Group();
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 20; i++)
        if ((row + i) % 2)
          box(gate, "#ffefcc", 1, 0.025, 1, i - 9.5, 0.09, row + 0.5);
    for (const x of [-16, 16]) {
      box(gate, "#251636", 1.1, 12.5, 1.2, x, 4.25, 0);
      box(gate, coast.rim, 1.16, 5, 1.25, x, 3, 0);
      for (let i=0; i<3; i++) {
        const h = [2+i, 4-i, 4-Math.abs(1-i)*2, 1+i*2, 3-i*.6, 2+Math.sin(i*2)][t];
        const column = x - Math.sign(x)*i*1.5;
        box(gate, i===1 ? coast.light : coast.rim, 1.1,h,1,column,10.5+h/2,0)
          .rotation.z = t===2 || t===5 ? (i-1)*.25 : 0;
      }
    }
    box(gate, "#18112d", 33, 2, 0.75, 0, 9.5, 0);
    box(gate, coast.rim, 33, .24, .85, 0, 10.5, 0);
    box(gate, coast.light, 33, .16, .85, 0, 8.5, 0);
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
            9.1 + row * 0.8,
            0,
          );
    bake(gate);
    const start = pose(0, 0, t);
    gate.position.set(start.x, 0, start.z);
    gate.rotation.y = start.a;
    this.scene.add(gate);
    const path = Array.from({length: length / 3}, (_,i) => point(i * 3, t));
    const clear = (p: {x:number; z:number}, radius:number) =>
      !path.some(q => Math.hypot(p.x-q.x, p.z-q.z) < radius);
    if (t === 0) {
      const palm = model("palm");
      const palms = new T.InstancedMesh(palm.geometry, palm.material, Math.ceil(length / 36));
      palms.count = 0;
      for (let i = 0; i < length; i += 36) {
        const p = pose(i, -21, t);
        if (besideBore(i, -21, t) || !clear(p, 19)) continue;
        const height = 9 + 3 * Math.sin(i);
        o.position.set(p.x, -1.7, p.z);
        o.rotation.set(0, i, 0);
        o.scale.setScalar((height + 1.7) / 10);
        o.updateMatrix();
        palms.setMatrixAt(palms.count++, o.matrix);
      }
      this.cullPalms = cullInstances(palms);
      this.scene.add(palms);
    }
    o.rotation.set(0, 0, 0);
    for (let i = 0; i < 800; i++) {
      const x = Math.sin(i * 12.9898) * (190 + (i % 7) * 36),
        z = Math.cos(i * 8.762) * (182 + (i % 8) * 27);
      const sunReflection = x > 150 && Math.abs(z - x * 0.67) < 70;
      add(
        x,
        -1.59,
        z,
        3 + (i % 16) + (sunReflection ? 14 : 0),
        0.04,
        0.22,
        sunReflection
          ? coast.light
          : i % 11 === 0
            ? coast.haze
            : ["#64558a", "#b24642", "#395695", "#994b93", "#317b89", "#6367a8"][t],
      );
    }
    for (const [i, s] of [86, 215, 400, 550, 690].entries()) {
      const p = pose(s, 40, t);
      if (besideBore(s,40,t) || !clear(p, 29)) continue;
      if (t >= 3) continue;
      const prop = landmark(t);
      if (i === 1 || i === 3) prop.scale.setScalar(t === 1 ? 1.28 : 1.55);
      prop.position.set(p.x, 0, p.z);
      prop.rotation.y = p.a + i * 0.65;
      this.scene.add(prop);
    }
    for (const feature of shortcuts[t]) {
      const prop = trackFeature(feature.kind);
      const p = pose(feature.s, feature.x, t);
      prop.position.set(p.x, p.y, p.z);
      prop.rotation.y = p.a;
      this.scene.add(prop);
      this.effects?.gate(feature.s, feature.x, feature.kind === "portal");
      if (feature.kind === "portal") {
        const exit = trackFeature("exit");
        const q = pose(feature.s + feature.distance, feature.exit, t);
        exit.position.set(q.x, q.y, q.z);
        exit.rotation.y = q.a;
        this.scene.add(exit);
      }
    }
    blocks.count = n;
    this.scene.add(blocks);
  }
  get frameState() {
    return this.g;
  }
  update(g: State) {
    this.timeline.push(g, performance.now());
  }
  private placeMarker(marker: T.Sprite, index: number) {
    marker.visible = false;
    const target = this.cars[index];
    if (!target || index === this.focus || this.g.cars[index].finish) return;
    const distance = target.position.distanceTo(this.cars[this.focus].position);
    if (distance > 65) return;
    marker.position.copy(target.position);
    marker.position.y += 2.55;
    marker.scale.setScalar(1.05 + distance * 0.025);
    marker.visible = true;
  }
  render(now: number, id: string) {
    this.g = this.timeline.sample(now);
    const { renderer: r, cam, g } = this,
      tank = g.cfg.game === "tanks",
      w = innerWidth,
      h = innerHeight;
    const ceiling = Math.max(1, Math.min(1.5, Math.sqrt(800000 / (w * h))));
    if (!this.last) this.last = this.previous = now;
    this.peak = Math.max(this.peak, now - this.previous);
    this.previous = now;
    this.frames++;
    if (now - this.last > 1000) {
      this.fps = Math.round((this.frames * 1000) / (now - this.last));
      this.worst = Math.round(this.peak);
      this.peak = 0;
      if (!this.scale && now - this.last < 1500) {
        // Spend headroom on subpixel road markings on small screens only.
        this.resolution.update(this.fps, ceiling);
      }
      this.frames = 0;
      this.last = now;
    }
    const scale =
      (this.scale || Math.min(this.resolution.scale, ceiling)) * Math.min(1, 1500 / Math.max(w, h));
    if (
      this.canvas.width !== Math.floor(w * scale) ||
      this.canvas.height !== Math.floor(h * scale)
    ) {
      r.setSize(w * scale, h * scale, false);
    }
    if (this.reflections) this.reflections.visible = scale > .625;
    const second = secondSeat(id);
    const split = g.cars.some(c => c.id === second && c.localTo === id);
    const stacked = h > w;
    const aspect = (w / h) * (split ? (stacked ? 2 : .5) : 1);
    if (cam.aspect !== aspect) {
      cam.aspect = aspect;
      cam.fov = tank ? 62 : chaseFov(cam.aspect);
      cam.updateProjectionMatrix();
    }
    if (!split) return this.renderDriver(now,id);
    // Both cameras use the same scene, GPU resources and interpolated snapshot.
    const width=this.canvas.width, height=this.canvas.height;
    const halfW=Math.floor(width/2), halfH=Math.floor(height/2);
    const primaryMap=this.map;
    const lastMap=this.lastMap;
    r.setScissorTest(true);
    try {
      for (const other of [true,false]) {
        const x=!stacked && other ? halfW : 0;
        const y=stacked && !other ? halfH : 0;
        const vw=stacked ? width : other ? width-halfW : halfW;
        const vh=!stacked ? height : other ? halfH : height-halfH;
        r.setViewport(x,y,vw,vh);
        r.setScissor(x,y,vw,vh);
        this.map=other ? document.querySelector<HTMLCanvasElement>("#secondMap")! : primaryMap;
        this.lastMap=lastMap;
        this.renderDriver(now,other ? second : id);
      }
    } finally {
      this.map=primaryMap;
      r.setScissorTest(false);
      r.setViewport(0,0,width,height);
    }
  }
  private renderDriver(now:number,id:string) {
    const {renderer:r,cam,g}=this, tank=g.cfg.game === "tanks", w=innerWidth,h=innerHeight;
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
    const driver = g.cars[this.focus];
    g.cars.forEach((c, i) => {
      const mesh = this.cars[i];
      if (!tank) {
        const body = mesh.children[0] as T.Mesh<T.BufferGeometry, T.MeshPhongMaterial>;
        const paint = body.material;
        const behind = driver.s - c.s;
        paint.opacity = me === this.focus && !this.mode && !driver.flight && !c.flight
          ? followerOpacity(behind, c.x - driver.x)
          : 1;
        if (paint.transparent !== (paint.opacity < 1)) {
          paint.transparent = paint.opacity < 1;
          paint.needsUpdate = true;
        }
      }
      const secret = c.flight?.kind;
      const p = tank ? { x: c.x, y: 0, z: c.s, a: 0 } : secret ? routePose(c.flight!,g.t,t) : pose(c.s, c.x, t);
      const pitch = Math.atan((elevation(c.s - 2, t) - elevation(c.s + 2, t)) / 4);
      const air = c.flight ? clamp((g.t - c.flight.t) / flightTicks, 0, 1) : 0;
      mesh.position.set(p.x, tank ? 0.25 : secret ? p.y : p.y + 35 * air * (1 - air), p.z);
      mesh.rotation.y = p.a + (tank ? c.a : -c.a);
      this.shadow.position.set(p.x, tank ? 0.28 : p.y + 0.12, p.z);
      this.shadow.rotation.set(tank ? 0 : pitch, mesh.rotation.y, 0, "YXZ");
      const contact = secret ? 0 : 1 - air * (1 - air) * 1.8;
      this.shadow.scale.set(2.3 * contact, 1, 2.95 * contact);
      this.shadow.updateMatrix();
      this.shadows.setMatrixAt(i, this.shadow.matrix);
      if (!tank) {
        if (this.reflections?.visible) {
          const hot = c.boost > 0 || c.braking;
          this.shadow.position.set(
            p.x - Math.sin(mesh.rotation.y) * 1.45,
            p.y + 0.135 + Math.sin(pitch) * 1.45,
            p.z - Math.cos(mesh.rotation.y) * 1.45,
          );
          this.shadow.scale.set(1.48, 1, c.boost ? 3.8 : 1.75);
          this.shadow.updateMatrix();
          this.reflections.setMatrixAt(i, this.shadow.matrix);
          this.reflections.setColorAt(
            i,
            this.glowTint
              .set(c.braking ? "#ff3124" : c.boost ? "#ff9a37" : kartColor(c, i))
              .multiplyScalar(air || secret ? 0 : hot ? 1 : 0.22),
          );
        }
        const jet = mesh.children[1];
        jet.visible = c.boost > 0 || !!c.flight;
        jet.scale.z = 1.8 + Math.sin(g.t * 0.73) * 0.43;
        mesh.children[2].visible = c.braking;
        mesh.children[3].visible = c.shield > 0;
        mesh.children[3].rotation.y = g.t * 0.025;
        const topper = mesh.children[4];
        topper.visible = c.score >= 3;
        if (topper.visible)
          topper.rotation.z = this.motion ? 0 : Math.sin(g.t * 0.09) * 0.1;
        mesh.rotation.order = "YXZ";
        mesh.rotation.x = pitch - Math.sin(air * Math.PI * 2) * 0.22;
        mesh.rotation.z = -c.a * 0.11;
      }
      mesh.visible = !tank || c.stun <= 0 || Math.floor(g.t / 6) % 2 === 0;
      if (secret === "bore" && i === this.focus && this.mode !== 1) mesh.visible = false;
    });
    this.shadows.instanceMatrix.needsUpdate = true;
    if (this.reflections?.visible) {
      this.reflections.instanceMatrix.needsUpdate = true;
      this.reflections.instanceColor!.needsUpdate = true;
    }
    for (let i = 0; i < Math.max(this.shots.length, g.shots.length); i++) {
      const p = g.shots[i],
        m = this.shots[i] ?? (this.shots[i] = this.tracer());
      m.visible = !!p;
      if (p) {
        m.position.set(p.x, 1.45, p.s);
        m.rotation.y = p.a;
      }
    }
    const c = g.cars[this.focus];
    if (this.aim) {
      this.aim.position.set(c.x, 0.45, c.s);
      this.aim.rotation.y = c.a;
      const ring = this.aim.children[0] as T.Mesh<T.RingGeometry, T.MeshBasicMaterial>;
      ring.material.color.setHex(c.stun ? 0xff766b : c.immunity ? 0x74bfff : c.cool ? 0xffe684 : 0x7dffe7);
      for (let i = 1; i < this.aim.children.length; i++) {
        const dash = this.aim.children[i];
        dash.visible = !c.stun && Math.abs(c.x + dash.position.z * Math.sin(c.a)) < 36 &&
          Math.abs(c.s + dash.position.z * Math.cos(c.a)) < 36;
      }
    }
    if (this.partner && this.rival) {
      const side = this.mode === 1 || g.done || c.finish ? undefined : c.side;
      this.placeMarker(this.partner, side?.partner ?? -1);
      this.placeMarker(this.rival, side?.rival ?? -1);
    }
    const fog = this.scene.fog as T.FogExp2;
    fog.density = tank || this.mode === 1 ? 0 : 0.0052;
    if (cam.far < 1800) {
      cam.far = 1800;
      cam.updateProjectionMatrix();
    }
    if (tank || this.mode === 1) {
      this.mapHeading = null;
      cam.position.set(0, (tank ? 72 : 365) * Math.max(1, h / w), 0.1);
      cam.lookAt(0, 0, 0);
    } else if (c.flight?.kind === "bore") {
      const f = c.flight;
      const v = clamp((g.t-f.t)/boreTicks,0,1);
      const eye = borePose(v,t);
      const ahead = borePose(Math.min(1,v+.14),t);
      const target = pose(f.s + f.distance + shotRange(f.power ?? 0),f.exit,t);
      const aim = clamp((v-.7)/.3,0,1);
      const dx = (ahead.x-eye.x)*(1-aim)+(target.x-eye.x)*aim*.075;
      const dz = (ahead.z-eye.z)*(1-aim)+(target.z-eye.z)*aim*.075;
      cam.position.set(eye.x,eye.y+3,eye.z);
      cam.lookAt(eye.x+dx,eye.y+3+(ahead.y-eye.y)*(1-aim)+aim*1.1,eye.z+dz);
      this.mapHeading = Math.atan2(dx,dz);
    } else if (c.flight?.kind) {
      const p=routePose(c.flight,g.t,t);
      const end=pose(c.flight.s+c.flight.distance,c.flight.exit,t);
      const blend=clamp(((g.t-c.flight.t)/flightTicks-.65)/.35,0,1);
      const a=p.a+Math.atan2(Math.sin(end.a-p.a),Math.cos(end.a-p.a))*blend;
      const rise = c.flight.kind === "shot" ? 5 * clamp(1-(g.t-c.flight.t)/8,0,1) : 0;
      cam.position.set(p.x-8*Math.sin(a),p.y+4.4+rise,p.z-8*Math.cos(a));
      cam.lookAt(p.x+5*Math.sin(a),p.y+1,p.z+5*Math.cos(a));
      this.mapHeading=a;
    } else {
      const side =
        me < 0 && !this.mode && !this.motion && Math.floor(g.t / 300) % 3 === 1;
      const finish =
        me < 0 && !this.mode && !this.motion && g.cfg.laps * length - c.s < 35;
      const portrait = side || finish ? 0 : clamp((1 - cam.aspect) * 2, 0, 1);
      const yaw = side || finish || this.motion ? 0 : this.swings[this.focus].sample(now, c.warp, c.a);
      const back = pose(
          finish ? g.cfg.laps * length + 5 : c.s - (side ? -12 : 8.6 + portrait),
          finish ? -12 : side ? 13 : c.x - yaw,
          t,
        ),
        front = pose(c.s + (side || finish ? 0 : 12), c.x + yaw, t);
      const airborne = this.cars[this.focus].position.y - elevation(c.s, t);
      // Settle into the normal chase view before the last countdown beep.
      const reveal = this.motion || side || finish ? 0 : clamp((-g.t - 48) / 132, 0, 1);
      const sweep = reveal * reveal * (3 - 2 * reveal);
      if (sweep) {
        const grid = pose(0,0,t);
        const side = t < 3 ? 1 : -1;
        const introX = grid.x - 19*Math.sin(grid.a) + side*4*Math.cos(grid.a);
        const introZ = grid.z - 19*Math.cos(grid.a) - side*4*Math.sin(grid.a);
        back.x += (introX - back.x)*sweep;
        back.z += (introZ - back.z)*sweep;
        front.x += (grid.x + 14*Math.sin(grid.a) - front.x)*sweep;
        front.z += (grid.z + 14*Math.cos(grid.a) - front.z)*sweep;
      }
      this.mapHeading = Math.atan2(front.x - back.x, front.z - back.z);
      cam.position.set(
        back.x,
        (side || finish ? 5 : this.motion ? 5.1 : 4.85) +
          portrait * 1.6 +
          back.y + airborne * 0.75 + 3*sweep,
        back.z,
      );
      cam.lookAt(front.x, front.y + 0.3 - portrait * 1.25 + airborne + 1.5*sweep, front.z);
    }
    if (this.launch) this.launch.visible = !!g.relay && g.relay.until > g.t;
    if (this.sectorLanes.length === 2) {
      const lane = Math.floor(Math.max(0, c.s) / length) % 2;
      this.sectorLanes[0].visible = lane === 0;
      this.sectorLanes[1].visible = lane === 1;
    }
    this.sky?.position.copy(cam.position);
    this.world?.update(this.motion ? 0 : (g.t+180)/60);
    this.effects?.render(g);
    this.sun?.render(g, this.focus, this.cars);
    this.lanes?.render(c, g.t);
    this.cullPalms?.(cam);
    r.render(this.scene, cam);
    if (now - this.lastMap >= 38) {
      this.lastMap = now;
      this.drawMap();
    }
  }
  private tracer() {
    const shot = new T.Mesh(
      new T.IcosahedronGeometry(0.55, 1),
      new T.MeshBasicMaterial({ color: "#fff7a4" }),
    );
    const trail = new T.Mesh(
      new T.ConeGeometry(0.5, 3.8, 10),
      new T.MeshBasicMaterial({
        color: "#ff6a17",
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    trail.rotation.x = -Math.PI / 2;
    trail.position.z = -1.9;
    shot.add(trail);
    this.scene.add(shot);
    return shot;
  }
  private glowTint = new T.Color();
  drawMap() {
    const ctx = this.map.getContext("2d")!;
    const { g } = this,
      tank = g.cfg.game === "tanks";
    const scale = this.mapScale;
    const heading = this.map.classList.contains("big") ? null : this.mapHeading;
    const project = (x: number, z: number) => {
      const p = mapVector(x, z, heading);
      return { x: 150 + p.x * scale, y: 150 + p.y * scale };
    };
    ctx.clearRect(0, 0, 300, 300);
    if (!tank) {
      const u = mapVector(scale, 0, heading),
        v = mapVector(0, scale, heading);
      ctx.save();
      ctx.setTransform(u.x, u.y, v.x, v.y, 150, 150);
      ctx.lineWidth = 22;
      ctx.strokeStyle = coasts[g.cfg.track].rim;
      ctx.stroke(this.mapPath);
      ctx.lineWidth = 11;
      ctx.strokeStyle = "#322b4d";
      ctx.stroke(this.mapPath);
      if (g.cfg.track >= 3) {
        ctx.strokeStyle = "#170f2b";
        ctx.lineWidth = 28;
        ctx.stroke(this.bridgePath);
        ctx.strokeStyle = "#ffedc5";
        ctx.lineWidth = 20;
        ctx.stroke(this.bridgePath);
        ctx.strokeStyle = "#322b4d";
        ctx.lineWidth = 11;
        ctx.stroke(this.bridgePath);
      }
      ctx.restore();
      const p = point(0, g.cfg.track),
        flag = project(p.x, p.z);
      ctx.fillStyle = "#fff4d8";
      ctx.fillRect(flag.x - 4, flag.y - 4, 8, 8);
      const sector = point(sectors[g.cfg.track].start, g.cfg.track);
      const pin = project(sector.x, sector.z);
      ctx.save();
      ctx.translate(pin.x, pin.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = "#7dffdc";
      ctx.fillRect(-6, -6, 12, 12);
      ctx.restore();
      for (const [i,entry] of secretEntries(g.cfg.track).entries()) {
        if (!((g.cars[this.focus].found ?? 0) & (1<<i))) continue;
        const p=pose(entry.s,entry.x,g.cfg.track), m=project(p.x,p.z);
        ctx.fillStyle=coasts[g.cfg.track].rim;
        ctx.font="bold 22px sans-serif";
        ctx.fillText(i ? "⇈" : "✦",m.x-8,m.y+7);
      }
      for (const [i, gate] of sunGates[g.cfg.track].entries()) {
        if ((g.cars[this.focus].sun ?? 0) & (1 << i)) continue;
        const p = pose(gate.s, gate.x, g.cfg.track),
          m = project(p.x, p.z);
        ctx.fillStyle = "#ffd04c";
        ctx.beginPath();
        ctx.arc(m.x, m.y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const feature of shortcuts[g.cfg.track]) {
        const p = pose(feature.s, feature.x, g.cfg.track);
        const marker = project(p.x, p.z);
        ctx.strokeStyle = feature.kind === "portal" ? "#70ffec" : "#ffce73";
        ctx.lineWidth = 3;
        ctx.beginPath();
        if (feature.kind === "portal") ctx.arc(marker.x, marker.y, 6, 0, 7);
        else {
          ctx.moveTo(marker.x, marker.y - 7);
          ctx.lineTo(marker.x + 6, marker.y + 5);
          ctx.lineTo(marker.x - 6, marker.y + 5);
          ctx.closePath();
        }
        ctx.stroke();
      }
    }
    // Draw the tracked driver last so a crowded start cannot hide the arrow.
    for (let j = 1; j <= g.cars.length; j++) {
      const i = (this.focus + j) % g.cars.length,
        c = g.cars[i];
      const p = tank
        ? { x: c.x * 3, z: c.s * 3, a: c.a }
        : pose(c.s, c.x, g.cfg.track);
      const dot = c.flight?.kind ? project(this.cars[i].position.x,this.cars[i].position.z) : project(p.x, p.z);
      ctx.fillStyle = kartColor(c, i);
      ctx.strokeStyle = this.focus === i ? "#fff4db" : "#201329";
      ctx.lineWidth = this.focus === i ? 3 : 2;
      ctx.beginPath();
      if (this.focus === i) {
        const a = tank ? c.a : p.a - c.a;
        const arrow = mapVector(Math.sin(a), Math.cos(a), heading);
        ctx.save();
        ctx.translate(dot.x, dot.y);
        ctx.rotate(Math.atan2(arrow.y, arrow.x) + Math.PI / 2);
        ctx.moveTo(0, -16);
        ctx.lineTo(12, 11);
        ctx.lineTo(0, 7);
        ctx.lineTo(-12, 11);
        ctx.closePath();
        ctx.restore();
      } else ctx.arc(dot.x, dot.y, this.focus === i ? 10 : 6, 0, 7);
      ctx.fill();
      ctx.stroke();
    }
  }
  dispose(keepRenderer = false) {
    this.lanes?.dispose();
    this.effects?.dispose();
    this.surface?.dispose();
    this.sky?.material.map?.dispose();
    const materials = new Set<T.Material>();
    const geometries = new Set<T.BufferGeometry>();
    this.scene.traverse((o) => {
      if (o instanceof T.Sprite) {
        o.material.map?.dispose();
        materials.add(o.material);
      }
      if (o instanceof T.Mesh || o instanceof T.Line || o instanceof T.Points) {
        if (Array.isArray(o.material))
          o.material.forEach((m: T.Material) => materials.add(m));
        else materials.add(o.material);
        if (o.geometry !== block) geometries.add(o.geometry);
        if (o instanceof T.InstancedMesh) o.dispose();
      }
    });
    materials.forEach((m) => m.dispose());
    geometries.forEach((g) => g.dispose());
    if (!keepRenderer) this.renderer.dispose();
    else this.renderer.renderLists.dispose();
  }
}
