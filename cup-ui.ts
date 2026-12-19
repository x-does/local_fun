import { effects, tiles, type Choice } from "./cup.ts";
import { tracks, length, ranking, type Driver, type State } from "./game.ts";
import "./cup.css";

const el = (id: string) => document.getElementById(id)!;
const select = (id: string) => el(id) as HTMLSelectElement;
const modal = el("cupBreak") as HTMLDialogElement;
modal.oncancel = (e) => e.preventDefault();
const track = select("cupTrack"),
  effect = select("cupEffect"),
  target = select("cupTarget");
tracks.forEach((name, i) => track.add(new Option(name, String(i))));
const previews = document.createElement("div");
previews.className = "cupRoutes";
el("mapChoice").after(previews);
const routes = tracks.map((name, i) => {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = name;
  b.onclick = () => {
    track.value = String(i);
    track.dispatchEvent(new Event("change"));
  };
  previews.append(b);
  return b;
});
for (const [key, label] of Object.entries(effects))
  effect.add(
    new Option(
      label +
        ({ none: "", boost: " · 1.25s", shield: " · 8s", drag: " · 1.75s" }[
          key
        ] ?? ""),
      key,
    ),
  );
let last = "";
export function closeBreak() {
  modal.close();
  last = "";
}
export function showBreak(
  g: State,
  id: string,
  owner: boolean,
  round: number,
  send: (m: object) => void,
) {
  const cup = g.cup!,
    p = cup.pause;
  const key = `${round}:${p?.version}:${owner}:${p?.targets.join()}`;
  const fresh = last !== key;
  last = key;
  const voting = p?.mode === "vote";
  const me = p?.picks[id];
  const name = (key: string) => g.cars.find((c) => c.id === key)?.name ?? "";
  const action = (type: string, data?: Choice) =>
    send({ type, round, version: p?.version, ...data });
  el("cupPhase").textContent =
    `Party Cup  /  Race ${cup.race} of ${cup.total}  ·  ${tracks[g.cfg.track]}`;
  const leader = cup.standings[0];
  const winners = cup.standings.filter(
    (s) =>
      s.points === leader?.points &&
      s.wins === leader?.wins &&
      s.lines === leader?.lines,
  );
  el("cupTitle").textContent = p
    ? p.lap
      ? `Lap ${p.lap} break`
      : `Race ${cup.race} complete`
    : !leader?.points
      ? "No finishers"
      : winners.length > 1
        ? "Cup tied"
        : `${leader.name} wins the cup`;
  el("choices").hidden = !p || !(voting ? p.eligible.includes(id) : owner);
  el("poll").hidden = !owner || !p || voting || !p.eligible.length;
  el("nextRace").hidden = !owner || !p;
  el("endCup").hidden = !owner;
  el("endCup").textContent = p
    ? "End cup · back to grid"
    : "New cup · back to grid";
  el("endCup").onclick = () => {
    if (!p || confirm("End the cup for everyone?"))
      action(p ? "endCup" : "again");
  };
  el("prediction").hidden = !p;
  el("cupClock").textContent = !p
    ? winners.map((s) => s.name).join(" · ") + ` · ${leader?.points ?? 0} pts`
    : voting
      ? `${p.remaining}s · ${Object.keys(p.picks).length}/${p.eligible.length} voted · auto-start`
      : owner
        ? "Choose directly or open a driver vote."
        : "Host is choosing…";
  if (p) {
    const r = p.result;
    el("mapChoice").hidden = true;
    previews.hidden = !!p.lap;
    const markTrack = () =>
      routes.forEach((b, i) => {
        b.setAttribute("aria-pressed", String(+track.value === i));
        const count = Object.values(p.picks).filter(
          (v) => v.track === i,
        ).length;
        b.lastChild!.textContent = tracks[i] + (voting ? ` · ${count}` : "");
      });
    track.onchange = markTrack;
    if (fresh) {
      track.value = String(me?.track ?? r.track);
      routes.forEach((b, i) => {
        if (!b.querySelector("svg"))
          b.prepend(document.querySelectorAll("#track svg")[i].cloneNode(true));
      });
      effect.value = me?.effect ?? "none";
      target.replaceChildren(
        ...p.targets.map(
          (key) => new Option(name(key) + (key === id ? " · You" : ""), key),
        ),
      );
      if (me?.target) target.value = me.target;
      effect.onchange = () => {
        el("targetChoice").hidden = effect.value === "none";
        for (const opt of target.options)
          opt.disabled = effect.value === "drag" && opt.value === p.protectedId;
        if (target.selectedOptions[0]?.disabled)
          target.value =
            [...target.options].find((o) => !o.disabled)?.value ?? "";
        if (!target.value && target.options.length)
          target.value =
            [...target.options].find((o) => !o.disabled)?.value ?? "";
        (el("cast") as HTMLButtonElement).disabled =
          effect.value !== "none" && !target.value;
      };
      effect.dispatchEvent(new Event("change"));
      effect.querySelector<HTMLOptionElement>(
        'option[value="drag"]',
      )!.disabled = p.targets.every((key) => key === p.protectedId);
    }
    markTrack();
    el("cast").hidden = !voting;
    el("cast").textContent = me ? "Vote saved · change vote" : "Cast vote";
    el("cast").onclick = () =>
      action("pick", {
        track: +track.value,
        effect: effect.value as Choice["effect"],
        target: effect.value === "none" ? "" : target.value,
      });
    el("poll").onclick = () => action("poll");
    const next = el("nextRace") as HTMLButtonElement;
    next.disabled = !!voting && p.eligible.some((v) => !p.picks[v]);
    next.textContent = p.lap ? "Resume race →" : "Start next race →";
    next.onclick = () => {
      if (!voting) {
        if (effect.value !== "none" && !target.value) return;
        action("pick", {
          track: +track.value,
          effect: effect.value as Choice["effect"],
          target: effect.value === "none" ? "" : target.value,
        });
      }
      action("next");
    };
    el("prediction").hidden = owner && !voting;
    el("prediction").textContent =
      `${voting ? "Leading" : "Up next"} · ${tracks[r.track]} · ${effects[r.effect]} ${name(r.target)}`;
  }
  if (fresh) {
    const table = el("cupTable");
    table.replaceChildren();
    if (p?.lap) {
      const racing = document.createElement("p");
      racing.textContent =
        "Running order · " +
        ranking(g)
          .map((c) => c.name)
          .join(" › ");
      table.append(racing);
    } else {
      const finish = document.createElement("p");
      finish.textContent =
        "Race result · " +
        ranking(g)
          .map(
            (c) =>
              `${c.name} ${c.finish ? (c.finish / 60).toFixed(1) + "s" : "DNF"}`,
          )
          .join(" · ");
      table.append(finish);
    }
    for (const [i, s] of cup.standings.entries()) {
      const row = document.createElement("div"),
        title = document.createElement("strong"),
        detail = document.createElement("small");
      title.textContent = `${i + 1}. ${s.name}${s.id === id ? " · You" : ""} — ${s.points} pts${p?.lap ? "" : ` (+${s.gained})`}`;
      detail.textContent = `${s.wins} wins · ${s.lines} lines · ${s.links} links · ${s.duels} duels · ${s.drifts} gold drifts`;
      row.append(title, detail);
      table.append(row);
    }
    const aces = g.cars.filter(
      (c) => c.finish && (c.run?.bingo || c.score === 3),
    );
    if (p && !p.lap && aces.length) {
      const badge = document.createElement("p");
      badge.textContent = `✦ Ace shield next race · ${aces.map((c) => c.name).join(", ")}`;
      table.prepend(badge);
    }
    el("cupRules").textContent =
      (voting ? "Most votes win. Tied modifiers are skipped. " : "") +
      "Finish: 12 / 10 / 8 / 6 / 5 / 4 / 3 / 2 pts. +1 per star, +2 per line. Ties: wins, then lines.";
    modal.scrollTop = 0;
  }
  if (!modal.open) modal.showModal();
}

const cells = Array.from({ length: 9 }, () =>
  el("lineTiles").appendChild(document.createElement("i")),
);
export function cupHud(g: State, c: Driver) {
  const r = c.run;
  el("lineGame").hidden = !r || !!c.finish;
  if (!r) return;
  const next = tiles[r.next % 3] + Math.floor(r.next / 3) * length - c.s;
  const active = !r.bingo && r.next < g.cfg.laps * 3;
  cells.forEach((node, i) => {
    node.className =
      (r.board & (1 << i) ? "marked " : "") +
      (active && Math.floor(i / 3) === r.next % 3 ? "current" : "");
  });
  el("lineHint").textContent =
    g.t < 0
      ? "Line up 3"
      : g.t < r.until
        ? r.notice
        : r.bingo
          ? "Line +2"
          : active
            ? `Row ${(r.next % 3) + 1} · ${Math.max(0, Math.ceil(next))}m`
            : "Grid saved";
}
