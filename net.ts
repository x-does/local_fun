import { Room, clock } from "./room.ts";
export class Network {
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
    const ws = (this.ws = new WebSocket(
      new URL("ws", location.href.replace(/^http/, "ws")),
    ));
    ws.onopen = () => this.pipe(hello);
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === "welcome") {
        this.retry = 0;
        this.id = m.id;
        this.code = m.code;
        this.local = m.local;
        this.host = m.host;
        this.viewer = !!m.viewer;
        this.stream = !!m.watch;
        if (!this.local && !this.viewer)
          sessionStorage.setItem(
            "resume" + location.pathname,
            JSON.stringify({
              id: m.id,
              secret: m.secret,
              code: m.code,
              name: m.name,
            }),
          );
        this.event(m);
        if (this.local && this.host) {
          this.room = new Room(m.id, m.cfg, (data) => {
            this.event(data);
            for (const id of this.peers.keys()) this.transmit(id, data);
            if (this.stream) this.pipe({ type: "broadcast", data });
          });
          this.room.add(m.id, m.name);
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
            if (!this.joined && !this.closed)
              this.fail(
                "No direct connection. Check host approval, same Wi-Fi and guest isolation.",
              );
          }, 45000);
      } else if (
        m.type === "ended" &&
        this.local &&
        this.joined &&
        !this.viewer
      ) {
        // A signaling outage is not proof the direct host connection is gone.
        this.event({ type: "notice", text: "Signaling offline" });
      } else if (m.type === "signal")
        this.signal(m.id, m.data).catch(() => this.drop(m.id));
      else if (m.type === "request") {
        this.names.set(m.id, m.name);
        this.event(m);
      } else if (m.type === "left") {
        if (!this.peers.has(m.id)) this.drop(m.id);
      } else if (m.type === "error" || m.type === "ended")
        this.fail(m.error || "Session ended");
      else this.event(m);
    };
    ws.onclose = () => {
      if (this.closed) return;
      if (this.local && (this.room || this.joined)) {
        this.event({
          type: "notice",
          text: "Signaling offline · existing LAN connections only",
        });
        return;
      }
      if (this.id && !this.local && !this.viewer && this.retry++ < 10) {
        setTimeout(() => {
          if (!this.closed)
            this.connect(
              JSON.parse(
                sessionStorage.getItem("resume" + location.pathname) || "{}",
              ),
            );
        }, 1500);
        return;
      }
      this.fail("Connection lost");
    };
  }
  fail(error: string) {
    this.stop();
    this.event({ type: "error", error });
  }
  stop() {
    this.closed = true;
    clearInterval(this.timer);
    this.pipe({ type: "leave" });
    this.ws?.close();
    for (const pc of this.peers.values()) pc.close();
    this.peers.clear();
    sessionStorage.removeItem("resume" + location.pathname);
  }
  drop(id: string) {
    const key = this.host ? id : "host";
    this.peers.get(key)?.close();
    this.peers.delete(key);
    this.channels.delete(key);
    this.channels.delete(key + ":fast");
    this.verified.delete(key);
    this.room?.remove(id);
    if (!this.host && !this.closed)
      this.fail("Host disconnected or LAN connection unavailable");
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
    const pc = new RTCPeerConnection({ iceServers: [] });
    this.peers.set(key, pc);
    pc.ondatachannel = (e) => this.bind(e.channel, id);
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed") this.drop(id);
      if (pc.connectionState === "disconnected")
        setTimeout(() => {
          if (pc.connectionState === "disconnected") this.drop(id);
        }, 8000);
    };
    return pc;
  }
  bind(ch: RTCDataChannel, id: string) {
    const main = ch.label === "room",
      key = (this.host ? id : "host") + (main ? "" : ":fast");
    ch.onopen = async () => {
      this.channels.set(key, ch);
      if (main) {
        if (this.host) {
          const pc = this.peers.get(id);
          if (!pc) return;
          const stats = await pc.getStats();
          const pair = Array.from(stats.values()).find(
            (s) =>
              s.type === "candidate-pair" &&
              s.nominated &&
              s.state === "succeeded",
          );
          if (
            !pair ||
            [pair.localCandidateId, pair.remoteCandidateId].some(
              (k) => stats.get(k)?.candidateType !== "host",
            )
          ) {
            this.event({
              type: "notice",
              text: "Cannot verify a direct host connection",
            });
            this.drop(id);
            return;
          }
          if (this.peers.get(id) !== pc) return;
          this.verified.add(id);
        }
        this.joined = true;
        if (!this.host) {
          this.lastHostPacket = Date.now();
          this.timer = setInterval(() => {
            if (Date.now() - this.lastHostPacket > 7500)
              this.fail("Host disconnected");
          }, 1000);
        }
        this.room?.add(id, this.names.get(id) || "Guest");
      }
    };
    ch.onclose = () => {
      if (main) this.drop(id);
    };
    ch.onmessage = (e) => {
      if (typeof e.data !== "string" || e.data.length > 32768) return;
      try {
        const m = JSON.parse(e.data);
        if (!this.host) this.lastHostPacket = Date.now();
        if (this.room) this.room.receive(id, m);
        else if (m.type === "room" || m.type === "state") this.event(m);
      } catch {
        this.drop(id);
      }
    };
  }
}
