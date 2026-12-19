import type { Arcade } from "./arcade.ts";

const lines: number[][] = [];
for (let row = 0; row < 5; row++) {
  for (let col = 0; col < 6; col++) {
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [1, 1],
      [-1, 1],
    ]) {
      const end = col + 3 * dx;
      if (end < 0 || end >= 6 || row + 3 * dy >= 5) continue;
      lines.push([0, 1, 2, 3].map((n) => row * 6 + col + n * (6 * dy + dx)));
    }
  }
}

export function dropLine(cells: number[], mark: number) {
  return lines.find((line) => line.every((i) => cells[i] === mark));
}

export function drop(a: Arcade, value: number): boolean {
  if (
    a.winner !== -1 ||
    a.cells.length !== 30 ||
    !Number.isInteger(value) ||
    value < 0 ||
    value >= 6 ||
    a.cells[value] !== 0
  )
    return false;

  let slot = value + 24;
  while (a.cells[slot] !== 0) slot -= 6;
  const mark = a.turn + 1;
  a.cells[slot] = mark;
  if (dropLine(a.cells, mark)) a.winner = mark;
  else if (!a.cells.includes(0)) a.winner = 0;
  else a.turn = 1 - a.turn;
  return true;
}

export function dropCPU(a: Arcade): number {
  const columns = [2, 3, 1, 4, 0, 5];
  let fallback = -1;
  let safe = -1;
  for (const col of columns) {
    const next = { ...a, cells: a.cells.slice() };
    if (!drop(next, col)) continue;
    if (next.winner > 0) return col;
    if (fallback === -1) fallback = col;
    // A move can also support a winning reply directly above it.
    if (safe !== -1) continue;
    const allowsWin = columns.some((reply) => {
      const after = { ...next, cells: next.cells.slice() };
      return drop(after, reply) && after.winner > 0;
    });
    if (!allowsWin) safe = col;
  }
  return safe === -1 ? fallback : safe;
}
