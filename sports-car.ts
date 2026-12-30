import * as T from "three";
import { helmets, paints, parts, visors } from "./designs.ts";

import { stations } from "./assets/canopy.ts";
import { componentGeometry, physicalBatch, surfaceBytes, type Finish, type Component } from './finishes.ts';

type Vertex = [number, number, number, T.Color];

// The tyres, glazing, paint and lamps share a single indexed draw. Varying
// vertex colours carry sky reflections and recess shading even on low detail.
export function sportsCar(paint: string, design?: number, showroom=false, moving=false) {
  const [body, wing, pattern, helmet, visor, gear] = parts(design ?? 0);
  const base = new T.Color(design === undefined ? paint : paints[body]);
  // Lift neutral factory paint to pearl silver. Garage colours keep their hue.
  if (design === undefined && base.getHSL({ h: 0, s: 0, l: 0 }).s < 0.2)
    base.lerp(new T.Color("#e8ebf3"), 0.54);
  const enamel = base.clone().multiplyScalar(0.64);
  const highlight = base.clone().lerp(new T.Color("#effaff"), 0.55);
  const glint = highlight.clone().multiplyScalar(1.65);
  const shade = base.clone().multiplyScalar(0.22);
  const rubber = new T.Color("#171921"),
    trim = new T.Color("#101723");
  const metal = new T.Color("#bdc6d4"),
    alloy = new T.Color("#535f70");
  const glass = new T.Color("#162036").lerp(new T.Color(visors[visor]), 0.055);
  const stripe = new T.Color(helmets[helmet]);
  const smoked = glass.clone().lerp(new T.Color("#52677b"), 0.38);
  const roofGlass = moving ? smoked.clone().lerp(new T.Color('#7892ab'), .18) : smoked;
  const finishes: number[] = [];
  const axles: number[] = [];
  let axleTag = 0;
  const surfaces = new Map<T.Color, Finish>([[trim,'rubber'],[rubber,'rubber'],[metal,'alloy'],[alloy,'steel'],[glass,'glass'],[smoked,'glass']]);
  const glazing: number[] = [];
  surfaces.set(roofGlass, 'glass');
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [],
    distant: number[] = [];
  // Both levels share positions, normals, paint and the material. The second
  // index list skips narrow strips and subpixel trim for distant rivals.
  function panel(rows: Vertex[][], step = 1, columns?: number[], window=false) {
    const stride = rows[0].length;
    const start = positions.length / 3;
    if (step) {
      const cols = columns ?? rows[0].map((_, i) => i);
      for (let i = 0; i < rows.length - 1; i += step) {
        const a = start + i * stride,
          b = start + Math.min(i + step, rows.length - 1) * stride;
        for (let j = 1; j < cols.length; j++) {
          const l = cols[j - 1],
            r = cols[j];
          distant.push(a + l, a + r, b + r, a + l, b + r, b + l);
        }
      }
    }
    rows.forEach((row, i) =>
      row.forEach(([x, y, z, color], j) => {
        const k = positions.length / 3;
        positions.push(x, y, z);
        if (moving) axles.push(axleTag);
        const finish = surfaces.get(color) ?? 'enamel';
        const dirt = Math.max(0,1-y/.55)*(.58+.23*Math.cos(z*5)) +
          (finish==='enamel' && Math.abs(x)>.89 && y<.7 ? .17 : 0);
        const grain = Math.sin(z*12.7+y*17.3+x*23.8);
        finishes.push(...surfaceBytes(finish,grain*.45,dirt,color===glint?.25:0));
        colors.push(color.r*(1-.18*dirt),color.g*(1-.22*dirt),color.b*(1-.27*dirt));
        if (i && j) {
          const pane = showroom && window && (color===glass || color===smoked || color===alloy) &&
            surfaces.get(rows[i-1][j][3])===finish;
          (pane ? glazing : indices).push(k - stride - 1, k - stride, k, k - stride - 1, k, k - 1);
        }
      }),
    );
  }

  for (const sign of [-1, 1]) {
    const shell: Vertex[][] = [],
      windows: Vertex[][] = [],
      roof: Vertex[][] = [];
    for (const [
      z,
      w,
      belt,
      crown,
      sillX,
      railX,
      lip,
      seal,
      edge,
      center,
    ] of stations) {
      const x = w * sign;
      const gap = Math.abs(Math.abs(z) - 1.27);
      const arch = gap > 0.42 ? 0.17 : 0.37 + Math.sqrt(0.42 ** 2 - gap ** 2);
      const rise = crown - belt;
      const sill = sign * sillX;
      const rail = sign * railX;
      shell.push([
        [moving ? sign * Math.min(.64, w * .74) : x * .74, moving ? arch : .17, z, trim],
        [x * 0.955, arch, z, trim],
        [x * 0.975, arch + 0.04, z, shade],
        [x * 0.983, arch * 0.6 + belt * 0.4, z, enamel],
        [x, belt - 0.065, z, base],
        [x * 0.986, belt - 0.015, z, highlight],
        [x * 0.95, belt, z, glint],
        [sill, belt + rise * 0.05, z, base],
      ]);
      const glazed = z >= -1.1 && z <= 0.96;
      const pillar = z === -0.35;
      windows.push([
        [sill, belt + rise * 0.05, z, glazed ? trim : base],
        [sill - sign * 0.02, belt + rise * 0.12, z, glazed ? (moving && pillar ? trim : glass) : base],
        [
          rail + sign * 0.045,
          belt + rise * 0.83,
          z,
          glazed ? (pillar ? trim : moving ? smoked : alloy) : highlight,
        ],
        [rail, belt + rise * 0.91, z, glazed ? trim : base],
      ]);
      const panoramic = z >= -1.56 && z <= 1.1;
      roof.push([
        [rail, belt + rise * 0.91, z, highlight],
        [rail * 0.94, lip, z, glint],
        [rail * 0.89, seal, z, panoramic ? trim : base],
        [rail * 0.84, edge, z, panoramic ? glass : enamel],
        [rail * 0.49, center, z, panoramic ? roofGlass : highlight],
        [0, crown, z, panoramic ? roofGlass : base],
      ]);
    }
    panel(shell, 2, [0, 1, 4, 6, 7]);
    panel(windows, 2, [0, 2, 3],true);
    panel(roof, 2, [0, 1, 3, 5],true);
    if (moving) {
      // Follow the curved door skin just below the shoulder crease.
      const door = (i: number, t: number, inset: number, color: T.Color): Vertex => {
        const [x,y,z] = shell[i][3], [u,v] = shell[i][4];
        return [x+(u-x)*t+sign*inset,y+(v-y)*t,z,color];
      };
      const skin = shell.map((_,i)=>i).filter(i=>Math.abs(shell[i][3][2])<.7);
      panel(skin.slice(0,2).map(i => [door(i,.68,.006,trim),door(i,.77,.007,metal)]),0);
      panel(skin.map(i => [door(i,.12,.004,enamel),door(i,.18,.004,base)]),0);
      // Recess the wheel wells behind the inner tyre sidewalls.
      for (const axle of [-1.27, 1.27]) {
        const well = shell.filter(row => Math.abs(row[0][2] - axle) < .57);
        panel(well.map(row => {
          const [x, y, z] = row[0];
          return [[x, y, z, trim], [x, .14, z, trim]];
        }), 2);
      }
    }
    // Close the end faces with rolled edges and a contrasting lower diffuser.
    for (const row of [0, stations.length - 1]) {
      const [z] = stations[row];
      const edge = [
        ...shell[row],
        ...windows[row].slice(1),
        ...roof[row].slice(1),
      ];
      panel(
        edge.map(([x, y, , color]) => [
          [x, y, z, color],
          [0, y, z, y < 0.4 ? trim : enamel],
        ]),
      );
    }
    // Turn the rim, sidewall and tyre shoulder together around the axle.
    for (const axle of [-1.27, 1.27]) {
      axleTag = Math.sign(axle);
      const rings: [number, number, T.Color][] = [
        [0.79, 0.35, rubber],
        [0.85, 0.37, rubber],
        [0.985, 0.37, rubber],
        [1.01, 0.345, rubber],
        [1.013, 0.282, trim],
        [1.014, 0.276, metal],
        [1.015, 0.253, alloy],
        [0.964, 0.245, alloy],
        [0.964, 0.055, alloy],
        [1.018, 0.05, metal],
        [1.018, 0, alloy],
      ];
      const rim = (angle: number, x: number, r: number, c: T.Color): Vertex => [
        sign * x,
        0.37 + r * Math.cos(angle),
        axle + r * Math.sin(angle),
        c,
      ];
      panel(
        Array.from({ length: 25 }, (_, j) =>
          rings.map(([x, r, color]) => rim((j * Math.PI) / 12, x, r, color)),
        ),
        3,
        [0, 2, 4, 6, 10],
      );
      for (let j = 0; j < 8; j++) {
        const a = (j * Math.PI) / 4;
        panel(
          [-0.06, 0.06].map((d) => [
            rim(a + d * 2, 1.016, 0.045, alloy),
            rim(a + d + 0.2, 1.016, 0.26, metal),
          ]),
          0,
        );
      }
    }
    axleTag = 0;
    // A flush door pull, lower sill and teardrop mirror with a silver lens.
    if (!moving) panel(
      [0, 0.025].map((d) => [
        [sign * 0.973, 0.74 + d, -0.57, alloy],
        [sign * 0.966, 0.74 + d, -0.36, trim],
      ]),
      0,
    );
    panel(
      [0, 0.08].map((d) => [
        [sign * 0.97, 0.175 + d, -0.81, trim],
        [sign * 0.968, 0.175 + d, 0.81, trim],
      ]),
    );
    panel(
      Array.from({ length: 13 }, (_, j) => {
        const a = (j * Math.PI) / 6;
        const x = Math.cos(a) * 0.11,
          y = Math.sin(a) * 0.056;
        return [
          [sign * 0.83, 0.91, 0.665, trim],
          [sign * (0.99 + x * 0.87), 0.973 + y * 0.74, 0.605, metal],
          [sign * (0.99 + x), 0.973 + y, 0.62, trim],
          [sign * (0.99 + x * 0.94), 0.973 + y, 0.68, base],
          [sign * 0.99, 0.973, 0.75, enamel],
        ];
      }),
      3,
      [0, 2, 4],
    );
    const led = new T.Color("#ff1832").multiplyScalar(3);
    const white = new T.Color("#e5faff").multiplyScalar(2);
    surfaces.set(led,'lens');
    surfaces.set(white,'lens');
    // Rolled outlet and recessed throat, co-located with the animated jets.
    const segments = showroom || moving ? 16 : 8;
    panel(Array.from({length:segments+1},(_,i)=>{
      const a=i*Math.PI*2/segments;
      const lip=(r:number,z:number,color:T.Color):Vertex=>[
        sign*(.51+r*Math.cos(a)),.33+.67*r*Math.sin(a),z,color];
      return [lip(.139,-2.032,alloy),lip(.128,-2.102,metal),
        lip(.106,-2.102,alloy),lip(.092,-2.063,trim),lip(0,-2.063,trim)];
    }),0);
    panel(
      [0, 0.105].map((d) => [
        [0, 0.69 + d, -2.004, trim],
        [sign * 0.46, 0.71 + d, -2.004, trim],
        [sign * 0.78, 0.745 + d, -2.004, trim],
        [sign * 0.92, 0.775 + d, -1.957, trim],
      ]),
    );
    panel(
      [0, 0.035].map((d) => [
        [0, 0.72 + d, -2.006, led],
        [sign * 0.46, 0.74 + d, -2.006, led],
        [sign * 0.78, 0.77 + d * 2, -2.006, led],
        [sign * 0.92, 0.8 + d, -1.96, led],
      ]),
    );
    panel(
      [0, 0.06].map((d) => [
        [sign * 0.41, 0.545 + d, 2.025, white],
        [sign * 0.66, 0.58 + d, 2.018, white],
        [sign * 0.86, 0.65 + d, 1.97, white],
      ]),
    );
    // Recessed front grille.
    panel(
      [0, 0.12].map((d) => [
        [0, 0.29 + d, 2.03, trim],
        [sign * 0.54, 0.29 + d, 2.03, trim],
        [sign * 0.79, 0.26 + d * 1.45, 2, alloy],
      ]),
    );
    // Recess the plate between rolled bumper corners. The underslung apron
    // catches a rim of light above the dark contact line between the tyres.
    const bumper: [number, number, T.Color][] = [
      [0.11, -1.78, trim],
      [0.18, -2.04, trim],
      [0.225, -2.055, metal],
      [0.26, -2.045, alloy],
      [0.34, -2.04, trim],
      [0.415, -2.055, enamel],
      [0.455, -2.05, highlight],
      [0.465, -2.043, enamel],
      [0.55, -2.025, enamel],
      [0.68, -2.005, shade],
    ];
    panel(
      bumper.map(([y, z, color]) => [
        [0, y, y < 0.46 ? z : -2.002, color],
        [sign * 0.27, y, y < 0.46 ? z : -2.002, color],
        [sign * 0.62, y, z, y === 0.225 ? glint : color],
        [sign * 0.78, y + 0.025, z + 0.004, color],
        [sign * 0.94, y + 0.075, z + 0.105, y < 0.34 ? trim : base],
      ]),
    );
    // Integrated ducktail. The outer profile follows the garage wing setting.
    panel(
      [0, 0.052].map((d) => [
        [0, 0.97 + d, -1.99, trim],
        [sign * 0.65, 0.97 + d, -1.99, alloy],
        [
          sign * 0.93,
          0.97 + d + wing * 0.055,
          -1.93 + (wing === 1 ? 0.12 : 0),
          trim,
        ],
      ]),
    );
  }
  // Inset rear plate and its dark bezel.
  for (const [width, height, z, color] of [
    [0.25, 0.085, -2.008, trim],
    [0.224, 0.068, -2.012, moving ? new T.Color('#f2b829') : metal],
  ] as const)
    panel(
      [-1, 1].map((s) => [
        [-width, 0.55 + s * height, z, color],
        [width, 0.55 + s * height, z, color],
      ]),
    );
  if (moving) {
    const band = new T.Color('#215493');
    panel([-.066,.066].map(d => [[-.223,.55+d,-2.015,band],[-.186,.55+d,-2.015,band]]));
  }
  for (const x of moving ? [-.146,-.094,-.01,.042,.126,.178] : [-3,-2,-1,0,1,2,3].map(i=>i*.052))
    panel(
      [-0.04, 0.04].map((d) => [
        [x - 0.015, 0.55 + d, -2.015, trim],
        [x + 0.015, 0.55 + d, -2.015, trim],
      ]),
    );
  // Body stripes stop at the glass. Driver colours carry through to the
  // decals and window tint, with an optional single or twin roof fin.
  for (let i = 0; i <= pattern; i++) {
    const x = (i - pattern / 2) * 0.14;
    for (const rows of [
      stations.filter(([z]) => z < -1.56),
      stations.filter(([z]) => z > 1.1),
    ]) {
      panel(
        rows.map(([z, , , h]) => [
          [x - 0.04, h + 0.004, z, stripe],
          [x + 0.04, h + 0.004, z, stripe],
        ]),
      );
    }
  }
  for (const x of gear === 1 ? [-0.35, 0.35] : gear === 2 ? [0] : [])
    panel(
      [-0.05, 0.05].map((d) => [
        [x + d, 1.405, -0.82, trim],
        [x + d * 0.2, 1.61, -0.69, enamel],
        [x + d, 1.46, -0.43, trim],
      ]),
    );
  // Keep the solid hardware in the existing near draw. Interior is only
  // submitted where the player can look through the showroom glazing.
  function hardware(name: Component, x:number,y:number,z:number, tint:string, finish: Finish) {
    const part=componentGeometry(name);
    const p=part.attributes.position, first=positions.length/3, color=new T.Color(tint);
    for(let i=0;i<p.count;i++) {
      // ±2 steers with the corresponding wheel but does not spin with it.
      if (moving) axles.push(name === 'caliper' ? 2 * Math.sign(z) : 0);
      positions.push(x+p.getX(i),y+p.getY(i),z+p.getZ(i));
      colors.push(color.r,color.g,color.b);
      finishes.push(...surfaceBytes(finish,0,0,0));
    }
    for(const i of part.index!.array) indices.push(first+i);
    part.dispose();
  }
  hardware('splitter',0,.192,1.81,'#272b30','rubber');
  for(const s of [-1,1]) {
    for(const axle of [-1.27,1.27]) hardware('caliper',s*.988,.397,axle-.169,'#bd4128','enamel');
    if(showroom) {
      hardware('seat',s*.39,0,-.045,'#272c31','leather');
      hardware('headrest',s*.39,1.22,-.32,'#35383a','leather');
      hardware('visor',s*.36,1.251,.47,'#363d46','rubber');
    }
  }
  if(showroom) {
    panel([[-1,1].map(s=>[s*.81,.82,.39,trim] as Vertex),[-1,1].map(s=>[s*.81,.96,.91,alloy] as Vertex)],0);
    panel([[-1,1].map(s=>[s*.81,.51,-1.23,trim] as Vertex),[-1,1].map(s=>[s*.81,.51,.91,trim] as Vertex)],0);
    panel(Array.from({length:25},(_,i)=>[.139,.165].map(r=>[-.39+Math.cos(i*Math.PI/12)*r,.945+Math.sin(i*Math.PI/12)*r,.36,trim] as Vertex)),0);
  }
  const geometry = new T.BufferGeometry();
  if (moving) geometry.setAttribute("axle", new T.Int8BufferAttribute(axles, 1));
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('finish',new T.Uint8BufferAttribute(finishes,2,true));
  // The wheel hubs and mirror tips close to points. Drop the collapsed half
  // of each terminating quad before uploading either index buffer.
  function compact(list: number[]) {
    const tri = new T.Triangle();
    let write = 0;
    for (let i = 0; i < list.length; i += 3) {
      const a = list[i],
        b = list[i + 1],
        c = list[i + 2];
      tri.setFromAttributeAndIndices(geometry.attributes.position, a, b, c);
      if (tri.getArea() < 1e-9) continue;
      list[write++] = a;
      list[write++] = b;
      list[write++] = c;
    }
    list.length = write;
    return list;
  }
  geometry.setIndex(compact(indices));
  geometry.computeVertexNormals();
  const material = physicalBatch(T.DoubleSide);
  material.forceSinglePass = true;
  const far = new T.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes))
    far.setAttribute(name, attribute);
  far.setIndex(compact(distant));
  const coupe = Object.assign(new T.Mesh(geometry, material), { near: geometry, far });
  if (showroom) {
    const panes = new T.BufferGeometry();
    panes.setAttribute('position',geometry.attributes.position);
    panes.setIndex(compact(glazing));
    panes.computeVertexNormals();
    const tint = new T.MeshStandardMaterial({color:smoked,transparent:true,opacity:.49,roughness:.14,side:T.DoubleSide,depthWrite:false});
    tint.forceSinglePass=true;
    coupe.add(new T.Mesh(panes,tint));
  }
  return coupe;
}
