import type { Arcade } from "./arcade.ts";

const target = 20;

// cells: player 1 bank, player 2 bank, current pot, last roll.
export function dice(a: Arcade, value: number): boolean {
  const { cells, turn } = a;
  if (a.winner !== -1 || (value !== 0 && value !== 1)) return false;

  if (value === 0) {
    const roll = 1 + Math.floor(Math.random() * 6);
    cells[3] = roll;
    if (roll !== 1) {
      cells[2] += roll;
      return true;
    }
  } else {
    if (!cells[2]) return false;
    cells[turn] += cells[2];
    if (cells[turn] >= target) a.winner = turn + 1;
  }
  cells[2] = 0;
  if (a.winner === -1) a.turn = 1 - turn;
  return true;
}

export function diceCPU(a: Arcade): number {
  const pot = a.cells[2];
  return pot >= 8 || a.cells[a.turn] + pot >= target ? 1 : 0;
}
