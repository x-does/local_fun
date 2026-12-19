import QR from "qrcode";
import { Network } from "./net.ts";
import { View } from "./view.ts";
import {
  clamp,
  colors,
  length,
  ranking,
  tracks,
  type Member,
  type State,
} from "./game.ts";
const $ = (id: string) => document.getElementById(id) as HTMLInputElement;
const dialog = (id: string) => document.getElementById(id) as HTMLDialogElement;
const click = (id: string, fn: () => void) => ($(id).onclick = fn);
const show = (id: string, yes = true) => ($(id).hidden = !yes);
const text = (id: string, t: string) => ($(id).textContent = t);
const tank = location.pathname.includes("/tanks/"),
  key = location.pathname,
  local = localStorage;
let net: Network,
  view: View | undefined,
  state: State | undefined,
  watch = "",
  timer = 0,
  owner = false,
  player = false,
  toastTimer = 0,
  logged = false;
const keys = new Set<string>(),
  touch = matchMedia("(pointer:coarse)").matches;
let tilt = 0,
  zero = 0,
  angle = 0,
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
    v = local.getItem("pref:" + id);
  if (v !== null) {
    if (el.type === "checkbox") el.checked = v === "true";
    else el.value = v;
  }
  el.onchange = () => {
    local.setItem(
      "pref:" + id,
      el.type === "checkbox" ? String(el.checked) : el.value,
    );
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
  for (const b of document.querySelectorAll<HTMLElement>("[data-key]"))
    b.hidden =
      (b.dataset.key === "ArrowUp" &&
        $("control").value !== "Manual" &&
        !tank) ||
      (tank && b.dataset.key === "Space");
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
}
if (tank) {
  document.title = "Tideway · Basin Blitz";
  text("tag", "ARENA BATTLE / 02");
  document.querySelector("h1")!.innerHTML = "BASIN<br><em>BLITZ</em>";
  text("desc", "First to 10 hits · 90 second tank battles.");
  show("racing", false);
  text("help", "WASD / arrows to drive · E / gamepad X to fire");
  document.querySelector("[data-key=KeyE]")!.textContent = "Fire";
}
tracks.forEach((v, i) => $("track").append(new Option(v, String(i))));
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
  document
    .querySelectorAll<HTMLElement>("#settings .exit")
    .forEach((b) => (b.hidden = !net));
  dialog("settings").showModal();
});
let sound: AudioContext | undefined;
document.addEventListener("pointerdown", () => {
  sound ??= new AudioContext();
  if (sound.state === "suspended") void sound.resume();
});
function note(freq: number, kind = "fx", duration = 0.13) {
  if (!sound || !+$(kind).value) return;
  const o = sound.createOscillator(),
    gain = sound.createGain(),
    now = sound.currentTime;
  o.type = kind === "fx" ? "sine" : "triangle";
  o.frequency.value = freq;
  gain.gain.setValueAtTime(+$(kind).value * 0.001, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  o.connect(gain).connect(sound.destination);
  o.start();
  o.stop(now + duration);
}
let beat = 0;
setInterval(() => {
  if (state && !state.done)
    note(
      [110, 165, 220, 277, 146.8, 220, 329.6, 246.9][beat++ % 8],
      "music",
      0.39,
    );
}, 300);
click("calibrate", async () => {
  try {
    const request = (DeviceOrientationEvent as any).requestPermission;
    if (request && (await request.call(DeviceOrientationEvent)) !== "granted")
      throw Error();
    window.ondeviceorientation = (e) => {
      if (e.gamma === null) return;
      angle =
        innerWidth > innerHeight
          ? (e.beta || 0) * (screen.orientation?.angle === 270 ? -1 : 1)
          : e.gamma;
      if (!tilting) zero = angle;
      tilting = true;
      tilt = clamp(((angle - zero) * +$("sens").value) / 75, -1, 1);
    };
    zero = angle;
    $("control").value = "Tilt";
    apply();
    text("calibrate", "Recenter · touch fallback available");
  } catch {
    text("calibrate", "Tilt unavailable · use touch");
  }
});
window.onkeydown = (e) => {
  if (document.querySelector("dialog[open]") || !state) return;
  keys.add(e.code);
  if (e.code === "KeyM") $("map").classList.add("big");
  if (e.code === "Escape") $("gear").click();
  if (e.code === "Space") e.preventDefault();
};
window.onkeyup = (e) => {
  keys.delete(e.code);
  if (e.code === "KeyM") $("map").classList.remove("big");
};
window.onblur = () => keys.clear();
click("map", () => $("map").classList.toggle("big"));
document.querySelectorAll<HTMLButtonElement>("[data-key]").forEach((b) => {
  b.onpointerdown = (e) => {
    b.setPointerCapture(e.pointerId);
    keys.add(b.dataset.key!);
  };
  b.onlostpointercapture = () => keys.delete(b.dataset.key!);
});
function input() {
  const pad = navigator.getGamepads?.()[0],
    axis = pad?.axes[0] || 0,
    press = (a: string, b: string) => Number(keys.has(a) || keys.has(b)),
    btn = (i: number) => pad?.buttons[i]?.value || 0;
  const turn =
    press("ArrowRight", "KeyD") - press("ArrowLeft", "KeyA") ||
    (Math.abs(axis) > 0.11 ? axis : $("control").value === "Tilt" ? tilt : 0);
  const gas = press("ArrowDown", "KeyS")
    ? -1
    : press("ArrowUp", "KeyW") ||
      btn(7) - btn(6) ||
      (touch && !tank && !pad && $("control").value !== "Manual" ? 1 : 0);
  return {
    type: "input",
    turn,
    gas,
    drift: keys.has("Space") || !!btn(0),
    fire: keys.has("KeyE") || !!btn(2),
  };
}
setInterval(() => {
  if (state && !state.done && player) net.send(input());
}, 33);
function connect(m: any) {
  net?.stop();
  net = new Network(event);
  show("intro", false);
  show("lobby");
  for (const id of ["role", "ready", "start", "copy", "watch", "revoke", "qr"])
    show(id, false);
  text("status", "Connecting…");
  net.connect({ name: $("name").value, ...m });
}
click("create", () => dialog("config").showModal());
$("setup").onsubmit = (e) => {
  e.preventDefault();
  dialog("config").close();
  const hello = {
    type: "create",
    local: $("mode").value === "local",
    stream: $("stream").checked,
    cfg: {
      track: +$("track").value,
      laps: +$("laps").value,
      bots: +$("bots").value,
      difficulty: ($("difficulty") as unknown as HTMLSelectElement)
        .selectedIndex,
      chaos: ($("rules") as unknown as HTMLSelectElement).selectedIndex === 0,
    },
  };
  if (hello.local) local.setItem(key + "last", JSON.stringify(hello));
  connect(hello);
};
show("restart", !!local.getItem(key + "last"));
click("restart", () => connect(JSON.parse(local.getItem(key + "last")!)));
$("join").onsubmit = (e) => {
  e.preventDefault();
  connect({ type: "join", code: $("code").value.trim().toUpperCase() });
};
for (const type of ["role", "ready", "start", "again"])
  click(type, () => net.send({ type }));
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
function event(m: any) {
  switch (m.type) {
    case "welcome":
      watch = m.watch;
      show("watch", !!watch);
      show("revoke", !!watch);
      text("kind", m.viewer ? "WATCHING" : m.local ? "LOCAL PARTY" : "ONLINE");
      text("invite", m.viewer ? "Broadcast" : m.code);
      text(
        "info",
        `${tank ? "Basin Blitz" : tracks[m.cfg.track] + " · " + m.cfg.laps + " laps · " + (m.cfg.chaos ? "Chaos" : "Competitive")} · ${m.cfg.bots} bot slots`,
      );
      if (!m.viewer) {
        show("copy");
        show("qr");
        void QR.toCanvas($("qr"), link(), { width: 160, margin: 2 });
      }
      text(
        "status",
        m.viewer ? "Waiting for broadcast…" : "Waiting for host approval…",
      );
      break;
    case "request": {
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
      round = m.round;
      owner = m.owner === net.id;
      const people = m.people as Member[],
        me = people.find((p) => p.id === net.id);
      text("roster", "");
      text("status", "Lobby");
      for (const p of people)
        row(
          "roster",
          p.name + (p.id === net.id ? " · You" : ""),
          (!p.play ? "TV · " : "") +
            (p.id === m.owner ? "Host" : p.ready ? "Ready" : "Waiting"),
        );
      show("role", !!me);
      text("role", me?.play ? "Spectate" : "Play");
      show("ready", !!me && !owner && !!me.play);
      text("ready", me?.ready ? "Unready" : "Ready");
      show("start", owner);
      $("start").disabled =
        people.some((p) => p.play && p.id !== m.owner && !p.ready) ||
        (!m.cfg.bots && !people.some((p) => p.play));
      if (state?.done) show("again", owner);
      if (state && !m.active) {
        dialog("results").close();
        cancelAnimationFrame(timer);
        view?.dispose();
        state = view = undefined;
        show("home");
        show("stage", false);
      }
      break;
    }
    case "tick":
      view?.update(m.state);
      break;
    case "state": {
      if (m.round < round) return;
      round = m.round;
      const g = m.state as State;
      if (!g || (state && g.t < state.t)) return;
      if (!state) {
        show("stage");
        show("home", false);
        player = g.cars.some((c) => c.id === net.id);
        show("pad", touch && player);
        view = new View(
          $("view") as unknown as HTMLCanvasElement,
          $("map") as unknown as HTMLCanvasElement,
          g,
          !!net.room,
        );
        apply();
        timer = requestAnimationFrame(frame);
        navigator.wakeLock?.request("screen").catch(() => {});
      }
      if (g.event !== state?.event || (g.t <= 0 && g.t % 60 === 0))
        note(g.t === 0 ? 880 : 440);
      state = g;
      view?.update(g);
      if (g.done) {
        text("scores", "");
        ranking(g).forEach((c, i) =>
          row(
            "scores",
            `${i + 1}. ${c.name}`,
            tank
              ? `${c.score} hits`
              : c.finish
                ? `${(c.finish / 60).toFixed(2)}s`
                : "DNF",
            colors[g.cars.indexOf(c)],
          ),
        );
        show("again", owner);
        if (!dialog("results").open) dialog("results").showModal();
        note(960);
      }
      break;
    }
    case "notice":
      notice(m.text);
      break;
    case "error":
      sessionStorage.setItem("notice", m.error);
      location.replace(location.pathname);
      break;
  }
}
let hud = 0;
function frame(now: number) {
  if (!view || !state) return;
  view.render(now, net.id);
  if (now - hud > 100) {
    hud = now;
    const g = state,
      order = ranking(g),
      c = g.cars[view.focus];
    text("place", `#${order.indexOf(c) + 1} ${c.name}`);
    text(
      "lap",
      tank
        ? `${Math.ceil((5400 - g.t) / 60)}s`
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
            .map((c, i) => `${i + 1} ${c.name} ${tank ? c.score : ""}`)
            .join("\n"),
    );
    text(
      "message",
      g.t < 0
        ? String(Math.ceil(-g.t / 60))
        : g.t < 45
          ? "GO!"
          : g.until > g.t
            ? g.event
            : "",
    );
    text(
      "speed",
      tank
        ? `${c.score} hits`
        : `${Math.round(c.v * 3.6)} km/h  ${c.item} ${c.boost > 0 ? "BOOST" : c.charge > 32 ? "DRIFT" : ""}`,
    );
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
      ? `${p.user.name} · ${p.stats.races} finishes · ${p.stats.wins || 0} wins ${p.stats.wins > 0 ? "★ First victory" : ""}`
      : p.enabled
        ? "Guest · sign in for verified results."
        : "Guest · accounts offline",
  );
  if (logged) {
    text("account", p.user.name);
    $("name").value = p.user.name;
    for (const h of p.history)
      row(
        "history",
        h.game === "kart" ? tracks[h.track] : "Basin Blitz",
        `#${h.place}`,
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
  resume = sessionStorage.getItem("resume" + key);
if (code) {
  $("code").value = code;
  history.replaceState(null, "", key);
  if (watchToken) connect({ code, watch: watchToken });
} else if (resume) connect(JSON.parse(resume));
if (sessionStorage.notice) {
  notice(sessionStorage.notice);
  sessionStorage.removeItem("notice");
}
