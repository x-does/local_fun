import type { Arcade } from "./arcade.ts";
import "./dice.css";

const pips = ["", "5", "19", "159", "1379", "13579", "134679"];

export function renderDice(
  parent: HTMLElement,
  a: Arcade,
  canMove: boolean,
): void {
  if (!parent.childElementCount) {
    parent.innerHTML = `
      <div class="dice-board">
        <div class="dice-stats" role="status">
          <div class="dice-score"></div><div class="dice-score"></div>
          <div class="dice-stage">
            <div class="dice-face" aria-hidden="true"></div>
            <div class="dice-pot"></div>
          </div>
        </div>
        <div class="pit-moves">
          <button type="button" data-value="0" aria-label="Roll dice">Roll</button>
          <button type="button" data-value="1" aria-label="Bank points">Bank</button>
        </div>
        <p class="dice-recap"></p>
      </div>`;
  }

  const [, , pot, roll] = a.cells;
  parent.querySelector(".dice-recap")!.textContent =
    a.recap || "Roll to build your pot.";
  parent.querySelectorAll<HTMLElement>(".dice-score").forEach((score, i) => {
    score.textContent = `P${i + 1} · ${a.cells[i]} / 20`;
    score.style.setProperty("--banked", `${Math.min(100, a.cells[i] * 5)}%`);
  });
  const face = parent.querySelector<HTMLElement>(".dice-face")!;
  if (face.dataset.roll !== String(roll)) {
    face.dataset.roll = String(roll);
    face.textContent = roll ? "" : "?";
    for (const pip of pips[roll]) {
      const dot = document.createElement("b");
      const index = Number(pip) - 1;
      dot.style.gridArea = `${1 + Math.floor(index / 3)} / ${1 + (index % 3)}`;
      face.append(dot);
    }
  }
  const result =
    roll === 1 ? "Bust! Rolled 1" : roll ? `Rolled ${roll}` : "Ready";
  parent.querySelector(".dice-pot")!.textContent = `${result}\nPot +${pot}`;
  const [rollButton, bankButton] = parent.querySelectorAll("button");
  const locked = !canMove || a.winner !== -1;
  rollButton.setAttribute("aria-disabled", String(locked));
  bankButton.setAttribute("aria-disabled", String(locked || !pot));
}
