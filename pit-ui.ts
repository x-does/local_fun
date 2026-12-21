import { gridLine, type Arcade } from "./arcade.ts";
import type { Member } from "./game.ts";
import "./pit.css";
import { renderMemory } from "./memory-ui.ts";
import { renderNeon } from "./neon-ui.ts";
import { renderDrop } from "./drop-ui.ts";
import { renderDice } from "./dice-ui.ts";

const games = {
  drop: [
    "Drop Four",
    "Drop a disc into a column. Connect four across, down or diagonally.",
  ],
  dice: [
    "Turbo Dice",
    "Roll or bank. A 1 wipes your unbanked points and ends your turn. Bank 20 to win.",
  ],
  neon: [
    "Neon Relay",
    "Co-op · Light all nine panels in 10 moves. Each tap flips its panel and the neighbors beside, above and below it.",
  ],
  grid: ["Tic-tac-toe", "Line up three marks across, down or diagonally."],
  take: ["Last coin", "Take 1–3 coins per turn. Take the last coin to win."],
  memory: [
    "Pit pairs",
    "Co-op · Take turns flipping two tiles. Find all six pairs in 12 tries together.",
  ],
};
const marks = ["", "×", "○"];
const pit = document.createElement("dialog");
pit.id = "pit-dialog";
pit.setAttribute("aria-labelledby", "pit-title");
pit.innerHTML = `
  <div class="pit-head">
    <small>Pit arcade</small>
    <h2 id="pit-title">Pick a game</h2>
    <button class="pit-close" aria-label="Close arcade" autofocus>×</button>
  </div>
  <div class="pit-body">
    <div class="pit-pick" role="group" aria-label="Game">
      <button data-kind="grid"><span aria-hidden="true">×○</span>Tic-tac-toe</button>
      <button data-kind="take"><span aria-hidden="true"><i></i><i></i><i></i></span>Last coin</button>
      <button data-kind="memory"><span aria-hidden="true">◆◆</span>Pit pairs</button>
      <button data-kind="drop"><span aria-hidden="true">●●●●</span>Drop Four</button>
      <button data-kind="dice"><span aria-hidden="true">⚄</span>Turbo Dice</button>
      <button data-kind="neon"><span aria-hidden="true">✦</span>Neon Relay</button>
    </div>
    <div class="pit-players"><div></div><div></div></div>
    <p class="pit-rule"></p>
    <div class="pit-status" role="status"></div>
    <div class="pit-grid" role="group" aria-label="Tic-tac-toe board"></div>
    <div class="pit-memory" role="group" aria-label="Pit pairs board"></div>
    <div class="pit-neon" role="group" aria-label="Neon Relay"></div>
    <div class="pit-drop" role="group" aria-label="Drop Four"></div>
    <div class="pit-dice" role="group" aria-label="Turbo Dice"></div>
    <div class="pit-take">
      <strong></strong>
      <div class="pit-coins" aria-hidden="true"></div>
      <div class="pit-moves"></div>
    </div>
    <div class="pit-actions">
      <button data-action="cpu" class="primary">Play CPU</button>
      <button data-action="join">Play a friend</button>
      <button data-action="again" class="primary">Rematch</button>
      <button data-action="leave">Leave game</button>
    </div>
    <p class="pit-note">You can close the arcade at any time. The race starts as usual.</p>
  </div>`;
const get = (selector: string) => pit.querySelector<HTMLElement>(selector)!;
const pick = get(".pit-pick");
const players = get(".pit-players");
const grid = get(".pit-grid");
const memory = get(".pit-memory");
const extra = { neon: renderNeon, drop: renderDrop, dice: renderDice };
const take = get(".pit-take");
const status = get(".pit-status");
const coins = get(".pit-coins");
const actions = get(".pit-actions");
const join = get('[data-action="join"]');
const cpu = get('[data-action="cpu"]');
const again = get('[data-action="again"]');
const leave = get('[data-action="leave"]');

function moves(parent: HTMLElement, count: number, offset: number) {
  return Array.from({ length: count }, (_, i) => {
    const button = document.createElement("button");
    button.dataset.value = String(i + offset);
    parent.append(button);
    return button;
  });
}
const squares = moves(grid, 9, 0);
const amounts = moves(get(".pit-moves"), 3, 1);
amounts.forEach((b, i) => (b.textContent = `Take ${i + 1}`));
for (let i = 0; i < 13; i++) coins.append(document.createElement("i"));

let choice: Arcade["kind"] = "grid";
let pending: { rev: number; first: number; second?: number } | undefined;

function render(a: Arcade, people: Member[], id: string) {
  const watching = !people.some((p) => p.id === id && p.play);
  const seat = a.seats.indexOf(id) + 1;
  const empty = !a.seats.length;
  const waiting = a.seats.length === 1;
  const playing = a.seats.length === 2;
  const kind = empty ? choice : a.kind;
  const coop = kind === "memory" || kind === "neon";
  const done = a.winner !== -1;
  const canMove =
    playing && !done && !a.paused && seat > 0 && seat === a.turn + 1;
  const name = (n: number) => {
    const who = a.seats[n - 1];
    if (!who) return "Open seat";
    if (who === id) return "You";
    if (who === "cpu") return "CPU";
    return people.find((p) => p.id === who)?.name || `Player ${n}`;
  };

  const focused = pit.contains(document.activeElement)
    ? document.activeElement
    : null;
  get("#pit-title").textContent = empty ? "Pick a game" : games[kind][0];
  get(".pit-rule").textContent = kind === "take" && a.recap
    ? a.recap.replace(/^P([12])/, (_, n) => name(Number(n)))
    : games[kind][1];
  pick.hidden = !empty;
  for (const b of pick.querySelectorAll("button"))
    b.setAttribute("aria-pressed", String(b.dataset.kind === choice));
  players.hidden = empty;
  for (const n of [1, 2]) {
    const label = players.children[n - 1] as HTMLElement;
    label.dataset.mark = kind === "grid" ? marks[n] : `P${n}`;
    label.textContent = name(n);
    label.classList.toggle("active", playing && !done && a.turn + 1 === n);
  }
  status.hidden = empty;
  let message = "";
  if (waiting) message = seat ? "Waiting for another player…" : "One seat open";
  else if (done) {
    if (coop)
      message =
        a.winner === 3
          ? "Team win!"
          : kind === "neon"
            ? "Out of moves"
            : "Out of tries";
    else if (!a.winner) message = "Draw!";
    else message = a.winner === seat ? "You win!" : `${name(a.winner)} wins!`;
  } else if (playing) {
    message = canMove
      ? "Your turn"
      : `${seat ? "" : "Watching · "}${name(a.turn + 1)}’s turn`;
    if (kind === "memory")
      message = `${a.paused ? "No match" : message} · ${a.left} ${a.left === 1 ? "try" : "tries"}`;
    if (kind === "neon")
      message += ` · ${a.left} ${a.left === 1 ? "move" : "moves"}`;
  }
  if (status.textContent !== message) status.textContent = message;
  status.classList.toggle(
    "pit-win",
    done && (a.winner === 3 || (seat > 0 && a.winner === seat)),
  );
  grid.hidden = !playing || kind !== "grid";
  memory.hidden = !playing || kind !== "memory";
  if (!memory.hidden) renderMemory(memory, a.cells, canMove);
  for (const [key, draw] of Object.entries(extra)) {
    const node = get(`.pit-${key}`);
    node.hidden = !playing || kind !== key;
    if (!node.hidden) draw(node, a, canMove);
  }
  take.hidden = !playing || kind !== "take";
  if (!grid.hidden) {
    const line = a.winner > 0 ? gridLine(a.cells, a.winner) : undefined;
    squares.forEach((button, i) => {
      const cell = a.cells[i];
      const winning = !!line?.includes(i);
      button.classList.toggle("winning", winning);
      button.textContent = marks[cell];
      button.dataset.mark = String(cell);
      button.setAttribute(
        "aria-label",
        `Row ${Math.floor(i / 3) + 1}, column ${(i % 3) + 1}, ${["empty", "X", "O"][cell]}${winning ? ", winning line" : ""}`,
      );
      button.setAttribute("aria-disabled", String(!canMove || !!cell));
    });
  }
  if (!take.hidden) {
    get(".pit-take strong").textContent =
      `${a.left} coin${a.left === 1 ? "" : "s"} left`;
    Array.from(coins.children).forEach((coin, i) =>
      coin.classList.toggle("taken", i >= a.left),
    );
    amounts.forEach((button, i) =>
      button.setAttribute("aria-disabled", String(!canMove || i >= a.left)),
    );
  }
  cpu.hidden = coop || (!empty && !(waiting && seat));
  join.hidden = !empty && !(waiting && !seat);
  join.textContent = empty
    ? coop
      ? "Invite a teammate"
      : "Play a friend"
    : "Join game";
  join.classList.toggle("primary", !empty);
  again.hidden = !seat || !done || !playing;
  leave.hidden = !seat;
  actions.hidden = watching || (playing && !seat);
  get(".pit-note").textContent = seat
    ? "Closing keeps your seat. The table clears after 60s idle or at race start."
    : "The arcade closes when the race starts.";

  if (focused && !focused.getClientRects().length) {
    const next = pit.querySelector<HTMLElement>(
      '.pit-pick:not([hidden]) [aria-pressed="true"], .pit-body > :not([hidden]) [aria-disabled="false"], .pit-actions button:not([hidden])',
    );
    (next ?? get(".pit-close")).focus();
  }
}

export function pitUpdate(
  a: Arcade,
  people: Member[],
  id: string,
  send: (m: any) => void,
): void {
  const button = document.getElementById("pit")!;
  const watching = !people.some((p) => p.id === id && p.play);
  button.hidden = !id || (watching && !a.seats.length);
  if (button.hidden) return pitClose();
  const seat = a.seats.indexOf(id) + 1;
  let label = "Pit arcade";
  if (a.seats.length === 1)
    label = seat ? "Arcade · Waiting" : `Join ${games[a.kind][0]}`;
  if (a.seats.length === 2) {
    if (!seat) label = `Watch ${games[a.kind][0]}`;
    else if (a.winner !== -1) label = "Arcade · Result";
    else if (a.paused) label = "Arcade · No match";
    else
      label = seat === a.turn + 1 ? "Arcade · Your turn" : "Arcade · In play";
  }
  if (watching) label = `Watch ${games[a.kind][0]}`;
  if (button.textContent !== label) button.textContent = label;
  button.setAttribute("aria-haspopup", "dialog");
  const refresh = () => render(a, people, id);
  button.onclick = () => {
    if (!pit.isConnected) document.body.append(pit);
    refresh();
    pit.showModal();
  };
  pit.onclick = (event) => {
    const target = (event.target as Element).closest("button");
    if (!target || target.getAttribute("aria-disabled") === "true") return;
    if (target.matches(".pit-close")) return pitClose();
    const { kind, value, action } = target.dataset;
    if (kind && Object.hasOwn(games, kind)) {
      choice = kind as Arcade["kind"];
      refresh();
    } else if (value !== undefined) {
      if (a.kind === "memory") {
        // A second tap can beat the network acknowledgement for the first.
        if (pending?.rev === a.rev) {
          if (pending.first !== Number(value)) pending.second ??= Number(value);
          return;
        }
        if (a.cells.filter(Boolean).length % 2 === 0)
          pending = { rev: a.rev, first: Number(value) };
      }
      send({
        type: "arcade",
        action: "move",
        value: Number(value),
        rev: a.rev,
      });
    } else if (action) {
      send({
        type: "arcade",
        action,
        rev: a.rev,
        ...(!a.seats.length ? { kind: choice } : {}),
      });
    }
  };
  if (pit.open) refresh();
  if (pending && a.rev !== pending.rev) {
    const { rev, first, second } = pending;
    pending = undefined;
    if (
      second !== undefined &&
      a.rev === rev + 1 &&
      a.kind === "memory" &&
      a.seats[a.turn] === id &&
      a.cells[first] &&
      !a.cells[second] &&
      !a.paused
    )
      send({ type: "arcade", action: "move", value: second, rev: a.rev });
  }
}

export function pitClose(): void {
  pending = undefined;
  pit.close();
}
