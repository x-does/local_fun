import Fastify from "fastify";
import files from "@fastify/static";
import cookies from "@fastify/cookie";
import rate from "@fastify/rate-limit";
import { WebSocketServer, WebSocket } from "ws";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { accounts, identity, save, environment, sessionCookie } from "./db.ts";
import { Room, clean, clock } from "./room.ts";
import { settings, tracks } from "./game.ts";
import { citySocket } from './amsterdam-server.ts';
const game = process.env.GAME === "tanks" ? "tanks" : "kart",
  base = `/games/${game}${environment === 'prod' ? '' : '-' + environment}/`,
  origin = process.env.PUBLIC_ORIGIN;
const app = Fastify({ bodyLimit: 4096, trustProxy: !!origin });
app.setErrorHandler((err, _req, reply) => {
  const status = (err as { statusCode?: number }).statusCode ?? 500;
  reply
    .code(status)
    .send({
      error: status === 429 ? "Try again in a minute" : "Request unavailable",
    });
});
await app.register(cookies);
await app.register(rate, { max: 180, timeWindow: 60000 });
function allowed(url: string | undefined, host: string | undefined) {
  return url === (origin || `http://${host}`);
}
app.addHook("onRequest", async (req, res) => {
  if (req.method === "POST" && !allowed(req.headers.origin, req.headers.host))
    return res.code(403).send();
});
app.get("/health", () => ({ game, ok: true }));
const revision = existsSync("REVISION") ? readFileSync("REVISION", "utf8").trim() : "development";
app.get(base + "version", (_, reply) => {
  reply.header("Cache-Control", "no-store");
  return { game, revision, tracks, environment };
});
app.get(base + "health", () => ({
  game,
  ok: true,
  watch: process.env.WATCH === "1",
}));
app.get(base.slice(0, -1), (_, r) => r.redirect(base));
app.get("/", (_, r) => r.redirect(base));
accounts(app, base);
await app.register(files, { root: resolve("dist"), prefix: base });
type Client = {
  id: string;
  ws: WebSocket;
  secret: string;
  uid?: number;
  watch?: boolean;
  expires?: number;
  name?: string;
};
type Party = {
  code: string;
  local: boolean;
  room: Room;
  clients: Map<string, Client>;
  users: Map<string, number>;
  watch?: string;
  created: number;
};
const parties = new Map<string, Party>(),
  token = () => randomBytes(18).toString("hex");
const wss = new WebSocketServer({
  noServer: true,
  maxPayload: 32768,
  perMessageDeflate: false,
});
const limits = new Map<string, number>();
setInterval(() => limits.clear(), 60000);
app.server.on("upgrade", (req, socket, head) => {
  const ip = origin
    ? String(req.headers["x-real-ip"])
    : req.socket.remoteAddress || "";
  limits.set(ip, (limits.get(ip) || 0) + 1);
  if (
    (req.url !== base + "ws" && !(game === 'kart' && req.url === base + 'ws?amsterdam')) ||
    !allowed(req.headers.origin, req.headers.host) ||
    limits.get(ip)! > 60 ||
    wss.clients.size >= 512
  )
    return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) =>
    req.url === base + 'ws?amsterdam' ? citySocket(ws) : connect(ws, app.parseCookie(req.headers.cookie || "")[sessionCookie]),
  );
});
function send(c: Client | undefined, m: any) {
  if (
    c?.ws.readyState === 1 &&
    (c.ws.bufferedAmount < 65536 || m.type !== "state" || m.state?.done)
  )
    c.ws.send(JSON.stringify(m));
}
function close(p: Party) {
  parties.delete(p.code);
  for (const c of p.clients.values()) {
    send(c, { type: "ended" });
    c.ws.close();
  }
}
function remove(p: Party, c: Client) {
  p.clients.delete(c.id);
  if (c.watch) return;
  if (
    (p.local && c.id === p.room.owner) ||
    ![...p.clients.values()].some((x) => !x.watch)
  )
    return close(p);
  if (p.local) send(p.clients.get(p.room.owner), { type: "left", id: c.id });
  else p.room.remove(c.id);
}
function create(local: boolean, c: Client, cfg: any, stream: boolean) {
  let code;
  do {
    code = randomBytes(3).toString("hex").toUpperCase();
  } while (parties.has(code));
  const clients = new Map<string, Client>(),
    users = new Map<string, number>();
  const room = new Room(
    c.id,
    settings(cfg, game),
    (m) => {
      for (const peer of clients.values()) send(peer, m);
    },
    (g) => {
      save(g, users).catch(() => console.error("Result storage failed"));
    },
  );
  const p = {
    clients,
    users,
    room,
    code,
    local,
    created: Date.now(),
    watch: stream && process.env.WATCH === "1" ? token() : undefined,
  };
  parties.set(code, p);
  return p;
}
// Only server-created matchmaking grids are discoverable.
function openGrids() {
  return [...parties.values()].filter(({room}) =>
    room.publicStart > Date.now() && !room.game && room.people.size < 8);
}
app.get(base + "api/rooms", (_, reply) => {
  reply.header("Cache-Control", "no-store");
  return openGrids().map(({code, room}) => ({
    code, track: room.cfg.track, players: room.people.size,
    seconds: Math.ceil((room.publicStart - Date.now()) / 1000),
  }));
});
function match(c: Client, m: any): Party | undefined {
  if (game !== "kart" || m.secret || m.watch) return;
  const grids = openGrids();
  if (m.code) return grids.find(p => p.code === m.code);
  if (m.track === undefined && grids.length)
    return grids[Math.floor(Math.random() * grids.length)];
  if (parties.size >= 128) return;
  const track = m.track ?? Math.floor(Math.random() * tracks.length);
  const p = create(false, c, {track, laps: 1, bots: 7, difficulty: 1, chaos: true}, false);
  p.room.publicStart = Date.now() + 25000;
  return p;
}
function connect(ws: WebSocket, sid?: string) {
  let c: Client = { ws, id: token().slice(0, 12), secret: token() },
    p: Party | undefined,
    busy = false,
    count = 0,
    windowStart = Date.now(),
    alive = true;
  const timer = setInterval(() => {
    if (!alive) return ws.terminate();
    alive = false;
    ws.ping();
  }, 15000);
  ws.on("pong", () => (alive = true));
  ws.on("error", () => ws.terminate());
  const fail = (error: string) => {
    send(c, { type: "error", error });
    ws.close();
  };
  ws.on("message", async (raw) => {
    try {
      if (Date.now() - windowStart > 1000) {
        count = 0;
        windowStart = Date.now();
      }
      if (++count > 120) return ws.close();
      const m = JSON.parse(raw.toString());
      if (!m || busy) return;
      if (!p) {
        busy = true;
        const user = await identity(sid).catch(() => undefined);
        if (ws.readyState !== 1) return;
        const name = clean(user?.name || m.name);
        c.uid = user?.id;
        const party = m.type === "match" ? match(c, m) :
          m.type === "create" && parties.size < 128
            ? create(m.local === true, c, m.cfg, m.stream === true)
            : parties.get(m.code);
        if (!party) return fail(m.type === "match" ? "Grid unavailable · try Auto join" : "Room unavailable");
        const prior = party.clients.get(m.id);
        if (m.watch && m.watch === party.watch) {
          if ([...party.clients.values()].filter((x) => x.watch).length >= 8)
            return fail("Broadcast full");
          c.watch = true;
        } else if (
          prior &&
          prior.secret === m.secret &&
          prior.uid === user?.id &&
          !prior.watch && (!prior.expires || prior.expires > Date.now())
        ) {
          c = prior;
          if (c.ws !== ws) c.ws.close(4001, "Session resumed elsewhere");
          c.ws = ws;
          c.expires = undefined;
        } else if (
          (party.room.publicStart && (party.room.game || party.room.people.size >= 8 || party.room.publicStart <= Date.now())) ||
          m.secret ||
          m.watch ||
          party.clients.size >= 20 ||
          [...party.clients.values()].filter((x) => !x.watch).length >= 12
        )
          return fail("Invite invalid or room full");
        p = party;
        c.name = name;
        busy = false;
        p.clients.set(c.id, c);
        if (c.uid) p.users.set(c.id, c.uid);
        const host = p.room.owner === c.id;
        send(c, {
          type: "welcome",
          code: p.code,
          publicGrid: !!p.room.publicStart,
          local: p.local,
          host,
          id: c.id,
          secret: c.secret,
          name,
          cfg: p.room.cfg,
          watch: host ? p.watch : undefined,
          viewer: c.watch,
        });
        if (c.watch) {
          if (!p.local) {
            p.room.info();
            if (p.room.game) p.room.snapshot();
          }
          return;
        }
        if (!p.local) {
          if (!p.room.people.has(c.id)) p.room.add(c.id, name);
          else p.room.info();
          if (p.room.game) p.room.snapshot();
        } else if (!host)
          send(p.clients.get(p.room.owner), {
            type: "request",
            id: c.id,
            name,
          });
        else if (prior) {
          for (const peer of p.clients.values())
            if (peer !== c && !peer.watch && !peer.expires)
              send(c, { type: "request", id: peer.id, name: peer.name });
        }
        return;
      }
      if (c.watch || c.ws !== ws) return;
      const host = p.room.owner === c.id;
      if (m.type === "leave") {
        const old = p;
        p = undefined;
        remove(old, c);
        return ws.close();
      }
      if (host && m.type === "revoke") {
        p.watch = undefined;
        for (const peer of p.clients.values())
          if (peer.watch) {
            send(peer, { type: "ended" });
            peer.ws.close();
          }
        return;
      }
      if (!p.local) return p.room.receive(c.id, m);
      if (
        host &&
        p.watch &&
        m.type === "broadcast" &&
        ["state", "room"].includes(m.data?.type)
      ) {
        for (const peer of p.clients.values())
          if (peer.watch) send(peer, m.data);
        return;
      }
      const target = p.clients.get(m.to);
      if (!target || target.watch || (!host && m.to !== p.room.owner)) return;
      if (host && m.type === "reject") {
        send(target, { type: "error", error: "Host declined" });
        target.ws.close();
      }
      if (m.type === "signal")
        send(target, { type: "signal", id: c.id, data: m.data });
    } catch {
      fail("Unable to connect");
    }
  });
  ws.on("close", () => {
    clearInterval(timer);
    if (!p || !parties.has(p.code) || c.ws !== ws) return;
    if (c.watch) remove(p, c);
    else c.expires = Date.now() + (p.room.publicStart && !p.room.game ? 5000 : 60000);
  });
}
clock(() => {
  for (const p of parties.values()) if (!p.local) {
    if (p.room.publicStart && !p.room.game && Date.now() >= p.room.publicStart) {
      // Keep seats briefly across refreshes, but never start with absent drivers.
      for (const c of p.clients.values()) if (c.expires) remove(p, c);
      if (!p.clients.size) continue;
      p.room.startPublic();
    }
    p.room.step();
  }
});
setInterval(() => {
  for (const p of parties.values()) {
    if (Date.now() - p.created > 14400000) {
      close(p);
      continue;
    }
    for (const c of p.clients.values())
      if (c.expires && c.expires < Date.now()) remove(p, c);
  }
}, 1000);
await app.listen({
  port: Number(process.env.PORT || 3000),
  host: process.env.BIND || "127.0.0.1",
});
