import test from "node:test";
import assert from "node:assert/strict";
import { CityRoom, Driver, routes, citySocket } from "../amsterdam-server.ts";
import { WebSocket, WebSocketServer } from "ws";
import { once } from "node:events";
import { ahead, ownsStreet } from "../amsterdam-scene.ts";
import { bendJoins, streetFinish } from "../amsterdam-pavement.ts";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import type { Tile } from "../amsterdam-scene.ts";
import { nearby, surface } from "../amsterdam-physics.ts";
import { walls } from "../amsterdam-walls.ts";
import {
  clearance,
  collectWalls,
  panelFlex,
  type Wall,
} from "../amsterdam-effects.ts";
import { sportsCar } from "../sports-car.ts";
import { street, pose } from "../amsterdam-street.ts";
import { skidMarks } from "../amsterdam-tracks.ts";
import * as T from "three";
import {
  body,
  contact,
  streetBody,
  safeLead,
  trunk,
  wallContact,
} from "../amsterdam-contact.ts";
import { Motorist } from "../amsterdam-motorists.ts";
import {
  facadePlan,
  buildingFinish,
  photoFront,
  shopWall,
  wallStyle,
  partyWalls,
  pitchedRoof,
} from "../amsterdam-architecture.ts";

test("nearby drivers predict only up to bumper or corner contact, including reverse", () => {
  const car = body(0, 0, 0),
    bay = streetBody(1.9, 5, 0);
  assert.ok(
    Math.abs(safeLead(car, 0, 30, 0.07, [bay]) - (5 - 2.1 - 1.932) / 30) < 1e-8,
  );
  assert.equal(safeLead(car, 0, 30, 0.07, [streetBody(2.1, 5, 0)]), 0.07);
  const rail = body(0, -3, Math.PI / 2, 0, 5);
  assert.ok(Math.abs(safeLead(car, 0, -20, 0.07, [rail]) - 0.045) < 1e-8);
  assert.equal(safeLead(body(0, -1, 0), 0, 20, 0.07, [rail]), 0.07);
  assert.equal(safeLead(body(0, -1, 0), 0, -20, 0.07, [rail]), 0);
});

test("mapped floors, photos and street-facing shops respect building boundaries", () => {
  const finish = buildingFinish("AAjm", 1);
  assert.deepEqual(finish, { use: "shop", levels: 4, roof: 3, era: 2 });
  assert.equal(wallStyle(finish, 13, 1), 1);
  assert.equal(facadePlan(6, 14, 0, 1, 4).floors, 4);
  assert.equal(photoFront(3, 3, 6, 0), 8);
  assert.equal(photoFront(3, 6, 6, 0), undefined);
  const ring: Tile["b"][number][1] = [
    [0, 0],
    [0, 6],
    [8, 6],
    [8, 0],
  ];
  const road = [-2, -4, 10, -4, 6, 0, 0, 0, 0, 0];
  assert.equal(shopWall(ring, [road], new Map()), 3);
  assert.equal(shopWall(ring, [road], new Map([["0,0,8,0", 5]])), -1);
  road[6] = 1;
  assert.equal(shopWall(ring, [road], new Map()), -1);
});

test("shared walls keep only the masonry above the adjacent building", () => {
  const pair: Tile["b"] = [
    [
      6,
      [
        [0, 0],
        [0, 5],
        [4, 5],
        [4, 0],
      ],
    ],
    [
      9,
      [
        [4, 0],
        [4, 5],
        [9, 5],
        [9, 0],
      ],
    ],
  ];
  const walls = partyWalls(pair, [6, 9]);
  assert.equal(walls.get("4,5,4,0"), 6);
  assert.equal(walls.get("4,0,4,5"), 9);
  assert.equal(walls.get("4,5,0,5"), undefined);
  assert.equal(partyWalls(pair.slice(0, 1), [6]).get("4,0,4,5"), undefined);
});

test("entrances replace whole ground-floor bays and leave corner clearance", () => {
  for (const style of [0, 1, 2])
    for (const span of [1.5, 4, 4.2, 6.8, 14, 31, 86])
      for (const seed of [0, 1]) {
        const { bays, width, floors, doors, sections } = facadePlan(
          span,
          12,
          style,
          seed,
        );
        assert.ok(Number.isInteger(bays) && Number.isInteger(floors));
        assert.ok(Math.abs(width * bays - span) < 1e-8);
        assert.equal(doors.length > 0, span >= 4.2);
        assert.equal(sections > 1, span >= 26);
        assert.ok(sections <= bays);
        for (const s of doors) {
          assert.ok(Math.min(s, span - s) >= width * 0.5 - 1e-8);
          assert.ok(Math.abs(s / width - Math.floor(s / width) - 0.5) < 1e-8);
        }
      }
  assert.deepEqual(facadePlan(8, 3, 1, 0).doors, []);
});

function checkRoof(
  ring: Tile["b"][number][1],
  h: number,
  roof: NonNullable<Tile["roofs"]>[number],
  shape = 0,
) {
  let area = 0,
    peak = h;
  pitchedRoof(
    ring,
    h,
    roof,
    (points, gable) => {
      const a = points[0];
      for (const [, y] of points) peak = Math.max(peak, y);
      for (let i = 2; i < points.length; i++) {
        const b = points[i - 1],
          c = points[i];
        const [x, y, z] = b.map((v, k) => Math.fround(v) - Math.fround(a[k]));
        const [u, v, w] = c.map((v, k) => Math.fround(v) - Math.fround(a[k]));
        assert.ok(Math.hypot(x * v - y * u, x * w - z * u, y * w - z * v) > 0);
        if (!gable)
          area += Math.abs(
            (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]),
          );
      }
    },
    shape,
  );
  const expected = ring.reduce((sum, [x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length];
    return sum + x * v - z * u;
  }, 0);
  assert.ok(Math.abs(area - Math.abs(expected)) < 1e-5);
  assert.equal(peak, h + roof[0]);
}

test("tapered plots and a courtyard cutting across the ridge retain their outline", () => {
  const roof: NonNullable<Tile["roofs"]>[number] = [
    2,
    [0, 0],
    [0, 6],
    [12, 6],
    [12, 0],
  ];
  checkRoof(
    [
      [0, 1],
      [0, 6],
      [12, 5],
      [12, 0],
    ],
    7,
    roof,
  );
  checkRoof(
    [
      [0, 0],
      [0, 6],
      [4, 6],
      [4, 2],
      [8, 2],
      [8, 6],
      [12, 6],
      [12, 0],
    ],
    7,
    roof,
  );
});

test("ambient drivers use the parked car clearance when passing a player", () => {
  const car = new Motorist(
    1,
    { x: 0, z: 0, u: 0, v: 100, length: 100, s: 0, c: 1, offset: 0 },
    0,
  );
  const player = new Driver();
  assert.deepEqual(car.footprint(0, 0, 0.7), streetBody(0, 0, 0.7));
  assert.deepEqual(player.footprint(0, 0, 0.7), body(0, 0, 0.7));
  const side = player.footprint(0, 0, 0);
  assert.equal(contact(side, car.footprint(2.03, 0, 0)), undefined);
  assert.ok(contact(side, car.footprint(2.02, 0, 0)));
  const room = new CityRoom();
  player.angle = 0;
  player.speed = 16;
  car.position = [player.position[0], player.position[1] + 4.04];
  room.resolveCars(player, car);
  assert.equal(player.speed, 16);
  car.position[1] -= 0.02;
  room.resolveCars(player, car);
  assert.ok(player.speed < 16 && car.speed > 7);
});

test("oriented bumpers, mirrors, wall edges and trunks follow the body", () => {
  const a = body(0, 0, 0);
  assert.ok(contact(a, body(0, 4.19, 0)));
  assert.equal(contact(a, body(0, 4.21, 0)), undefined);
  assert.ok(contact(a, body(3.19, 0, Math.PI / 2)));
  assert.equal(contact(a, body(3.21, 0, Math.PI / 2)), undefined);
  assert.ok(trunk(a, [1.25, 1], 0.21));
  assert.equal(trunk(a, [1.35, 1], 0.21), undefined);
  assert.equal(
    wallContact(a, [
      [
        [-5, 2],
        [5, 2],
        [5, 6],
        [-5, 6],
      ],
    ])?.nz,
    -1,
  );
});

test("body damage preserves both moving axles and the edges of the wheel arches", () => {
  const { geometry } = sportsCar("#ad2020", undefined, false, true);
  const flex = panelFlex(geometry);
  const { position: p, axle } = geometry.attributes;
  const wheels = new Set<number>();
  let arches = 0,
    bumpers = 0;
  for (let i = 0; i < p.count; i++) {
    if (axle.getX(i)) {
      wheels.add(axle.getX(i));
      assert.equal(flex[i], 0);
    } else if (
      Math.abs(p.getX(i)) > 0.8 &&
      Math.hypot(p.getY(i) - 0.37, Math.abs(p.getZ(i)) - 1.27) < 0.47
    ) {
      arches++;
      assert.equal(flex[i], 0);
    } else if (Math.abs(p.getZ(i)) > 1.95 && Math.abs(p.getX(i)) < 0.4) {
      bumpers++;
      assert.equal(flex[i], 1);
    }
  }
  assert.ok(wheels.has(-1) && wheels.has(1) && arches > 0 && bumpers > 0);
});

test("scrapes retain tangential momentum, direct impacts bounce and dent the front", () => {
  const d = new Driver();
  d.angle = 0;
  d.speed = 18;
  d.lateral = -2;
  d.rebound({ nx: 1, nz: 0, depth: 0.02 }, 0);
  assert.ok(d.speed > 16);
  assert.equal(d.damage, 0);
  d.rebound({ nx: 0, nz: -1, depth: 0.02 }, 0);
  assert.ok(d.speed < 0);
  assert.ok(d.dents[0] > 0);
  assert.equal(d.dents[1], 0);
});

test("eight free-roam arrivals fit on dry pavement at every race gate", () => {
  for (const [i, route] of routes.entries()) {
    const room = new CityRoom();
    for (let n = 0; n < 8; n++) {
      const d = new Driver();
      room.action(d, "travel", i, 0);
      const g = surface(...d.position, d.height, d.angle);
      assert.ok(g?.paved && !g.water);
      if (n < 2) {
        for (let step = 1; step <= 9; step++) {
          const x = d.position[0] + step * Math.sin(d.angle),
            z = d.position[1] + step * Math.cos(d.angle);
          const ahead = surface(x, z, d.height, d.angle);
          assert.ok(
            ahead?.paved && !ahead.water,
            `${route.name} driver ${n}: blocked after ${step} m`,
          );
          for (const other of room.drivers.values())
            assert.ok(
              !contact(
                body(x, z, d.angle),
                body(...other.position, other.angle),
              ),
            );
        }
      }
      assert.ok(
        Math.hypot(
          d.position[0] - route.path[0][0],
          d.position[1] - route.path[0][1],
        ) < 45,
      );
      for (const other of room.drivers.values())
        assert.ok(
          !contact(
            body(...d.position, d.angle),
            body(...other.position, other.angle),
          ),
          `${route.name} ${n}`,
        );
      room.drivers.set(d.id, d);
    }
  }
});

test("shared starts separate safely, then a rear impact transfers momentum and damages opposite panels", () => {
  const room = new CityRoom(),
    a = new Driver(),
    b = new Driver();
  a.speed = 15;
  room.resolveCars(a, b);
  assert.equal(b.speed, 0);
  const place = (gap: number) => {
    b.position = [
      a.position[0] + Math.sin(a.angle) * gap,
      a.position[1] + Math.cos(a.angle) * gap,
    ];
  };
  place(6);
  room.resolveCars(a, b);
  place(4.1);
  b.height = 5;
  room.resolveCars(a, b);
  assert.equal(b.speed, 0);
  b.height = 0;
  room.resolveCars(a, b);
  assert.ok(b.speed > 7);
  assert.ok(Math.abs(a.speed + b.speed - 15) < 0.001);
  assert.ok(a.dents[0] > 0 && b.dents[1] > 0);
  assert.equal(
    contact(body(...a.position, a.angle), body(...b.position, b.angle)),
    undefined,
  );
});

test("grass builds drag and reduces acceleration progressively", () => {
  assert.equal(surface(...at(0, 1, 10), 0, 0.184063)?.grass, 0.5);
  const a = new Driver(),
    b = new Driver();
  b.position = [2525.6, -40];
  b.angle = 0;
  a.power = b.power = 1;
  b.advance(0.08);
  a.advance(0.08);
  assert.ok(b.grass > 0 && b.grass < 1);
  a.advance(1);
  b.advance(1);
  assert.equal(b.grass, 1);
  assert.ok(b.speed < a.speed * 0.75);
});

test("drift builds lateral slip only at speed, then restores grip on release", () => {
  const driver = new Driver();
  driver.place(2);
  driver.handbrake = true;
  driver.power = 1;
  driver.advance(1.7);
  assert.equal(driver.drifting, false);
  driver.steer = -1;
  driver.advance(0.55);
  assert.equal(driver.drifting, true);
  assert.ok(driver.lateral > 3);
  driver.handbrake = false;
  driver.steer = 0;
  driver.advance(0.6);
  assert.equal(driver.drifting, false);
  assert.ok(Math.abs(driver.lateral) < 0.6);
  driver.handbrake = true;
  driver.recover();
  assert.equal(driver.handbrake, false);
  assert.equal(driver.lateral, 0);
});

test("rear tyre strips stay separate and never connect jumps or interrupted slides", () => {
  const scene = new T.Scene(),
    tracks = skidMarks(scene),
    car = new T.Mesh();
  const geo = (scene.children[0] as T.Mesh).geometry;
  tracks.sample("a", car, true, 1);
  car.position.z = 1;
  tracks.sample("a", car, true, 1.05);
  assert.equal(geo.drawRange.count, 12);
  assert.ok(
    geo.attributes.position.getX(0) < 0 && geo.attributes.position.getX(4) > 0,
  );
  car.position.z = 100;
  tracks.sample("a", car, true, 1.1);
  tracks.sample("a", car, false, 1.15);
  car.position.z++;
  tracks.sample("a", car, true, 1.2);
  tracks.sample("b", car, true, 1.25);
  assert.equal(geo.drawRange.count, 12);
});

test("street objects are shared, scored once in free roam and restored after 18 seconds", () => {
  const room = new CityRoom(),
    a = new Driver(),
    b = new Driver();
  room.drivers.set(a.id, a);
  room.drivers.set(b.id, b);
  for (let i = 0; i < 110; i++) {
    a.input = b.input = i * 33;
    a.power = b.power = 1;
    room.tick(i * 33, 0.033);
  }
  assert.equal(a.score + b.score, 110);
  assert.equal(room.hits.size, 2);
  assert.ok([...room.hits.keys()].some((id) => id.endsWith("rider")));
  a.recover();
  b.recover();
  room.tick(23000, 0.033);
  assert.equal(room.hits.size, 0);
  a.progress = 0;
  for (let i = 0; i < 110; i++) {
    a.input = 24000 + i * 33;
    a.power = 1;
    room.tick(a.input, 0.033);
  }
  assert.equal(room.hits.size, 0);
  assert.equal(a.score + b.score, 110);
});

test("riders move deterministically along level streets and skip bridges", () => {
  const road = [0, 0, 0, 40, 5, 0, 0, 0, 0, 0];
  const r = street(road)[0];
  assert.equal(r.kind, "rider");
  assert.notEqual(pose(r, 1).z, pose(r, 2).z);
  assert.deepEqual(pose(r, 5), pose(street([...road])[0], 5));
  assert.deepEqual(street([...road.slice(0, 6), 1, 0, 0, 0]), []);
});

test("crossing streets have one local deck and one collision entry, preserving long spans", () => {
  const roads = nearby(183.85, 11.6)!.roads.filter(
    ([x, z, u, v]) => x === 170.1 && z === -5.2 && u === 197.6 && v === 28.4,
  );
  assert.equal(roads.length, 1);
  assert.ok(ownsStreet("0_0", 170.1, -5.2, 197.6, 28.4, 0));
  assert.ok(!ownsStreet("0_-1", 170.1, -5.2, 197.6, 28.4, 0));
  assert.ok(ownsStreet("0_-1", 170.1, -5.2, 197.6, 28.4, 1));
  assert.ok(ownsStreet("0_-1", 170.1, -5.2, 197.6, 850, 0));
});

test("pavement edges meet at a bend in either stored direction without folding at short junctions", () => {
  const first = [0, 0, 0, 20, 1];
  for (const reverse of [false, true]) {
    const [a, b] = bendJoins([
      first,
      reverse ? [20, 20, 0, 20, 1] : [0, 20, 20, 20, 1],
    ]);
    for (const side of [-1, 1]) {
      const w = side * 1.42;
      assert.equal(20 + a[1]! * w, 20 - w);
      assert.equal(b[reverse ? 1 : 0]! * w, w);
    }
  }
  assert.equal(bendJoins([first, [0, 20, 1, 20, 1]])[0][1], undefined);
  assert.equal(
    bendJoins([first, [0, 20, 20, 20, 1], [0, 20, -20, 20, 1]])[0][1],
    undefined,
  );
  assert.equal(bendJoins([first, [0, 20, 20, 20, 0]])[0][1], undefined);
  assert.equal(
    bendJoins([first, [0, 20, 20, 20, 1]], (i) => i === 0)[0][1],
    undefined,
  );
});

test("Sloterplas widens on the broad side and Amstel shoulders stop at the junction", () => {
  const transitions: unknown[][] = [],
    corners: number[][] = [];
  bendJoins(
    [
      [-6074.1, 2142.2, -6450.7, 2266.2, 3.2, 1, 0, 0, 0, 0, 1],
      [-6450.7, 2266.2, -6501.8, 2282.6, 6.4, 1, 0, 0, 0, 0, 1],
      [343.9, 1560.4, 346, 1564.7, 6.4, 1, 0, 0, 2.13, 2.02, 1],
      [346, 1564.7, 349, 1570.1, 6.4, 1, 0, 0, 2.02, 1.28, 1],
      [346, 1564.7, 352.2, 1558.7, 3.2, 1, 0, 0, 2.02, 3.06, 1],
    ],
    undefined,
    (...args) => transitions.push(args),
    (...args) => corners.push(args),
  );
  assert.deepEqual(transitions, [[1, 0, 0, false]]);
  assert.deepEqual(corners, [
    [2, 1, 3.6],
    [3, 0, 3.6],
    [4, 0, 3.6],
  ]);
});

test("street finishes and blocked rider and prop slots agree across tile seams", () => {
  const road = [0, 0, 0, 96, 6, 0, 0, 0, 0, 0, 0];
  const all = street(road);
  assert.equal(all.length, 4);
  assert.deepEqual(street([...road, 0, 3]), [all[1], all[2]]);
  const { tiles } = JSON.parse(
    readFileSync("public/amsterdam/city.json", "utf8"),
  );
  const seen = new Map<string, string>();
  const owners = new Set<string>();
  const finishes = new Map<string, string>();
  let lanes = 0,
    walks = 0,
    cuts = 0;
  let blocked = 0,
    seams = 0;
  for (const key of Object.keys(tiles)) {
    const tile: Tile = JSON.parse(
      gunzipSync(readFileSync(`public/amsterdam/${key}.gz`)).toString(),
    );
    assert.equal(tile.styles?.length, tile.r.length);
    walks += tile.walks?.length ?? 0;
    for (const [id, pieces] of Object.entries(tile.pathCuts ?? {})) {
      assert.ok(Number(id) < tile.paths!.length + (tile.walks?.length ?? 0));
      for (const rings of pieces)
        assert.ok(rings.length && rings.every((r) => r.length >= 3));
      cuts++;
    }
    for (const [index, r] of tile.r.entries()) {
      const base = r.slice(0, 11),
        id = base.join(","),
        slots = r.slice(11).join(",");
      if (ownsStreet(key, r[0], r[1], r[2], r[3], r[6])) owners.add(id);
      const style: string = tile.styles![index],
        finish = streetFinish(style);
      if (finish.motorway) assert.ok(!finish.leftWalk && !finish.rightWalk);
      if (finish.leftLane || finish.rightLane) {
        assert.ok(r[4] >= 4.5);
        lanes++;
      }
      if (finishes.has(id)) assert.equal(finishes.get(id), style);
      finishes.set(id, style);
      if (seen.has(id)) {
        assert.equal(slots, seen.get(id));
        if (slots) seams++;
        continue;
      }
      seen.set(id, slots);
      if (!slots) continue;
      const removed = street(base).length - street(r).length;
      assert.equal(removed, r.length - 11, id);
      blocked += removed;
    }
  }
  assert.equal(owners.size, seen.size);
  assert.ok(lanes > 1500 && walks > 5000 && cuts > 2000);
  assert.ok(blocked > 2500 && seams > 0);
});

test("camera retracts before a wall without slicing it or reacting to walls ahead", () => {
  const walls: Wall[] = [];
  collectWalls(
    [
      [
        [-3, -4],
        [3, -4],
        [3, -6],
        [-3, -6],
      ],
    ],
    10,
    0,
    0,
    walls,
  );
  assert.equal(clearance(walls, 0, 0, 2, 0, 9), 3.4);
  assert.equal(clearance(walls, 0, 0, 2, Math.PI, 9), 9);
  assert.equal(clearance(walls, 0, 0, 12, 0, 9), 9);
});

test("parking knocks and glancing scrapes do not repeatedly damage the car", () => {
  const d = new Driver();
  d.power = 1;
  d.advance(6);
  const first = d.damage;
  assert.ok(first > 0 && first <= 10);
  d.advance(2);
  assert.equal(d.damage, first);
  for (let i = 0; i < 8; i++) {
    d.power = -1;
    d.advance(1.7);
    d.power = 1;
    d.advance(3);
    assert.equal(d.damage, first);
  }
  d.angle = 0;
  d.speed = 32;
  d.lateral = -5;
  d.rebound({ nx: 1, nz: 0, depth: 0.01 }, 0);
  assert.equal(d.damage, first);
  assert.ok(d.speed > 29);
});

test("distinct severe impacts accumulate damage, explode once and restore the car", () => {
  const d = new Driver();
  for (let i = 1; i <= 4; i++) {
    d.speed = 36;
    const hit = { nx: -Math.sin(d.angle), nz: -Math.cos(d.angle), depth: 0.01 };
    d.rebound(hit, 0);
    d.impact(36, hit.nx, hit.nz);
    assert.equal(d.damage, i * 25);
    assert.equal(d.dents[0], d.damage);
    if (i < 4) {
      assert.equal(d.wreck, null);
      d.speed = 0;
      d.advance(0.6);
    }
  }
  assert.equal(d.wreck, "fire");
  assert.equal(d.damage, 100);
  const pos = d.position;
  d.advance(0.2);
  assert.deepEqual(d.position, pos);
  d.advance(3.5);
  assert.equal(d.wreck, null);
  assert.equal(d.damage, 0);
  assert.deepEqual(d.position, routes[0].path[0]);
});

test("drive off the bank, sink, and respawn at the last earned checkpoint", () => {
  const d = new Driver();
  d.progress = 1;
  d.position = [2525.6, -40];
  d.angle = 0;
  d.power = 1;
  d.advance(3);
  assert.equal(d.wreck, "water");
  assert.ok(d.position[1] > -29, "momentum carries the car off the bank");
  assert.equal(d.speed, 0);
  assert.equal(d.damage, 100);
  new CityRoom().action(d, "recover", 0, 0);
  assert.equal(d.wreck, "water");
  d.advance(3.5);
  assert.equal(d.progress, 1);
  assert.deepEqual(d.position, routes[0].path[1]);
  assert.equal(d.damage, 0);
});
import { panels } from "../amsterdam-panels.ts";
import { parking, at } from "../amsterdam-sites.ts";

test("street landmarks share collision and spawn coordinates", () => {
  for (const { p, a } of parking) assert.equal(surface(...p, 0, a), undefined);
  const driver = new Driver();
  driver.place(4);
  assert.equal(surface(...driver.position, 0, driver.angle)?.paved, true);
  assert.equal(surface(...at(3, 2.7, 4), 0, driver.angle)?.paved, false);
  const indices = new Set<number>();
  for (const key of ["0_1", "2_-6", "17_12", "18_12"]) {
    const tile: Tile = JSON.parse(
      gunzipSync(readFileSync(`public/amsterdam/${key}.gz`)).toString(),
    );
    for (const [, ring] of tile.b)
      ring.forEach((point, i) => {
        const id = panels[[...point, ...ring[(i + 1) % ring.length]].join(",")];
        if (id !== undefined) indices.add(id);
      });
  }
  assert.equal(indices.size, 25);
});

test("ground, water, walls and elevated roads use mapped geometry", () => {
  assert.equal(surface(2525.6, -9.2, 0, 0)?.water, true);
  assert.equal(surface(2549, -320, 0, 0), undefined);
  assert.equal(surface(2542, -390, 0, 0)?.paved, false);
  assert.equal(surface(883.1, -2413.4, 6, 0)?.height, 6);
  assert.equal(surface(2541.9, -328.9, 0, 0)?.paved, true);
  const found = new Set<number>();
  for (const key of ["4_-1", "5_-1"]) {
    const tile: Tile = JSON.parse(
      gunzipSync(readFileSync(`public/amsterdam/${key}.gz`)).toString(),
    );
    for (const [, ring] of tile.b)
      ring.forEach((p, i) => {
        const id = walls[[...p, ...ring[(i + 1) % ring.length]].join(",")];
        if (id !== undefined) found.add(id);
      });
  }
  assert.equal(found.size, 15);
});

test("steering, braking, reverse and recovery stay independent of the street graph", () => {
  const d = new Driver();
  const heading = d.angle;
  d.steer = 1;
  d.advance(0.1);
  assert.equal(d.angle, heading);
  d.power = 1;
  for (let i = 0; i < 20; i++) d.advance(0.033);
  assert.ok(d.angle > heading);
  assert.ok(d.lateral < 0);
  d.steer = 0;
  d.power = -1;
  for (let i = 0; i < 22; i++) d.advance(0.033);
  assert.ok(d.speed < 0);
  d.recover();
  assert.deepEqual(d.position, routes[0].path[0]);
  assert.equal(d.speed, 0);
  d.progress = 0;
  d.power = 1;
  for (let i = 0; i < 200; i++) d.advance(0.033);
  assert.equal(d.angle, heading);
  assert.equal(d.progress, 1);
  assert.equal(d.speed, 0);
  d.recover();
  assert.deepEqual(d.position, routes[0].path[1]);
});

test(
  "room sockets restore the same entrant and allow a roaming third driver",
  { timeout: 8000 },
  async () => {
    const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
    server.on("connection", citySocket);
    await once(server, "listening");
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const sockets: WebSocket[] = [];
    async function join(name: string, code?: string, secret?: string) {
      const ws = new WebSocket(
        `ws://127.0.0.1:${(addr as { port: number }).port}`,
      );
      sockets.push(ws);
      await once(ws, "open");
      ws.send(JSON.stringify({ name, code, secret }));
      const hello = JSON.parse((await once(ws, "message"))[0].toString());
      return {
        ws,
        hello,
        send: (action: string, i: number) =>
          ws.send(JSON.stringify({ action, i })),
      };
    }
    try {
      const a = await join("A"),
        b = await join("B", a.hello.code),
        c = await join("C", a.hello.code);
      a.send("race", 0);
      b.send("race", 0);
      c.send("travel", 5);
      const disconnected = once(b.ws, "close");
      b.ws.close();
      await disconnected;
      const restored = await join("B", a.hello.code, b.hello.secret);
      assert.equal(restored.hello.id, b.hello.id);
      const state = JSON.parse(
        (await once(restored.ws, "message"))[0].toString(),
      );
      assert.equal(state.cars.length, 3);
      assert.deepEqual(
        new Set(state.entrants),
        new Set([a.hello.id, b.hello.id]),
      );
      assert.equal(
        state.cars.find((d: { name: string }) => d.name === "B").n,
        0,
      );
      assert.deepEqual(
        state.cars.find((d: { name: string }) => d.name === "C").p,
        routes[5].path[0],
      );
    } finally {
      for (const ws of sockets) ws.terminate();
      server.close();
    }
  },
);

test("all six directed courses complete and finishers keep driving", () => {
  assert.equal(routes.length, 6);
  for (const [i, r] of routes.entries()) {
    const room = new CityRoom(),
      a = new Driver(),
      b = new Driver(),
      spectator = new Driver();
    for (const d of [a, b, spectator]) room.drivers.set(d.id, d);
    for (const d of [a, b]) {
      room.action(d, "travel", i, 0);
      room.action(d, "race", i, 0);
    }
    room.action(a, "travel", (i + 1) % 6, 1);
    assert.equal(a.event, i);
    a.power = 1;
    let clock = 12000;
    for (; a.progress >= 0 && clock < 2000000; clock += 33) {
      // A test driver supplies only throttle and steering. No pose corrections.
      const [x, z] = a.position;
      let [u, v] = r.path[a.progress + 1];
      let d = Math.hypot(u - x, v - z);
      let next = r.path[a.progress + 2];
      if (next && d < 6) {
        const t = Math.min(1, (6 - d) / Math.hypot(next[0] - u, next[1] - v));
        u += (next[0] - u) * t;
        v += (next[1] - v) * t;
      }
      const err = Math.atan2(u - x, v - z) - a.angle;
      a.steer = Math.max(
        -1,
        Math.min(1, Math.atan2(Math.sin(err), Math.cos(err)) * 1.6),
      );
      a.power = a.speed < 5 ? 1 : 0;
      a.input = clock;
      room.tick(clock, 0.033);
    }
    assert.equal(a.progress, -1, r.name);
    assert.equal(room.results.length, 1);
    assert.equal(room.event, i);
    assert.equal(room.results[0].startsWith("1. "), true);
    const late = new Driver();
    room.drivers.set(late.id, late);
    room.action(late, "travel", i, clock);
    room.action(late, "race", i, clock);
    assert.equal(late.progress, -1);
    room.action(a, "travel", (i + 1) % 6, clock);
    assert.equal(a.event, (i + 1) % 6);
    a.power = 1;
    assert.equal(spectator.progress, -1);
    const finish = a.position;
    room.tick(clock, 0.033);
    assert.notDeepEqual(a.position, finish);
    b.gone = clock;
    room.tick(clock + 21000, 0.033);
    assert.equal(room.event, -1);
    assert.equal(room.retired.length, 1);
    room.action(a, "travel", i, clock + 22000);
    room.action(a, "race", i, clock + 22000);
    assert.equal(a.progress, 0);
    assert.deepEqual(room.retired, []);
    assert.deepEqual(room.results, []);
  }
});
test("race entry checks the level, countdown, and withdrawal once per driver", () => {
  const room = new CityRoom(),
    a = new Driver(),
    b = new Driver();
  for (const d of [a, b]) room.drivers.set(d.id, d);
  Object.defineProperty(a, "height", {
    value: b.height + 6,
    writable: true,
    configurable: true,
  });
  room.action(a, "race", 0, 1);
  assert.equal(room.event, -1);
  Reflect.deleteProperty(a, "height");
  for (const d of [a, b]) room.action(d, "race", 0, 1);
  a.power = 1;
  a.input = 100;
  room.tick(100, 0.033);
  assert.deepEqual(a.position, routes[0].path[0]);
  room.action(a, "withdraw", 0, 110);
  room.action(a, "withdraw", 0, 120);
  room.action(a, "race", 0, 130);
  assert.deepEqual(room.retired, ["Guest · retired"]);
  assert.equal(a.progress, -1);
  b.gone = 150;
  room.tick(19000, 0.033);
  assert.equal(room.drivers.get(b.id), b);
  b.gone = 0;
  b.power = 1;
  b.input = 19001;
  room.tick(19001, 0.033);
  assert.notDeepEqual(b.position, routes[0].path[0]);
});
test("municipal tiles include water islands, courtyards, photo facades and separated crossings", () => {
  const { tiles } = JSON.parse(
    readFileSync("public/amsterdam/city.json", "utf8"),
  );
  const [points, edges, heights]: [number[][], number[][], number[]] =
    JSON.parse(gunzipSync(readFileSync("amsterdam-roads.gz")).toString());
  const directed = new Set(edges.map(([a, b]) => `${a}:${b}`));
  const locations = new Map(points.map((p, i) => [p.join(), i]));
  let water = 0,
    courtyards = 0,
    photos = 0,
    bridges = 0,
    tunnels = 0,
    oneWay = 0;
  for (const key of Object.keys(tiles)) {
    const t: Tile = JSON.parse(
      gunzipSync(readFileSync(`public/amsterdam/${key}.gz`)).toString(),
    );
    water += t.w.filter((r) => r.length > 1).length;
    courtyards += t.b.filter((r) => r.length > 2).length;
    photos += t.b.filter(
      ([, [[x, z]]]) => Math.hypot(x - 4198, z + 1391) < 100,
    ).length;
    for (const [x, z, X, Z, , , bridge, tunnel, y, Y, one] of t.r) {
      if (bridge && y >= 5 && Y >= 5) bridges++;
      if (tunnel && y <= -5 && Y <= -5) tunnels++;
      if (!one) continue;
      const a = locations.get(`${x},${z}`),
        b = locations.get(`${X},${Z}`);
      if (directed.has(`${a}:${b}`) && !directed.has(`${b}:${a}`)) oneWay++;
    }
  }
  for (const [name, count] of Object.entries({
    water,
    courtyards,
    photos,
    bridges,
    tunnels,
    oneWay,
  }))
    assert.ok(count > 0, name);
  for (const route of routes) {
    assert.deepEqual(
      route.nodes.map((i) => heights[i]),
      route.heights,
    );
    for (const [x, z] of route.path)
      assert.ok(tiles[`${Math.floor(x / 512)}_${Math.floor(z / 512)}`]);
  }
  assert.ok(routes[5].path[0][0] > 9000);
});
test("prefetch tracks direction and tile hashes match published data", () => {
  assert.ok(ahead([1, 1], 0, -38).includes("0_-3"));
  for (const route of routes) {
    for (let i = 1; i < route.path.length; i++) {
      const [x, z] = route.path[i - 1],
        [u, v] = route.path[i];
      const a = Math.atan2(u - x, v - z);
      const keys = ahead([x, z], a, 27);
      assert.equal(keys[0], `${Math.floor(x / 512)}_${Math.floor(z / 512)}`);
      assert.ok(keys.length <= 12);
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++)
          assert.ok(
            keys
              .slice(0, 9)
              .includes(
                `${Math.floor(x / 512) + dx}_${Math.floor(z / 512) + dz}`,
              ),
          );
      for (const d of [350, 512, 879])
        assert.ok(
          keys.includes(
            `${Math.floor((x + d * Math.sin(a)) / 512)}_${Math.floor((z + d * Math.cos(a)) / 512)}`,
          ),
        );
    }
  }
  assert.ok(ahead([1, 1], 0, 38).includes("0_2"));
  assert.ok(ahead([1, 1], Math.PI, 38).includes("0_-3"));
  const { tiles } = JSON.parse(
    readFileSync("public/amsterdam/city.json", "utf8"),
  );
  for (const [key, hash] of Object.entries(tiles))
    assert.equal(
      createHash("sha256")
        .update(readFileSync(`public/amsterdam/${key}.gz`))
        .digest("hex")
        .slice(0, 16),
      hash,
    );
});

test("district scenery has matching imagery, valid roofs and mapped vegetation beyond starts", () => {
  const { tiles } = JSON.parse(
    readFileSync("public/amsterdam/city.json", "utf8"),
  );
  let occupied = 0,
    districts = 0,
    boats = 0,
    quays = 0;
  const lamps = new Map<string, [number, number][]>();
  let lampCount = 0;
  let trees = 0,
    roofs = 0,
    links = 0,
    covered = 0;
  for (const key of Object.keys(tiles)) {
    const tile: Tile = JSON.parse(
      gunzipSync(readFileSync(`public/amsterdam/${key}.gz`)).toString(),
    );
    const image = readFileSync(`public/amsterdam/${key}.webp`);
    assert.equal(image.toString("ascii", 8, 12), "WEBP");
    assert.equal(
      createHash("sha256").update(image).digest("hex").slice(0, 12),
      tile.ground,
    );
    assert.equal(tile.architecture?.length ?? 0, tile.b.length * 2);
    for (const [index, [rise, ...corners]] of Object.entries(tile.roofs!)) {
      assert.ok(tile.b[Number(index)][0] > 0 && rise > 0 && rise <= 5);
      assert.equal(corners.length, 4);
      const [h, ring] = tile.b[Number(index)];
      checkRoof(
        ring,
        h,
        tile.roofs![Number(index)],
        buildingFinish(tile.architecture, Number(index)).roof,
      );
      roofs++;
    }
    if (tile.canopy!.length) covered++;
    for (const [x, z] of tile.lamps ?? []) {
      assert.equal(`${Math.floor(x / 512)}_${Math.floor(z / 512)}`, key);
      const i = Math.floor(x / 6),
        j = Math.floor(z / 6);
      for (let u = i - 1; u <= i + 1; u++)
        for (let v = j - 1; v <= j + 1; v++)
          for (const [a, b] of lamps.get(`${u},${v}`) ?? [])
            assert.ok(Math.hypot(x - a, z - b) > 6);
      const cell = `${i},${j}`;
      if (!lamps.has(cell)) lamps.set(cell, []);
      lamps.get(cell)!.push([x, z]);
      lampCount++;
    }
    // Regression examples: a trunk inside a building and a bay crossing asphalt.
    for (const [x, z] of [...tile.t, ...tile.canopy!])
      assert.ok(x !== -4660 || z !== 1056.8);
    if (tile.bays?.length) districts++;
    for (const [x, z, a] of tile.bays ?? []) {
      assert.ok(x !== -5029.9 || z !== -709.3);
      assert.equal(`${Math.floor(x / 512)}_${Math.floor(z / 512)}`, key);
      assert.ok(Number.isFinite(a));
      occupied++;
    }
    for (const i of tile.boats ?? []) {
      assert.ok(tile.b[i]);
      boats++;
    }
    const edges = new Set<string>();
    for (const [a, b, c, d] of tile.quays ?? []) {
      assert.ok(
        !edges.has(`${a},${b},${c},${d}`) && !edges.has(`${c},${d},${a},${b}`),
      );
      edges.add(`${a},${b},${c},${d}`);
    }
    for (const [key, [bottom, bases]] of Object.entries(tile.passages ?? {})) {
      assert.ok(bottom > 0 && bottom <= tile.b[Number(key)][0]);
      for (const base of bases)
        assert.ok(base.length && base.every((r) => r.length >= 3));
    }
    quays += tile.quays?.length ?? 0;
    for (const [x, z, height] of tile.canopy!) {
      assert.ok(Number.isFinite(x + z) && height >= 5 && height <= 25);
      trees++;
    }
    for (const [x, z, X, Z, kind] of tile.paths!) {
      assert.ok(Math.hypot(X - x, Z - z) > 0 && [0, 1, 2].includes(kind));
      links++;
    }
  }
  assert.ok(lampCount > 40000);
  assert.ok(trees > 50000 && covered > 300 && roofs > 10000 && links > 30000);
  assert.ok(
    occupied > 50000 && districts > 500 && boats > 1000 && quays > 15000,
  );
});

test("surveyed vehicles and canal railings are solid at street level", () => {
  const tile: Tile = JSON.parse(
    gunzipSync(readFileSync("public/amsterdam/-2_-1.gz")).toString(),
  );
  const [x, z, a] = tile.bays![0];
  assert.ok(nearby(x, z)?.bays.some((b) => b.x === x && b.z === z));
  assert.equal(surface(x, z, 0, a), undefined);
  const [u, v, w, h] = tile.quays!.find((q) => q[4])!;
  const midX = (u + w) / 2,
    midZ = (v + h) / 2;
  assert.ok(
    nearby(midX, midZ)?.walls.some(
      ([ring]) => ring.length === 2 && ring[0][0] === u && ring[0][1] === v,
    ),
  );
  assert.equal(surface(midX, midZ, 0, 0), undefined);
});

test("bridge approaches, covered drives and tunnel mouths work in both directions", () => {
  for (const [x, z, u, v, y, h] of [
    [1502.1, -778.3, 1570.7, -1011.6, 0, 6],
    [-556.4, 2334.7, -571.4, 2333.6, -1.8, 0],
    [-487.1, -1415.9, -476.9, -1415.9, -1.8, -0.57],
    [-1566.4, -3325.4, -1556.9, -3328.2, -0.97, 0],
    [706.5, -119.3, 740.5, -159.2, 0, -6],
    [-1.5, 301.6, 83.6, 168.6, -6, -6],
  ])
    for (const reverse of [false, true]) {
      let level = reverse ? h : y;
      const n = Math.ceil(Math.hypot(u - x, v - z) * 2);
      for (let i = 0; i <= n; i++) {
        const t = reverse ? 1 - i / n : i / n;
        const g = surface(
          x + t * (u - x),
          z + t * (v - z),
          level,
          Math.atan2(u - x, v - z) + (reverse ? Math.PI : 0),
        );
        assert.ok(
          g?.paved && !g.water && Math.abs(g.height - (y + t * (h - y))) < 0.32,
          `${x},${z} at ${t}`,
        );
        level = g.height;
      }
    }
  assert.equal(surface(1851, -923, 0, 0)?.water, true);
  assert.equal(surface(1855.7, -922.7, 0, 0)?.water, false);
});

test("Amstel shoulder holds a straight line at speed", () => {
  const d = new Driver();
  d.place(1);
  d.power = 1;
  d.advance(8);
  assert.ok(d.height > 4 && d.speed > 25);
  assert.equal(d.damage, 0);
});

test("Amstel deck exit keeps momentum through the drop and landing", () => {
  const d = new Driver();
  d.place(1);
  d.power = 1;
  let peak = 0;
  for (let i = 0; i < 480; i++) {
    // Steer off the extended shoulder and onto the dry bank.
    d.steer = i > 360 && i < 390 ? 0.08 : 0;
    d.advance(1 / 60);
    peak = Math.max(peak, d.lift);
    if (i > 360) assert.ok(d.speed > 15);
  }
  assert.ok(peak > 4);
  assert.equal(d.lift, 0);
  assert.equal(d.damage, 0);
});

test("timed jump clears the Docklands cone without scoring or double jumping", () => {
  const room = new CityRoom(),
    d = new Driver();
  room.drivers.set(d.id, d);
  room.action(d, "jump", 0, 0);
  assert.equal(d.vertical, 0);
  for (let i = 0; i < 180; i++) {
    d.input = i * 17;
    d.power = 1;
    if (i === 116 || i === 145) room.action(d, "jump", 0, d.input);
    room.tick(d.input, 1 / 60);
    if (i === 145) assert.ok(d.lift > 1.6 && d.vertical <= 0);
  }
  assert.equal(d.lift, 0);
  assert.equal(d.score, 0);
  assert.ok(d.speed > 10);
  d.advance(0.6);
  d.jump();
  d.advance(0.1);
  assert.ok(d.lift > 0);
  d.recover();
  assert.equal(d.lift, 0);
  assert.equal(d.vertical, 0);
});

test("holding throttle through the Docklands turn clears both corners", () => {
  for (const z of [-307, -305, -303, -301, -299]) {
    const d = new Driver();
    d.power = 1;
    for (let i = 0; i < 420; i++) {
      d.steer = d.position[1] > z && d.angle < 1.68 ? 1 : 0;
      d.advance(1 / 60);
    }
    assert.equal(d.damage, 0);
    assert.ok(d.position[0] > 2565 && d.speed > 8);
  }
});

test("boosted race driver completes all routes without impacts or recovery", () => {
  for (const [i, r] of routes.entries()) {
    const d = new Driver();
    d.place(i);
    d.progress = 0;
    const generation = d.generation;
    let peak = 0;
    for (let frame = 0; frame < 24000 && d.progress >= 0; frame++) {
      const [x, z] = d.position;
      let [u, v] = r.path[d.progress + 1];
      const next = r.path[d.progress + 2];
      if (next) {
        const [a, b] = next,
          dist = Math.hypot(u - x, v - z);
        const f = Math.min(
          1,
          Math.max(0, 8 - dist) / Math.max(0.1, Math.hypot(a - u, b - v)),
        );
        u += (a - u) * f;
        v += (b - v) * f;
      }
      const e = Math.atan2(u - x, v - z) - d.angle;
      d.steer = Math.max(
        -1,
        Math.min(1, Math.atan2(Math.sin(e), Math.cos(e)) * 1.6),
      );
      d.power = 1;
      d.boost = true;
      d.advance(0.033);
      peak = Math.max(peak, d.speed);
      assert.equal(d.damage, 0, r.name + " gate " + d.progress);
    }
    assert.equal(d.progress, -1, r.name);
    assert.equal(d.generation, generation);
    assert.ok(peak > 36);
  }
});

test("boost needs traction, consumes charge and cannot be refilled by recovery", () => {
  const d = new Driver();
  d.place(1);
  d.power = 1;
  d.boost = true;
  d.advance(0.3);
  assert.equal(d.boosting, false);
  d.advance(1);
  assert.ok(d.charge < 1 && d.boosting);
  d.jump();
  d.advance(0.1);
  assert.equal(d.boosting, false);
  const charge = d.charge;
  d.recover();
  assert.equal(d.charge, charge);
  d.power = 1;
  d.advance(2.2);
  assert.ok(d.charge > charge);
});

test("free roam saves safe pavement, recovery stays local and travel clears history", () => {
  const d = new Driver();
  d.place(1);
  d.power = 1;
  d.advance(6);
  const [x, z] = d.position;
  d.recover();
  const distance = Math.hypot(d.position[0] - x, d.position[1] - z);
  assert.ok(distance >= 9 && distance < 30);
  assert.ok(surface(...d.position, d.height, d.angle)?.paved);
  d.place(3);
  assert.deepEqual(d.position, routes[3].path[0]);
});

test("street traffic moves in free roam, shares a limited pool, and clears for races", () => {
  for (let i = 0; i < 6; i++) {
    const d = new Driver(),
      room = new CityRoom();
    d.place(i);
    room.drivers.set(d.id, d);
    for (let j = 0; j < 90; j++) room.tick(j * 33, 0.033);
    const before = room.fleet.snapshot();
    assert.ok(before.length > 0 && before.length <= 5, routes[i].name);
    room.tick(3000, 0.033);
    assert.notDeepEqual(room.fleet.snapshot(), before);
    assert.equal(d.damage, 0);
    room.action(d, "race", i, 3100);
    room.tick(3133, 0.033);
    assert.equal(room.fleet.cars.length, 0);
  }
});

test("clean speed and landing chain banks once, damage cancels pending points", () => {
  const d = new Driver();
  d.speed = 25;
  for (let i = 0; i < 100; i++) d.skills(0.025);
  assert.equal(d.pending, 30);
  d.lift = 1;
  d.skills(0.4);
  d.lift = 0;
  d.skills(0.1);
  assert.equal(d.pending, 130);
  d.speed = 0;
  for (let i = 0; i < 200; i++) d.skills(0.025);
  assert.equal(d.score, 130);
  assert.equal(d.pending, 0);
  d.speed = 24;
  d.skills(2.5);
  assert.equal(d.pending, 30);
  d.impact(10, 0, -1);
  d.skills(0.03);
  assert.equal(d.pending, 0);
  assert.equal(d.score, 130);
  d.progress = 0;
  d.cooldown = 0;
  d.skills(2.5);
  assert.equal(d.pending, 0);
});

test("Sloterplas free-roam driver can pass oncoming traffic without getting pinned", () => {
  const d = new Driver(),
    room = new CityRoom(),
    path = routes[4].path;
  d.place(4);
  room.drivers.set(d.id, d);
  let gate = 1,
    closest = Infinity;
  for (let t = 0; t < 480; t++) {
    const [x, z] = d.position;
    let [u, v] = path[gate];
    const dist = Math.hypot(u - x, v - z);
    const [a, b] = path[gate + 1];
    const f = Math.min(
      1,
      Math.max(0, 8 - dist) / Math.max(0.1, Math.hypot(a - u, b - v)),
    );
    u += (a - u) * f;
    v += (b - v) * f;
    const e = Math.atan2(u - x, v - z) - d.angle;
    d.steer = Math.max(
      -1,
      Math.min(1, Math.atan2(Math.sin(e), Math.cos(e)) * 1.6),
    );
    d.power = d.speed < 15 ? 1 : 0;
    d.input = t * 33;
    room.tick(t * 33, 0.033);
    for (const c of room.fleet.cars)
      closest = Math.min(
        closest,
        Math.hypot(x - c.position[0], z - c.position[1]),
      );
    if (dist < 5) gate++;
  }
  assert.ok(closest < 10);
  assert.ok(d.position[1] > 530);
  assert.ok(d.speed > 4);
});

test("street props and the full rider path clear parked cars", () => {
  for (const { p, a } of parking) {
    for (const road of nearby(...p)!.roads) {
      for (const item of street(road)) {
        const { x, z, span } = item;
        const path = body(
          x + (Math.sin(item.a) * span) / 2,
          z + (Math.cos(item.a) * span) / 2,
          item.a,
          0.46,
          span / 2 + (span ? 0.87 : 0.42),
        );
        assert.equal(
          contact(body(...p, a, 0.924, 1.932), path),
          undefined,
          item.id,
        );
      }
    }
  }
});

test("throttle and steering free a stopped car at the Docklands wall in either direction", () => {
  for (const steer of [-1, 1]) {
    const d = new Driver();
    d.power = 1;
    for (let i = 0; i < 195; i++) d.advance(1 / 30);
    assert.ok(d.damage > 0 && Math.abs(d.speed) < 0.2);
    const [x, z] = d.position,
      heading = d.angle,
      damage = d.damage;
    d.steer = steer;
    for (let i = 0; i < 90; i++) {
      d.advance(1 / 30);
      if (Math.abs(d.angle - heading) > 1.56) d.steer = 0;
      assert.ok(surface(...d.position, d.height, d.angle));
    }
    assert.ok(Math.hypot(d.position[0] - x, d.position[1] - z) > 10);
    assert.ok(d.speed > 6);
    assert.equal(d.damage, damage);
  }
});
