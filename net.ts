import { localStorage, sessionStorage } from './browser-storage.ts';
import { Room, clock } from "./room.ts";
const resumeKey = "resume" + location.pathname;
export function lastSession() {
  const raw = localStorage.getItem(resumeKey);
  if (!raw) return;
  const saved = JSON.parse(raw);
  if (saved.updated + 60000 > Date.now()) return saved;
  localStorage.removeItem(resumeKey);
}
export class Network {
  private session?: {id:string; secret:string; code:string; name:string; local:boolean};
  private offlineSince = 0;
  private keep?: number;
  private retryTimer?: number;
  private absent = new Map<string, number>();
  private checkpointKey() { return `${resumeKey}:${this.code}:${this.id}`; }
  private persist = () => {
    if (!this.session || this.closed) return;
    try {
      localStorage.setItem(resumeKey, JSON.stringify({...this.session, updated:this.offlineSince || Date.now()}));
      if (this.room) localStorage.setItem(this.checkpointKey(), JSON.stringify(this.room.checkpoint()));
    } catch { /* Play can continue when persistent storage is full. */ }
  };
  ws?: WebSocket;
  room?: Room;
  peers = new Map<string, RTCPeerConnection>();
  channels = new Map<string, RTCDataChannel>();
  names = new Map<string, string>();
  verified = new Set<string>();
  timer?: ReturnType<typeof setInterval>;
  host = false;
  local = false;
  stream = false;
  viewer = false;
  id = "";
  code = "";
  closed = false;
  joined = false;
  retry = 0;
  lastHostPacket = 0;
  constructor(public event: (m: any) => void) {}
  pipe(m: any) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m));
  }
  send(m: any) {
    if (this.viewer) return;
    if (!this.local) this.pipe(m);
    else if (this.room) this.room.receive(this.id, m);
    else this.transmit("host", m);
  }
  transmit(id: string, m: any) {
    if (this.host && !this.verified.has(id)) return;
    const fast =
      m.type === "input" ||
      (m.type === "state" &&
        !m.state.done &&
        !m.state.cup?.pause &&
        !m.state.cup?.resume &&
        m.state.t !== -180);
    const ch =
      this.channels.get(id + (fast ? ":fast" : "")) ?? this.channels.get(id);
    if (ch?.readyState === "open" && (!fast || ch.bufferedAmount < 32000))
      ch.send(JSON.stringify(m));
  }
  connect(hello: any) {
    if (hello.secret) this.session = hello;
    const previous = this.ws;
    const ws = (this.ws = new WebSocket(
      new URL("ws", location.href.replace(/^http/, "ws")),
    ));
    previous?.close();
    ws.onopen = () => { if (this.ws === ws) this.pipe(hello); };
    ws.onmessage = (e) => {
      if (this.closed || ws !== this.ws) return;
      const m = JSON.parse(e.data);
      if (m.type === "welcome") {
        this.retry = 0;
        this.offlineSince = 0;
        this.id = m.id;
        this.code = m.code;
        this.local = m.local;
        this.host = m.host;
        this.viewer = !!m.viewer;
        this.stream = !!m.watch;
        if (!this.viewer) {
          this.session = {id:m.id, secret:m.secret, code:m.code, name:m.name, local:m.local};
          sessionStorage.setItem(resumeKey, JSON.stringify(this.session));
          if (!this.keep) {
            this.keep = window.setInterval(this.persist, 2000);
            window.addEventListener("pagehide", this.persist);
          }
        }
        if (this.room) {
          this.event({type:"notice",text:"LAN signaling restored"});
          return;
        }
        this.event(m);
        if (this.local && this.host) {
          const checkpoint = hello.secret && localStorage.getItem(this.checkpointKey());
          if (hello.secret && !checkpoint) return this.fail("Host race data unavailable");
          this.room = new Room(m.id, m.cfg, (data) => {
            if (data.type === "room" || data.state?.t === -180 || data.state?.done || data.state?.cup?.pause) this.persist();
            this.event(data);
            for (const id of this.peers.keys()) this.transmit(id, data);
            if (this.stream) this.pipe({ type: "broadcast", data });
          });
          if (checkpoint) {
            this.room.restore(JSON.parse(checkpoint));
            for (const p of this.room.people.values()) if (p.id !== this.id && !p.localTo) this.reserve(p.id);
          } else this.room.add(m.id, m.name);
          this.timer = clock(() => {
            this.room?.step();
            const game = this.room?.game;
            // Fill the two ticks between network snapshots for the host only.
            if (
              game &&
              !game.done &&
              !game.cup?.pause &&
              !game.cup?.resume &&
              game.t % 3 !== 0
            )
              this.event({ type: "tick", state: game });
          });
          this.lastHostPacket = Date.now();
          const heartbeat = setInterval(() => {
            if (this.closed) {
              clearInterval(heartbeat);
              return;
            }
            for (const id of this.verified) this.transmit(id, { type: "ping" });
          }, 1500);
        } else if (this.local && !this.viewer)
          setTimeout(() => {
            if (this.ws === ws && !this.joined && !this.closed)
              this.fail(
                "No direct connection. Check host approval, same Wi-Fi and guest isolation.",
              );
          }, 45000);
        this.persist();
      } else if (m.type === "error" && this.local && (this.room || this.joined)) {
        // A signaling service restart must not tear down working direct play.
        this.retry = 30;
        this.event({type:"notice",text:"Signaling offline · existing LAN connections only"});
      } else if (m.type === "signal") {
        const pending = this.signal(m.id, m.data);
        const peer = this.host ? m.id : "host", pc = this.peers.get(peer);
        pending.catch(() => { if (this.peers.get(peer) === pc) this.drop(m.id); });
      } else if (m.type === "request") {
        this.names.set(m.id, m.name);
        if (this.room?.people.has(m.id)) {
          const pending = this.approve(m.id), pc = this.peers.get(m.id);
          pending.catch(() => { if (this.peers.get(m.id) === pc) this.drop(m.id); });
        } else this.event(m);
      } else if (m.type === "left") {
        if (!this.verified.has(m.id)) this.remove(m.id);
      } else if (m.type === "error" || m.type === "ended")
        this.fail(m.error || "Session ended");
      else this.event(m);
    };
    ws.onclose = (event) => {
      if (this.closed || ws !== this.ws) return;
      this.offlineSince ||= Date.now();
      if (event.code === 4001) {
        this.stop(true);
        this.event({type:"error",error:"Room opened in another tab"});
        return;
      }
      if (this.local && (this.room || this.joined)) {
        this.event({
          type: "notice",
          text: "Signaling offline · existing LAN connections only",
        });
      }
      this.reconnect();
    };
  }
  private reconnect() {
    if (this.closed || this.retryTimer) return;
    if (!this.session || this.retry++ >= 42) {
      if (this.local && (this.room || this.joined)) return;
      return this.fail("Connection lost · rejoin the room");
    }
    // A signaling outage alone does not interrupt an established LAN game.
    if (!this.local || (!this.room && !this.joined))
      this.event({type:"reconnecting", code:this.code || this.session.code});
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = undefined;
      if (!this.closed) this.connect(this.session);
    }, 1400);
  }
  fail(error: string) {
    this.stop();
    this.event({ type: "error", error });
  }
  stop(replaced = false) {
    this.closed = true;
    clearInterval(this.keep);
    clearTimeout(this.retryTimer);
    window.removeEventListener("pagehide", this.persist);
    for (const timeout of this.absent.values()) clearTimeout(timeout);
    clearInterval(this.timer);
    if (!replaced) {
      if (this.local && !this.host) this.transmit("host", { type: "leave" });
      this.pipe({ type: "leave" });
    }
    this.ws?.close();
    for (const pc of this.peers.values()) pc.close();
    this.peers.clear();
    sessionStorage.removeItem(resumeKey);
    if (replaced) return;
    if (lastSession()?.id === this.session?.id) localStorage.removeItem(resumeKey);
    if (this.room) localStorage.removeItem(this.checkpointKey());
  }
  private detach(id: string) {
    const key = this.host ? id : "host";
    this.peers.get(key)?.close();
    this.peers.delete(key);
    this.channels.delete(key);
    this.channels.delete(key + ":fast");
    this.verified.delete(key);
  }
  private remove(id: string) {
    this.detach(id);
    clearTimeout(this.absent.get(id));
    this.absent.delete(id);
    this.room?.remove(id);
  }
  private reserve(id: string) {
    if (!this.absent.has(id)) this.absent.set(id, window.setTimeout(() => this.remove(id), 60000));
  }
  drop(id: string) {
    this.detach(id);
    if (this.closed) return;
    if (this.host) {
      if (this.room?.people.has(id)) this.reserve(id);
    } else {
      clearInterval(this.timer);
      this.joined = false;
      this.reconnect();
    }
  }
  async approve(id: string) {
    const pc = this.peer(id);
    this.bind(pc.createDataChannel("room"), id);
    this.bind(
      pc.createDataChannel("fast", { ordered: false, maxRetransmits: 0 }),
      id,
    );
    await this.offer(pc, id, true);
  }
  async offer(pc: RTCPeerConnection, id: string, initiator: boolean) {
    await pc.setLocalDescription(
      initiator ? await pc.createOffer() : await pc.createAnswer(),
    );
    if (pc.iceGatheringState !== "complete")
      await new Promise<void>((resolve) => {
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === "complete") resolve();
        };
        setTimeout(resolve, 3000);
      });
    if (this.peers.get(this.host ? id : "host") === pc)
      this.pipe({ type: "signal", to: id, data: pc.localDescription });
  }
  async signal(id: string, data: RTCSessionDescriptionInit) {
    if (
      !data.sdp ||
      data.sdp
        .split(/\r?\n/)
        .some(
          (line) =>
            line.startsWith("a=candidate:") && !/ typ host( |$)/.test(line),
        )
    )
      throw Error("Not local");
    const pc = this.host ? this.peers.get(id) : this.peer(id);
    if (!pc) return;
    await pc.setRemoteDescription(data);
    if (!this.host) await this.offer(pc, id, false);
  }
  peer(id: string) {
    const key = this.host ? id : "host";
    this.detach(id);
    const pc = new RTCPeerConnection({ iceServers: [] });
    this.peers.set(key, pc);
    pc.ondatachannel = (e) => this.bind(e.channel, id);
    pc.onconnectionstatechange = () => {
      if (this.peers.get(key) !== pc) return;
      if (pc.connectionState === "failed") this.drop(id);
      if (pc.connectionState === "disconnected")
        setTimeout(() => {
          if (this.peers.get(key) === pc && pc.connectionState === "disconnected") this.drop(id);
        }, 8000);
    };
    return pc;
  }
  bind(ch: RTCDataChannel, id: string) {
    const main = ch.label === "room",
      key = (this.host ? id : "host") + (main ? "" : ":fast");
    const peer = this.host ? id : "host", original = this.peers.get(peer);
    ch.onopen = async () => {
      if (this.peers.get(peer) !== original) return;
      this.channels.set(key, ch);
      if (main) {
        if (this.host) {
          const pc = this.peers.get(id);
          if (!pc) return;
          // Data channels sometimes open before the selected ICE pair appears
          // in getStats. Keep messages gated until both candidates are known.
          let direct = false;
          for (let attempt = 0; attempt < 12; attempt++) {
            const stats = await pc.getStats();
            if (this.peers.get(id) !== pc) return;
            const transport = [...stats.values()].find(s => s.type === "transport" && s.selectedCandidatePairId);
            const pair = transport ? stats.get(transport.selectedCandidatePairId) :
              [...stats.values()].find(s => s.type === "candidate-pair" && s.nominated && s.state === "succeeded");
            if (pair?.state === "succeeded" && [pair.localCandidateId, pair.remoteCandidateId].every(k => stats.get(k)?.candidateType === "host")) {
              direct = true;
              break;
            }
            await new Promise(resolve => setTimeout(resolve, 125));
          }
          if (this.peers.get(id) !== pc) return;
          if (!direct) {
            this.event({
              type: "notice",
              text: "Cannot verify a direct host connection",
            });
            this.drop(id);
            return;
          }
          this.verified.add(id);
          clearTimeout(this.absent.get(id));
          this.absent.delete(id);
        }
        this.joined = true;
        if (!this.host) {
          clearTimeout(this.retryTimer);
          this.retryTimer = undefined;
          clearInterval(this.timer);
          this.lastHostPacket = Date.now();
          this.timer = setInterval(() => {
            if (Date.now() - this.lastHostPacket > 7500)
              this.drop(id);
          }, 1000);
        }
        if (this.room?.people.has(id)) {
          this.room.info();
          if (this.room.game) this.room.snapshot();
        } else this.room?.add(id, this.names.get(id) || "Guest");
      }
    };
    ch.onclose = () => {
      if (main && this.peers.get(peer) === original) this.drop(id);
    };
    ch.onmessage = (e) => {
      if (this.peers.get(peer) !== original || (this.host && !this.verified.has(id))) return;
      if (typeof e.data !== "string" || e.data.length > 32768) return;
      try {
        const m = JSON.parse(e.data);
        if (!this.host) this.lastHostPacket = Date.now();
        if (this.room && m.type === "leave") this.remove(id);
        else if (this.room) this.room.receive(id, m);
        else if (m.type === "room" || m.type === "state") this.event(m);
      } catch (error) {
        console.error("LAN message failed", error);
        this.drop(id);
      }
    };
  }
}
