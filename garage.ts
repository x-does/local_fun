import { localStorage } from './browser-storage.ts';
import * as T from "three";
import { model } from "./models.ts";
import { sportsCar } from "./sports-car.ts";
import { botNames, designCount, helmets, options, paints, parts, validDesign, visors } from "./designs.ts";
import "./garage.css";

const storage = (/^\/games\/kart-(st|dev[123])\/$/.test(location.pathname) ? location.pathname : '') + "pref:kart-design";
export function savedDesign() {
  const raw = localStorage.getItem(storage);
  return raw !== null && validDesign(+raw) ? +raw : undefined;
}
const dialog = document.querySelector<HTMLDialogElement>("#garage")!;
const seat = dialog.querySelector<HTMLSelectElement>("#garageSeat")!;
const canvas = dialog.querySelector("canvas")!;
const button = (id: string) => dialog.querySelector<HTMLButtonElement>("#" + id)!;
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(32, 1, 0.1, 40);
const key = new T.DirectionalLight("#fff0d8", 2.2);
key.position.set(-4, 6, 3);
scene.add(key, new T.HemisphereLight("#ffffff", "#c2adef", 2));
let renderer: T.WebGLRenderer | undefined;
let kart: ReturnType<typeof model> | ReturnType<typeof sportsCar> | undefined;
let draft: number[] = [];
let driver = false, rotation = 0;
function render() {
  if (!dialog.open || !kart) return;
  renderer ??= new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const target = driver ? 1.65 : .77;
  const distance = driver ? 3.65 : Math.max(6.7, 8.6 / camera.aspect);
  const a = (driver ? 0.48 : 3.86) + rotation;
  camera.position.set(Math.sin(a)*distance, target + distance * (driver ? .15 : .42), Math.cos(a)*distance);
  camera.lookAt(0, target, 0);
  renderer.render(scene, camera);
}
function clear() {
  if (!kart) return;
  scene.remove(kart);
  kart.traverse(part=>{
    if(part instanceof T.Mesh) {
      part.geometry.dispose();
      part.material.dispose();
    }
  });
  if ('far' in kart) kart.far.dispose();
  kart = undefined;
}
const swatches: Record<number, string[]> = { 0: paints, 3: helmets, 4: visors };
const groups = options.map(([name, ...choices], i) => {
  const group = document.createElement("fieldset");
  const title = document.createElement("legend");
  title.textContent = name;
  group.append(title);
  choices.forEach((choice, j) => {
    const b = document.createElement("button");
    b.textContent = choice;
    if (swatches[i]) b.style.setProperty("--chip", swatches[i][j]);
    b.onclick = () => {
      const index = seat.selectedIndex;
      draft[index] += (j - parts(draft[index])[i]) * 3 ** i;
      rotation = 0;
      refresh();
    };
    group.append(b);
  });
  dialog.querySelector("#garageOptions")!.append(group);
  return group;
});
function refresh() {
  const code = draft[seat.selectedIndex];
  const selected = parts(code);
  groups.forEach((group, i) => {
    group.hidden = (i >= 3) !== driver;
    group.querySelectorAll("button").forEach((b,j) => b.setAttribute("aria-pressed", String(selected[i] === j)));
  });
  button("kartTab").setAttribute("aria-pressed", String(!driver));
  button("driverTab").setAttribute("aria-pressed", String(driver));
  clear();
  kart = driver ? model("kart", undefined, 0, code) : sportsCar(paints[selected[0]], code,true);
  scene.add(kart);
  render();
}
new ResizeObserver(render).observe(canvas);
dialog.onclose = clear;
seat.onchange = refresh;
button("garageCancel").onclick = () => dialog.close();
button("rotateKart").onclick = () => { rotation += Math.PI / 2; render(); };
button("shuffleLook").onclick = () => {
  draft[seat.selectedIndex] = Math.floor(Math.random() * designCount);
  refresh();
};
for (const tab of ["kartTab", "driverTab"]) button(tab).onclick = () => {
  driver = tab === "driverTab";
  rotation = 0;
  refresh();
};
export function garage(mine: number, bots: number[], save: (code: number, bot?: number) => void) {
  draft = [mine, ...bots];
  seat.replaceChildren(new Option("My driver"), ...bots.map((_, i) => new Option(`Bot · ${botNames[i]}`)));
  seat.selectedIndex = 0;
  seat.hidden = !bots.length;
  driver = false;
  rotation = 0;
  button("saveLook").onclick = () => {
    localStorage.setItem(storage, String(draft[0]));
    save(draft[0]);
    bots.forEach((code, i) => {
      if (draft[i+1] !== code) save(draft[i+1], i);
    });
    dialog.close();
  };
  dialog.showModal();
  refresh();
}
