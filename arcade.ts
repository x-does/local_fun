import { flip, newMemory, settle, type Memory } from "./memory.ts";
import { drop, dropCPU } from "./drop.ts";
import { dice, diceCPU } from "./dice.ts";
import { neon, neonStart } from "./neon.ts";

const kinds = ["grid", "take", "memory", "drop", "dice", "neon"] as const;

export type Arcade = {
  kind: (typeof kinds)[number];
  seats: string[];
  turn: number; // Index into seats. Marks and winning players are one-based.
  cells: number[];
  left: number;
  winner: number; // -1 ongoing, 0 draw/team loss, 1 or 2 won, 3 team win
  paused?: boolean;
  recap?: string;
  rev: number;
  expires: number;
};

const idleMs = 60_000;
// Deck order stays with the room authority, never in the broadcast snapshot.
const decks = new WeakMap<Arcade, Memory>();
export function memoryCheckpoint(a: Arcade) {
  return decks.get(a);
}
export function restoreMemory(a: Arcade, saved?: Memory) {
  if (a.kind !== "memory" || !a.seats.length) return;
  // Older checkpoints have no deck; release the table rather than guessing it.
  if (!saved) return clearTable(a);
  decks.set(a, { ...saved, visible: a.cells });
}
function shuffle(a: Arcade) {
  const game = newMemory();
  decks.set(a, game);
  a.cells = game.visible;
  a.left = game.tries;
  a.paused = false;
}

function board() {
  return { turn: 0, cells: Array<number>(9).fill(0), left: 13, winner: -1 };
}

function prepare(a: Arcade) {
  delete a.recap;
  Object.assign(a, board());
  if (a.kind === "memory") shuffle(a);
  if (a.kind === "drop") a.cells = Array(30).fill(0);
  if (a.kind === "dice") a.cells = [0, 0, 0, 0];
  if (a.kind === "neon") {
    a.cells = neonStart();
    a.left = 10;
  }
}

export function newArcade(): Arcade {
  return { kind: "grid", seats: [], ...board(), rev: 0, expires: 0 };
}

function clearTable(a: Arcade) {
  decks.delete(a);
  delete a.paused;
  delete a.recap;
  Object.assign(a, newArcade(), { rev: a.rev + 1 });
  return true;
}

export function arcadeLeave(a: Arcade, id: string): boolean {
  return a.seats.includes(id) && clearTable(a);
}

export function arcadeExpire(a: Arcade, now: number): boolean {
  if (a.expires > 0 && now >= a.expires) return clearTable(a);
  if (a.paused && settle(decks.get(a)!, now)) {
    a.paused = false;
    a.rev++;
    return true;
  }
  return false;
}

const lines = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function gridLine(cells: number[], mark: number) {
  return lines.find((line) => line.every((i) => cells[i] === mark));
}

function play(a: Arcade, value: number) {
  if (!Number.isInteger(value)) return false;
  if (a.kind === "drop") return drop(a, value);
  if (a.kind === "dice") return dice(a, value);
  if (a.kind === "neon") return neon(a, value);
  const mark = a.turn + 1;
  if (a.kind === "grid") {
    if (a.cells[value] !== 0) return false;
    a.cells[value] = mark;
    if (gridLine(a.cells, mark)) a.winner = mark;
    else if (!a.cells.includes(0)) a.winner = 0;
  } else {
    if (value < 1 || value > 3 || value > a.left) return false;
    a.left -= value;
    if (!a.left) a.winner = mark;
  }
  if (a.winner === -1) a.turn = 1 - a.turn;
  return true;
}

function cpuChoice(a: Arcade) {
  if (a.kind === "drop") return dropCPU(a);
  if (a.kind === "dice") return diceCPU(a);
  if (a.kind === "take") return a.left % 4 || 1;
  // Win or block an immediate threat, but leave forks for the player to find.
  const cells = a.cells.slice();
  for (const mark of [2, 1]) {
    for (let i = 0; i < cells.length; i++) {
      if (cells[i]) continue;
      cells[i] = mark;
      if (gridLine(cells, mark)) return i;
      cells[i] = 0;
    }
  }
  return cells[4] === 0 ? 4 : cells.indexOf(0);
}

export function arcadeMove(
  a: Arcade,
  id: string,
  m: any,
  now: number,
): boolean {
  if (
    !id ||
    id === "cpu" ||
    m?.type !== "arcade" ||
    m.rev !== a.rev ||
    (a.expires && now >= a.expires) ||
    (m.kind !== undefined && !kinds.includes(m.kind)) ||
    (a.seats.length && m.kind !== undefined && m.kind !== a.kind)
  )
    return false;

  switch (m.action) {
    case "join":
    case "cpu":
      if (m.action === "cpu" && ["memory", "neon"].includes(m.kind ?? a.kind))
        return false;
      if (!a.seats.length) {
        a.kind = m.kind ?? "grid";
        prepare(a);
        a.seats.push(id);
      } else {
        if (a.seats.length !== 1) return false;
        if (m.action === "cpu" ? a.seats[0] !== id : a.seats[0] === id)
          return false;
        if (m.action === "join") a.seats.push(id);
      }
      if (m.action === "cpu") a.seats.push("cpu");
      break;
    case "leave":
      return arcadeLeave(a, id);
    case "again":
      if (a.winner === -1 || !a.seats.includes(id)) return false;
      if (["take", "drop", "dice"].includes(a.kind) && a.seats[1] !== "cpu")
        a.seats.reverse();
      prepare(a);
      break;
    case "move":
      if (a.seats.length !== 2 || a.winner !== -1 || a.seats[a.turn] !== id)
        return false;
      if (a.kind === "memory") {
        const game = decks.get(a)!;
        const result = flip(game, m.value, now);
        if (result === "invalid") return false;
        a.left = game.tries;
        a.paused = result === "miss";
        if (result === "won") a.winner = 3;
        else if (result === "lost") a.winner = 0;
        else if (result !== "first") a.turn = 1 - a.turn;
        break;
      }
      const bank = a.cells[1],
        pot = a.cells[2],
        player = a.turn;
      if (!play(a, m.value)) return false;
      const afterMove = a.left;
      const cpuTurn = a.seats[a.turn] === "cpu";
      // Dice can roll repeatedly; every successful roll adds at least two.
      for (
        let i = 0;
        i < 12 && a.winner === -1 && a.seats[a.turn] === "cpu";
        i++
      )
        if (!play(a, cpuChoice(a))) break;
      if (a.kind === "take") {
        a.recap = `P${player + 1} took ${m.value}`;
        if (cpuTurn) a.recap += ` · CPU took ${afterMove - a.left}`;
      } else if (a.kind === "dice") {
        const gained = a.cells[1] - bank;
        a.recap =
          m.value === 1
            ? `P${player + 1} banked ${pot}`
            : a.cells[2]
              ? `P${player + 1} rolled ${a.cells[3]}`
              : `P${player + 1} bust · lost ${pot}`;
        if (cpuTurn)
          a.recap += gained ? ` · CPU banked ${gained}` : " · CPU bust";
      }
      break;
    default:
      return false;
  }
  a.rev++;
  a.expires = now + idleMs;
  return true;
}
