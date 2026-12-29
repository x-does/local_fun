import * as T from "three";
import type { Car } from "./amsterdam-scene.ts";

// Keep tyres planted while the sprung body pitches, rolls and settles.
// Both LODs share a single vertex attribute and the same material.
export function motion(material: T.MeshStandardMaterial) {
  const wheels = new T.Vector2(),
    chassis = new T.Vector3();
  const finish = material.onBeforeCompile;
  material.onBeforeCompile = function (shader, renderer) {
    finish.call(this, shader, renderer);
    shader.uniforms.wheels = { value: wheels };
    shader.uniforms.chassis = { value: chassis };
    shader.vertexShader =
      `
      attribute float axle;
      uniform vec2 wheels;
      uniform vec3 chassis;
      mat2 rotatePair(float a) { return mat2(cos(a),sin(a),-sin(a),cos(a)); }
      vec3 articulate(vec3 p,float point) {
        if (axle != 0.0) {
          vec3 centre = point * vec3(sign(position.x)*0.90,0.37,sign(axle)*1.27);
          p-=centre;
          if (abs(axle)==1.0) p.yz=rotatePair(wheels.x)*p.yz;
          if (axle>0.0) p.zx=rotatePair(wheels.y)*p.zx;
          p+=centre;
        } else {
          // Limit the combined travel at the arches to the available gap.
          // A hard landing while cornering can otherwise pull the fender
          // through the tyre even though the wheel itself stays planted.
          float nearAxle=length(vec2(position.y-.37,abs(position.z)-1.27));
          float travel=mix(.25,1.,smoothstep(.48,.86,nearAxle));
          p.y-=point*0.5;
          p.xy=rotatePair(chassis.x*travel)*p.xy;
          p.zy=rotatePair(chassis.y*travel)*p.zy;
          p.y+=point*(0.5+chassis.z*travel);
        }
        return p;
      }
    ` +
      shader.vertexShader
        .replace(
          "#include <beginnormal_vertex>",
          "#include <beginnormal_vertex>\nobjectNormal=articulate(objectNormal,0.0);",
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\ntransformed=articulate(transformed,1.0);",
        );
  };
  material.customProgramCacheKey = () => "city-motion-v3";
  let speed = 0,
    vertical = 0,
    heave = 0;
  return (car: Car, dt: number, reset: boolean) => {
    dt = Math.min(0.06, Math.max(0, dt));
    if (reset || car.wreck) {
      chassis.set(0, 0, 0);
      heave = vertical = 0;
      speed = car.v;
    }
    const blend = 1 - Math.exp(-dt * 9);
    wheels.x = (wheels.x + (car.v * dt) / 0.37) % (2 * Math.PI);
    wheels.y += (car.wheel * 0.75 - wheels.y) * blend;
    const corner = car.lift
      ? 0
      : T.MathUtils.clamp((car.wheel * car.v * car.v) / 60, -1, 1);
    chassis.x += (corner * 0.044 - chassis.x) * blend;
    chassis.y +=
      (T.MathUtils.clamp((car.v - speed) * 0.017, -0.047, 0.035) - chassis.y) *
      blend;
    speed += (car.v - speed) * blend;
    if (vertical < -2 && !car.lift) heave = Math.max(-1.6, vertical * 0.19);
    vertical = car.vertical;
    const steps = Math.max(1, Math.ceil(dt * 120));
    for (let i = 0; i < steps; i++) {
      heave -= ((260 * chassis.z + 18 * heave) * dt) / steps;
      chassis.z += (heave * dt) / steps;
    }
  };
}
