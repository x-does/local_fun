import type { Arcade } from "./arcade.ts";

function toggle(cells: number[], tile: number) {
  cells[tile] ^= 1;
  if (tile >= 3) cells[tile - 3] ^= 1;
  if (tile < 6) cells[tile + 3] ^= 1;
  if (tile % 3 !== 0) cells[tile - 1] ^= 1;
  if (tile % 3 !== 2) cells[tile + 1] ^= 1;
}

export function neonStart(): number[] {
  // Four distinct taps scramble the solved board and also solve it again.
  const cells = Array<number>(9).fill(1);
  const tiles = cells.map((_, i) => i);
  for (let i = 0; i < 4; i++) {
    const index = Math.floor(Math.random() * tiles.length);
    toggle(cells, tiles.splice(index, 1)[0]);
  }
  return cells;
}

export function neon(a: Arcade, value: number): boolean {
  if (a.winner !== -1 || a.left <= 0 || a.paused) return false;
  if (!Number.isInteger(value) || value < 0 || value > 8) return false;

  toggle(a.cells, value);
  a.turn = 1 - a.turn;
  a.left--;
  if (a.cells.every((cell) => cell === 1)) a.winner = 3;
  else if (!a.left) a.winner = 0;
  return true;
}
