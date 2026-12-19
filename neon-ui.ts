import type { Arcade } from "./arcade.ts";
import "./neon.css";

export function renderNeon(
  parent: HTMLElement,
  a: Arcade,
  canMove: boolean,
): void {
  if (!parent.childElementCount) {
    parent.classList.add("neon-board");
    for (let i = 0; i < 9; i++) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.value = String(i);
      parent.append(button);
    }
  }

  a.cells.forEach((value, i) => {
    const button = parent.children[i];
    button.setAttribute("aria-disabled", String(!canMove || a.winner !== -1));
    button.setAttribute("data-lit", String(value));
    button.setAttribute(
      "aria-label",
      `Tile ${i + 1}, ${value ? "lit" : "off"}`,
    );
  });
}
