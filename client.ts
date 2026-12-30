import { localStorage, sessionStorage } from './browser-storage.ts';
import QR from "qrcode";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/archivo-black/latin-400.css";
import { Network, lastSession } from "./net.ts";
import { garage, savedDesign } from "./garage.ts";
import { botDesigns, validDesign } from "./designs.ts";
import { View } from "./view.ts";
import { Motion } from "./motion.ts";
import { TiltSteering } from './tilt.ts';
import { Soundtrack, themes } from "./audio.ts";
import { pulseStatus, raceHud, resetRaceHud } from "./race-hud.ts";
import { pitUpdate, pitClose } from "./pit-ui.ts";
import { suns } from "./sun.ts";
import { closeBreak, cupHud, showBreak } from "./cup-ui.ts";
import { duelTicks, linkTicks, paceDistance } from "./challenges.ts";
import "./mobile.css";
import { drawSplit, splitInput } from "./split.ts";
import { sectors } from "./sectors.ts";
import {
  clamp,
  kartColor,
  secondSeat,
  courseVersion,
  driftTier,
  length,
  point,
  ranking,
  raceTicksLeft,
  battleTicks,
  tracks,
  circuits,
  type Member,
  type State,
} from "./game.ts";
const $ = (id: string) => document.getElementById(id) as HTMLInputElement;
const dialog = (id: string) => document.getElementById(id) as HTMLDialogElement;
const click = (id: string, fn: () => void) => ($(id).onclick = fn);
const show = (id: string, yes = true) => ($(id).hidden = !yes);
const text = (id: string, t: string) => {
  const node = $(id);
  if (node.textContent !== t) node.textContent = t;
};
const tank = location.pathname.includes("/tanks/"),
  key = location.pathname,
  namespace = /^\/games\/kart-(st|dev[123])\/$/.test(key) ? key : '',
  local = {
    getItem: (id: string) => localStorage.getItem(namespace + id),
    setItem: (id: string, value: string) => localStorage.setItem(namespace + id, value),
  };
let net: Network,
  view: View | undefined,
  state: State | undefined,
  watch = "",
  timer = 0,
  owner = false,
  player = false,
  split = false,
  toastTimer = 0,
  logged = false;
const keys = new Set<string>(),
  touch = matchMedia("(pointer:coarse)").matches;
const tilt = new TiltSteering(), tiltBar = $('tiltBar');
let setupShown = false,
  motionAttempt = 0,
  tilting = false;
const pref = [
  "name",
  "scale",
  "motion",
  "showfps",
  "music",
  "fx",
  "control",
  "sens",
];
for (const id of pref) {
  const el = $(id),
    prefKey = tank && id === 'control' ? 'pref:tanks:control' : 'pref:' + id,
    v = local.getItem(prefKey);
  if (v !== null) {
    if (el.type === "checkbox") el.checked = v === "true";
    else el.value = v;
  }
  el.onchange = () => {
    local.setItem(
      prefKey,
      el.type === "checkbox" ? String(el.checked) : el.value,
    );
    if (id === "control") {
      stopMotion();
      if (el.value === "Tilt" && !tank) void enableTilt(false);
    }
    apply();
  };
}
if (!$("name").value)
  $("name").value = "Guest" + Math.floor(100 + Math.random() * 900);
function notice(s: string) {
  text("toast", s);
  show("toast");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => show("toast", false), 4500);
}
function apply() {
  if (view) {
    view.scale = +$("scale").value;
    view.motion = $("motion").checked;
  }
  show("fps", $("showfps").checked);
  document.querySelector("[data-key=Space]")!.textContent =
    $("control").value === "Manual" ? "Go + drift" : "Drift";
  text(
    "how",
    touch
      ? `${tank ? "Touch" : $("control").value} · Settings`
      : "Controls & settings",
  );
  show("sens", $("control").value === "Tilt");
  $("sens").parentElement!.hidden = $("control").value !== "Tilt";
  show("calibrate", $("control").value === "Tilt");
  for (const b of document.querySelectorAll<HTMLElement>("[data-key]"))
    b.hidden =
      (!tank && tilting && $("control").value === "Tilt" &&
        (b.dataset.key === "ArrowLeft" || b.dataset.key === "ArrowRight")) ||
      (b.dataset.key === "ArrowUp" &&
        $("control").value !== "Manual" &&
        !tank) ||
      (tank && b.dataset.key === "Space") ||
      (!tank && !!state && !state.cfg.chaos && b.dataset.key === "KeyE");
}
function row(id: string, a: string, b: string, color?: string) {
  const d = document.createElement("div");
  d.className = "row";
  const l = document.createElement("b"),
    r = document.createElement("span");
  l.textContent = a;
  r.textContent = b;
  if (color) l.style.color = color;
  d.append(l, r);
  $(id).append(d);
  return d;
}
if (tank) {
  text("unit", "hits");
  show("starHelp", false);
  document.body.classList.add("tank");
  text("create", "Host battle");
  text("joinOpen", "Join battle");
  text("start", "Start battle");
  text("configTitle", "Battle setup");
  show("lapField", false);
  document.querySelector("#join h2")!.textContent = "Join battle";
  document.title = "Tideway · Basin Blitz";
  text("tag", "ARENA BATTLE / 02");
  document.querySelector("h1")!.innerHTML = "BASIN<br><em>BLITZ</em>";
  text("desc", "First to 10 hits · 90 second tank battles.");
  show("racing", false);
  text("help", "WASD / arrows to drive · E / gamepad X to fire");
  document.querySelector("[data-key=ArrowDown]")!.textContent = "Back";
  document.querySelector("[data-key=KeyE]")!.textContent = "Fire";
}
tracks.forEach((v, i) => {
  const label = document.createElement("label"),
    radio = document.createElement("input");
  radio.type = "radio";
  radio.name = "circuit";
  radio.value = String(i);
  radio.checked = i === 0;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "-185 -185 370 370");
  const path = document.createElementNS(svg.namespaceURI, "polygon");
  path.setAttribute(
    "points",
    Array.from({ length: 100 }, (_, j) => {
      const p = point((j * length) / 100, i);
      return `${p.x},${p.z}`;
    }).join(" "),
  );
  svg.setAttribute("aria-hidden", "true");
  const flag = document.createElementNS(svg.namespaceURI, "circle");
  flag.setAttribute("cx", String(point(0, i).x));
  flag.setAttribute("cy", String(point(0, i).z));
  flag.setAttribute("r", "23");
  svg.append(path, flag);
  label.append(radio, svg, v);
  const { perk, tip } = circuits[i];
  const describe = () => text("trackTip", `${perk} · ${tip}`);
  radio.onchange = describe;
  if (radio.checked) describe();
  $("track").append(label);
});
apply();
click("how", () => $("gear").click());
for (const id of ["mode", "online"])
  $(id).onchange = () =>
    text(
      "modeHelp",
      $("mode").checked
        ? "Same Wi-Fi · approve drivers on this device."
        : "Play from anywhere · share your room code.",
    );
document
  .querySelectorAll<HTMLButtonElement>(".back")
  .forEach((b) => (b.onclick = () => b.closest("dialog")!.close()));
document.querySelectorAll<HTMLButtonElement>(".exit").forEach(
  (b) =>
    (b.onclick = () => {
      net?.stop();
      location.href = location.pathname;
    }),
);
click("gear", () => {
  keys.clear();
  (document.getElementById("drivingHelp") as HTMLDetailsElement).open = false;
  show("hostRace", !!state && owner && !state.done && !state.cup?.pause);
  text(
    "helpText",
    (state ? "The game keeps running while settings are open. " : "") +
      (tank
        ? "Turn to aim. Hold Fire to shoot repeatedly. A hit stuns you for 0.4s, then gives you 1.1s of protection to move and fire back. First to 10 hits wins."
        : "Steer while holding Drift on the road above 50 km/h. Release at Ready for a short boost or at Gold for a longer one. Your first gold release earns a star. The orange strip shows boost time left. Hold brake after stopping to reverse. Drive through a floating crate for Boost, Shield or Pulse. Look for rift gates and slingshots on the shoulders. The large map marks both shortcuts."),
  );
  document
    .querySelectorAll<HTMLElement>("#settings .exit")
    .forEach((b) => (b.hidden = !net));
  dialog("settings").showModal();
});
for (const [id, type, message] of [
  ["restartRace", "restart", "Restart this race for everyone from the starting grid?"],
  ["backLobby", "lobby", "End the current race and any Cup for everyone and return to the lobby?"],
]) click(id, () => {
  if (!owner || !state || !confirm(message)) return;
  dialog("settings").close();
  net.send({ type, round });
});
dialog("results").oncancel = (e) => e.preventDefault();
let sound: Soundtrack | undefined;
let lastSound = 0;
function enableAudio() {
  if (!("AudioContext" in window)) return;
  sound ??= new Soundtrack(new AudioContext());
  if (sound.audio.state === "suspended")
    void sound.audio.resume().catch(() => {});
}
document.addEventListener("pointerdown", enableAudio);
document.addEventListener("keydown", enableAudio);
function note(freq: number, duration = 0.13) {
  if (sound?.audio.state === "running" && +$("fx").value)
    sound.chime(freq, duration);
}
function mix() {
  sound?.update(
    state,
    view?.focus ?? 0,
    +$("music").value / 100,
    +$("fx").value / 100,
  );
}
setInterval(mix, 50);
document.addEventListener("visibilitychange", () => {
  mix();
  if (window.ondeviceorientation) interruptMotion();
});
screen.orientation?.addEventListener('change', () => {
  if (window.ondeviceorientation) interruptMotion();
  if (steering.open) steeringHelp();
});
const steering = dialog("steering");
$("steeringMode").innerHTML = $("control").innerHTML;
function neutralKey() {
  return innerWidth > innerHeight ? "tilt:landscape" : "tilt:portrait";
}
function offerSteering() {
  if (!touch || tank || setupShown) return;
  setupShown = true;
  $("steeringMode").value = $("control").value;
  steeringHelp();
  steering.showModal();
}
function steeringHelp() {
  const mode = $("steeringMode").value;
  const saved = mode === "Tilt" && local.getItem(neutralKey()) !== null;
  show("recenter", saved);
  text("drive", mode === "Tilt" && !saved ? "Calibrate & continue" : "Continue");
  text("steeringHelp", mode === "Manual" ? "Tap arrows to steer and hold Go to accelerate."
    : mode === "Auto-go" ? "Tap arrows to steer. Acceleration is automatic."
    : saved ? "Use your saved tilt setting or hold your phone straight and recenter."
    : "Hold your phone in your normal driving position, then calibrate.");
}
let motionTimeout = 0;
function interruptMotion() {
  // Before the first sample, keep the setup dialog's availability deadline.
  if (!tilting) return;
  clearTimeout(motionTimeout);
  tilt.reset();
  tilting = false;
  tiltBar.hidden = true;
  text('calibrate','No tilt signal · retry or use touch');
  apply();
  if (!split) sendControls();
}
function stopMotion() {
  clearTimeout(motionTimeout);
  motionAttempt++;
  window.ondeviceorientation = null;
  tilting = false;
  tilt.reset();
  tiltBar.hidden = true;
  text("calibrate", "Enable & calibrate tilt");
}
function selectMode(mode: string) {
  $("control").value = mode;
  local.setItem(tank ? 'pref:tanks:control' : 'pref:control', mode);
  apply();
}
async function enableTilt(recenter: boolean) {
  stopMotion();
  apply();
  const attempt = motionAttempt;
  const status = steering.open ? "steeringHelp" : "calibrate";
  text(status, "Hold steady…");
  try {
    const request = (DeviceOrientationEvent as any).requestPermission;
    if (request && (await request.call(DeviceOrientationEvent)) !== "granted")
      throw Error();
    if (attempt !== motionAttempt) return;
    let axis = "";
    motionTimeout = window.setTimeout(unavailable, 3500);
    window.ondeviceorientation = (e) => {
      if (document.hidden || attempt !== motionAttempt) return;
      const key = neutralKey();
      const raw = key === "tilt:landscape" ? e.beta : e.gamma;
      if (raw === null || !Number.isFinite(raw)) return;
      clearTimeout(motionTimeout);
      motionTimeout = window.setTimeout(interruptMotion, 500);
      const degrees = screen.orientation?.angle ?? window.orientation ?? 0;
      const rotation = key === 'tilt:landscape' ? (degrees===270 || degrees===-90 ? 270 : 90) : degrees===180 ? 180 : 0;
      const now = performance.now();
      if (axis !== key) {
        const saved = local.getItem(key);
        const sign = rotation === 270 || rotation === 180 ? -1 : 1;
        const zero = (!axis && recenter) || saved === null ? raw * sign : Number(saved);
        local.setItem(key, String(zero));
        tilt.sample(now,zero*sign,zero*sign,rotation,+$('sens').value);
        axis = key;
      }
      const turn = tilt.sample(now,e.gamma,e.beta,rotation,+$('sens').value)!;
      tiltBar.style.setProperty('--lean',`${Math.round(turn*100)}%`);
      if (!tilting) {
        tilting = true;
        tiltBar.hidden = false;
        selectMode("Tilt");
        text("calibrate", "Recenter tilt");
        steering.close();
      }
      if (!split && performance.now() - lastSent >= 16) sendControls();
    };
  } catch {
    unavailable();
  }
  function unavailable() {
    if (attempt !== motionAttempt) return;
    stopMotion();
    if (steering.open) text(status, "Tilt unavailable. Choose Auto-go or Manual.");
    else text(status, "Tilt unavailable · use touch");
    apply();
  }
}
$("steeringMode").onchange = () => {
  stopMotion();
  steeringHelp();
};
steering.oncancel = (e) => e.preventDefault();
click("drive", () => {
  if ($("steeringMode").value === "Tilt") return void enableTilt(false);
  stopMotion();
  selectMode($("steeringMode").value);
  steering.close();
});
click("recenter", () => void enableTilt(true));
click("calibrate", () => void enableTilt(true));
window.onkeydown = (e) => {
  if (document.querySelector("dialog[open]") || !state) return;
  if (split && (e.code.startsWith("Arrow") || e.code === "Enter")) e.preventDefault();
  keys.add(e.code);
  if (!e.repeat) sendControls();
  if (e.code === "KeyM") expandMap(true);
  if (e.code === "Escape") $("gear").click();
  if (e.code === "Space") e.preventDefault();
};
window.onkeyup = (e) => {
  keys.delete(e.code);
  sendControls();
  if (e.code === "KeyM") expandMap(false);
};
const fingers = new Map<number, HTMLButtonElement>();
const buttons = Array.from(
  document.querySelectorAll<HTMLButtonElement>("[data-key]"),
);
function syncPad() {
  sendControls();
  const held = new Set(fingers.values());
  for (const button of buttons)
    button.classList.toggle("held", held.has(button));
}
window.onblur = () => {
  keys.clear();
  fingers.clear();
  syncPad();
};
function expandMap(open: boolean) {
  $("map").classList.toggle("big", open);
  $("map").setAttribute("aria-expanded", String(open));
  show("mapKey", open && !tank);
}
click("map", () => expandMap(!$("map").classList.contains("big")));
$("map").onkeydown = (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    $("map").click();
  }
};
buttons.forEach((b) => {
  b.onpointerdown = (e) => {
    b.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, b);
    syncPad();
  };
  b.onpointermove = (e) => {
    if (!fingers.has(e.pointerId)) return;
    const target = document.elementFromPoint(e.clientX, e.clientY);
    if (
      target instanceof HTMLButtonElement &&
      target.parentElement === b.parentElement &&
      target.dataset.key
    ) {
      fingers.set(e.pointerId, target);
      syncPad();
    }
  };
  b.onlostpointercapture =
    b.onpointercancel =
    b.onpointerup =
      (e: PointerEvent) => {
        fingers.delete(e.pointerId);
        syncPad();
      };
});
function input() {
  const pressed = new Set(
    Array.from(fingers.values(), (button) => button.dataset.key),
  );
  if (pressed.has("Space") && !tank && $("control").value === "Manual")
    pressed.add("ArrowUp");
  const pad = navigator.getGamepads?.()[0],
    axis = pad?.axes[0] || 0,
    press = (a: string, b: string) =>
      Number(pressed.has(a) || keys.has(a) || keys.has(b)),
    btn = (i: number) => pad?.buttons[i]?.value || 0;
  const turn =
    press("ArrowRight", "KeyD") - press("ArrowLeft", "KeyA") ||
    (Math.abs(axis) > 0.11 ? axis : $("control").value === "Tilt" ? tilt.read(performance.now()) : 0);
  const gas = press("ArrowDown", "KeyS")
    ? -1
    : press("ArrowUp", "KeyW") ||
      btn(7) - btn(6) ||
      (touch && !tank && !pad && $("control").value !== "Manual" ? 1 : 0);
  return {
    type: "input",
    turn,
    gas,
    drift: pressed.has("Space") || keys.has("Space") || !!btn(0),
    fire: pressed.has("KeyE") || keys.has("KeyE") || !!btn(2),
  };
}
const drifting = [false, false];
let lastInput = "",
  lastSent = 0;
function sendControls() {
  if (!state || state.done || state.cup?.pause || !player) return;
  const seats = split ? splitInput(keys, $("splitPads").value) : undefined,
    u = seats ?? input(),
    signature = JSON.stringify(u),
    now = performance.now();
  if (signature === lastInput && now - lastSent < 100) return;
  drifting[0] = u.drift;
  drifting[1] = seats?.second.drift ?? false;
  net.send(u);
  lastInput = signature;
  lastSent = now;
}
setInterval(sendControls, 33);
let quick = false;
let syncedDesign = false;
const botKey = (i: number) => `pref:kart-bot-${i}`;
function preferredBots() {
  return botDesigns().map((fallback, i) => {
    const raw = local.getItem(botKey(i));
    return raw !== null && validDesign(+raw) ? +raw : fallback;
  });
}
function saveLook(code: number, bot?: number) {
  if (bot !== undefined) local.setItem(botKey(bot), String(code));
  if (!$("lobby").hidden) net.send({ type: "design", code, bot });
}
show("garageHome", !tank);
click("garageHome", () => garage(savedDesign() ?? 0, preferredBots(), saveLook));
function connect(m: any) {
  syncedDesign = false;
  show("garageLobby", false);
  net?.stop();
  net = new Network(event);
  show("intro", false);
  show("lobby");
  show("scan", false);
  for (const id of ["role", "ready", "start", "copy", "watch", "revoke", "qr"])
    show(id, false);
  text("status", "Connecting…");
  net.connect({ name: $("name").value, ...m });
}
click("create", () => dialog("config").showModal());
$("splitPads").value = local.getItem("pref:splitPads") || "second";
function padStatus() {
  const count = Array.from(navigator.getGamepads?.() ?? []).filter(Boolean).length;
  text("padStatus", count ? `${count} controller${count === 1 ? "" : "s"} detected` : "Press a controller button to connect, or share the keyboard.");
}
window.addEventListener("gamepadconnected", padStatus);
window.addEventListener("gamepaddisconnected", padStatus);
click("splitSetup", () => {
  padStatus();
  dialog("splitDialog").showModal();
});
$("splitForm").onsubmit = e => {
  e.preventDefault();
  local.setItem("pref:splitPads", $("splitPads").value);
  local.setItem("pref:secondName", $("secondName").value);
  net.send({ type: "split", enabled: true, name: $("secondName").value });
  dialog("splitDialog").close();
};
click("splitRemove", () => {
  net.send({ type: "split", enabled: false });
  dialog("splitDialog").close();
});
$("races").onchange = () => show("cupSetup", +$("races").value > 1);
let publicGrid = false, countdown = 0;
const publicLobby = dialog("publicLobby");
show("publicOpen", !tank);
if (!tank) $("quick").textContent = "Solo vs bots";
tracks.forEach((name, i) => $("publicTrack").append(new Option(name, String(i))));
function matchGrid(selection: { code?: string; track?: number } = {}) {
  publicLobby.close();
  // Public grids start on a server deadline, without a Ready button.
  offerSteering();
  const join = () => connect({ type: "match", ...selection });
  if (steering.open) steering.addEventListener("close", join, { once: true });
  else join();
}
click("autoJoin", () => matchGrid());
click("openGrid", () => matchGrid({ track: +$("publicTrack").value }));
click("practice", () => net.send({ type: "practice" }));
click("findNext", () => {
  net.stop();
  sessionStorage.setItem(key + "match", "1");
  location.replace(key);
});
click("publicOpen", () => {
  publicLobby.showModal();
  const controller = new AbortController();
  let refresh = 0;
  publicLobby.onclose = () => {
    controller.abort();
    clearTimeout(refresh);
  };
  async function loadRooms() {
    try {
      const response = await fetch("api/rooms", { signal: controller.signal });
      if (!response.ok) throw Error();
      const rooms = await response.json();
      text("publicStatus", rooms.length ? "Open grids · select to join" : "No open grids yet. Auto join starts one.");
      const list = $("publicList");
      const codes = new Set(rooms.map((r: {code: string}) => r.code));
      for (const child of Array.from(list.children))
        if (!codes.has(child.id.slice(5))) child.remove();
      for (const {code, track, players, seconds} of rooms) {
        const id = "grid-" + code;
        if (!document.getElementById(id)) {
          const button = document.createElement("button");
          button.id = id;
          button.className = "wide";
          button.onclick = () => matchGrid({ code });
          list.append(button);
        }
        text(id, tracks[track] + " · " + players + "/8 · " + seconds + "s →");
      }
    } catch {
      if (controller.signal.aborted) return;
      text("publicList", "");
      text("publicStatus", "Room list unavailable · retrying…");
    }
    if (!controller.signal.aborted) refresh = window.setTimeout(loadRooms, 2500);
  }
  void loadRooms();
});
click("quick", () => {
  quick = true;
  connect({
    type: "create",
    local: true,
    cfg: { track: 0, laps: 1, bots: 5, difficulty: 1, chaos: true },
  });
});
click("joinOpen", () => {
  $("joinName").value = $("name").value;
  dialog("joinPanel").showModal();
  $("code").focus();
});
$("setup").onsubmit = (e) => {
  e.preventDefault();
  dialog("config").close();
  const hello = {
    type: "create",
    local: $("mode").checked,
    stream: $("stream").checked,
    cfg: {
      track: Number(
        document.querySelector<HTMLInputElement>("input[name=circuit]:checked")!
          .value,
      ),
      laps: tank ? 1 : +$("laps").value,
      races: tank ? 1 : +$("races").value,
      vote: $("decisions").value === "vote",
      lapBreaks: $("lapBreaks").checked,
      bots: +$("bots").value,
      difficulty: ($("difficulty") as unknown as HTMLSelectElement)
        .selectedIndex,
      chaos: !tank && $("rules").checked,
    },
  };
  if (hello.local) local.setItem(key + "last", JSON.stringify(hello));
  connect(hello);
};
show("restart", !!local.getItem(key + "last"));
click("restart", () => connect(JSON.parse(local.getItem(key + "last")!)));
$("join").onsubmit = (e) => {
  e.preventDefault();
  dialog("joinPanel").close();
  $("name").value = $("joinName").value;
  $("name").dispatchEvent(new Event("change"));
  const code = $("code").value.trim().toUpperCase();
  const previous = lastSession();
  connect(previous?.code === code ? previous : { type: "join", code });
};
for (const type of ["role", "ready", "start", "again"])
  click(type, () => net.send({ type }));
function localReplay() {
  return !tank && owner && player && !!net.room &&
    [...net.room.people.values()].every(p => p.id === net.id || p.localTo === net.id);
}
function resultActions() {
  const replay = localReplay();
  show("replay", replay);
  show("again", owner);
  $("again").classList.toggle("primary", !replay);
  text("reminder", owner ? "" : "Waiting for the host to open the next round.");
  show("reminder", !owner && !publicGrid);
  show("findNext", publicGrid);
}
click("replay", () => {
  if (!state?.done || !localReplay()) return;
  // The local host processes the lobby reset synchronously, including readiness.
  net.send({ type: "again" });
  net.send({ type: "start" });
});
const link = (viewer = false) =>
  location.origin + key + "#" + net.code + (viewer ? "/" + watch : "");
async function copy(s: string) {
  try {
    await navigator.clipboard.writeText(s);
    notice("Copied");
  } catch {
    prompt("Copy link", s);
  }
}
click("copy", () => copy(link()));
click("qr", () => {
  const source = document.querySelector<HTMLCanvasElement>("#qr")!;
  const zoom = dialog("inviteZoom").querySelector("canvas")!;
  zoom.width = source.width;
  zoom.height = source.height;
  zoom.getContext("2d")!.drawImage(source, 0, 0);
  dialog("inviteZoom").showModal();
});
$("qr").onkeydown = e => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    $("qr").click();
  }
};
click("watch", () => copy(link(true)));
click("revoke", () => {
  net.pipe({ type: "revoke" });
  net.stream = false;
  show("watch", false);
  show("revoke", false);
});
click("cam", () => {
  if (view && state) view.mode = (view.mode + 1) % (state.cars.length + 2);
});
let round = 0;
let resuming = false;
function advanceRound(next: number, seamless = false) {
  if (next <= round) return;
  const renderer = seamless ? view?.renderer : undefined;
  round = next;
  resuming = false;
  dialog("settings").close();
  keys.clear();
  fingers.clear();
  lastInput = "";
  drifting.fill(false);
  dialog("results").close();
  closeBreak();
  cancelAnimationFrame(timer);
  view?.dispose(seamless);
  state = view = undefined;
  if (!seamless) show("lobby");
  syncPad();
  show("home", !seamless);
  show("stage", seamless);
  expandMap(false);
  return renderer;
}
function lapCount(laps: number) {
  return `${laps} lap${laps === 1 ? "" : "s"}`;
}
let reconnecting = false;
function connectionStatus(offline: boolean, code: string) {
  if (reconnecting === offline) return;
  reconnecting = offline;
  if (offline) {
    const actions = document.querySelectorAll<HTMLButtonElement>(
      "#lobby button:not(.exit), #hostRace button, #again, #splitSave, #splitRemove, #cast, #poll, #nextRace, #endCup",
    );
    for (const action of actions) {
      if (action.disabled) continue;
      action.dataset.offline = "";
      action.disabled = true;
    }
    const message = `Reconnecting to ${code}…`;
    text("waiting", message);
    notice(message);
    clearTimeout(toastTimer);
  } else {
    for (const action of document.querySelectorAll<HTMLButtonElement>("button[data-offline]")) {
      delete action.dataset.offline;
      action.disabled = false;
    }
    lastInput = "";
    notice(`Reconnected to ${code}`);
  }
}
function event(m: any) {
  switch (m.type) {
    case "reconnecting":
      connectionStatus(true, m.code);
      break;
    case "welcome":
      publicGrid = !!m.publicGrid;
      watch = m.watch;
      show("watch", !!watch);
      show("revoke", !!watch);
      text("kind", publicGrid ? "PUBLIC RACE" : m.viewer ? "WATCHING" : m.local ? "LOCAL PARTY" : "ONLINE");
      text("invite", m.viewer ? "Broadcast" : m.code);
      text(
        "info",
        `${tank ? "Basin Blitz" : tracks[m.cfg.track] + " · " + lapCount(m.cfg.laps) + " · " + (m.cfg.chaos ? "Chaos" : "Competitive")} · ${m.cfg.bots} bot slot${m.cfg.bots === 1 ? "" : "s"}`,
      );
      if (!m.viewer) {
        show("scan");
        text(
          "scan",
          m.local ? "Same Wi-Fi · scan to join" : "Scan to join from anywhere",
        );
        show("copy");
        show("qr");
        void QR.toCanvas($("qr"), link(), { width: 336, margin: 4 });
      }
      text(
        "status",
        m.viewer ? "Waiting for broadcast…" : "Waiting for host approval…",
      );
      break;
    case "request": {
      pitClose();
      const d = document.createElement("div");
      d.textContent = m.name + " wants to join. ";
      for (const ok of [true, false]) {
        const b = document.createElement("button");
        b.textContent = ok ? "Accept" : "Decline";
        b.onclick = () => {
          d.remove();
          if (ok) net.approve(m.id).catch(() => notice("Connection failed"));
          else net.pipe({ type: "reject", to: m.id });
        };
        d.append(b);
      }
      $("requests").append(d);
      setTimeout(() => d.remove(), 40000);
      break;
    }
    case "room": {
      if (m.round < round || (state && !m.active && m.round === round)) return;
      connectionStatus(false, net.code);
      advanceRound(m.round);
      if (!tank && !m.active) {
        const index = m.cfg.track;
        const course = circuits[index];
        document.body.dataset.circuit = String(index);
        const briefing = $("briefing");
        briefing.querySelector("svg")?.remove();
        briefing.prepend(document.querySelectorAll("#track svg")[index].cloneNode(true));
        text("perk", `${course.name} · ${course.perk}`);
        text("driveTip", `${course.tip} ◆ ${sectors[index].hint} for turbo.`);
        text("worldMusic", `♫ ${themes[index].title} · ${themes[index].bpm} BPM`);
        show("briefing");
      }
      owner = !publicGrid && m.owner === net.id;
      show("hostRace", owner && !!state && !state.done && !state.cup?.pause);
      const people = m.people as Member[],
        me = people.find((p) => p.id === net.id);
      if (m.arcade && !tank && !publicGrid)
        pitUpdate(m.arcade, people, net.id, (move) => net.send(move));
      text("roster", "");
      const drivers = people.filter((p) => p.play),
        bots = Math.min(8 - drivers.length, m.cfg.bots);
      const partner = people.find(p => p.localTo === net.id);
      if (me?.play && !partner) offerSteering();
      show("splitSetup", !tank && owner && !!me?.play && !m.active);
      $("splitSetup").disabled = !partner && drivers.length >= 8;
      text("splitSetup", partner ? "Split · On" : "Split screen");
      show("splitRemove", !!partner);
      text("splitSave", partner ? "Save controls" : "Add second driver");
      if (!dialog("splitDialog").open)
        $("secondName").value = partner?.name ?? local.getItem("pref:secondName") ?? "Player 2";
      show("garageLobby", !tank && !!me && !m.active);
      if (!tank && me && !m.active) {
        const index = Math.max(0, drivers.indexOf(me));
        click("garageLobby", () => garage(me.design ?? savedDesign() ?? index % 3,
          owner ? m.designs.slice(0, bots) : [], saveLook));
        // The LAN host receives its own room update synchronously. Queue saves
        // before Quick Play's start, once per connection, to avoid re-entry.
        if (!syncedDesign) {
          syncedDesign = true;
          const mine = savedDesign();
          const connection = net;
          queueMicrotask(() => {
            if (net !== connection) return;
            if (mine !== undefined && me.design !== mine) net.send({ type: "design", code: mine });
            if (owner) preferredBots().slice(0, m.cfg.bots).forEach((code, bot) => {
              if (m.designs[bot] !== code) net.send({ type: "design", code, bot });
            });
          });
        }
      }
      const waiting = drivers.filter((p) => p.id !== m.owner && !p.ready);
      text(
        "capacity",
        `${m.cfg.races > 1 ? `Party Cup · ${m.cfg.races} races · ` : ""}${drivers.length}/8 players · ${bots} ${bots === 1 ? "bot" : "bots"}`,
      );
      if (m.cfg.races > 1)
        text(
          "info",
          `${tracks[m.cfg.track]} · ${lapCount(m.cfg.laps)} each · ${m.cfg.vote ? "Driver votes" : "Host decides"}`,
        );
      text(
        "status",
        net.viewer
          ? "Live broadcast"
          : tank
            ? "Battle lineup"
            : "Starting grid",
      );
      const full = drivers.length === 8 && !me?.play;
      text(
        "waiting",
        net.viewer
          ? "Waiting for the host to start."
          : owner
            ? waiting.length
              ? `Waiting for ${waiting.map((p) => p.name).join(", ")} to ready up.`
              : !drivers.length && !bots
                ? "Add a player or switch to Play."
                : partner
                  ? "Split screen ready · P1: WASD · P2: arrows"
                  : me?.play
                    ? "Ready to start. Choose Spectate for TV mode."
                    : "TV mode · You control the start."
            : !me?.play
              ? full
                ? "Grid full · spectating"
                : "Watching · select Play to join the grid."
              : me.ready
                ? "Ready · waiting for the host."
                : "Press Ready when you’re set.",
      );
      for (const p of people)
        row(
          "roster",
          (p.play
            ? String(drivers.indexOf(p) + 1).padStart(2, "0") + "  "
            : "") +
            p.name +
            (p.id === net.id ? " · You" : p.localTo ? " · P2" : "") +
            (m.trophies?.[p.id] ? ` · 🏆 ${m.trophies[p.id]}` : ""),
          (!p.play ? "TV · " : "") +
            (publicGrid ? "Ready" : p.id === m.owner ? "Host" : p.ready ? "Ready" : "Waiting"),
          kartColor(p, drivers.indexOf(p)),
        );
      show("role", !publicGrid && !!me && !partner);
      $("role").disabled = full;
      text("role", me?.play ? "Spectate" : "Play");
      show("ready", !publicGrid && !!me && !owner && !!me.play);
      text("ready", me?.ready ? "Unready" : "Ready");
      show("start", owner);
      $("start").disabled =
        people.some((p) => p.play && p.id !== m.owner && !p.ready) ||
        (!m.cfg.bots && !people.some((p) => p.play));
      clearInterval(countdown);
      show("practice", publicGrid && !m.active && drivers.length === 1);
      if (publicGrid && !m.active) {
        text("info", tracks[m.cfg.track] + " · 1 lap · Chaos");
        text("status", drivers.length === 1 ? "Looking for drivers…" : "Match found");
        text("waiting", drivers.length === 1 ? "Waiting for drivers. Bots fill empty seats." : "Get ready! Bots fill empty seats.");
        const deadline = performance.now() + m.publicWait;
        const update = () => {
          const left = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
          text("capacity", `Starts in ${left}s · ${drivers.length}/8 players · ${bots} ${bots === 1 ? "bot" : "bots"}`);
        };
        update();
        countdown = window.setInterval(update, 250);
      }
      if (state?.done) resultActions();
      if (quick && owner) {
        quick = false;
        const start = () => net.send({ type: "start" });
        if (steering.open) steering.addEventListener("close", start, { once: true });
        else queueMicrotask(start);
      }
      break;
    }
    case "tick":
      view?.update(m.state);
      break;
    case "state": {
      if (m.round < round) return;
      const renderer = advanceRound(m.round, true);
      const g = m.state as State;
      if (!g || (state && g.t < state.t)) return;
      if ((g.cup?.stage ?? 0) < (state?.cup?.stage ?? 0)) return;
      if (!state) {
        clearInterval(countdown);
        dialog("splitDialog").close();
        dialog("inviteZoom").close();
        dialog("garage").close();
        pitClose();
        dialog("settings").close();
        show("lineGame", false);
        show("cupLaunch", false);
        hud = 0;
        show("challenge", false);
        lastStars = g.cars.find((c) => c.id === net.id)?.score ?? 0;
        lastSun = g.cars.find((c) => c.id === net.id)?.sun ?? 0;
        sunUntil = 0;
        resetRaceHud();
        lastSound = g.cueId ?? 0;
        text("raceTrack", "");
        document.body.dataset.circuit = String(g.cfg.track);
        show("stage");
        show("home", false);
        player = g.cars.some((c) => c.id === net.id);
        split = player && g.cars.some(c => c.id === secondSeat(net.id));
        awaitingLaunch = player && !tank && !split && g.t <= 0;
        $("stage").classList.toggle("split",split);
        show("splitHud",split);
        $("stage").classList.toggle("tv", !player);
        show("cam", !player);
        show("speed");
        show("telemetry", player && !tank);
        show("progress", !tank);
        show("item", g.cfg.chaos);
        show("pad", touch && player && !split);
        view = new View(
          $("view") as unknown as HTMLCanvasElement,
          $("map") as unknown as HTMLCanvasElement,
          g,
          !!net.room,
          renderer,
        );
        state = g;
        apply();
        timer = requestAnimationFrame(frame);
        navigator.wakeLock?.request("screen").catch(() => {});
      }
      if (g.done) show("telemetry", false);
      if (g.cup && (g.done || g.cup.pause)) {
        if (!dialog("cupBreak").open) {
          view!.update(g);
          view!.render(performance.now(), net.id);
          keys.clear();
          fingers.clear();
          syncPad();
          dialog("settings").close();
          expandMap(false);
          note(960);
        }
        state = g;
        showBreak(g, net.id, owner, round, (m) => net.send(m));
        return;
      }
      if (dialog("cupBreak").open) {
        closeBreak();
        view!.timeline = new Motion(!!net.room);
        lastInput = "";
      }
      if (resuming && !g.cup?.resume) view!.timeline = new Motion(!!net.room);
      resuming = !!g.cup?.resume;
      if ((tank && g.event !== state?.event) || (g.t <= 0 && g.t % 60 === 0))
        note(g.t === 0 ? 880 : 440);
      state = g;
      view?.update(g);
      if (g.done) {
        const order = ranking(g),
          best = order[0];
        text("finishTitle", tank ? "Battle results" : "Finish line");
        text(
          "winner",
          tank && best.score === order[1]?.score
            ? "Draw"
            : tank || best.finish
              ? `${best.name} wins`
              : "Time up",
        );
        text("podium", "");
        order.slice(0, 3).forEach((c, i) => {
          if (tank || c.finish)
            row("podium", c.name, `#${i + 1}`, kartColor(c, g.cars.indexOf(c)));
        });
        text("scores", "");
        const self = g.cars.find((c) => c.id === net.id);
        if (!tank && self) {
          const result = self.finish ? `P${order.indexOf(self) + 1} of ${order.length}` : "DNF";
          const bestLap = self.bestLap && g.cfg.laps > 1 ? ` · Best lap ${(self.bestLap / 60).toFixed(2)}s` : "";
          text("finishTitle", `${tracks[g.cfg.track]} · ${result}${bestLap}`);
        }
        show("medals", !!self?.side && !!self.finish);
        if (self?.side && self.finish) {
          text(
            "sunResult",
            self.sun === 7
              ? "☀ Sun Run complete · Gold trail"
              : `☀ Sun Run · ${suns(self.sun)}/3 arches`,
          );
          const awards = [
            self.side.link === linkTicks &&
              (self.side.solo ? "Clean line" : "Team link"),
            self.side.outcome === "win" &&
              (self.side.solo ? "Pace ace" : "Breakaway"),
            self.side.drift && "Gold drift",
          ].filter(Boolean);
          text(
            "medals",
            awards.length
              ? `★ ${self.score} / 3 · ${awards.join(" · ")}${self.score === 3 ? " · Gold topper!" : ""}`
              : "★ Next run: stay close to another kart for 2s or release a 75% drift.",
          );
        }
        show("sunResult", !!self?.side && !!self.finish);
        order.forEach((c, i) => {
          const seat = c === self ? (split ? "P1" : "You") : c.id === secondSeat(net.id) ? "P2" : "";
          const score = row(
            "scores",
            `${i + 1}. ${c.name}${seat ? ` · ${seat}` : ""}`,
            tank
              ? `${c.score} hits`
              : c.finish
                ? `★ ${c.score} · ${(c.finish / 60).toFixed(2)}s`
                : "DNF",
            kartColor(c, g.cars.indexOf(c)),
          );
          if (seat) score.classList.add("localSeat");
        });
        resultActions();
        dialog("settings").close();
        if (!dialog("results").open) dialog("results").showModal();
        note(960);
      }
      break;
    }
    case "notice":
      notice(m.text);
      break;
    case "error":
      sessionStorage.setItem(key + "notice", m.error);
      location.replace(location.pathname);
      break;
  }
}
let awaitingLaunch = false;
let hud = 0,
  lastSun = 0,
  sunUntil = 0,
  lastStars = 0;
function objective(g: State, car: State["cars"][number]) {
  const s = car.side;
  if (s)
    text("sunCount", car.sun === 7 ? "☀ Gold trail" : `☀ ${suns(car.sun)}/3`);
  show("challenge", !!s && player && !car.finish && g.t >= 0 && !awaitingLaunch);
  if (!s || !player || g.t < 0) return;
  const banner = $("challenge");
  let mode = "gold",
    progress = 0;
  let label = !s.drift ? "Drift to 75%" : "Gold drift ✓";
  if (s.solo && !s.outcome) {
    if (s.link < linkTicks) {
      label = "On road · 108+ km/h";
      progress = s.link / linkTicks;
    } else {
      const left = Math.ceil(paceDistance - (car.s - s.base));
      label =
        left > 0
          ? `${left}m in ${Math.ceil((s.until - g.t) / 60)}s`
          : "Pace target hit";
      progress = (s.until - g.t) / duelTicks;
    }
  } else if (s.partner >= 0) {
    mode = "team";
    label = `Stay close · ${g.cars[s.partner].name}`;
    progress = s.link / linkTicks;
  } else if (s.rival >= 0) {
    mode = "rival";
    const rival = g.cars[s.rival];
    const gap = Math.round(car.s - s.base - (rival.s - rival.side!.base));
    label = `${Math.ceil((s.until - g.t) / 60)}s · ${gap > 0 ? "+" : ""}${gap}m vs ${rival.name}`;
    if (g.t < s.until - duelTicks + 60) label = "Gain ground! 6s";
    progress = (s.until - g.t) / duelTicks;
  } else if (s.outcome && g.t < s.until) {
    label = s.solo
      ? s.outcome === "win"
        ? "Pace ace!"
        : "Pace missed"
      : {
          win: "Breakaway won!",
          loss: "Rival wins",
          tie: "Dead heat",
          void: "Rival left",
        }[s.outcome];
  } else if (!s.outcome && g.cars.length > 1 && g.t < 420) {
    mode = "team";
    label = "Pair up · 2s close";
  } else if (s.drift) label = car.score === 3 ? "Gold topper!" : "Gold drift ✓";
  banner.dataset.mode = mode;
  banner.style.setProperty("--fill", `${clamp(progress, 0, 1) * 100}%`);
  text("stars", `★ ${car.score}`);
  if ((car.sun ?? 0) !== lastSun) {
    lastSun = car.sun ?? 0;
    sunUntil = g.t + 85;
    note(lastSun === 7 ? 1568 : 988, 0.32);
  }
  if (g.t < sunUntil && s.rival < 0 && s.partner < 0) {
    label = lastSun === 7 ? "☀ Gold trail!" : `☀ Sun Run · ${suns(lastSun)}/3`;
  }
  if (g.cues.some(e => e.who === car.id && e.kind === "sector" && g.t - e.t < 72)) {
    label = "◆ Sector turbo!";
    banner.dataset.mode = "team";
    banner.style.setProperty("--fill", "100%");
  }
  text("mission", label);
  if (car.score > lastStars) {
    note(1318, 0.28);
    if (
      !$("motion").checked &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      $("stars").animate(
        [{ transform: "scale(1.35)" }, { transform: "scale(1)" }],
        { duration: 380 },
      );
  }
  lastStars = car.score;
}
function frame(now: number) {
  if (!view || !state) return;
  if (state.cup?.pause) {
    timer = requestAnimationFrame(frame);
    return;
  }
  if (state.cup && state.done) return;
  view.render(now, net.id);
  if (now - hud > 100) {
    hud = now;
    $("message").classList.toggle("count", state.t < 45);
    const g = view.frameState,
      order = ranking(g),
      c = g.cars[view.focus];
    const ticksLeft = tank ? Infinity : raceTicksLeft(g);
    const countdown = ticksLeft <= 1201 ? Math.max(1, Math.ceil((ticksLeft - 1) / 60)) : 0;
    if (split) drawSplit(g,net.id,order,drifting,countdown);
    if (!tank) {
      const waiting = !!c.finish;
      show("speed", !waiting);
      show("telemetry", player && !waiting && !state.done);
      show("pad", touch && player && !split && !waiting);
      $("raceTrack").classList.toggle("closing", !!countdown);
      text("raceTrack", countdown
        ? `${waiting ? "Time left" : "Finish in"} ${countdown}s`
        : g.cup ? `Cup ${g.cup.race}/${g.cup.total}` : tracks[g.cfg.track]);
    }
    text("place", `P${order.indexOf(c) + 1}`);
    raceHud(g, c, player, touch, drifting[0]);
    cupHud(g, c);
    const resume = state.cup?.resume ?? 0;
    show("cupLaunch", !!state.cup && (state.t < 0 || resume > 0));
    if (state.cup)
      text(
        "cupLaunch",
        `${tracks[g.cfg.track]} · ${state.cup.launch || "Steer through 3 rows for turbo"}`,
      );
    if (Math.abs(c.v) > 0.1 || c.finish || g.done) awaitingLaunch = false;
    objective(g, c);
    for (const cue of g.cues ?? []) {
      if (cue.id <= lastSound) continue;
      lastSound = cue.id;
      if (sound && (cue.who === c.id || (split && cue.who === secondSeat(net.id))) && g.t - cue.t < 36 && +$("fx").value)
        sound.cue(cue.kind);
    }
    $("progress").style.setProperty(
      "--progress",
      clamp((c.s / (g.cfg.laps * length)) * 100, 0, 100) + "%",
    );
    const tier = driftTier(c);
    let feedback = tank
      ? ""
      : c.finish
        ? "Finished · " + (c.finish / 60).toFixed(2) + "s"
        : g.t < 0
          ? +$("music").value ? `♫ ${themes[g.cfg.track].title}` : tracks[g.cfg.track]
          : c.stun > 0
            ? g.t < (c.run?.slowedUntil ?? 0)
              ? "Heavy start"
              : c.run && g.t < c.run.until && c.run.notice.startsWith("Miss")
                ? "Missed row"
                : "Pulse hit"
            : c.braking
              ? c.v < 0
                ? "Reverse"
                : "Braking"
              : c.flight?.kind === "bore"
                ? ""
              : c.flight
                ? "Airborne"
                : Math.abs(c.x) > 9
                  ? "Shoulder"
                  : tier === "gold"
                    ? "Release for gold!"
                    : tier === "ready"
                      ? "Release for boost"
                      : c.boost > 0
                        ? "Boost"
                        : c.shield > 0
                          ? `Shield · ${Math.ceil(c.shield / 60)}s`
                          : touch && c.item === "Pulse"
                            ? `Pulse · ${pulseStatus(g, c)}`
                            : "";
    if (awaitingLaunch) {
      if (navigator.getGamepads?.()[0]) feedback = "Hold RT / R2 to accelerate";
      else if (!touch) feedback = "Hold W or ↑ to accelerate";
      else if ($("control").value === "Manual") feedback = "Hold Go to accelerate";
    }
    // Keep actionable drift guidance; suppress redundant status while a
    // pickup, route or impact already explains the same moment.
    const urgent = c.finish || c.stun > 0 || c.braking || tier !== "idle";
    if (g.cfg.track === 2 && !$("route").hidden && $("route").dataset.kind === "sector" && tier !== "idle")
      feedback = "Keep drifting";
    show(
      "feedback",
      !!feedback && (!!urgent || ($("raceCue").hidden && $("route").hidden)),
    );
    text("feedback", feedback);
    text("driver", c.name);
    $("place").style.color = kartColor(g.cars[view.focus], view.focus);
    text("item", c.item || "Empty");
    $("item").classList.toggle("loaded", !!c.item);
    if (!tank)
      document.querySelector("[data-key=KeyE]")!.textContent = c.item || "Item";
    text(
      "lap",
      tank
        ? `${Math.ceil((battleTicks - Math.max(0, g.t)) / 60)}s`
        : `Lap ${clamp(1 + Math.floor(c.s / length), 1, g.cfg.laps)}/${g.cfg.laps}`,
    );
    text(
      "fps",
      view.fps ? `${view.fps} fps · max ${view.worst} ms` : "Measuring…",
    );
    text(
      "cam",
      view.mode === 0
        ? player
          ? "Chase"
          : "Auto"
        : view.mode === 1
          ? "Map"
          : "Follow",
    );
    text(
      "board",
      player
        ? ""
        : order
            .map(
              (c, i) => `${i + 1} ${c.name} ${tank ? c.score : `★${c.score}`}`,
            )
            .join("\n"),
    );
    text(
      "message",
      resume > 0
        ? `Resume · ${Math.ceil(resume / 60)}`
        : g.t < 0
          ? String(Math.ceil(-g.t / 60))
          : g.t < 45
            ? "GO!"
            : g.until > g.t && (!player || tank || g.event.includes("finished"))
              ? g.event
              : "",
    );
    text("velocity", String(tank ? c.score : Math.round(Math.abs(c.v) * 3.6)));
    if (tank) {
      text("unit", `/ 10 hits · ${c.stun ? "Stunned" : c.cool ? "Reloading" : c.immunity ? "Protected" : "Ready"}`);
      $("speed").classList.toggle("stunned", c.stun > 0);
    }
  }
  if (!state.done) timer = requestAnimationFrame(frame);
}
async function profile() {
  const p = await (await fetch("api/profile")).json();
  logged = !!p.user;
  show("signed", logged);
  show("login", !logged && p.enabled);
  text(
    "history",
    logged
      ? `${p.user.name} · ${p.stats.races} finishes · ${p.stats.wins || 0} wins ${p.stats.wins > 0 ? "★ First victory" : ""}${tank ? "" : ` · ★ ${p.stats.stars || 0} race stars`}`
      : p.enabled
        ? "Guest · sign in for verified results."
        : "Guest · accounts offline",
  );
  if (logged) {
    $("name").readOnly = $("joinName").readOnly = true;
    $("joinName").value = p.user.name;
    text("account", p.user.name);
    $("name").value = p.user.name;
    for (const h of p.history)
      row(
        "history",
        h.game === "kart"
          ? tracks[h.track] +
              (h.course < courseVersion ? " · original layout" : "")
          : "Basin Blitz",
        `${h.game === "kart" ? `★ ${h.points} · ` : ""}#${h.place}`,
      );
  }
}
async function account(action: string) {
  const result = await (
    await fetch("api/account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        name: $("user").value,
        password: $("password").value,
      }),
    })
  ).json();
  if (!result.ok) text("error", result.error || "Try later");
  else location.reload();
}
$("login").onsubmit = (e) => {
  e.preventDefault();
  void account(((e as SubmitEvent).submitter as HTMLButtonElement).value);
};
click("logout", () => account("logout"));
click("delete", () => {
  if (confirm("Delete account and results?")) void account("delete");
});
click("account", async () => {
  await profile().catch(() => text("history", "Accounts offline"));
  dialog("profile").showModal();
});
click("records", async () => {
  dialog("leaders").showModal();
  const list = await (await fetch("api/records")).json();
  text("list", list.length ? "" : "No verified records yet");
  for (const v of list)
    row(
      "list",
      v.game === "tanks"
        ? "Basin Blitz"
        : `${tracks[v.track]} · ${v.laps}L ${v.chaos ? "Chaos" : "Comp"}`,
      v.name +
        " " +
        (v.game === "tanks" ? v.points : (v.ticks / 60).toFixed(2) + "s"),
    );
});
void profile().catch(() => text("history", "Accounts offline"));
void fetch("health")
  .then((r) => r.json())
  .then((h) => show("streamLabel", !!h.watch));
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js");
const [code, watchToken] = location.hash.slice(1).split("/"),
  resume = sessionStorage.getItem("resume" + key),
  recent = lastSession();
if (recent) {
  text("rejoin", `Rejoin ${recent.local ? "LAN" : "online"} · ${recent.code}`);
  show("rejoin");
  click("rejoin", () => connect(recent));
}
if (code) {
  $("code").value = code;
  history.replaceState(null, "", key);
  if (watchToken) connect({ code, watch: watchToken });
  else if (recent?.code === code) connect(recent);
  else $("joinOpen").click();
} else if (resume) connect(JSON.parse(resume));
else if (!tank && sessionStorage.getItem(key + "match")) {
  sessionStorage.removeItem(key + "match");
  matchGrid();
}
if (sessionStorage.getItem(key + "notice")) {
  notice(sessionStorage.getItem(key + "notice")!);
  sessionStorage.removeItem(key + "notice");
}
void fetch('version').then(r=>r.json()).then(({environment, revision})=>{
  const build = revision === 'development' ? 'Local development' : `${environment || 'local'} · ${revision.slice(0, 8)}`;
  $('build').textContent = build;
  const report = document.querySelector<HTMLAnchorElement>('#report')!;
  report.onclick = () => {
    const body = `Build: ${build}\nCircuit: ${$('raceTrack').textContent || 'Lobby'}\n\nWhat happened?\n\nSteps to reproduce:\n`;
    report.href = 'https://github.com/x-does/local_fun/issues/new?' + new URLSearchParams({title:'[Kart] ', labels:'bug', body});
  };
}).catch(()=>{});
