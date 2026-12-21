import {
  clamp,
  circuits,
  fullCharge,
  secretEntries,
  secrets,
  shotRange,
  relayMark,
  tunnelLength,
  driftGold,
  driftMinSpeed,
  roadEdge,
  pulseTarget,
  driftReady,
  driftTier,
  length,
  type Cue,
  type CueKind,
  type Driver,
  type State,
} from "./game.ts";
import { cueColors } from "./effects.ts";
import { suns } from "./sun.ts";
import { nextLandmark, sectorCall } from "./navigation.ts";
import { sectors } from "./sectors.ts";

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
  sector: ["Boost", "Sector clear", "1.2s turbo"],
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
const sight = document.querySelector<HTMLElement>("#sight")!;
const range = sight.querySelector("b")!;
const command = sight.querySelector("small")!;
const routeIcon = route.querySelector("i")!;
const routeTitle = route.querySelector("b")!;
const routeDetail = route.querySelector("small")!;
const inventory = document.querySelector<HTMLElement>("#inventory")!;
const itemPath = inventory.querySelector("path")!;
const itemKey = document.querySelector<HTMLElement>("#itemKey")!;
const itemStatus = inventory.querySelector("small")!;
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
  cueNode.hidden = route.hidden = sight.hidden = true;
  delete stage.dataset.effect;
}

export function driftLabel(car: Driver, held: boolean) {
  const tier = driftTier(car);
  if (tier === "gold") return "Gold!";
  if (tier === "ready") return "Ready";
  if (!held || car.finish || car.flight || car.stun || car.braking) return "Drift";
  if (Math.abs(car.x) > roadEdge) return "Off road";
  if (car.v <= driftMinSpeed) return "Speed up";
  if (Math.abs(car.steering) <= 0.2) return "Steer";
  return `${Math.floor(car.charge)}%`;
}

export function pulseStatus(g: State, car: Driver) {
  if (car.item !== "Pulse") return "";
  if (car.flight || car.braking) return "Wait";
  return g.cars.some(b => pulseTarget(car, b)) ? "In range" : "No target";
}

export function raceHud(
  g: State,
  car: Driver,
  player: boolean,
  touch: boolean,
  drifting: boolean,
) {
  if (g.cfg.game === "tanks") return;
  const tier = driftTier(car);
  setText(label, driftLabel(car, drifting && g.t >= 0));
  if (meter.dataset.tier !== tier) meter.dataset.tier = tier;
  meter.style.setProperty("--charge", car.finish ? "0%" : car.charge + "%");
  meter.style.setProperty(
    "--boost",
    car.finish ? "0%" : clamp(car.boost, 0, 100) + "%",
  );
  inventory.hidden = !g.cfg.chaos;
  const status = pulseStatus(g, car);
  setText(itemStatus, status || "POWER-UP");
  inventory.classList.toggle("target", status === "In range");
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
      latest.kind === "sector" ? sectors[g.cfg.track].name :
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
  const { tunnel, perk } = circuits[g.cfg.track];
  const driving = player && !car.finish && !car.flight && car.v >= 0 && g.t >= 45;
  const landmark = driving ? nextLandmark(g.cfg.track, lapS, car) : undefined;
  const challenge = driving ? sectorCall(g.cfg.track, car) : undefined;
  const gate = landmark?.kind === "sun" ? landmark : undefined;
  const upcoming = landmark?.kind !== "sun" ? landmark : undefined;
  const secret = secrets[g.cfg.track];
  const nearby = driving && secretEntries(g.cfg.track).find((gate,i) =>
    gate.s > lapS && gate.s-lapS < 60 && (gate.x*car.x > 45 || ((car.found ?? 0) & (1<<i))));
  const bore = car.flight?.kind === "bore" ? car.flight : undefined;
  sight.hidden = !bore || !player;
  if (bore) {
    const power = bore.power ?? 0;
    sight.style.setProperty("--power", `${power/fullCharge*100}%`);
    setText(range, `${shotRange(power)} m · ${bore.exit < -2 ? "Left" : bore.exit > 2 ? "Right" : "Center"}`);
    setText(command, bore.released ? "Locked" : power === fullCharge ? "Full power!" : "Steer · Release to fire");
  }
  const relay = driving && g.cfg.track === 3 && lapS >= relayMark - 65 && lapS < relayMark;
  const inside = driving && (g.cfg.track === 0 || g.cfg.track === 4) && lapS > tunnel - 30 && lapS < tunnel + tunnelLength;
  route.hidden = !upcoming && !gate && !relay && !inside && !nearby && !bore && !challenge;
  if (bore || nearby) {
    route.dataset.kind = "secret";
    setText(routeIcon, "✦");
    setText(routeTitle, nearby && nearby.s === secret.pad ? secret.jump : secret.name);
    setText(routeDetail, nearby ? `${nearby.x < 0 ? "Left" : "Right"} · Hold drift · ${Math.ceil(nearby.s-lapS)} m` : "Secret cannon");
  } else if (relay) {
    const open = g.relay && g.relay.until > g.t && g.relay.entry === Math.floor(car.s / length) * length + relayMark;
    route.dataset.kind = open ? "portal" : "relay";
    setText(routeIcon, "⇈");
    setText(routeTitle, open ? "Ramp open" : perk);
    setText(routeDetail, `${open ? "Jump" : "Drift"} → center · ${Math.ceil(relayMark - lapS)} m`);
  } else if (inside && !upcoming) {
    route.dataset.kind = g.cfg.track === 4 ? "danger" : "portal";
    setText(routeIcon, "⇥⇤");
    setText(routeTitle, perk);
    setText(routeDetail, g.cfg.track === 4 ? "Avoid red edges" : "Exit in center for turbo");
  } else if (challenge && (!landmark || challenge.distance <= landmark.s - lapS)) {
    route.dataset.kind = "sector";
    setText(routeIcon, "◆");
    setText(routeTitle, challenge.name);
    setText(routeDetail, `${challenge.hint} · ${challenge.distance} m`);
  } else if (gate) {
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
