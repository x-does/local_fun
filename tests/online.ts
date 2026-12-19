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
  // A pong confirms the server has processed earlier frames on this socket.
  function flush() {
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("Missing pong")), 5000);
      ws.once("pong", () => {
        clearTimeout(timer);
        resolve();
      });
      ws.ping();
    });
  }
  return { send, until, hello, events, flush };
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
  const clients = [...drivers, host, viewer];
  async function boardAt(rev: number) {
    const boards = await Promise.all(
      clients.map(async (client) => {
        const room = await client.until(
          (m) => m.type === "room" && m.arcade?.rev === rev,
        );
        return room.arcade;
      }),
    );
    for (const board of boards) assert.deepEqual(board, boards[0]);
    return boards[0];
  }

  const empty = await boardAt(0);
  assert.deepEqual(empty.seats, []);
  const joinSeat = { type: "arcade", action: "join", kind: "grid" };
  const move = { type: "arcade", action: "move" };
  for (const spectator of [host, viewer])
    spectator.send({ ...joinSeat, rev: empty.rev });
  await Promise.all([host.flush(), viewer.flush()]);

  const [first, ...contenders] = drivers;
  first.send({ ...joinSeat, rev: empty.rev });
  const waiting = await boardAt(1);
  assert.deepEqual(waiting.seats, [first.hello.id]);
  for (const driver of contenders)
    driver.send({ ...joinSeat, rev: waiting.rev });
  const full = await boardAt(2);
  assert.equal(full.seats.length, 2);
  assert.equal(full.seats[0], first.hello.id);
  const second = contenders.find((d) => d.hello.id === full.seats[1]);
  assert(second);
  assert.equal(full.turn, 0);

  for (const spectator of [host, viewer])
    spectator.send({ ...move, rev: full.rev, value: 8 });
  await Promise.all([host.flush(), viewer.flush()]);
  first.send({ ...move, rev: full.rev, value: 4 });
  const opening = await boardAt(3);
  assert.deepEqual(opening.cells, [0, 0, 0, 0, 1, 0, 0, 0, 0]);
  assert.equal(opening.turn, 1);

  // The same player sends both frames in order. Only the current revision can win.
  second.send({ ...move, rev: full.rev, value: 1 });
  second.send({ ...move, rev: opening.rev, value: 0 });
  const playing = await boardAt(4);
  assert.deepEqual(playing.cells, [2, 0, 0, 0, 1, 0, 0, 0, 0]);
  assert.deepEqual(playing.seats, full.seats);
  assert.equal(playing.turn, 0);
  assert.equal(playing.winner, -1);

  viewer.send({ type: "start" });
  drivers[0].send({ type: "start" });
  await Promise.all([viewer.flush(), drivers[0].flush()]);
  await host.flush();
  assert(!host.events.some((m) => m.type === "state"));
  host.send({ type: "start" });
  await first.until((m) => m.type === "state");
  first.send({ ...move, rev: playing.rev, value: 8 });
  const interval = setInterval(
    () => drivers.forEach((d) => d.send({ type: "input", gas: 1 })),
    100,
  );
  try {
    await Promise.all(
      clients.map(async (d) => {
        const { state } = await d.until((m) => m.state?.t >= 30);
        assert(!d.events.some((m) => m.arcade?.rev > playing.rev));
        const start = d.events.findIndex((m) => m.type === "state");
        assert(start >= 0);
        assert(!d.events.slice(start).some((m) => m.arcade || m.state?.arcade));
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
    "Arcade seats, moves, race preemption, eight racers, TV host, viewer and invite revocation passed",
  );
} finally {
  for (const socket of sockets) socket.close();
}
