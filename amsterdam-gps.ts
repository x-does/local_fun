import { Worker } from "node:worker_threads";
import type { Point } from "./amsterdam-scene.ts";
export type Waypoint = [number, number, number];
export type Destination = number | Point;
let worker: Worker | undefined,
  serial = 0;
const waiting = new Map<number, (path: Waypoint[] | null) => void>();
export function directions(
  p: Point,
  y: number,
  a: number,
  target: Destination,
): Promise<Waypoint[] | null> {
  if (waiting.size >= 32) return Promise.resolve(null);
  if (!worker) {
    const w = (worker = new Worker(
      new URL("./amsterdam-router.mjs", import.meta.url),
      { execArgv: [] },
    ));
    w.on("message", ({ id, path }) => {
      waiting.get(id)?.(path);
      waiting.delete(id);
      if (!waiting.size) w.unref();
    });
    const clear = () => {
      if (worker !== w) return;
      worker = undefined;
      for (const finish of waiting.values()) finish(null);
      waiting.clear();
    };
    w.on("error", clear);
    w.on("exit", clear);
  }
  const id = ++serial;
  worker.ref();
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    worker!.postMessage({ id, p, y, a, target });
  });
}
