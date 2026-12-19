import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { colors } from "./game.ts";
export const block = new T.BoxGeometry();
// Bake the little painted parts into one draw call per driver.
export function bake(group: T.Group) {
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
export function box(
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
export function vehicle(i: number, tank: boolean) {
  const car = new T.Group(),
    paint = colors[i];
  if (tank) box(car, paint, 1.8, 0.55, 2.7, 0, 0.54, 0);
  else {
    const body = block.clone();
    const vertices = body.getAttribute("position");
    for (let i = 0; i < vertices.count; i++) {
      const front = vertices.getZ(i) > 0;
      vertices.setXYZ(
        i,
        vertices.getX(i) *
          (front ? 0.65 : 0.98) *
          (vertices.getY(i) > 0 ? 1.7 : 2),
        vertices.getY(i) * (front ? 0.35 : 0.58) - (front ? 0.09 : 0),
        vertices.getZ(i) * 2.95,
      );
    }
    body.computeVertexNormals();
    const chassis = new T.Mesh(
      body,
      new T.MeshLambertMaterial({ color: paint }),
    );
    chassis.position.y = 0.53;
    car.add(chassis);
    box(car, "#251d34", 1.58, 0.15, 2.7, 0, 0.28, 0);
    box(car, "#fff5c8", 0.23, 0.09, 1.1, 0, 0.72, 0.84).rotation.x = 0.16;
    for (const x of [-0.5, 0.5])
      box(car, "#fff3bb", 0.28, 0.11, 0.17, x, 0.5, 1.41);
  }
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
    box(car, "#231834", 1.9, 0.26, 0.27, 0, 0.3, -1.49);
    box(car, paint, 2.1, 0.15, 0.45, 0, 1.12, -1.2);
    for (const x of [-0.62, 0.62])
      box(car, "#ff755e", 0.42, 0.16, 0.1, x, 0.62, -1.5);
    box(car, "#8efaff", 0.94, 0.095, 0.15, 0, 0.39, 1.49);
  }
  bake(car);
  if (!tank) {
    const exhaust = box(car, "#ffbe31", 0.65, 0.21, 1.7, 0, 0.45, -2.14);
    exhaust.name = "jet";
    exhaust.visible = false;
    const light = box(car, "#ff3838", 1.64, 0.15, 0.09, 0, 0.61, -1.57);
    light.name = "brake";
    light.visible = false;
    const shield = new T.Mesh(
      new T.IcosahedronGeometry(1.95, 1),
      new T.MeshBasicMaterial({
        color: "#78eeff",
        wireframe: true,
        transparent: true,
        opacity: 0.54,
        depthWrite: false,
      }),
    );
    shield.position.y = 0.7;
    shield.scale.set(0.83, 0.73, 1.12);
    shield.visible = false;
    car.add(shield);
    // Three-star antenna. Bake both faces and the mast into one extra
    // draw only when the driver has earned it.
    const topper = new T.Group();
    box(topper, "#28213a", 0.045, 1.16, 0.045, 0, 0.58, 0);
    // Two shallow triangle fans keep the badge indexed like the mast.
    const star = new T.BufferGeometry();
    const points = [0, 0, 0.1, 0, 0, -0.1],
      faces: number[] = [];
    for (let n = 0; n < 10; n++) {
      const a = (n * Math.PI) / 5,
        r = n % 2 ? 0.16 : 0.34;
      points.push(r * Math.sin(a), r * Math.cos(a), 0);
      const next = 2 + ((n + 1) % 10);
      faces.push(0, next, n + 2, 1, n + 2, next);
    }
    star.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    star.setAttribute(
      "uv",
      new T.Float32BufferAttribute(new Float32Array(24), 2),
    );
    star.setIndex(faces);
    star.computeVertexNormals();
    const badge = new T.Mesh(
      star,
      new T.MeshLambertMaterial({ color: "#ffd346" }),
    );
    badge.position.y = 1.2;
    topper.add(badge);
    bake(topper);
    topper.name = "star";
    topper.position.set(0.82, 1.2, -1.2);
    topper.visible = false;
    car.add(topper);
  }
  return car;
}

export function trackFeature(kind: "portal" | "cannon" | "exit") {
  const prop = new T.Group();
  const portal = kind !== "cannon";
  const glow = portal ? "#80fff1" : "#ffd56d";
  const edge = portal ? "#207aaa" : "#d75c30";
  box(prop, "#211c3a", 4.65, 0.26, 6, 0, 0.08, 0);
  for (const x of [-2, 2]) {
    box(prop, edge, 0.42, 0.45, 5.6, x, 0.23, 0);
    box(prop, glow, 0.23, 0.13, 5.6, x, 0.51, 0);
  }
  if (kind !== "exit")
    for (const z of [-8, -5.8, -3.6])
      for (const side of [-1, 1])
        box(prop, glow, 1.48, 0.1, 0.27, side * 0.57, 0.08, z).rotation.y =
          side * 0.61;
  if (portal) {
    const radius = kind === "exit" ? 1.94 : 2.45;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const x = Math.sin(a) * radius,
        y = 2.38 + Math.cos(a) * radius;
      box(prop, "#243453", 1.4, 0.52, 0.72, x, y, 0).rotation.z = -a;
      box(
        prop,
        i % 3 === 0 ? "#fff5cf" : glow,
        1.04,
        0.16,
        0.77,
        x,
        y,
        0,
      ).rotation.z = -a;
    }
  } else {
    for (const x of [-1.95, 1.95]) {
      box(prop, "#5d3543", 0.61, 2.35, 3.1, x, 1.1, 0.25).rotation.x = -0.15;
      box(prop, glow, 0.43, 0.19, 3.4, x, 2.3, 0.4).rotation.x = -0.15;
    }
    for (const z of [-2, -0.65, 0.7, 2.05])
      for (const dir of [-1, 1])
        box(prop, glow, 1.35, 0.06, 0.25, dir * 0.52, 0.24, z).rotation.y =
          dir * 0.67;
  }
  bake(prop);
  return prop;
}

export function landmark(track: number) {
  const prop = new T.Group();
  if (track === 0) {
    // Breakwater lighthouse.
    box(prop, "#43324d", 14, 2, 14, 0, -0.7, 0);
    for (let i = 0; i < 7; i++)
      box(
        prop,
        i % 2 ? "#fd875f" : "#ffe7b0",
        5 - i * 0.34,
        3.35,
        5 - i * 0.34,
        0,
        1.62 + i * 3.3,
        0,
      );
    box(prop, "#4e354e", 4.6, 0.55, 4.6, 0, 23.2, 0);
    box(prop, "#fff798", 2.65, 2.5, 2.65, 0, 24.5, 0);
    box(prop, "#873855", 4.25, 0.55, 4.25, 0, 26, 0);
  } else if (track === 1) {
    // Dock cranes, cargo and warning lamps.
    box(prop, "#46324e", 24, 2, 15, 0, -0.7, 0);
    for (const x of [-6, 6]) {
      for (const z of [-4, 4]) box(prop, "#eb7552", 1, 15, 1, x, 7.5, z);
      box(prop, "#ffa857", 1.4, 1.5, 22, x, 15, 4);
      box(prop, "#342336", 0.2, 7, 0.2, x, 11.6, 13);
      box(prop, "#ffe393", 1.8, 0.55, 1.2, x, 8, 13);
    }
    for (let i = 0; i < 6; i++)
      box(
        prop,
        i % 2 ? "#d55c59" : "#5c8ca4",
        3.6,
        2.4,
        6,
        ((i % 3) - 1) * 4,
        1.2 + Math.floor(i / 3) * 2.4,
        0,
      );
  } else {
    // Six-cut glass spires, each modeled from a different tilt and scale.
    box(prop, "#352c60", 15, 2, 15, 0, -0.6, 0);
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4,
        h = i === 0 ? 20 : 6 + ((i * 3) % 12);
      const crystal = new T.Mesh(
        new T.CylinderGeometry(0.35, 2.6, h, 6),
        new T.MeshLambertMaterial({ color: i % 2 ? "#b58cff" : "#72e0df" }),
      );
      crystal.position.set(
        Math.sin(a) * i * 0.88,
        h * 0.45,
        Math.cos(a) * i * 0.88,
      );
      crystal.rotation.set(Math.sin(a) * 0.17, a, Math.cos(a) * 0.23);
      prop.add(crystal);
    }
  }
  bake(prop);
  return prop;
}
