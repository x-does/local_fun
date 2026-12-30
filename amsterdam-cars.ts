import * as T from "three";
import { streetSize } from "./amsterdam-contact.ts";

// Survey coordinates are rounded to decimetres. Mix both components so that
// evenly spaced parking rows don't cycle through a single colour or shape.
export function bayStyle(x: number, z: number) {
  let n =
    Math.imul(Math.round(x * 10), 73856093) ^
    Math.imul(Math.round(z * 10), 19349663);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return (n ^ (n >>> 16)) >>> 0;
}
export const paints = [
  "#9ca8af",
  "#395c76",
  "#d8d6ca",
  "#354149",
  "#ab453c",
  "#557063",
  "#657484",
  "#23394b",
  "#a89b8b",
  "#e2e5e3",
  "#4d525a",
  "#276377",
].map((c) => new T.Color(c));

type P = [number, number, number];
// Both levels use the same wheelbase, shoulder line, glass and roof stations.
// Positive Z faces forward. Dimensions are metres; no non-uniform wheel scale.
export function commuterGeometry(estate: boolean, near: boolean) {
  const positions: number[] = [],
    colors: number[] = [],
    paint: number[] = [],
    indices: number[] = [],
    axles: number[] = [];
  const enamel = new T.Color(1, 1, 1),
    rubber = new T.Color("#161a20"),
    trim = new T.Color("#242b31"),
    glass = new T.Color("#293d50"),
    sky = new T.Color("#638195"),
    silver = new T.Color("#a9b5bb"),
    red = new T.Color("#dd2721"),
    headlight = new T.Color("#dcebf0"),
    plate = new T.Color("#e6ac24");
  let axle = 0;
  function vertex(p: P, c: T.Color, k = 1) {
    positions.push(...p);
    colors.push(c.r * k, c.g * k, c.b * k);
    paint.push(c === enamel ? 1 : c === glass || c === sky ? 2 : 0);
    axles.push(axle);
    return paint.length - 1;
  }
  function face(
    a: P,
    b: P,
    c: P,
    d: P,
    col: T.Color,
    k = 1,
    top = col,
    light = k,
  ) {
    const i = vertex(a, col, k);
    vertex(b, col, k);
    vertex(c, top, light);
    vertex(d, top, light);
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  const length = streetSize.l - 0.008,
    width = streetSize.w;
  const rear = estate ? -1.17 : -1.25,
    front = 1.21,
    roof = estate ? 1.505 : 1.455;
  const back = estate ? -1.64 : -1.34,
    nose = estate ? 0.37 : 0.46;
  const end = estate ? -1.725 : -1.61;
  const belt = 0.875;
  const frontGlass = 1.04;
  const corner = 1.725;
  const skirt = (z: number) =>
    0.862 -
    0.208 * Math.max(0, (Math.abs(z) - corner) / (length - corner)) ** 1.8;
  const shoulder = (z: number) =>
    belt -
    0.112 * Math.max(0, (z - frontGlass) / (length - frontGlass)) -
    0.047 * Math.max(0, (-z + end) / (length + end));

  // Rounded corners and a small recessed sill below the door skins.
  const corners = near ? [corner, 1.825, 1.89, length] : [corner, length];
  for (const s of [-1, 1]) {
    const side = (w: number, y: number, z: number): P => [s * w, y, z];
    const stations: [number, number][] = corners
      .slice()
      .reverse()
      .map((z) => [-z, 0.16]);
    for (const z of [rear, front]) {
      stations.push([z - 0.38, 0.16]);
      const count = near ? 10 : 4;
      for (let j = 0; j <= count; j++) {
        const a = (j * Math.PI) / count;
        stations.push([z - 0.368 * Math.cos(a), 0.325 + 0.368 * Math.sin(a)]);
      }
      stations.push([z + 0.38, 0.16]);
    }
    for (const z of corners) stations.push([z, 0.16]);
    for (let i = 1; i < stations.length; i++) {
      const [a, y] = stations[i - 1],
        [b, h] = stations[i];
      const w = skirt(a),
        v = skirt(b);
      const lower = (z: number, h: number) =>
        side(skirt(z) - (Math.abs(z) < corner ? 0.008 : 0.037), h, z);
      const mid = (z: number) => side(skirt(z), 0.72, z);
      const lip = (z: number) => side(skirt(z) - 0.038, shoulder(z), z);
      const line = (z: number) => side(skirt(z) + 0.008, 0.748, z);
      const l = lower(a, y),
        r = lower(b, h);
      face(l, r, mid(b), mid(a), enamel, 0.48, enamel, 1.05);
      if (near) {
        face(l, r, side(v - 0.2, h, b), side(w - 0.2, y, a), trim);
        face(mid(a), mid(b), line(b), line(a), enamel, 1.35);
      }
      if (Math.abs(a) >= corner && Math.abs(b) >= corner)
        face(
          near ? line(a) : mid(a),
          near ? line(b) : mid(b),
          lip(b),
          lip(a),
          enamel,
          1.12,
          enamel,
          0.91,
        );
    }
    const shoulderSteps = estate
      ? [-corner, frontGlass, corner]
      : [-corner, end, frontGlass, corner];
    const seam = (z: number) =>
      side(near ? 0.87 : 0.862, near ? 0.748 : 0.72, z);
    const cap = (z: number) => side(0.824, shoulder(z), z);
    for (let i = 1; i < shoulderSteps.length; i++) {
      const a = shoulderSteps[i - 1],
        b = shoulderSteps[i];
      face(seam(a), seam(b), cap(b), cap(a), enamel, 1.2, enamel, 0.9);
    }
    // The sill and roof rails taper independently. Split the glass with real
    // pillars so their silhouettes survive the switch to the distant mesh.
    const f = frontGlass;
    const window = (t: number, up: boolean) =>
      up
        ? side(0.676, roof - 0.065, back + (nose - back) * t)
        : side(0.824, belt, end + (f - end) * t);
    const panes = estate
      ? [0, 0.075, 0.29, 0.315, 0.58, 0.615, 0.957, 1]
      : [0, 0.12, 0.535, 0.578, 0.951, 1];
    for (let j = 1; j < panes.length; j++) {
      const a = panes[j - 1],
        b = panes[j];
      const pillar = j % 2 === 1,
        frame = j === 1 || j === panes.length - 1 ? enamel : trim;
      face(
        window(a, false),
        window(b, false),
        window(b, true),
        window(a, true),
        pillar ? frame : glass,
        1,
        pillar ? frame : sky,
      );
    }
    if (near) {
      face(
        side(0.826, belt - 0.018, end),
        side(0.826, belt - 0.018, f),
        side(0.826, belt + 0.004, f),
        side(0.826, belt + 0.004, end),
        trim,
      );
      face(
        side(0.826, belt + 0.004, end),
        side(0.826, belt + 0.004, f),
        side(0.823, belt + 0.014, f),
        side(0.823, belt + 0.014, end),
        silver,
      );
    }
    const rail = (z: number): P => side(0.676, roof - 0.065, z);
    if (near) {
      face(
        rail(back),
        rail(nose),
        side(0.618, roof - 0.018, nose),
        side(0.618, roof - 0.018, back),
        enamel,
        1.22,
      );
      face(
        side(0.618, roof - 0.018, back),
        side(0.618, roof - 0.018, nose),
        side(0.52, roof, nose),
        side(0.52, roof, back),
        enamel,
        1.06,
      );
    } else
      face(
        rail(back),
        rail(nose),
        side(0.52, roof, nose),
        side(0.52, roof, back),
        enamel,
        1.13,
      );
    if (near) {
      face(
        side(0.865, 0.29, rear + 0.38),
        side(0.865, 0.29, front - 0.38),
        side(0.865, 0.319, front - 0.38),
        side(0.865, 0.319, rear + 0.38),
        enamel,
        1.34,
      );
      face(
        side(0.867, 0.225, -0.155),
        side(0.867, 0.225, -0.143),
        side(0.867, 0.72, -0.143),
        side(0.867, 0.72, -0.155),
        trim,
      );
      for (const z of [-0.97, -0.035])
        face(
          side(0.87, 0.697, z),
          side(0.87, 0.697, z + 0.17),
          side(0.87, 0.73, z + 0.17),
          side(0.87, 0.73, z),
          silver,
        );
      face(
        side(0.865, 0.17, rear + 0.38),
        side(0.865, 0.17, front - 0.38),
        side(0.865, 0.224, front - 0.38),
        side(0.865, 0.224, rear + 0.38),
        trim,
      );

      if (estate) {
        face(
          side(0.55, roof - 0.014, back + 0.12),
          side(0.55, roof - 0.014, nose - 0.13),
          side(0.55, roof + 0.036, nose - 0.19),
          side(0.55, roof + 0.036, back + 0.19),
          trim,
        );
        face(
          side(0.55, roof + 0.036, back + 0.19),
          side(0.55, roof + 0.036, nose - 0.19),
          side(0.505, roof + 0.036, nose - 0.19),
          side(0.505, roof + 0.036, back + 0.19),
          silver,
        );
      }
    }
    // Mirror caps set the maximum width, matching the collision rectangle.
    face(
      side(0.793, 0.92, 0.72),
      side(width, 0.948, 0.735),
      side(width, 1.017, 0.76),
      side(0.793, 1.018, 0.76),
      trim,
    );
    face(
      side(0.793, 1.018, 0.76),
      side(width, 1.017, 0.76),
      side(width - 0.015, 0.99, 0.86),
      side(0.793, 0.987, 0.87),
      enamel,
    );
    for (const z of [rear, front]) {
      // Only the close wheels have spokes. Keep the distant octagon fixed
      // so its flat contact patch and lower tread never rotate out of view.
      axle = z;
      const wheel = (a: number, r: number, w: number) =>
        side(w, 0.325 + r * Math.cos(a), z + r * Math.sin(a));
      const sides = near ? 20 : 8;
      for (let j = 0; j < sides; j++) {
        const a = (j * Math.PI * 2) / sides,
          b = ((j + 1) * Math.PI * 2) / sides;
        if (near || Math.cos((a + b) / 2) < 0)
          face(
            wheel(a, 0.325, 0.66),
            wheel(b, 0.325, 0.66),
            wheel(b, 0.325, 0.842),
            wheel(a, 0.325, 0.842),
            rubber,
          );
        face(
          wheel(a, 0.325, 0.842),
          wheel(b, 0.325, 0.842),
          wheel(b, 0.222, 0.857),
          wheel(a, 0.222, 0.857),
          rubber,
        );
        if (near)
          face(
            wheel(a, 0.222, 0.857),
            wheel(b, 0.222, 0.857),
            wheel(b, 0.201, 0.854),
            wheel(a, 0.201, 0.854),
            silver,
          );
        const c = near ? trim : silver;
        const lip = near ? 0.854 : 0.857;
        indices.push(
          vertex(wheel(a, near ? 0.201 : 0.222, lip), c),
          vertex(wheel(b, near ? 0.201 : 0.222, lip), c),
          vertex(wheel(0, 0, 0.837), c),
        );
      }
      if (near)
        for (let j = 0; j < 5; j++) {
          const a = j * Math.PI * 0.4;
          face(
            wheel(a - 0.49, 0.04, 0.86),
            wheel(a + 0.49, 0.04, 0.86),
            wheel(a + 0.21, 0.21, 0.859),
            wheel(a - 0.09, 0.21, 0.859),
            silver,
          );
          indices.push(
            vertex(wheel(a - 0.63, 0.055, 0.861), silver),
            vertex(wheel(a + 0.63, 0.055, 0.861), silver),
            vertex(wheel(0, 0, 0.87), silver),
          );
        }
      axle = 0;
    }
  }
  face(
    [-0.52, roof, back],
    [0.52, roof, back],
    [0.52, roof, nose],
    [-0.52, roof, nose],
    enamel,
  );
  face(
    [-0.617, 0.16, -length],
    [0.617, 0.16, -length],
    [0.617, 0.16, length],
    [-0.617, 0.16, length],
    trim,
  );
  for (const s of [-1, 1]) {
    const f = s > 0,
      base = f ? frontGlass : end,
      top = f ? nose : back;
    // Narrow seals and painted A/D pillars surround the sloping screens.
    const screen = (u: number, t: number): P => [
      u * (0.824 - 0.148 * t),
      belt + (roof - 0.065 - belt) * t,
      base + (top - base) * t,
    ];
    for (const sign of [-1, 1]) {
      face(
        screen(sign, 0),
        screen(sign * 0.921, 0),
        screen(sign * 0.921, 1),
        screen(sign, 1),
        enamel,
      );
      if (near)
        face(
          screen(sign * 0.921, 0),
          screen(sign * 0.888, 0),
          screen(sign * 0.888, 1),
          screen(sign * 0.921, 1),
          trim,
        );
    }
    const rim = near ? 0.888 : 0.921;
    const band = (a: number, b: number, c: T.Color, d = c) =>
      face(
        screen(-rim, a),
        screen(rim, a),
        screen(rim, b),
        screen(-rim, b),
        c,
        1,
        d,
      );
    band(0, 0.075, trim);
    band(0.075, 0.935, glass, sky);
    band(0.935, 1, trim);
    if (near && !f)
      face(
        [-0.165, roof - 0.087, top - 0.009],
        [0.165, roof - 0.087, top - 0.009],
        [0.165, roof - 0.064, top - 0.009],
        [-0.165, roof - 0.064, top - 0.009],
        red,
      );
    if (near) {
      face(
        [-0.676, roof - 0.065, top],
        [0.676, roof - 0.065, top],
        [0.618, roof - 0.018, top],
        [-0.618, roof - 0.018, top],
        enamel,
      );
      face(
        [-0.618, roof - 0.018, top],
        [0.618, roof - 0.018, top],
        [0.52, roof, top],
        [-0.52, roof, top],
        enamel,
      );
    } else
      face(
        [-0.676, roof - 0.065, top],
        [0.676, roof - 0.065, top],
        [0.52, roof, top],
        [-0.52, roof, top],
        enamel,
      );
    const z = s * length;
    const cap = (u: number, t: number): P => [
      u * (skirt(t) - 0.038),
      shoulder(t),
      t,
    ];
    const rows = [
      base,
      ...corners.filter((t) => t > Math.abs(base)).map((t) => s * t),
    ];
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1],
        b = rows[i];
      if (near && f) {
        const crease = (side: number, t: number): P => [
          side * (skirt(t) - 0.182),
          shoulder(t) +
            0.024 * Math.sin((Math.PI * (t - base)) / (length - base)),
          t,
        ];
        for (const side of [-1, 1])
          face(
            cap(side, a),
            crease(side, a),
            crease(side, b),
            cap(side, b),
            enamel,
            1.15,
          );
        face(crease(-1, a), crease(1, a), crease(1, b), crease(-1, b), enamel);
      } else face(cap(-1, a), cap(1, a), cap(1, b), cap(-1, b), enamel);
    }
    const panel = (
      l: number,
      r: number,
      b: number,
      h: number,
      c: T.Color,
      d = 0,
    ) => {
      const depth = z + s * d;
      face([l, b, depth], [r, b, depth], [r, h, depth], [l, h, depth], c);
    };
    face(
      [-0.617, 0.16, z],
      [0.617, 0.16, z],
      [0.654, 0.72, z],
      [-0.654, 0.72, z],
      enamel,
      0.52,
      enamel,
      1,
    );
    if (near) {
      face(
        [-0.654, 0.72, z],
        [0.654, 0.72, z],
        [0.662, 0.748, z],
        [-0.662, 0.748, z],
        enamel,
        1.35,
      );
      face(
        [-0.662, 0.748, z],
        [0.662, 0.748, z],
        cap(1, z),
        cap(-1, z),
        enamel,
        1.16,
      );
    } else
      face(
        [-0.654, 0.72, z],
        [0.654, 0.72, z],
        cap(1, z),
        cap(-1, z),
        enamel,
        1.16,
      );
    panel(-0.58, 0.58, 0.21, 0.339, trim, 0.002);
    if (f) panel(-0.382, 0.382, 0.485, 0.63, trim, 0.003);
    for (const side of [-1, 1]) {
      const lens = f ? headlight : red;
      const lamp = (u: number, y: number, d: number): P => [side * u, y, s * d];
      face(
        lamp(0.39, 0.556, length + 0.004),
        lamp(0.648, 0.55, length + 0.004),
        lamp(0.65, 0.694, length + 0.004),
        lamp(0.32, 0.653, length + 0.004),
        lens,
      );
      if (near) {
        face(
          lamp(0.648, 0.55, length + 0.004),
          lamp(0.74, 0.568, 1.892),
          lamp(0.742, 0.709, 1.892),
          lamp(0.65, 0.694, length + 0.004),
          lens,
        );
        face(
          lamp(0.74, 0.568, 1.892),
          lamp(0.818, 0.605, 1.822),
          lamp(0.825, 0.725, 1.822),
          lamp(0.742, 0.709, 1.892),
          lens,
        );
      }
      if (near) {
        panel(side * 0.445, side * 0.632, 0.585, 0.607, headlight, 0.006);
        panel(
          side * 0.388,
          side * 0.518,
          0.255,
          0.292,
          f ? headlight : red,
          0.005,
        );
      }
    }
    panel(-0.232, 0.232, 0.375, 0.492, trim, 0.005);
    panel(-0.214, 0.214, 0.387, 0.48, plate, 0.007);
    if (near) {
      panel(-0.214, -0.18, 0.387, 0.48, new T.Color("#28578d"), 0.008);
      for (const x of [-0.145, -0.097, -0.022, 0.026, 0.101, 0.149])
        panel(x - 0.013, x + 0.013, 0.405, 0.463, trim, 0.008);
      if (f) {
        for (const y of [0.51, 0.55, 0.59])
          panel(-0.31, 0.31, y, y + 0.009, rubber, 0.005);
      } else {
        panel(-0.295, 0.295, 0.644, 0.661, enamel, 0.003);
        panel(-0.202, 0.202, 0.528, 0.545, trim, 0.004);
      }
      panel(-0.065, 0.065, 0.586, 0.615, silver, 0.006);
      panel(-0.55, 0.55, 0.336, 0.355, silver, 0.005);
      if (!f) {
        face(
          [-0.695, roof - 0.057, top],
          [0.695, roof - 0.057, top],
          [0.665, roof - 0.081, top - 0.092],
          [-0.665, roof - 0.081, top - 0.092],
          enamel,
        );
        panel(-0.235, 0.235, 0.698, 0.724, trim, 0.004);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.setAttribute("paint", new T.Uint8BufferAttribute(paint, 1));
  g.setAttribute("axle", new T.Float32BufferAttribute(axles, 1));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function commuterMaterial(color = new T.Color(), rolling = false) {
  const material = new T.MeshPhongMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    shininess: 30,
    specular: 0x303536,
  });
  const spin = { value: 0 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.paintColor = { value: color };
    shader.uniforms.spin = spin;
    shader.vertexShader =
      `attribute float paint;uniform vec3 paintColor;attribute float axle;uniform float spin; varying vec2 vFinish;\n` +
      shader.vertexShader.replace(
        "#include <color_vertex>",
        `
      vColor=color;
      vFinish=vec2(float(paint==1.),float(paint==2.));
      #ifdef USE_INSTANCING_COLOR
        vColor*=mix(vec3(1.),instanceColor,vFinish.x);
      #else
        vColor*=mix(vec3(1.),paintColor,vFinish.x);
      #endif
    `,
      );
    // Approximate a pale sky above a dark street in the clear coat. The
    // reflection follows the camera without a cubemap or an extra draw pass.
    shader.fragmentShader =
      "varying vec2 vFinish;\n" +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
      vec3 eye=normalize(vViewPosition);
      vec3 reflection=reflect(-eye,normal);
      float horizon=dot(reflection,viewMatrix[1].xyz);
      float grazing=1.-abs(dot(eye,normal));
      float sheen=smoothstep(-.1,.4,horizon)*(.2+.8*grazing*grazing);
      outgoingLight+=vec3(.39,.55,.72)*sheen*dot(vFinish,vec2(.22,.74));
      #include <opaque_fragment>
    `,
      );
    if (rolling)
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <beginnormal_vertex>",
          `#include <beginnormal_vertex>
      mat2 wheel=mat2(cos(spin),sin(spin),-sin(spin),cos(spin));
      if(axle!=0.)objectNormal.yz=wheel*objectNormal.yz;
    `,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
      if(axle!=0.)transformed.yz=wheel*(transformed.yz-vec2(.325,axle))+vec2(.325,axle);
    `,
        );
  };
  material.customProgramCacheKey = () =>
    rolling ? "commuter-roll" : "commuter-static";
  return { material, spin };
}
