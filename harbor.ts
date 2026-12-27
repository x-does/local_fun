import * as T from "three";
import { besideBore, coasts } from "./coast.ts";
import { length, point, pose } from "./game.ts";
import { bake, box } from "./models.ts";
import { bays, inBay, piers } from "./waterfront.ts";
import { granite, faces } from "./assets/shore.ts";
import { mount } from './finishes.ts';

const waterline = -1.05;

// A tiled field of small waves, filtered by distance. The reflected sky and
// sun depend on the eye position, so both split-screen views get their own
// reflection without rendering the scene into a second framebuffer.
export function water(track: number, random: () => number) {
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
      mirror: { value: null },
      reflected: { value: false },
      deep: { value: new T.Color(["#426578", "#695858", "#32647b", "#534d68", "#205569", "#374663"][track]) },
      haze: { value: new T.Color(coasts[track].haze) },
    },
    vertexShader: `
      varying vec3 world;
      varying vec4 clip;
      void main() {
        world = (modelMatrix * vec4(position,1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
        clip = gl_Position;
      }
    `,
    fragmentShader: `
      varying vec3 world;
      uniform sampler2D waves;
      varying vec4 clip;
      uniform sampler2D mirror;
      uniform bool reflected;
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
        if(reflected){
          vec2 uv=.5+.5*clip.xy/clip.w*vec2(1.,-1.);
          vec4 sampleColor=texture2D(mirror,uv+vec2(chop*.009,slope*.12));
          sea=mix(sea,sampleColor.rgb,.64*sampleColor.a);
        }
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

function sailboat(cutter:boolean) {
  const boat = new T.Group();
  mount(boat,cutter?'cutter':'sloop',cutter?'#d1d6ce':'#f1e4ce',0,0,0);
  mount(boat,'deckhouse','#344850',0,0,0);
  mount(boat,'coachRoof','#fbf2df',0,0,0);
  for(const s of [-1,1]) {
    mount(boat,'fender',cutter?'#cb6139':'#284662',s*1.65,.57,-.56);
    mount(boat,'cleat','#87939c',s*.69,1.04,-4.04);
    box(boat,'#938c7b',.048,5.58,.048,s*.79,3.54,.45).rotation.z=s*.295;
  }
  if(cutter) box(boat,'#c79d63',.14,.17,2,0,1.09,4.35);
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
  mount(group,'housing',steel,-2.16,7.15,0);
  mount(group,'clamp','#363f45',0,.23,0).scale.z=.54;
  box(group, "#ffe4b2", 0.85, 0.06, 0.31, -2.16, 7.04, 0);
  bake(group);
  return group.children[0] as T.Mesh;
}

export function harbor(track: number) {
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
      [edge, -0.08, edge + 1.63, -.8, "#867d70"],
      [edge + 1.63, -.8, edge + 2.35, -1.12, "#514e42"],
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
        if (x0>=edge && x1<edge+3)
          tint.set(color).multiplyScalar(.96+.047*Math.sin(s*.38)+.042*Math.sin(s*3.1));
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
  const clear = (x: number, z: number, r: number) =>
    !path.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < r * r);
  const transform = new T.Object3D();
  const rock = new T.BufferGeometry();
  rock.setAttribute('position', new T.Float32BufferAttribute(faces.flatMap(i => granite[i]), 3));
  rock.computeVertexNormals();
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
    const grain = Math.sin(points.getX(i)*27+points.getZ(i)*13+points.getY(i)*7);
    const v = 0.62 + 0.36 * points.getY(i)+.11*grain;
    tint.push(v, v, v);
  }
  rock.setAttribute("color", new T.Float32BufferAttribute(tint, 3));
  const stones = instances(
    new T.Mesh(rock, new T.MeshLambertMaterial({ vertexColors: true })),
    2 * length,
  );
  const tones = ["#817669", "#b0a393", "#998675", "#736c64", "#c2b9a2"];
  const banks:number[][]=[[],[]];
  for (let s = 0; s < length; s += 1.25 + 0.86 * random())
    for (const side of [-1, 1]) {
      if (besideBore(s, side, track)) continue;
      const distance = (side === 1 ? 15 : 23) + random() * 0.95 + 0.45;
      const p = pose(s, side * distance, track);
      transform.position.set(p.x, -0.12 - random() * 0.42, p.z);
      transform.rotation.set(random() * .8 - .4, p.a + random() * Math.PI, random() * .72 - .36);
      transform.scale.set(
        0.55 + random() * 0.42,
        0.4 + random() * 0.62 + .18 * Math.sin(s * .53),
        0.73 + random() * 0.86,
      );
      transform.updateMatrix();
      stones.setColorAt(
        stones.count,
        new T.Color(tones[Math.floor(random() * tones.length)]),
      );
      banks[side>0?1:0].push(stones.count);
      stones.setMatrixAt(stones.count++, transform.matrix);
    }
  // Consecutive pairs alternate banks. Bound each bank separately so the
  // empty width of the road doesn't keep both sides in view. Keep one draw.
  const matrices=new Float32Array(stones.count*16);
  const rgb=new Float32Array(stones.count*3);
  const clusters=[] as {bounds:T.Sphere; first:number; end:number}[];
  rock.computeBoundingSphere();
  const matrix=new T.Matrix4();
  let cursor=0;
  const color=new T.Color();
  for(const bank of banks) for(let start=0;start<bank.length;start+=16) {
    const first=cursor;
    const bounds=new T.Sphere();
    for(const i of bank.slice(start,start+16)) {
      stones.getMatrixAt(i,matrix);
      stones.getColorAt(i,color);
      matrix.toArray(matrices,cursor*16);
      color.toArray(rgb,cursor*3);
      cursor++;
      bounds.union(rock.boundingSphere!.clone().applyMatrix4(matrix));
    }
    clusters.push({bounds,first,end:cursor});
  }
  stones.frustumCulled=false;
  stones.instanceMatrix.setUsage(T.DynamicDrawUsage);
  stones.instanceColor!.setUsage(T.DynamicDrawUsage);
  const frustum=new T.Frustum();
  function prepareShore(camera:T.Camera,bake:boolean) {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    stones.count=0;
    for(const {bounds,first,end} of clusters) {
      if(!bake && !frustum.intersectsSphere(bounds)) continue;
      stones.instanceMatrix.array.set(matrices.subarray(first*16,end*16),stones.count*16);
      stones.instanceColor!.array.set(rgb.subarray(first*3,end*3),stones.count*3);
      stones.count+=end-first;
    }
    if(!stones.count) return;
    for(const attr of [stones.instanceMatrix,stones.instanceColor!]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,stones.count*attr.itemSize);
      attr.needsUpdate=true;
    }
  }
  group.add(stones);

  const lights = instances(lamp(), 40);
  for (let at = 6; at < length; at += 24) {
    if (inBay(at, track)) continue;
    const p = pose(at, -16, track);
    if (besideBore(at, -1, track) || !clear(p.x, p.z, 15.8)) continue;
    transform.position.set(p.x, 0.08, p.z);
    transform.rotation.set(0, p.a, 0);
    transform.scale.setScalar(1);
    transform.updateMatrix();
    lights.setMatrixAt(lights.count++, transform.matrix);
    shadow(p.x - 0.5, 0.1, p.z - 0.34, 0.48, 1.55, 0.98, 0.46);
  }
  group.add(lights);
  if (track < 3)
    for (let i = 0; i < 68; i++) {
      const s = i * 13.2 + 4 + 3 * Math.sin(i * 17),
        p = pose(s, -20.3 + Math.sin(i * 11), track);
      if (
        !inBay(s, track) &&
        !besideBore(s, -1, track) &&
        clear(p.x, p.z, 18.5)
      )
        shadow(p.x - 1, 0.105, p.z - 0.6, 3.8, 1.9, -0.55, 0.65);
    }
  // Parking bays along the inner quay. Keep the outside open to the water.
  if (track === 0) {
    for (const s of piers) {
      const p = pose(s, -39, track);
      shadow(p.x, waterline + 0.04, p.z, 15, 26, p.a, 0.89);
    }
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
        shadow(p.x - 0.4, 0.14, p.z - 0.3, 3.8, 1.8, p.a, 0.95);
      }
    }
  }
  const furniture = new T.Group();
  for(let s=6;s<length;s+=36) {
    if(besideBore(s,-1,track) || inBay(s,track)) continue;
    const p=pose(s,-15.27,track);
    mount(furniture,'kerb','#bcb7a9',p.x,.013,p.z).rotation.y=p.a;
    const drain=pose(s,-15.59,track);
    box(furniture,'#373937',.32,.014,.85,drain.x,.083,drain.z,'steel').rotation.y=p.a;
    for(let i=-2;i<=2;i++) box(furniture,'#83817b',.32,.016,.047,
      drain.x+.15*i*Math.sin(p.a),.096,drain.z+.15*i*Math.cos(p.a),'steel').rotation.y=p.a;
  }
  for(const start of track===0 ? bays : []) {
    for(let i=0;i<8;i++) {
      const s=start+i*3.6+1.8, p=pose(s,-20.71,track);
      if(!clear(p.x,p.z,19.5) || besideBore(s,-1,track)) continue;
      if(i!==2 && i!==5) {
        mount(furniture,'stop','#b3ac9d',p.x,.185,p.z).rotation.y=p.a;
      } else {
        mount(furniture,'bollard','#414949',p.x,.105,p.z).rotation.y=p.a;
        mount(furniture,'lantern','#efab51',p.x,1.04,p.z).scale.setScalar(.54);
      }
    }
  }
  for(let s=13;s<length;s+=47) {
    const p=pose(s,-17.4,track);
    if(inBay(s,track)||besideBore(s,-1,track)||!clear(p.x,p.z,17)) continue;
    const seat = new T.Group();
    mount(seat,'bench','#91603d',0,.48,0);
    mount(seat,'bench','#b1774b',-.22,.76,0).rotation.z=1.38;
    for(const z of [-.68,.68]) {
      box(seat,'#364345',.12,.47,.093,0,.235,z,'steel');
      box(seat,'#364345',.075,.52,.085,-.2,.6,z,'steel');
    }
    seat.rotation.y=p.a;
    seat.position.set(p.x,.08,p.z);
    seat.updateMatrix();
    for(const part of [...seat.children]) {
      part.applyMatrix4(seat.matrix);
      furniture.add(part);
    }
  }
  if(furniture.children.length) {
    bake(furniture);
    furniture.children[0].castShadow=true;
    group.add(furniture);
  }
  const fleet = [instances(sailboat(false), 30), instances(sailboat(true),30)];
  for (let i = 0; i < 30; i++) {
    const boats = fleet[i%2];
    const s = i * 30 + 26,
      offset = (i % 4 === 3 ? -1 : 1) * (33 + random() * 48);
    const p = pose(s, offset, track);
    if (
      track === 0 &&
      piers.some((at) => {
        const q = pose(at, -39, track);
        return Math.hypot(p.x - q.x, p.z - q.z) < 30;
      })
    )
      continue;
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
  for (const boats of fleet) {
  group.add(boats);
  boats.layers.enable(1);
  // Project mirrored hulls and masts onto the water from each camera. This
  // keeps reflections clipped by the shore without a second scene render.
  const reflection = new T.InstancedMesh(boats.geometry,new T.ShaderMaterial({
    vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide,
    forceSinglePass:true,
    uniforms:{level:{value:waterline+.012}},
    vertexShader:`
      uniform float level;
      varying vec3 tint;
      varying float height;
      void main(){
        vec3 p=(instanceMatrix*vec4(position,1.)).xyz;
        height=max(0.,p.y-level);
        float eye=max(.01,cameraPosition.y-level);
        vec2 surface=mix(cameraPosition.xz,p.xz,eye/(eye+height));
        gl_Position=projectionMatrix*viewMatrix*vec4(surface.x,level,surface.y,1.);
        tint=color;
      }`,
    fragmentShader:`
      varying vec3 tint;
      varying float height;
      void main(){
        float ripple=.55+.35*sin(floor(gl_FragCoord.y)*11.3+gl_FragCoord.x*.07);
        gl_FragColor=vec4(tint*.55,.36*ripple/(1.+height*.35));
        #include <colorspace_fragment>
      }`,
  }),boats.count);
  reflection.instanceMatrix.array.set(boats.instanceMatrix.array.subarray(0,boats.count*16));
  reflection.frustumCulled=false;
  group.add(reflection);
  }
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
  return Object.assign(group,{prepareShore});
}
