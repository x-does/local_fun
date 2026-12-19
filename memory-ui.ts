import "./memory.css";

const faces = [
  [
    "Face down",
    "#c5aaff",
    '<path d="M6 9h8l9 15-9 15H6l9-15zm15 0h8l9 15-9 15h-8l9-15z"/>',
  ],
  [
    "Helmet",
    "#ff786e",
    '<path d="M5 26a19 19 0 0 1 36-9H21l4 10h18v10L8 41z"/><path fill="#fff" d="M25 20h16l2 4H27z"/><circle cx="16" cy="23" r="3" fill="#17152a"/>',
  ],
  [
    "Trophy",
    "#ffcf42",
    '<path d="M13 5h22v11q0 12-9 14v7h8v5H14v-5h8v-7q-9-2-9-14z"/><path fill="none" stroke="currentColor" stroke-width="4" d="M14 10H5q0 14 13 14m16-14h9q0 14-13 14"/><path fill="#fff" d="M17 9h3v10h-3z"/>',
  ],
  [
    "Wheel",
    "#59eaff",
    '<circle cx="24" cy="24" r="16" fill="none" stroke="currentColor" stroke-width="7"/><path d="M21 11h6v9l9-3 2 5-10 3 6 8-5 3-5-8-5 8-5-3 6-8-10-3 2-5 9 3z"/><circle cx="24" cy="24" r="3" fill="#fff"/>',
  ],
  [
    "Fuel pump",
    "#a3f96a",
    '<path d="M6 42v-5h3V6h21v31h3v5z"/><path fill="#17152a" d="M13 10h13v10H13z"/><path fill="none" stroke="currentColor" stroke-width="4" d="M29 24q6 0 6 5v4a3 3 0 0 0 6 0V15l-7-7"/><path fill="#fff" d="M15 12h9v3h-9z"/>',
  ],
  [
    "Lightning bolt",
    "#ff8c35",
    '<path d="M22 4h16L27 19h14L12 45l8-20H7z"/><path fill="#fff" d="M24 7h6L16 21z"/>',
  ],
  [
    "Checkered flag",
    "#ff83d6",
    '<path d="M7 5h4v39H7zm4 1h32v24H11z"/><path fill="#17152a" d="M11 6h8v8h-8zm16 0h8v8h-8zm-8 8h8v8h-8zm16 0h8v8h-8zm-24 8h8v8h-8zm16 0h8v8h-8z"/>',
  ],
];

export function renderMemory(
  parent: HTMLElement,
  visible: number[],
  canMove: boolean,
): void {
  if (!parent.childElementCount) {
    parent.classList.add("memory-board");
    for (let i = 0; i < 12; i++) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.value = String(i);
      parent.append(button);
    }
  }

  for (let i = 0; i < 12; i++) {
    const button = parent.children[i] as HTMLButtonElement;
    const value = visible[i] ?? 0;
    button.setAttribute("aria-disabled", String(!canMove || value !== 0));
    if (button.dataset.face === String(value)) continue;

    const [label, color, drawing] = faces[value];
    button.dataset.face = String(value);
    button.setAttribute("aria-label", `Tile ${i + 1}, ${label}`);
    button.innerHTML = `<svg aria-hidden="true" viewBox="0 0 48 48" color="${color}" fill="currentColor">${drawing}</svg>`;
  }
}
