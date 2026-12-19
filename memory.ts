export type Memory = {
  deck: number[];
  visible: number[];
  first: number;
  tries: number;
  pauseUntil: number;
};

export function newMemory(): Memory {
  const deck = Array.from({ length: 12 }, (_, i) => (i % 6) + 1);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return {
    deck,
    visible: Array(12).fill(0),
    first: -1,
    tries: 12,
    pauseUntil: 0,
  };
}

export function flip(
  m: Memory,
  index: number,
  now: number,
): "invalid" | "first" | "match" | "miss" | "won" | "lost" {
  if (
    m.tries <= 0 ||
    m.pauseUntil !== 0 ||
    !Number.isInteger(index) ||
    m.visible[index] !== 0
  )
    return "invalid";

  m.visible[index] = m.deck[index];
  if (m.first === -1) {
    m.first = index;
    return "first";
  }

  const matched = m.visible[m.first] === m.visible[index];
  m.first = -1;
  m.tries--;
  if (matched && !m.visible.includes(0)) return "won";
  if (m.tries === 0) return "lost";
  if (matched) return "match";
  m.pauseUntil = now + 1100;
  return "miss";
}

export function settle(m: Memory, now: number): boolean {
  if (!m.pauseUntil || now < m.pauseUntil || m.tries <= 0) return false;
  // Only the two missed tiles have values that appear once on the board.
  m.visible.forEach((value, i, board) => {
    if (value && board.indexOf(value) === board.lastIndexOf(value))
      board[i] = 0;
  });
  m.pauseUntil = 0;
  return true;
}
