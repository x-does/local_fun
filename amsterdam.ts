import {
  instruction,
  locate,
  trail,
  type Arrow,
  type Course,
} from "./amsterdam-navigation.ts";
import type { Destination, Waypoint } from "./amsterdam-gps.ts";
import { localStorage, sessionStorage } from "./browser-storage.ts";
import "./amsterdam.css";
import {
  cityView,
  type Event,
  type Car,
  type Point,
} from "./amsterdam-scene.ts";
import QRCode from "qrcode";
import { soundscape } from "./amsterdam-audio.ts";
import type { Hit } from "./amsterdam-street.ts";

document.title = "Amsterdam · Tideway";
document.body.className = "city";
document.body.innerHTML = `<canvas id="driveCity"></canvas>
<div id="dash"><strong id="condition">AMSTERDAM</strong><span id="citySpeed">Loading streets…</span></div><span id="points" aria-live="polite"></span>
<nav><button id="friends">Room</button><button id="more" aria-label="More options">•••</button></nav>
<button id="mini" aria-label="Open city map"><canvas width="360" height="360"></canvas><span>N</span></button>
<div id="status" role="status"></div><button id="enterRace" hidden></button>
<div id="controls"><div><button data-key="ArrowLeft" aria-label="Left">◀</button><button data-key="ArrowRight" aria-label="Right">▶</button></div><div><button id="jump">Jump</button><button id="boost" data-key="boost">Boost</button><button id="drift" data-key="touchDrift">Drift</button><button data-key="ArrowDown">Brake</button><button data-key="ArrowUp">Drive</button></div></div>
<dialog id="panel"><button id="closePanel" aria-label="Close">×</button><section id="options"><h2>Amsterdam</h2>
<p>Drive with ↑ or W. Hold ↓ or S to brake, then reverse. Steer with ← → or A D. Slow down before bends and follow the gates in order. Press M for the map or R to recover.</p>
<p>Slide between the arrows for finer steering. Hold Boost or Shift to accelerate on pavement. Driving refills the meter, drifting refills it faster. Race braking helps before tight turns. Hold Drift to take over.</p>
<p>Tap Jump or press J above 15 km/h to clear low obstacles. On pavement above 18 km/h, steer and hold Space or Drift to slide. Countersteer to adjust the slide and release to regain grip. The touch Drift button also applies throttle.</p>
<p>Hard impacts dent the car. Smoke warns of damage before the car explodes at 100%. Drive into open water and it sinks. After either wreck you return to a recent safe road or your last race gate.</p>
<p>Free roam: cones +10, wooden crates +25, barrels +50, cyclists +100. Objects return after 18 seconds. Chain drifts, fast runs and clean landings for up to 5× points. Avoid damage for three seconds after your last trick to bank them. Your score lasts for this room session.</p>
<button id="sound"></button> <button id="recover">Recover on road or last gate</button>
<button id="leaveRace">Withdraw from race</button> <a href="?classic">Classic modes ↗</a>
<p>© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · adapted under ODbL. Boundary: Kadaster / PDOK. Trees, <a href="https://api.data.amsterdam.nl/v1/parkeervakken/">parking bays</a> and rectified photos: <a href="https://data.overheid.nl/dataset/jtwywakh0dstkg">City of Amsterdam</a>. Adapted heights and roof forms: <a href="https://3dbag.nl">3DBAG</a> by TU Delft 3D geoinformation research group and 3DGI. Resampled aerial imagery: Beeldmateriaal Nederland / PDOK 2025 · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.</p></section>
<section id="roomInfo"><h2>Drive together</h2><p id="roster"></p><label>Driver <input maxlength="16" id="cityDriver"></label>
<p>Share this private room link or scan to join.</p><canvas id="inviteQR"></canvas><input id="link" readonly aria-label="Invitation link"><button id="share">Copy link</button>
<p><input id="joinCode" placeholder="Link or room code" aria-label="Room code"><button id="joinCity">Join</button></p><a href="?new">Create a new room</a></section>
<section id="mapInfo"><div id="routeMode"><button id="fastTravel" aria-pressed="true">Fast travel</button><button id="driveThere" aria-pressed="false">Drive there</button><button id="clearRoute" hidden>Clear</button><small id="pinHint" hidden>Choose a race or tap the map to drop a pin</small></div><div id="atlas"><canvas id="big" width="1800" height="1200"></canvas><button id="zoomMap" aria-label="Zoom to driver">+</button></div><div id="routes"></div><p id="standings"></p></section></dialog>`;
const el = (id: string) => document.getElementById(id)!;
const input = (id: string) => el(id) as HTMLInputElement;
const panel = el("panel") as HTMLDialogElement;
const mini = el("mini").querySelector("canvas")!,
  big = el("big") as HTMLCanvasElement;
const status = el("status");
const { tiles, events }: { tiles: Record<string, string>; events: Event[] } =
  await fetch("amsterdam/city.json", {
    cache: "no-cache",
    signal: AbortSignal.timeout(12000),
  }).then((r) => r.json());
const view = cityView(el("driveCity") as HTMLCanvasElement, tiles, events);
// Releasing one thumb must not cancel another finger or keyboard input.
const inputs = new Map<string, string>();
let thumb:
  | { id: number; axis: number; centre: number; half: number; start: number }
  | undefined;
const pressed = {
  clear: () => {
    inputs.clear();
    thumb = undefined;
  },
  has: (key: string) => {
    for (const value of inputs.values()) if (value === key) return true;
    return false;
  },
};
let ctx: AudioContext | undefined,
  audio: ReturnType<typeof soundscape> | undefined;
let enabled = localStorage.getItem("city-audio") !== "off";
function unlock() {
  if (!enabled || !window.AudioContext) return;
  if (!ctx) {
    ctx = new AudioContext();
    audio = soundscape(ctx);
  }
  if (ctx.state !== "running") void ctx.resume().catch(() => {});
}
function label() {
  el("sound").textContent = enabled ? "Sound: on" : "Sound: off";
}
label();
el("sound").onclick = () => {
  enabled = !enabled;
  localStorage.setItem("city-audio", enabled ? "on" : "off");
  label();
  unlock();
};
addEventListener("keydown", unlock);
addEventListener("pointerdown", unlock);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    pressed.clear();
    send("drive");
    void ctx?.suspend();
  } else if (enabled && ctx) void ctx.resume().catch(() => {});
});
let riderNearby = false,
  received = 0,
  bonus = "",
  until = 0;
type State = {
  clock: number;
  fleet: number[][];
  hits: Hit[];
  cars: Car[];
  time: number;
  event: number;
  results: string[];
  entrants: string[];
};
let state: State = {
    clock: 0,
    fleet: [],
    hits: [],
    cars: [],
    time: 0,
    event: -1,
    results: [],
    entrants: [],
  },
  me: Car | undefined,
  id = "",
  socket: WebSocket;
let code = new URLSearchParams(location.search).get("room") || "",
  loading = -1,
  travelling = false,
  travelDeadline = 0,
  ready = false;
const driverName = input("cityDriver");
driverName.value =
  localStorage.getItem("city-driver") ||
  "Driver " + Math.floor(100 + Math.random() * 900);
function send(action: string, i?: number) {
  if (socket.readyState !== 1 || !id) return;
  const hold = (key: string) => Number(pressed.has(key));
  socket.send(
    JSON.stringify({
      action,
      i,
      name: driverName.value,
      power: ready
        ? Math.max(hold("ArrowUp"), hold("touchDrift"), hold("boost")) -
          hold("ArrowDown")
        : 0,
      boost: ready && (pressed.has("Shift") || pressed.has("boost")),
      drift: ready && (pressed.has(" ") || pressed.has("touchDrift")),
      steer: thumb?.axis ?? hold("ArrowLeft") - hold("ArrowRight"),
    }),
  );
}
let destination: Destination | undefined,
  course: Course | undefined,
  marks: Arrow[] | undefined;
let cursor = 0,
  request = 0,
  retryAt = 0,
  rerouteAt = 0,
  notice = "",
  noticeUntil = 0;
let remaining: number[] = [];
function clearRoute(message = "") {
  request++;
  course = destination = marks = undefined;
  remaining = [];
  retryAt = 0;
  notice = message;
  noticeUntil = performance.now() + 3200;
  el("clearRoute").hidden = true;
}
function routeTo(target: Destination) {
  clearRoute();
  destination = target;
  el("clearRoute").hidden = false;
  retryAt = performance.now() + 8000;
  rerouteAt = performance.now() + 3500;
  if (socket.readyState === 1)
    socket.send(JSON.stringify({ action: "gps", gps: request, target }));
}
function acceptRoute(m: {
  gps: number;
  path: Waypoint[] | null;
  retry?: boolean;
}) {
  if (m.gps !== request || destination === undefined) return;
  retryAt = 0;
  if (m.retry) {
    retryAt = performance.now() + 800;
    return;
  }
  if (!m.path?.length) {
    clearRoute("No road found · try another pin");
    return;
  }
  cursor = 0;
  const path: Point[] = m.path.map(([x, z]) => [x, z]);
  course = { path, heights: m.path.map((p) => p[2]) };
  remaining[path.length - 1] = 0;
  for (let i = path.length - 2; i >= 0; i--)
    remaining[i] =
      remaining[i + 1] +
      Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
}
function guide(car: Car, now: number) {
  if (car.n >= 0) {
    if (destination !== undefined) clearRoute();
    const race = events[state.event];
    const pos = locate(race, car, car.n, true);
    marks = pos.behind ? undefined : trail(race, car.n, pos.offset);
    if (pos.behind || pos.error > 24)
      status.textContent = "Missed gate · turn back or recover";
    return;
  }
  marks = undefined;
  if (destination === undefined) {
    if (notice && now < noticeUntil) status.textContent = notice;
    return;
  }
  if (retryAt && now >= retryAt) routeTo(destination);
  if (!course) {
    status.textContent = "Finding route…";
    return;
  }
  const pos = locate(course, car, cursor);
  if (pos.arrived) {
    clearRoute("You’ve arrived");
    status.textContent = notice;
    return;
  }
  cursor = pos.index;
  if (pos.error > 16 || course.path.length === 1) {
    if (now >= rerouteAt && Math.abs(car.v) > 1) routeTo(destination);
    status.textContent = "Off route · return to the road";
    return;
  }
  marks = trail(course, cursor, pos.offset);
  const meters = remaining[cursor] - pos.offset;
  const cue = pos.behind
    ? "↶ Turn around"
    : instruction(course.path, cursor, car);
  status.textContent =
    cue +
    " · " +
    (meters >= 1000
      ? (meters / 1000).toFixed(1) + " km"
      : Math.round(meters) + " m") +
    " left";
}
let driveThere = false;
function setMode(drive: boolean) {
  driveThere = drive;
  el("driveThere").setAttribute("aria-pressed", String(drive));
  el("fastTravel").setAttribute("aria-pressed", String(!drive));
  el("pinHint").hidden = !drive;
}
el("driveThere").onclick = () => setMode(true);
el("fastTravel").onclick = () => setMode(false);
el("clearRoute").onclick = () => {
  clearRoute();
  panel.close();
};

function connect() {
  socket = new WebSocket(
    new URL("ws?amsterdam", location.href).href.replace(/^http/, "ws"),
  );
  socket.onopen = () =>
    socket.send(
      JSON.stringify({
        code,
        secret: sessionStorage.getItem("city:" + code),
        name: driverName.value,
      }),
    );
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.gps !== undefined) return acceptRoute(m);
    if (m.code) {
      id = m.id;
      code = m.code;
      sessionStorage.setItem("city:" + code, m.secret);
      history.replaceState(null, "", "?room=" + code);
      input("link").value = location.href;
      void QRCode.toCanvas(el("inviteQR"), location.href, { width: 145 });
      return;
    }
    const previous = me;
    received = performance.now();
    state = m;
    me = state.cars.find((c) => c.id === id);
    if (me && previous && me.score > previous.score) {
      bonus = `+${me.score - previous.score} · ${me.hit}`;
      until = received + 1200;
    }
    if (me)
      audio?.(
        me,
        pressed.has("ArrowUp") ||
          pressed.has("ArrowDown") ||
          pressed.has("touchDrift") ||
          pressed.has("boost"),
        enabled && !document.hidden,
        riderNearby,
      );
    if (travelling && me && loading >= 0) {
      // Another player can occupy the gate. The server may place us anywhere
      // inside its entry radius, including on an adjoining street.
      if (atGate(me, events[loading]) || me.n >= 0) {
        travelling = false;
        loading = -1;
      }
    }
    el("roster").textContent = state.cars.map((c) => c.name).join(" · ");
    el("standings").textContent = state.results.join("  /  ");
  };
  socket.onclose = (e) => {
    id = "";
    me = undefined;
    void ctx?.suspend();
    pressed.clear();
    ready = false;
    status.textContent = e.reason || "Reconnecting…";
    if (e.code === 4001 || e.code === 4002) {
      status.textContent = e.reason || "Room opened elsewhere";
      const link = document.createElement("a");
      link.href = "?new";
      link.textContent = " · New room";
      status.append(link);
    } else setTimeout(connect, 1400);
  };
}
connect();
setInterval(() => send("drive"), 100);
function open(id: string) {
  pressed.clear();
  send("drive");
  for (const section of panel.querySelectorAll("section"))
    section.hidden = section.id !== id;
  panel.showModal();
  if (id === "mapInfo" && me) {
    if (!overview.src) overview.src = "amsterdam/relief.webp";
    if (mapScale > 1) [mapX, mapZ] = me.p;
    map(big, me);
  }
}
el("friends").onclick = () => open("roomInfo");
el("more").onclick = () => open("options");
el("recover").onclick = () => {
  send("recover");
  panel.close();
};
el("closePanel").onclick = () => panel.close();
el("leaveRace").onclick = () => {
  send("withdraw");
  panel.close();
};
driverName.onchange = () => {
  localStorage.setItem("city-driver", driverName.value);
  send("name");
};
el("share").onclick = async () => {
  try {
    await navigator.clipboard.writeText(input("link").value);
    el("share").textContent = "Copied";
  } catch {
    input("link").select();
    el("share").textContent = "Select & copy";
  }
};
el("joinCity").onclick = () => {
  const match = input("joinCode")
    .value.trim()
    .match(/(?:^|room=)([a-f0-9]{12})$/);
  if (match) location.search = "?room=" + match[1];
  else input("joinCode").value = "Invalid code";
};
const buttons = events.map((event, i) => {
  const b = document.createElement("button");
  b.textContent = `${i + 1} · ${event.name}  ${(event.length / 1000).toFixed(1)} km`;
  b.onclick = () => {
    if (me && me.n < 0) {
      if (driveThere) {
        routeTo(i);
        panel.close();
        return;
      }
      clearRoute();
      loading = i;
      travelling = false;
      travelDeadline = performance.now() + 15000;
      ready = false;
      panel.close();
    }
  };
  el("routes").append(b);
  return b;
});
const overview = new Image();
overview.onload = () => {
  if (me && panel.open && !el("mapInfo").hidden) map(big, me);
};
overview.onerror = () => {
  overview.onerror = null;
  overview.src = "amsterdam/overview.png";
};
let mapScale = 1,
  mapX = 1100,
  mapZ = 1600;
el("zoomMap").onclick = () => {
  if (!me) return;
  mapScale = mapScale === 1 ? 4 : 1;
  [mapX, mapZ] = mapScale === 1 ? [1100, 1600] : me.p;
  el("zoomMap").textContent = mapScale === 1 ? "+" : "−";
  el("zoomMap").setAttribute(
    "aria-label",
    mapScale === 1 ? "Zoom to driver" : "Show whole city",
  );
  map(big, me);
};
const mapPoint = ([x, z]: Point): Point => [
  450 + (x - mapX) * 0.032 * mapScale,
  300 + (z - mapZ) * 0.032 * mapScale,
];
big.onclick = (e) => {
  const r = big.getBoundingClientRect();
  if (!me || me.n >= 0) return;
  const u = ((e.clientX - r.left) * 900) / r.width,
    v = ((e.clientY - r.top) * 600) / r.height;
  let best = 34,
    index = -1;
  events.forEach((event, i) => {
    const [x, y] = mapPoint(event.path[0]);
    const d = Math.hypot(u - x, v - y);
    if (d < best) {
      best = d;
      index = i;
    }
  });
  if (index >= 0) buttons[index].click();
  else if (driveThere) {
    routeTo([
      mapX + (u - 450) / (0.032 * mapScale),
      mapZ + (v - 300) / (0.032 * mapScale),
    ]);
    panel.close();
  }
};
el("mini").onclick = () => open("mapInfo");
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-key]")) {
  b.onpointerdown = (e) => {
    b.setPointerCapture(e.pointerId);
    inputs.set("p" + e.pointerId, b.dataset.key!);
    if (b.dataset.key === "ArrowLeft" || b.dataset.key === "ArrowRight") {
      const rect = b.parentElement!.getBoundingClientRect();
      thumb = {
        id: e.pointerId,
        axis: b.dataset.key === "ArrowLeft" ? 1 : -1,
        centre: rect.left + rect.width / 2,
        half: rect.width / 4,
        start: e.clientX,
      };
    }
    send("drive");
  };
  b.onpointermove = (e) => {
    if (
      !thumb ||
      thumb.id !== e.pointerId ||
      Math.abs(e.clientX - thumb.start) < 4
    )
      return;
    thumb.start = Infinity;
    const raw = (thumb.centre - e.clientX) / thumb.half;
    const axis =
      Math.sign(raw) * Math.min(1, Math.max(0, (Math.abs(raw) - 0.1) / 0.9));
    if (Math.abs(axis - thumb.axis) < 0.04 && axis !== 0) return;
    thumb.axis = axis;
    send("drive");
  };
  b.onlostpointercapture = (e) => {
    if (thumb?.id === e.pointerId) thumb = undefined;
    inputs.delete("p" + e.pointerId);
    send("drive");
  };
}
el("jump").onpointerdown = (e) => {
  e.preventDefault();
  if (ready) send("jump");
};
const keys: Record<string, string> = {
  w: "ArrowUp",
  s: "ArrowDown",
  a: "ArrowLeft",
  d: "ArrowRight",
};
addEventListener("keydown", (e) => {
  if (panel.open) return;
  if (e.key === " ") e.preventDefault();
  if (e.code === "KeyJ" && ready && !e.repeat) send("jump");
  if (e.key === "m") open("mapInfo");
  if (e.key === "r" && !e.repeat) send("recover");
  inputs.set(e.code || e.key, keys[e.key.toLowerCase()] || e.key);
  if (!e.repeat) send("drive");
});
addEventListener("keyup", (e) => {
  inputs.delete(e.code || e.key);
  send("drive");
});
addEventListener("blur", () => {
  pressed.clear();
  send("drive");
});
function map(canvas: HTMLCanvasElement, driver: Car) {
  const g = canvas.getContext("2d")!,
    full = canvas === big;
  const project = (p: Point): Point =>
    full
      ? mapPoint(p)
      : [180 + (p[0] - driver.p[0]) * 1.24, 180 + (p[1] - driver.p[1]) * 1.24];
  if (full) g.setTransform(2, 0, 0, 2, 0, 0);
  g.fillStyle = "#102234";
  g.fillRect(0, 0, canvas.width, canvas.height);
  if (full) {
    if (overview.naturalWidth) {
      const [x, y] = mapPoint([1100, 1600]);
      g.drawImage(
        overview,
        x - 450 * mapScale,
        y - 300 * mapScale,
        900 * mapScale,
        600 * mapScale,
      );
    }
    g.fillStyle = "#06172545";
    g.fillRect(0, 0, 900, 600);
    g.fillStyle = "#e3f6f7";
    g.font = "600 19px system-ui";
    g.textAlign = "left";
    g.fillText(
      mapScale === 1 ? "AMSTERDAM   /   2 km" : "AMSTERDAM   /   500 m",
      20,
      565,
    );
    g.fillRect(20, 576, 64, 3);
  } else {
    const near = ([x, z]: Point) =>
      Math.abs(x - driver.p[0]) < 260 && Math.abs(z - driver.p[1]) < 260;
    const shape = (rings: Point[][]) => {
      g.beginPath();
      for (const ring of rings) {
        if (ring.length < 3) continue;
        g.moveTo(...project(ring[0]));
        for (const p of ring) g.lineTo(...project(p));
        g.closePath();
      }
      g.fill("evenodd");
    };
    for (const [key, { data }] of view.chunks) {
      const [i, j] = key.split("_").map(Number);
      if (
        Math.abs(i * 512 + 256 - driver.p[0]) > 460 ||
        Math.abs(j * 512 + 256 - driver.p[1]) > 460
      )
        continue;
      g.fillStyle = "#175170";
      for (const rings of data.w) shape(rings);
      g.fillStyle = "#30435a";
      for (const [, ring, ...holes] of data.b)
        if (near(ring[0])) shape([ring, ...holes]);
    }
    g.strokeStyle = "#8c9fb2";
    g.lineCap = "round";
    g.lineWidth = 5;
    g.beginPath();
    for (const { data } of view.chunks.values())
      for (const [x, z, X, Z] of data.r) {
        if (
          Math.abs(x - driver.p[0]) < 360 &&
          Math.abs(z - driver.p[1]) < 360
        ) {
          g.moveTo(...project([x, z]));
          g.lineTo(...project([X, Z]));
        }
      }
    g.stroke();
  }
  events.forEach((e, i) => {
    if (!course && (driver.n < 0 || state.event === i)) {
      g.beginPath();
      for (const p of e.path) g.lineTo(...project(p));
      g.strokeStyle = state.event === i ? "#62f9ed" : "#ffc558";
      g.lineWidth = full ? 3 : 5;
      g.stroke();
    }
    const [x, y] = project(e.path[0]);
    g.fillStyle = "#ffcb59";
    g.beginPath();
    g.arc(x, y, full ? 20 : 18, 0, 7);
    g.fill();
    g.fillStyle = "#152331";
    g.textAlign = "center";
    g.font = "bold 22px system-ui";
    g.fillText(String(i + 1), x, y + 8);
    if (full && x > 0 && x < 900 && y > 0 && y < 600) {
      g.font = "600 21px system-ui";
      g.lineWidth = 6;
      g.strokeStyle = "#102234";
      g.fillStyle = "white";
      const pad = g.measureText(e.name).width / 2 + 10;
      const tx = Math.max(
        pad,
        Math.min(900 - pad, x + (i === 0 ? 78 : i === 1 ? -56 : 0)),
      );
      const ty = y + (y < 40 || (y < 480 && (i === 0 || i === 1)) ? 46 : -30);
      g.strokeText(e.name, tx, ty);
      g.fillText(e.name, tx, ty);
    }
  });
  if (course) {
    g.beginPath();
    for (let i = cursor; i < course.path.length; i++) {
      const [x, y] = project(course.path[i]);
      g.lineTo(x, y);
      if (!full && (x < -100 || x > 460 || y < -100 || y > 460) && i > cursor)
        break;
    }
    g.strokeStyle = "#42ffef";
    g.lineWidth = full ? 6 : 9;
    g.stroke();
    g.beginPath();
    g.arc(...project(course.path.at(-1)!), full ? 12 : 14, 0, Math.PI * 2);
    g.fillStyle = "#42ffef";
    g.fill();
  }
  for (const car of state.cars) {
    const [x, y] = project(car.p);
    g.save();
    g.translate(x, y);
    if (full) g.scale(0.6, 0.6);
    g.rotate(-car.a);
    g.fillStyle = car.id === id ? "#5effed" : "white";
    g.strokeStyle = "#112437";
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(0, 22);
    g.lineTo(15, -14);
    g.lineTo(0, -8);
    g.lineTo(-15, -14);
    g.closePath();
    g.stroke();
    g.fill();
    g.restore();
  }
}
function atGate(car: Car, event: Event) {
  return (
    Math.hypot(event.path[0][0] - car.p[0], event.path[0][1] - car.p[1]) <=
      45 && Math.abs(car.y - event.heights[0]) <= 3
  );
}
let prev = 0,
  lastHUD = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  if (!me) return;
  if (loading >= 0 && now > travelDeadline) {
    loading = -1;
    travelling = false;
    status.textContent = "Travel interrupted · select the destination to retry";
    lastHUD = now + 2500;
  }
  if (loading >= 0) {
    status.textContent = "Preparing " + events[loading].name + "…";
    const p = events[loading].path[0];
    if (travelling || !view.prepare(p, 0, 0, true)) return;
    send("travel", loading);
    travelling = true;
    return;
  }
  const [x, z] = me.p;
  ready = view.chunks.has(`${Math.floor(x / 512)}_${Math.floor(z / 512)}`);
  const age = Math.max(0, Math.min(0.07, (now - received) / 1000));
  riderNearby = view.draw(
    state.cars,
    me,
    (now - prev) / 1000,
    state.event,
    state.clock + age * 1000,
    state.hits,
    age,
    state.fleet,
    marks,
  );
  prev = now;
  if (now - lastHUD < 120) return;
  lastHUD = now;
  const racing = me.n >= 0,
    near = events.findIndex((e) => atGate(me!, e));
  const waiting = state.event >= 0 && state.time > 0;
  const enter = el("enterRace");
  enter.hidden =
    !!me.wreck ||
    !ready ||
    racing ||
    near < 0 ||
    (state.event >= 0 &&
      !(waiting && near === state.event && !state.entrants.includes(id)));
  if (!enter.hidden) {
    enter.textContent = (waiting ? "Join " : "Race · ") + events[near].name;
    enter.onclick = () => send("race", near);
  }
  el("leaveRace").hidden = !racing;
  el("boost").style.setProperty("--charge", Math.round(me.charge * 100) + "%");
  el("boost").classList.toggle("active", me.boosting);
  el("drift").classList.toggle("sliding", me.drifting);
  el("points").style.setProperty(
    "--remaining",
    me.combo ? (me.combo.remaining / 30) * 100 + "%" : "0%",
  );
  el("points").textContent =
    racing || !ready
      ? ""
      : me.combo
        ? `${me.combo.name} ×${me.combo.multiplier} · ${me.combo.points}`
        : now < until
          ? bonus
          : `${me.score} pts`;
  buttons.forEach((b) => (b.disabled = racing || !!me!.wreck));
  el("condition").textContent = me.damage
    ? `Damage ${me.damage}%`
    : "AMSTERDAM";
  if (me.lift > 0.08) el("condition").textContent = "AIRBORNE";
  el("condition").style.color =
    me.damage >= 70 ? "#ff8b76" : me.damage ? "#ffcb59" : "";

  el("citySpeed").textContent = ready
    ? `${me.v < -0.14 ? "R " : ""}${Math.round(Math.abs(me.v) * 3.6)} km/h`
    : "Loading streets…";
  status.textContent = me.wreck
    ? `${me.wreck === "water" ? "Submerged" : "Car destroyed"} · Recovering in ${Math.ceil(3.5 - me.elapsed)}s`
    : waiting
      ? `${events[state.event].name} · ${Math.ceil(state.time / 1000)}s`
      : racing
        ? `${events[state.event].name} · ${Math.round((100 * me.n) / (events[state.event].path.length - 1))}% · ${(-state.time / 1000).toFixed(1)}s`
        : state.event >= 0
          ? `${state.cars.filter((c) => c.n >= 0).length} racing · ${state.results.join(" / ")}`
          : state.results.length
            ? "Results · " + state.results.join(" / ")
            : "";
  if (racing && !waiting && !me.wreck && me.bend) {
    status.textContent +=
      " · " +
      (me.bend.turn > 0 ? "↰ Left" : "↱ Right") +
      " " +
      Math.round(me.bend.distance) +
      " m";
  }
  if (!status.textContent && !racing && ready && !me.wreck) {
    // Surface the first sharp turn before the short starting street ends.
    if (near >= 0 && me.v > 2) {
      const [, corner, next] = events[near].path;
      const dx = corner[0] - x,
        dz = corner[1] - z;
      const forward = dx * Math.sin(me.a) + dz * Math.cos(me.a);
      const turn = Math.atan2(next[0] - corner[0], next[1] - corner[1]) - me.a;
      if (
        forward > 1 &&
        forward < 32 &&
        Math.abs(dx * Math.cos(me.a) - dz * Math.sin(me.a)) < 4 &&
        Math.abs(Math.sin(turn)) > 0.72
      )
        status.textContent =
          (Math.sin(turn) > 0 ? "↰ Left" : "↱ Right") +
          " · " +
          Math.round(forward) +
          " m";
    }
  }
  if (ready && !me.wreck && !(waiting && racing)) guide(me, now);
  else marks = undefined;
  if (
    ready &&
    !me.wreck &&
    !racing &&
    me.damage &&
    Math.abs(me.v) < 0.4 &&
    (pressed.has("ArrowUp") ||
      pressed.has("boost") ||
      pressed.has("touchDrift"))
  )
    status.textContent = "Steer away or hold Brake to reverse";
  map(mini, me);
  if (panel.open && !el("mapInfo").hidden) map(big, me);
}
requestAnimationFrame(frame);
