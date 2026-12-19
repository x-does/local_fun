import WebSocket from "ws";
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:13100";
const sockets: WebSocket[] = [];
async function join(data: object) {
  const ws = new WebSocket(origin.replace("http", "ws") + "/games/kart/ws", {
    origin,
  });
  sockets.push(ws);
  const send = (m: object) => ws.send(JSON.stringify(m));
  const events: any[] = [];
  ws.on("message", (raw) => events.push(JSON.parse(raw.toString())));
  async function until(test: (m: any) => boolean) {
    const end = Date.now() + 10000;
    while (Date.now() < end) {
      const item = events.find(test);
      if (item) return item;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw Error("Timed out waiting for server event");
  }
  ws.on("open", () => send(data));
  const hello = await until((m) => ["welcome", "error"].includes(m.type));
  return { send, until, hello, events };
}
try {
  const host = await join({
    type: "create",
    name: "TV",
    cfg: { laps: 1 },
    stream: true,
  });
  host.send({ type: "role" });
  const { code, watch } = host.hello;
  assert(watch);
  const drivers = await Promise.all(
    Array.from({ length: 8 }, (_, i) => join({ code, name: `Racer${i}` })),
  );
  const viewer = await join({ code, watch });
  assert(viewer.hello.viewer);
  for (const d of drivers) d.send({ type: "ready" });
  await host.until((m) => m.people?.filter((p: any) => p.ready).length === 8);
  viewer.send({ type: "start" });
  drivers[0].send({ type: "start" });
  await new Promise((r) => setTimeout(r, 100));
  assert(!host.events.some((m) => m.type === "state"));
  host.send({ type: "start" });
  const interval = setInterval(
    () => drivers.forEach((d) => d.send({ type: "input", gas: 1 })),
    100,
  );
  try {
    await Promise.all(
      [...drivers, host, viewer].map(async (d) => {
        const { state } = await d.until((m) => m.state?.t >= 30);
        assert.equal(state.cars.length, 8);
        assert(state.cars.every((c: any) => c.v > 10));
      }),
    );
  } finally {
    clearInterval(interval);
  }
  host.send({ type: "revoke" });
  await viewer.until((m) => m.type === "ended");
  assert.equal((await join({ code, watch })).hello.type, "error");
  console.log(
    "Eight simultaneous racers, TV host, read-only viewer, invite revocation passed",
  );
} finally {
  for (const socket of sockets) socket.close();
}
