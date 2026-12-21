import { driftTier, fullCharge, kartColor, length, secondSeat, type Driver, type State } from "./game.ts";
import { nextLandmark, sectorCall } from "./navigation.ts";
import { driftLabel, pulseStatus } from "./race-hud.ts";
import "./split.css";

export function splitInput(keys: Set<string>, mode: string) {
  const pads = Array.from(navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p);
  function seat(second: boolean, pad?: Gamepad) {
    const key = (a: string,b: string) => keys.has(second ? b : a);
    const axis = pad?.axes[0] ?? 0;
    const button = (n: number) => pad?.buttons[n]?.value ?? 0;
    return {
      turn: Number(key("KeyD","ArrowRight")) - Number(key("KeyA","ArrowLeft")) || (Math.abs(axis) > .14 ? axis : 0),
      gas: key("KeyS","ArrowDown") ? -1 : key("KeyW","ArrowUp") ? 1 : button(7)-button(6),
      drift: key("Space","ShiftRight") || !!button(0),
      fire: key("KeyE","Enter") || !!button(2),
    };
  }
  return {
    type: "input",
    ...seat(false, mode === "second" ? undefined : pads[0]),
    second: seat(true, mode === "first" ? undefined : pads[mode === "both" ? 1 : 0]),
  };
}

const panels = [1,2].map(n => {
  const panel = document.createElement("section");
  panel.className = "seatHud";
  panel.innerHTML = `<div class="seatRank"><strong></strong><span></span></div>
    <div class="seatSpeed"><b></b> km/h</div><div class="seatItem"></div>
    <div class="seatCall"></div><div class="seatCount"></div>`;
  if(n===2) {
    const map=document.createElement("canvas");
    map.id="secondMap";
    map.width=map.height=300;
    panel.append(map);
  }
  document.getElementById("splitHud")!.append(panel);
  return panel;
});

export function drawSplit(g:State, id:string, order:Driver[], drifting: boolean[], countdown: number) {
  panels.forEach((panel,index)=>{
    const c=g.cars.find(c=>c.id===(index ? secondSeat(id) : id))!;
    const at=Math.max(0,c.s)%length;
    const lap=Math.min(g.cfg.laps,Math.max(1,1+Math.floor(c.s/length)));
    panel.style.setProperty("--paint",kartColor(c,g.cars.indexOf(c)));
    panel.style.setProperty("--drift",`${c.charge}%`);
    panel.querySelector("strong")!.textContent=`P${order.indexOf(c)+1} · ${c.name}`;
    const phase = countdown ? `${c.finish ? "Time left" : "Finish in"} ${countdown}s` : `Driver ${index+1}`;
    panel.querySelector("span")!.textContent=`${phase}  /  Lap ${lap}/${g.cfg.laps}  ·  ★ ${c.score}`;
    panel.querySelector<HTMLElement>(".seatSpeed")!.hidden = !!c.finish;
    panel.querySelector<HTMLElement>(".seatItem")!.hidden = !!c.finish;
    panel.querySelector("b")!.textContent=String(Math.round(c.v*3.6));
    const tier=driftTier(c);
    panel.querySelector(".seatItem")!.textContent=[c.item, driftLabel(c, drifting[index] && g.t >= 0)].filter(Boolean).join(" · ");
    const route=nextLandmark(g.cfg.track,at,c,false);
    const challenge = sectorCall(g.cfg.track, c);
    const call=panel.querySelector<HTMLElement>(".seatCall")!;
    call.textContent=c.finish ? `Finished · ${(c.finish / 60).toFixed(2)}s` : c.flight?.kind === "bore" ?
      `${Math.round((c.flight.power ?? 0)*100/fullCharge)}% · Release to fire` :
      c.flight ? "Airborne" : c.stun ? "Hit" :
      g.cues.some(e => e.kind === "sector" && e.who === c.id && g.t-e.t < 72) ? "◆ Sector turbo!" :
      challenge && (!route || challenge.distance <= route.s-at) ? `◆ ${challenge.hint} · ${challenge.distance} m` : route ?
      `${route.x<0 ? "←" : "→"} ${route.kind==="portal" ? "Rift" : "Jump"} · ${Math.ceil(route.s-at)} m` :
      tier === "gold" ? "Release for gold!" : tier === "ready" ? "Release for boost" :
      pulseStatus(g,c) || (c.boost ? "Boost" : c.shield ? "Shield" : "");
    panel.querySelector(".seatCount")!.textContent=g.cup?.resume ? String(Math.ceil(g.cup.resume/60)) :
      g.t<0 ? String(Math.ceil(-g.t/60)) : g.t<45 ? "GO!" : "";
  });
}
