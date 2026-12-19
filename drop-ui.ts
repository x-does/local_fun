import type { Arcade } from "./arcade.ts";
import { dropLine } from "./drop.ts";
import "./drop.css";

export function renderDrop(
  parent: HTMLElement,
  a: Arcade,
  canMove: boolean,
): void {
  parent.classList.add("drop-board");
  const line = a.winner > 0 ? dropLine(a.cells, a.winner) : undefined;
  for (let col = 0; col < 6; col++) {
    let button = parent.children[col] as HTMLButtonElement;
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.dataset.value = String(col);
      for (let row = 0; row < 5; row++)
        button.append(document.createElement("b"));
      parent.append(button);
    }
    const stack: string[] = [];
    for (let row = 0; row < 5; row++) {
      const index = row * 6 + col;
      const mark = a.cells[index] ?? 0;
      const disc = button.children[row] as HTMLElement;
      disc.dataset.mark = String(mark);
      disc.classList.toggle("connected", !!line?.includes(index));
      if (mark) stack.unshift(`P${mark}`);
    }
    const full = stack.length === 5;
    button.setAttribute(
      "aria-disabled",
      String(!canMove || full || a.winner !== -1),
    );
    const contents = stack.length ? `bottom up: ${stack.join(", ")}` : "empty";
    button.setAttribute(
      "aria-label",
      `Column ${col + 1}, ${full ? "full, " : ""}${contents}`,
    );
  }
}
