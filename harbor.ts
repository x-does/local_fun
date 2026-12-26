import * as T from "three";
import { besideBore, coasts } from "./coast.ts";
import { length, point, pose } from "./game.ts";
import { bake, box } from "./models.ts";
import { sportsCar } from "./sports-car.ts";

const waterline = -1.05;

// A tiled field of small waves, filtered by distance. The reflected sky and
// sun depend on the eye position, so both split-screen views get their own
// reflection without rendering the scene into a second framebuffer.
function water(track: number, random: () => number) {
  const noise = new T.DataTexture(
    Uint8Array.from({ length: 128 * 128 }, () => random() * 256),
    128,
    128,
    T.RedFormat,
  );
  noise.wrapS = noise.wrapT = T.RepeatWrapping;
  noise.magFilter = T.LinearFilter;
  noise.minFilter = T.LinearMipMapLinearFilter;
  noise.generateMipmaps = true;
  noise.needsUpdate = true;
  const surface = new T.ShaderMaterial({
    uniforms: {
      waves: { value: noise },
      deep: { value: new T.Color(["#627f88", "#756d67", "#427787"][track]) },
      haze: { value: new T.Color(coasts[track].haze) },
    },
    vertexShader: `
      varying vec3 world;
      void main() {
        world = (modelMatrix * vec4(position,1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
      }
    `,
    fragmentShader: `
      varying vec3 world;
      uniform sampler2D waves;
      uniform vec3 deep, haze;
      void main() {
        vec3 delta = world - cameraPosition;
        vec3 ray = normalize(delta);
        vec2 wind = vec2(.832, .555);
        vec2 p = vec2(dot(world.xz,wind),dot(world.xz,vec2(-wind.y,wind.x)));
        float chop = texture2D(waves,p*vec2(.033,.006)).r - .5;
        float swell = texture2D(waves,p.yx*vec2(.003,.008) + chop*.006).r - .5;
        float slope = .21*chop + .14*swell;
        float grazing = clamp(1. + ray.y + slope,0.,1.);
        float sun = max(0.,dot(ray.xz,wind));
        vec3 sky = mix(vec3(.44,.55,.65),vec3(.99,.68,.46),sun*sun);
        vec3 sea = mix(deep,sky,.68*grazing*grazing);
        float glitter = max(0.,dot(normalize(ray + vec3(0.,slope,0.)),vec3(.824,-.12,.55)));
        sea += vec3(1.,.79,.52)*(.22*pow(glitter,24.) + 1.65*pow(glitter,400.));
        gl_FragColor = vec4(mix(sea, haze, smoothstep(80.,390.,length(delta))),1.);
        #include <colorspace_fragment>
      }
    `,
  });
  surface.addEventListener("dispose", () => noise.dispose());
  const sea = new T.Mesh(new T.PlaneGeometry(1300, 1300), surface);
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = waterline;
  // Let opaque roads and scenery occlude the water before shading it.
  sea.renderOrder = 2;
  return sea;
}

// Turn repeated props into one draw each. The transforms are static.
function instances(source: T.Mesh, count: number) {
  const batch = new T.InstancedMesh(source.geometry, source.material, count);
  batch.count = 0;
  return batch;
}

function sailboat() {
  const boat = new T.Group();
  // Rounded hull narrowing toward the bow, with a deck and wraparound glass.
  for (const [y, w, h, d, color] of [
    [0.19, 1.56, 0.84, 4.7, "#243b4a"],
    [0.45, 1.65, 0.78, 4.85, "#e3ddd1"],
    [0.96, 1.22, 0.55, 2.4, "#344850"],
    [1.32, 1.25, 0.25, 2.38, "#fbf2df"],
  ] as const) {
    const hull = new T.SphereGeometry(1, 10, 5);
    const v = hull.attributes.position;
    for (let i = 0; i < v.count; i++)
      v.setXYZ(
        i,
        v.getX(i) * (1 - 0.32 * v.getZ(i)),
        Math.min(0.8, v.getY(i)),
        v.getZ(i),
      );
    hull.computeVertexNormals();
    const mesh = new T.Mesh(hull, new T.MeshLambertMaterial({ color }));
    mesh.scale.set(w, h, d);
    mesh.position.set(0, y, 0);
    boat.add(mesh);
  }
  box(boat, "#53534c", 0.13, 11, 0.13, 0, 6, 0.45);
  box(boat, "#e4d7bd", 0.22, 0.28, 4, 0, 2.35, -1.5);
  for (const end of [-4, 4]) {
    const dz = end - 0.45;
    box(
      boat,
      "#65645d",
      0.045,
      Math.hypot(10, dz),
      0.045,
      0,
      6.1,
      (end + 0.45) / 2,
    ).rotation.x = -Math.atan2(dz, 10);
  }
  box(boat, "#ae5132", 0.08, 0.44, 0.74, 0, 10.96, 0);
  bake(boat);
  return boat.children[0] as T.Mesh;
}

function palm() {
  const group = new T.Group();
  const trunk = new T.Mesh(
    new T.CylinderGeometry(0.13, 0.29, 10, 6, 4),
    new T.MeshLambertMaterial({ color: "#786351" }),
  );
  const points = trunk.geometry.attributes.position;
  for (let i = 0; i < points.count; i++)
    points.setX(i, points.getX(i) + Math.pow((points.getY(i) + 5) / 10, 2));
  trunk.position.y = 5;
  group.add(trunk);
  // Bent, tapering fronds in two layers. Each blade has a folded midrib.
  for (let leaf = 0; leaf < 13; leaf++) {
    const geometry = new T.BufferGeometry();
    const xyz: number[] = [],
      indices: number[] = [];
    const reach = (leaf < 8 ? 3.9 : 2.55) + .55 * Math.sin(leaf*4.7);
    for (let i = 0; i <= 5; i++) {
      const t = i / 5,
        w = 0.45 * Math.sin(Math.PI * t) + 0.012;
      const h =
        t * (leaf < 8 ? 3.7 : 5.7) - t * t * (4.6 + 0.5 * Math.sin(leaf));
      xyz.push(
        reach * t,
        h - w * 0.58,
        -w,
        reach * t,
        h,
        0,
        reach * t,
        h - w * 0.58,
        w,
      );
      if (i)
        for (let j = 0; j < 2; j++) {
          const a = 3 * (i - 1) + j;
          indices.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
        }
    }
    geometry.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    geometry.setAttribute(
      "uv",
      new T.Float32BufferAttribute(new Float32Array((xyz.length / 3) * 2), 2),
    );
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const blade = new T.Mesh(
      geometry,
      new T.MeshLambertMaterial({
        color: ["#475a38", "#65754a", "#859054", "#516744"][leaf % 4],
      }),
    );
    blade.position.set(1, 9.85, 0);
    blade.rotation.y = leaf * 2.4;
    group.add(blade);
  }
  bake(group);
  const mesh = group.children[0] as T.Mesh<
    T.BufferGeometry,
    T.MeshLambertMaterial
  >;
  mesh.material.side = T.DoubleSide;
  return mesh;
}

function lamp() {
  const group = new T.Group();
  const steel = "#566068";
  const pole = new T.Mesh(
    new T.CylinderGeometry(0.055, 0.105, 6.6, 7),
    new T.MeshLambertMaterial({ color: steel }),
  );
  pole.position.y = 3.3;
  group.add(pole);
  box(group, steel, 0.24, 0.68, 0.24, 0, 0.34, 0);
  box(group, steel, 1.86, 0.11, 0.11, -0.86, 6.86, 0).rotation.z = -0.34;
  box(group, steel, 1.12, 0.16, 0.41, -2.16, 7.15, 0);
  box(group, "#ffe4b2", 0.85, 0.06, 0.31, -2.16, 7.04, 0);
  bake(group);
  return group.children[0] as T.Mesh;
}

export function harbor(track: number): T.Group {
  const group = new T.Group();
  let seed = 193 + track;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  group.add(water(track, random));

  // One vertex-colored batch for the sloped seawall, quay, shallow water
  // darkening and soft boat shadows. None of these requires a shadow map.
  const positions: number[] = [],
    colors: number[] = [];
  function vertex(x: number, y: number, z: number, c: T.Color, a = 1) {
    positions.push(x, y, z);
    colors.push(c.r, c.g, c.b, a);
  }
  const shade = new T.Color("#152737");
  function shadow(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    a: number,
    opacity: number,
  ) {
    for (let i = 0; i < 16; i++) {
      vertex(x, y, z, shade, opacity);
      for (const j of [i, i + 1]) {
        const dx = w * Math.cos((j * Math.PI) / 8),
          dz = d * Math.sin((j * Math.PI) / 8);
        vertex(
          x + dx * Math.cos(a) + dz * Math.sin(a),
          y,
          z + dz * Math.cos(a) - dx * Math.sin(a),
          shade,
          0,
        );
      }
    }
  }
  for (const side of [-1, 1]) {
    const edge = side === 1 ? 15 : 23;
    const bands: [number, number, number, number, string][] = [
      [edge, -0.08, edge + 2.35, -1.12, "#867d70"],
      [edge + 2, waterline + 0.025, edge + 8, waterline + 0.025, "#324a50"],
    ];
    if (side < 0)
      bands.push(
        [14.95, -0.1, 15.2, 0.08, "#dbcfb6"],
        [15.2, 0.08, 18, 0.08, "#b6aa95"],
        [18, 0.08, 22.7, 0.08, "#757954"],
        [22.7, 0.08, 23, -0.08, "#a1937e"],
      );
    for (const [x0, y0, x1, y1, color] of bands) {
      const tint = new T.Color(color);
      for (let s = 0; s < length; s += 3) {
        // Keep the low shore continuous beneath the raised secret route.
        const strip = [
          pose(s, side * x0, track),
          pose(s, side * x1, track),
          pose(s + 3, side * x0, track),
          pose(s + 3, side * x1, track),
        ];
        for (const j of [0, 1, 2, 2, 1, 3]) {
          const p = strip[j];
          vertex(
            p.x,
            j % 2 ? y1 : y0,
            p.z,
            tint,
            x1 === edge + 8 ? (j % 2 ? 0 : 0.65) : 1,
          );
        }
      }
    }
  }
  const path = Array.from({ length: length / 3 }, (_, i) =>
    point(i * 3, track),
  );
  const bays = track === 0 ? [8, 105, 163, 322, 522, 764] : [];
  const inBay = (s: number) =>
    bays.some((start) => s >= start - 2 && s <= start + 31);
  const clear = (x: number, z: number, r: number) =>
    !path.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < r * r);
  const transform = new T.Object3D();
  const rock = new T.IcosahedronGeometry(1, 0);
  // Blend hard facets into worn edges and darken the base where stones meet.
  const normals = rock.attributes.normal,
    points = rock.attributes.position;
  const tint: number[] = [];
  for (let i = 0; i < points.count; i++) {
    const n = new T.Vector3()
      .fromBufferAttribute(normals, i)
      .lerp(new T.Vector3().fromBufferAttribute(points, i), 0.55)
      .normalize();
    normals.setXYZ(i, n.x, n.y, n.z);
    const v = 0.72 + 0.28 * points.getY(i);
    tint.push(v, v, v);
  }
  rock.setAttribute("color", new T.Float32BufferAttribute(tint, 3));
  const stones = instances(
    new T.Mesh(rock, new T.MeshLambertMaterial({ vertexColors: true })),
    2 * length,
  );
  const tones = ["#817669", "#b0a393", "#998675", "#736c64", "#c2b9a2"];
  for (let s = 0; s < length; s += 1.25 + .86 * random())
    for (const side of [-1, 1]) {
      if (besideBore(s, side, track)) continue;
      const distance = (side === 1 ? 15 : 23) + random() * 0.95 + 0.45;
      const p = pose(s, side * distance, track);
      transform.position.set(p.x, -0.12 - random() * 0.42, p.z);
      transform.rotation.set(random(), p.a + random() * 0.45, random() * 0.35);
      transform.scale.set(
        0.55 + random() * 0.42,
        0.43 + random() * 0.47,
        0.73 + random() * 0.86,
      );
      transform.updateMatrix();
      stones.setColorAt(
        stones.count,
        new T.Color(tones[Math.floor(random() * tones.length)]),
      );
      stones.setMatrixAt(stones.count++, transform.matrix);
    }
  // Low planting clusters share the stone batch and stay behind the pavement.
  const leaves = ["#819052", "#525e38", "#928557", "#5a764b"];
  for (let s = 13; s < length; s += 17) {
    if (besideBore(s, -1, track) || inBay(s + 2)) continue;
    for (let i = 0; i < 5; i++) {
      const p = pose(s + i * 0.91, -19 - random() * 2.9, track);
      if (!clear(p.x, p.z, 18)) continue;
      transform.position.set(p.x, 0.17, p.z);
      transform.rotation.set(0.03, p.a + random() * 0.5, 0.07);
      transform.scale.set(
        0.55 + random() * 0.66,
        0.32 + random() * 0.84,
        0.97 + random() * 0.32,
      );
      transform.updateMatrix();
      stones.setColorAt(
        stones.count,
        new T.Color(leaves[Math.floor(random() * 4)]),
      );
      stones.setMatrixAt(stones.count++, transform.matrix);
    }
  }
  group.add(stones);

  const trees = instances(palm(), 40),
    lights = instances(lamp(), 40);
  for (let s = 6; s < length; s += 24)
    for (const batch of [trees, lights]) {
      const tree = batch === trees;
      const at = s + (tree ? 6 : 0);
      if (inBay(at)) continue;
      const p = pose(at, tree ? -20.5 : -16, track);
      if (besideBore(at, -1, track) || !clear(p.x, p.z, tree ? 19 : 15.8))
        continue;
      transform.position.set(p.x, 0.08, p.z);
      transform.rotation.set(0, tree ? random() * Math.PI * 2 : p.a, 0);
      transform.scale.setScalar(tree ? 0.71 + random() * 0.62 : 1);
      transform.updateMatrix();
      batch.setMatrixAt(batch.count++, transform.matrix);
      shadow(
        p.x - 0.5,
        0.1,
        p.z - 0.34,
        tree ? 1.8 : 0.48,
        tree ? 3.3 : 1.55,
        0.98,
        0.46,
      );
    }
  group.add(trees, lights);
  // Parking bays along the inner quay. Keep the outside open to the water.
  if (track === 0) {
    const parked = instances(sportsCar("#ffffff"), bays.length * 6);
    const concrete = new T.Color("#8b8177"),
      line = new T.Color("#dbcdb6");
    for (const start of bays) {
      function pavement(s: number, end: number, y: number, color: T.Color) {
        for (const [at, x] of [
          [s, -15],
          [s, -21],
          [end, -15],
          [end, -15],
          [s, -21],
          [end, -21],
        ]) {
          const p = pose(at, x, track);
          vertex(p.x, y, p.z, color);
        }
      }
      for (let i = 0; i < 8; i++) {
        const s = start + i * 3.6;
        pavement(s, s + 3.6, 0.105, concrete);
        pavement(s, s + 0.09, 0.12, line);
        if (i === 2 || i === 5) continue;
        const p = pose(s + 1.8, -18, track);
        if (!clear(p.x, p.z, 17.8) || besideBore(s, -1, track)) continue;
        transform.position.set(p.x, 0.13, p.z);
        transform.rotation.set(0, p.a + Math.PI * (i % 2 ? 0.5 : -0.5), 0);
        transform.scale.setScalar(0.96);
        transform.updateMatrix();
        parked.setColorAt(
          parked.count,
          new T.Color(
            ["#535863", "#ede7df", "#939ca2", "#525967", "#a39080"][i % 5],
          ),
        );
        parked.setMatrixAt(parked.count++, transform.matrix);
        shadow(p.x - 0.4, 0.14, p.z - 0.3, 3.8, 1.8, p.a, 0.95);
      }
    }
    group.add(parked);
  }
  const boats = instances(sailboat(), 30);
  for (let i = 0; i < 30; i++) {
    const s = i * 30 + 26,
      offset = (i % 4 === 3 ? -1 : 1) * (33 + random() * 48);
    const p = pose(s, offset, track);
    if (!clear(p.x, p.z, 31) || besideBore(s, offset, track)) continue;
    const scale = 0.62 + random() * 0.53,
      angle = p.a + random() * 1.7;
    transform.position.set(p.x, waterline, p.z);
    transform.rotation.set(0, angle, 0);
    transform.scale.setScalar(scale);
    transform.updateMatrix();
    boats.setMatrixAt(boats.count++, transform.matrix);
    shadow(
      p.x - 0.6,
      waterline + 0.035,
      p.z - 0.4,
      3.8 * scale,
      8 * scale,
      angle,
      0.8,
    );
  }
  group.add(boats);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 4));
  const shore = new T.Mesh(
    geo,
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      side: T.DoubleSide,
      depthWrite: false,
      forceSinglePass: true,
    }),
  );
  shore.renderOrder = -1;
  group.add(shore);
  return group;
}
