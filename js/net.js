/* Közös játék. Csillag-elrendezés: a host az irányító, mindenki hozzá csatlakozik.
   Kapcsolat: PeerJS (WebRTC, böngészőből böngészőbe; a nyilvános PeerJS-szerver csak a kapcsolat
   felépítéséhez kell, a játék adatai közvetlenül mennek). Helyi teszthez: BroadcastChannel (?local).

   Üzenetek (JSON): hello, lib, arr, ready, ping/pong (órakülönbség), state (a szoba állapota),
   start/pause/seek/rate (lejátszás), tick (a host pozíciója – a csúszás javításához), score. */
"use strict";
RSJ.PREFIX = "rsjam-v1-";

RSJ.makeCode = function () {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
};

/* --- szállítás --------------------------------------------------------------------------------- */
RSJ.PeerTransport = class extends RSJ.Emitter {
  host(code) {
    return new Promise((res, rej) => {
      if (!window.Peer) return rej(new Error("A kapcsolódó modul (PeerJS) nem töltődött be – kell internetkapcsolat."));
      this.conns = new Map();
      this.peer = new Peer(RSJ.PREFIX + code, { debug: 1 });
      this.peer.on("open", () => { this.ready = true; res(); });
      this.peer.on("error", (e) => {
        if (e.type === "unavailable-id") rej(new Error("Ez a szobakód foglalt – próbáld újra."));
        else if (!this.ready) rej(new Error(/network|server-error|socket/.test(e.type) ? "Nem érem el a kapcsolódási szervert (0.peerjs.com) – van internet? Céges/iskolai hálózat tilthatja." : `Nem sikerült a szobát létrehozni (${e.type || e.message}).`));
        else this.emit("error", e);
      });
      this.peer.on("connection", (conn) => {
        conn.on("open", () => { this.conns.set(conn.peer, conn); this.emit("peer", conn.peer, true); });
        conn.on("data", (m) => this.emit("msg", conn.peer, m));
        conn.on("close", () => { this.conns.delete(conn.peer); this.emit("peer", conn.peer, false); });
        conn.on("error", () => { this.conns.delete(conn.peer); this.emit("peer", conn.peer, false); });
      });
      this.peer.on("disconnected", () => { try { this.peer.reconnect(); } catch (e) {} });
    });
  }
  join(code) {
    return new Promise((res, rej) => {
      if (!window.Peer) return rej(new Error("A kapcsolódó modul (PeerJS) nem töltődött be – kell internetkapcsolat."));
      this.peer = new Peer({ debug: 1 });
      let opened = false;
      const fail = (m) => { if (!opened) rej(new Error(m)); };
      const timer = setTimeout(() => fail("A szoba nem válaszol – ellenőrizd a kódot, és hogy a host oldala nyitva van-e."), 15000);
      this.peer.on("error", (e) => {
        if (e.type === "peer-unavailable") fail("Nincs ilyen szoba – ellenőrizd a kódot.");
        else if (!opened) fail(`Nem sikerült csatlakozni (${e.type || e.message}).`);
        else this.emit("error", e);
      });
      this.peer.on("open", () => {
        this.conn = this.peer.connect(RSJ.PREFIX + code, { reliable: true });
        this.conn.on("open", () => { opened = true; clearTimeout(timer); res(); });
        this.conn.on("data", (m) => this.emit("msg", "host", m));
        this.conn.on("close", () => this.emit("peer", "host", false));
      });
    });
  }
  send(to, msg) {
    if (this.conn) { if (this.conn.open) this.conn.send(msg); return; }
    const c = this.conns && this.conns.get(to);
    if (c && c.open) c.send(msg);
  }
  broadcast(msg) { if (this.conns) for (const c of this.conns.values()) if (c.open) c.send(msg); }
  close() { try { this.peer && this.peer.destroy(); } catch (e) {} }
};

RSJ.LocalTransport = class extends RSJ.Emitter {
  constructor() { super(); this.id = "L" + Math.random().toString(36).slice(2, 9); }
  _open(code) {
    this.ch = new BroadcastChannel(RSJ.PREFIX + code);
    this.ch.onmessage = (ev) => {
      const { from, to, msg, sys } = ev.data;
      if (to !== this.id && to !== "*") return;
      if (sys === "hello" && this.isHost) { this.peers.add(from); this.ch.postMessage({ from: this.id, to: from, sys: "welcome" }); this.emit("peer", from, true); return; }
      if (sys === "welcome") { this.hostId = from; this._joined && this._joined(); return; }
      if (sys === "bye") { if (this.isHost) { this.peers.delete(from); this.emit("peer", from, false); } else this.emit("peer", "host", false); return; }
      this.emit("msg", this.isHost ? from : "host", msg);
    };
  }
  async host(code) { this.isHost = true; this.peers = new Set(); this._open(code); }
  join(code) {
    return new Promise((res, rej) => {
      this._open(code);
      this._joined = res;
      setTimeout(() => rej(new Error("Nincs ilyen szoba (helyi teszt).")), 3000);
      this.ch.postMessage({ from: this.id, to: "*", sys: "hello" });
    });
  }
  send(to, msg) { this.ch.postMessage({ from: this.id, to: to === "host" ? this.hostId : to, msg }); }
  broadcast(msg) { for (const p of this.peers || []) this.send(p, msg); }
  close() { try { this.ch.postMessage({ from: this.id, to: this.isHost ? "*" : this.hostId, sys: "bye" }); this.ch.close(); } catch (e) {} }
};

/* --- szoba ------------------------------------------------------------------------------------- */
RSJ.Room = class extends RSJ.Emitter {
  constructor(local) {
    super();
    this.t = local ? new RSJ.LocalTransport() : new RSJ.PeerTransport();
    this.role = null;
    this.code = null;
    this.myId = "host";
    this.offset = 0;              // host órája − saját óra (ms)
    this.rtt = 0;
    this.state = { players: {}, song: null, status: "lobby" };
    this.t.on("msg", (from, m) => this._onMsg(from, m));
    this.t.on("peer", (id, up) => this._onPeer(id, up));
  }

  hostNow() { return performance.now() + this.offset; }
  toLocal(hostPerf) { return hostPerf - this.offset; }

  async createRoom(me) {
    this.role = "host";
    for (let k = 0; k < 4; k++) {
      this.code = RSJ.makeCode();
      try { await this.t.host(this.code); break; } catch (e) { if (k === 3 || !/foglalt/.test(e.message)) throw e; }
    }
    this.myId = "host";
    this.state.players = { host: { ...me, id: "host", host: true } };
    this._publish();
    return this.code;
  }

  async joinRoom(code, me) {
    this.role = "client";
    this.code = code.toUpperCase().trim();
    await this.t.join(this.code);
    this.t.send("host", { type: "hello", me });
    await this.syncClock();
    this._clockTimer = setInterval(() => this.syncClock(4), 15000);
  }

  leave() { clearInterval(this._clockTimer); clearInterval(this._tickTimer); this.t.close(); this.role = null; }

  /* órakülönbség: több ping közül a legkisebb körbejárási idejű mintából */
  async syncClock(n = 8) {
    if (this.role !== "client") return;
    const samples = [];
    for (let i = 0; i < n; i++) {
      const s = await new Promise((res) => {
        const t0 = performance.now();
        const done = (m) => { if (m.t0 === t0) { off(); res({ rtt: performance.now() - t0, off: m.th - (t0 + performance.now()) / 2 }); } };
        const off = this.on("_pong", done);
        this.t.send("host", { type: "ping", t0 });
        setTimeout(() => { off(); res(null); }, 1500);
      });
      if (s) samples.push(s);
      await new Promise((r) => setTimeout(r, 60));
    }
    if (!samples.length) return;
    samples.sort((a, b) => a.rtt - b.rtt);
    const top = samples.slice(0, Math.max(1, Math.ceil(samples.length / 3)));
    this.offset = top.reduce((a, s) => a + s.off, 0) / top.length;
    this.rtt = top[0].rtt;
    this.emit("clock", { offset: this.offset, rtt: this.rtt });
  }

  /* --- üzenetek ---------------------------------------------------------------------------------- */
  send(m) { if (this.role === "client") this.t.send("host", m); else if (this.role === "host") this._onMsg("host", m); }

  _onPeer(id, up) {
    if (this.role === "host" && !up) { delete this.state.players[id]; this._publish(); this.emit("left", id); }
    if (this.role === "client" && !up) this.emit("lost");
  }

  _publish() {
    if (this.role !== "host") return;
    const msg = { type: "state", state: this.state };
    this.t.broadcast(msg);
    this.emit("state", this.state);
  }

  _onMsg(from, m) {
    if (!m || typeof m !== "object") return;
    if (this.role === "host") {
      const p = this.state.players[from];
      switch (m.type) {
        case "hello": this.state.players[from] = { ...m.me, id: from, host: false }; this.t.send(from, { type: "you", id: from }); this._publish(); this.emit("joined", from); return;
        case "ping": this.t.send(from, { type: "pong", t0: m.t0, th: performance.now() }); return;
        case "me": if (p) { Object.assign(p, m.me); this._publish(); } return;
        case "score": if (p) { p.score = m.score; this.state.scores = this.state.scores || {}; this.state.scores[from] = m.score; this._scoreFlush(); } return;
        default: return;
      }
    }
    // kliens (és a host saját üzenetei a hostnak)
    switch (m.type) {
      case "pong": this.emit("_pong", m); return;
      case "state": this.state = m.state; this.emit("state", this.state); return;
      case "scores": this.emit("scores", m.scores); return;
      case "start": case "pause": case "seek": case "rate": case "tick": case "stop": this.emit("play", m); return;
      case "you": this.myId = m.id; return;
      default: return;
    }
  }

  _scoreFlush() {
    if (this._sf) return;
    this._sf = setTimeout(() => {
      this._sf = null;
      const scores = {};
      for (const [id, p] of Object.entries(this.state.players)) if (p.score) scores[id] = { name: p.name, arr: p.arr, ...p.score };
      this.t.broadcast({ type: "scores", scores });
      this.emit("scores", scores);
    }, 300);
  }

  /* --- csak a host: a szoba irányítása ----------------------------------------------------------- */
  setMe(me) {
    if (this.role === "host") { Object.assign(this.state.players.host, me); this._publish(); }
    else if (this.role === "client") this.t.send("host", { type: "me", me });
  }
  sendScore(score) {
    if (this.role === "host") { this.state.players.host.score = score; this._scoreFlush(); }
    else if (this.role === "client") this.t.send("host", { type: "score", score });
  }
  selectSong(song) {
    this.state.song = song ? { id: song.id, title: song.title, artist: song.artist, duration: song.duration,
      arrs: song.arrs.map((a) => ({ i: a.i, name: a.name, type: a.type })) } : null;
    this.state.status = "lobby";
    for (const p of Object.values(this.state.players)) { p.ready = false; p.score = null; }
    this._publish();
  }
  /* lejátszás-parancs mindenkinek (a host is megkapja) – at: a host órája szerinti indítási pillanat */
  control(m) {
    if (this.role !== "host") return;
    if (m.type === "start") this.state.status = "playing";
    if (m.type === "pause") this.state.status = "paused";
    if (m.type === "stop") this.state.status = "lobby";
    this.t.broadcast(m);
    this.emit("play", m);
    if (m.type === "start" || m.type === "pause" || m.type === "stop") this._publish();
  }
  startTicks(getPos) {
    clearInterval(this._tickTimer);
    this._tickTimer = setInterval(() => {
      const p = getPos();
      if (p) this.t.broadcast({ type: "tick", th: performance.now(), pos: p.pos, playing: p.playing, rate: p.rate });
    }, 1000);
  }
};
