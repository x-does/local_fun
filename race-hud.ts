import {
  clamp,
  circuits,
  relayMark,
  tunnelLength,
  driftGold,
  driftReady,
  driftTier,
  length,
  shortcuts,
  type Cue,
  type CueKind,
  type Driver,
  type State,
} from "./game.ts";
import { cueColors } from "./effects.ts";
import { sunGates, suns } from "./sun.ts";

const glyphs = {
  Boost: "M18 2 5 18h10l-2 12 14-17H17z",
  Pulse: "M2 17h6l4-9 5 16 5-12 3 5h5",
  Shield: "M16 3 27 8v8c0 6-5 10-11 13C10 26 5 22 5 16V8z M11 16l3 3 7-7",
  pickup: "m16 3 12 13-12 13L4 16z M12 16h8m-4-4v8",
  portal:
    "M27 16c0 6-5 11-11 11S5 22 5 16 10 5 16 5s9 4 9 9-3 7-7 7-6-2-6-5 2-4 4-4",
  cannon: "m4 25 6-1 16-16-3-3L7 21z M19 6h7v7 M14 19l7 7",
  lap: "M6 29V4m1 1h20l-5 5 5 5H7m7-10v10m7-10v10",
};
const cues: Record<CueKind, [keyof typeof glyphs, string, string]> = {
  pickup: ["pickup", "Crate collected", "Power-up ready"],
  Boost: ["Boost", "Boost fired", "Full throttle"],
  Pulse: ["Pulse", "Pulse fired", "Rivals disrupted"],
  Shield: ["Shield", "Shield active", "Blocks the next pulse"],
  drift: ["Boost", "Drift boost", "Clean release"],
  hit: ["Pulse", "Pulse hit", "Stabilizing"],
  block: ["Shield", "Pulse blocked", "Shield spent"],
  portal: ["portal", "Rift gate", "Shortcut engaged"],
  arrive: ["portal", "Rift jump", "Shortcut complete"],
  cannon: ["cannon", "Slingshot", "Airborne"],
  land: ["cannon", "Slingshot landed", "Boost on exit"],
  emptyPulse: ["Pulse", "No rival in range", "Pulse still loaded"],
  lap: ["lap", "Lap complete", "Next lap underway"],
};
const cueNode = document.querySelector<HTMLElement>("#raceCue")!;
const cuePath = cueNode.querySelector("path")!;
const cueTitle = cueNode.querySelector("b")!;
const cueDetail = cueNode.querySelector("small")!;
const route = document.querySelector<HTMLElement>("#route")!;
const routeIcon = route.querySelector("i")!;
const routeTitle = route.querySelector("b")!;
const routeDetail = route.querySelector("small")!;
const inventory = document.querySelector<HTMLElement>("#inventory")!;
const itemPath = inventory.querySelector("path")!;
const itemKey = document.querySelector<HTMLElement>("#itemKey")!;
const stage = document.querySelector<HTMLElement>("#stage")!;
const split = document.querySelector<HTMLElement>("#split")!;
const meter = document.querySelector<HTMLElement>("#driftMeter")!;
const label = document.querySelector<HTMLElement>("#chargeLabel")!;
meter.style.setProperty("--ready", driftReady + "%");
meter.style.setProperty("--gold-mark", driftGold + "%");
let shown = 0;
let equipped = "";

function setText(node: Element, value: string) {
  if (node.textContent !== value) node.textContent = value;
}

export function resetRaceHud() {
  shown = 0;
  equipped = "";
  cueNode.hidden = route.hidden = true;
  delete stage.dataset.effect;
}

export function raceHud(
  g: State,
  car: Driver,
  player: boolean,
  touch: boolean,
) {
  if (g.cfg.game === "tanks") return;
  const tier = driftTier(car);
  setText(
    label,
    tier === "gold" ? "Gold!" : tier === "ready" ? "Ready" : "Drift",
  );
  if (meter.dataset.tier !== tier) meter.dataset.tier = tier;
  meter.style.setProperty("--charge", car.finish ? "0%" : car.charge + "%");
  meter.style.setProperty(
    "--boost",
    car.finish ? "0%" : clamp(car.boost, 0, 100) + "%",
  );
  inventory.hidden = !g.cfg.chaos;
  itemKey.hidden = touch || !car.item;
  if (equipped !== car.item || !itemPath.hasAttribute("d")) {
    equipped = car.item;
    inventory.dataset.item = equipped;
    itemPath.setAttribute("d", glyphs[car.item || "pickup"]);
  }

  let latest: Cue | undefined;
  const recent = g.cues ?? [];
  for (let i = recent.length - 1; i >= 0; i--) {
    const cue = recent[i];
    if (cue.who === car.id && g.t - cue.t < 125 && cue.kind !== "portal") {
      latest = cue;
      break;
    }
  }
  cueNode.hidden = !latest;
  if (latest && latest.id !== shown) {
    shown = latest.id;
    const [icon, title, detail] = cues[latest.kind];
    cuePath.setAttribute("d", glyphs[icon]);
    setText(
      cueTitle,
      latest.item && latest.kind === "pickup" ? latest.item + " loaded" : title,
    );
    setText(
      cueDetail,
      latest.kind === "lap"
        ? `${(car.lastLap / 60).toFixed(2)}s · Best ${(car.bestLap / 60).toFixed(2)}s`
        : detail,
    );
    cueNode.style.setProperty("--cue", cueColors[latest.kind]);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      cueNode.animate(
        [
          { opacity: 0, transform: "translateY(9px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        { duration: 190, easing: "ease-out" },
      );
  }

  const lapS = ((car.s % length) + length) % length;
  stage.style.setProperty("--lap-fill", `${car.finish ? 100 : car.s < 0 ? 0 : lapS / length * 100}%`);
  const upcoming =
    player &&
    !car.finish &&
    !car.flight &&
    g.t >= 45 &&
    shortcuts[g.cfg.track].find(({ s }) => s > lapS && s - lapS <= 47);
  const gate =
    player &&
    !car.finish &&
    !car.flight &&
    g.t >= 45 &&
    sunGates[g.cfg.track].find(
      ({ s }, i) => !((car.sun ?? 0) & (1 << i)) && s > lapS && s - lapS <= 62,
    );
  const { tunnel, perk } = circuits[g.cfg.track];
  const driving = player && !car.finish && !car.flight && g.t >= 45;
  const relay = driving && g.cfg.track === 3 && lapS >= relayMark - 65 && lapS < relayMark;
  const inside = driving && (g.cfg.track === 0 || g.cfg.track === 4) && lapS > tunnel - 30 && lapS < tunnel + tunnelLength;
  route.hidden = !upcoming && !gate && !relay && !inside;
  if (relay) {
    const open = g.relay && g.relay.until > g.t && g.relay.entry === Math.floor(car.s / length) * length + relayMark;
    route.dataset.kind = open ? "portal" : "relay";
    setText(routeIcon, "⇈");
    setText(routeTitle, open ? "Ramp open" : perk);
    setText(routeDetail, `${open ? "Drive through" : "Hold drift"} · ${Math.ceil(relayMark - lapS)} m`);
  } else if (inside && !upcoming) {
    route.dataset.kind = g.cfg.track === 4 ? "danger" : "portal";
    setText(routeIcon, "⇥⇤");
    setText(routeTitle, perk);
    setText(routeDetail, g.cfg.track === 4 ? "Avoid red edges" : "Exit in center for turbo");
  } else if (gate && !upcoming) {
    route.dataset.kind = "sun";
    setText(routeIcon, "☀");
    setText(routeTitle, `Sun Run · ${suns(car.sun)}/3`);
    setText(
      routeDetail,
      `${gate.x < 0 ? "Left" : gate.x > 0 ? "Right" : "Center"} · ${Math.ceil(gate.s - lapS)} m`,
    );
  } else if (upcoming) {
    const portal = upcoming.kind === "portal";
    route.dataset.kind = upcoming.kind;
    setText(routeIcon, portal ? "○" : "△");
    setText(routeTitle, portal ? "Rift gate" : "Slingshot");
    setText(
      routeDetail,
      (upcoming.x < 0 ? "Left" : "Right") +
        " shoulder · " +
        Math.ceil(upcoming.s - lapS) +
        " m",
    );
  }
  stage.dataset.effect = car.flight
    ? "cannon"
    : car.stun > 0
      ? "hit"
      : car.boost > 0
        ? "boost"
        : car.shield > 0
          ? "shield"
          : "";
  stage.style.setProperty(
    "--speed-fill",
    clamp(Math.abs(car.v) / 58, 0, 1) * 100 + "%",
  );
  const lapTicks = Math.max(
    0,
    (car.finish || g.t) -
      (car.finish ? car.lapStart - car.lastLap : car.lapStart),
  );
  setText(split, (lapTicks / 60).toFixed(1) + "s");
}
