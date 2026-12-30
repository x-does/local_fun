import * as T from "three";

// One circular buffer for the room. Each sample joins the previous pair of
// rear tyre contact patches, including on pitched bridge approaches.
export function skidMarks(scene: T.Scene) {
  const capacity = 4096,
    geometry = new T.BufferGeometry();
  const positions = new T.BufferAttribute(
    new Float32Array(capacity * 8 * 3),
    3,
  ).setUsage(T.DynamicDrawUsage);
  const times = new T.BufferAttribute(
    new Float32Array(capacity * 8),
    1,
  ).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("position", positions);
  geometry.setAttribute("born", times);
  const indices = [];
  for (let i = 0; i < capacity * 8; i += 4)
    indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  geometry.setIndex(indices);
  geometry.setDrawRange(0, 0);
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    uniforms: { now: { value: 0 } },
    vertexShader: `attribute float born;uniform float now;varying float strength;
 void main(){strength=1.-smoothstep(10.,18.,now-born);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying float strength;void main(){gl_FragColor=vec4(.055,.05,.045,.65*strength);}`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const previous = new Map<
    string,
    { x: number; z: number; y: number; a: number; time: number }
  >();
  let cursor = 0;
  return {
    end(id: string) {
      previous.delete(id);
    },
    sample(id: string, car: T.Mesh, active: boolean, now: number) {
      material.uniforms.now.value = now;
      if (!active) {
        previous.delete(id);
        return;
      }
      const a = car.rotation.y,
        s = Math.sin(a),
        c = Math.cos(a);
      const x = car.position.x - 1.27 * s,
        z = car.position.z - 1.27 * c,
        y = car.position.y + 0.02 + 1.27 * Math.sin(car.rotation.x);
      const last = previous.get(id);
      if (last && now - last.time < 0.25) {
        const distance = Math.hypot(x - last.x, z - last.z);
        if (distance < 0.27) return;
        if (distance < 3 && Math.abs(y - last.y) < 0.8) {
          const start = (cursor++ % capacity) * 8;
          for (let i = 0; i < 8; i++) {
            const p = i % 4 < 2 ? last : { x, y, z, a };
            const offset = (i < 4 ? -0.85 : 0.85) + (i % 2 ? 0.115 : -0.115);
            positions.setXYZ(
              start + i,
              p.x + offset * Math.cos(p.a),
              p.y,
              p.z - offset * Math.sin(p.a),
            );
            times.setX(start + i, now);
          }
          positions.addUpdateRange(start * 3, 24);
          times.addUpdateRange(start, 8);
          positions.needsUpdate = times.needsUpdate = true;
          geometry.setDrawRange(0, Math.min(cursor, capacity) * 12);
        }
      }
      previous.set(id, { x, y, z, a, time: now });
    },
  };
}
