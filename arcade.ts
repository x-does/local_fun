import { flip, newMemory, settle, type Memory } from "./memory.ts";

export type Arcade = {
  kind: "grid" | "take" | "memory";
  seats: string[];
  turn: number; // Index into seats. Marks and winning players are one-based.
  cells: number[];
  left: number;
  winner: number; // -1 ongoing, 0 draw/team loss, 1 or 2 won, 3 team win
  paused?: boolean;
  rev: number;
  expires: number;
};

const idleMs = 60_000;
// Deck order stays with the room authority, never in the broadcast snapshot.
const decks = new WeakMap<Arcade, Memory>();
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

export function newArcade(): Arcade {
  return { kind: "grid", seats: [], ...board(), rev: 0, expires: 0 };
}

function clearTable(a: Arcade) {
  decks.delete(a);
  delete a.paused;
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

function wins(cells: number[], mark: number) {
  return lines.some((line) => line.every((i) => cells[i] === mark));
}

function play(a: Arcade, value: number) {
  if (!Number.isInteger(value)) return false;
  const mark = a.turn + 1;
  if (a.kind === "grid") {
    if (a.cells[value] !== 0) return false;
    a.cells[value] = mark;
    if (wins(a.cells, mark)) a.winner = mark;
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
  if (a.kind === "take") return a.left % 4 || 1;
  // Win or block an immediate threat, but leave forks for the player to find.
  const cells = a.cells.slice();
  for (const mark of [2, 1]) {
    for (let i = 0; i < cells.length; i++) {
      if (cells[i]) continue;
      cells[i] = mark;
      if (wins(cells, mark)) return i;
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
    (m.kind !== undefined &&
      m.kind !== "grid" &&
      m.kind !== "take" &&
      m.kind !== "memory") ||
    (a.seats.length && m.kind !== undefined && m.kind !== a.kind)
  )
    return false;

  switch (m.action) {
    case "join":
    case "cpu":
      if (m.action === "cpu" && (m.kind ?? a.kind) === "memory") return false;
      if (!a.seats.length) {
        a.kind = m.kind ?? "grid";
        if (a.kind === "memory") shuffle(a);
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
      if (a.kind === "take" && a.seats[1] !== "cpu") a.seats.reverse();
      Object.assign(a, board());
      if (a.kind === "memory") shuffle(a);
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
      if (!play(a, m.value)) return false;
      if (a.winner === -1 && a.seats[a.turn] === "cpu") play(a, cpuChoice(a));
      break;
    default:
      return false;
  }
  a.rev++;
  a.expires = now + idleMs;
  return true;
}
