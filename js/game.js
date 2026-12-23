/* Egy játékos egy dalon: a hangok ellenőrzése a mikrofonjel alapján, pontszám, sorozat, szorzó.
   Pontozás (Guitar Hero-szerű): tökéletes (±50 ms) 100, jó 60 pont × szorzó; a szorzó a sorozattal
   nő (10 → ×2, 20 → ×3, 30 → ×4), egy kihagyott hang nullázza a sorozatot. */
"use strict";
RSJ.Game = class extends RSJ.Emitter {
  constructor(song, arrIndex, player, mic, inst) {
    super();
    this.song = song;
    // a kotta átírása a választott hangszerre (7/8 húros gitár, 5/6 húros basszus)
    const src = song.chart.arrangements[arrIndex];
    const rm = inst ? RSJ.remapArrangement(src, inst.id, inst.tun, inst.capo) : { arr: src, info: "" };
    this.instInfo = rm.info;
    this.instOk = !!rm.arr;
    this.arr = RSJ.prepareArrangement(rm.arr || src);
    this.arrIndex = arrIndex;
    this.player = player;
    this.mic = mic;
    this.reset();
  }

  reset() {
    this.judged = new Array(this.arr.prepared.length).fill(null);
    this.st = { score: 0, streak: 0, best: 0, mult: 1, perfect: 0, good: 0, miss: 0, total: this.arr.prepared.length };
    this.cursor = 0;
    this.pending = new Map();
    this.emit("stats", this.stats());
  }

  /* ugrás (szakasz, újrakezdés): a pozíció utáni hangok újra játszhatók */
  rewindTo(t) {
    this.cursor = RSJ.lowerBound(this.arr.prepared, t - 0.3);
    this.pending = new Map();
    for (let i = this.cursor; i < this.judged.length; i++) this.judged[i] = null;
  }

  stats() {
    const s = this.st;
    const done = s.perfect + s.good + s.miss;
    return { ...s, done, acc: done ? (s.perfect + s.good) / done : 0 };
  }

  /* Ítélet ablakonként, amint megjön hozzá a jel: ha egy ablakban már szól a várt hang, azonnal
     találat (gyors visszajelzés); kihagyott csak akkor, ha az utolsó ablak is megvolt. */
  update() {
    const now = this.player.now();
    if (!this.player.playing) return;
    const tp = performance.now();
    if (tp - (this._lastEval || 0) < 15) return;
    this._lastEval = tp;
    const lat = RSJ.settings.get("latencyMs");
    // basszusnál külön (alapból kicsit nagyobb) érzékenység
    const sens = RSJ.instKind(this.arr) === "bass" ? RSJ.settings.get("sensBass") ?? 1.15 : RSJ.settings.get("sensitivity");
    const tol = RSJ.settings.get("tolerance");
    const evs = this.arr.prepared;
    const rate = this.player.audio.playbackRate || 1;
    this.pending = this.pending || new Map();
    // új jelöltek: a hang ideje elmúlt (a korai pengetés ablakai is ekkorra már megvannak)
    while (this.cursor < evs.length && evs[this.cursor].t < now - 0.02 * rate) {
      const ev = evs[this.cursor++];
      if (this.judged[ev.i] != null) continue;
      if (ev.t < now - 3) continue;                 // ugrásnál a régiek kimaradnak
      if (!this.mic.active) { this.judged[ev.i] = "skip"; continue; }
      const k = this.cursor - 1;                    // a szomszéd hangok távolsága (a tűrés ne nyúljon át rájuk)
      const gaps = [k > 0 ? (ev.t - evs[k - 1].t) / rate : 9, k + 1 < evs.length ? (evs[k + 1].t - ev.t) / rate : 9];
      const ctx = RSJ.Judge.prepare(this.mic, ev, this.arr.cents, sens, tol, gaps);
      const frame = this.mic.perfToFrame(this.player.perfAt(ev.t) + lat);
      this.pending.set(ev.i, { ev, ctx, frame, done: 0, rs: [], born: tp });
    }
    for (const [i, p] of this.pending) {
      if (this.judged[i] != null) { this.pending.delete(i); continue; }
      const offs = p.ctx.offsets;
      while (p.done < offs.length && p.frame + RSJ.Judge.framesNeeded(p.ctx, offs[p.done]) <= this.mic.endFrame) {
        const r = RSJ.Judge.evalAt(this.mic, p.ctx, p.frame, offs[p.done]);
        p.rs.push(r);
        p.done++;
        if (r && r.hit && p.hitAt == null) p.hitAt = offs[p.done - 1];
        // találat után még a következő 2 ablakot megnézi (a pengetés pontos idejéhez), aztán dönt
        if (p.hitAt != null && offs[p.done - 1] >= p.hitAt + 0.06) break;
      }
      const timeout = tp - p.born > 2500;          // a mikrofon megakadt: ne lógjon örökké
      const settled = p.hitAt != null && (p.done >= offs.length || offs[p.done - 1] >= p.hitAt + 0.06);
      if (settled || p.done >= offs.length || timeout) {
        this.pending.delete(i);
        this._result(p.ev, RSJ.Judge.combine(p.rs));
      }
    }
  }

  _result(ev, r) {
    const s = this.st;
    if (r.hit) {
      const perfect = Math.abs(r.dt) <= 0.05;
      s.streak++;
      s.best = Math.max(s.best, s.streak);
      s.mult = Math.min(4, 1 + Math.floor(s.streak / 10));
      s.score += (perfect ? 100 : 60) * s.mult;
      if (perfect) s.perfect++; else s.good++;
      s.dtSum = (s.dtSum || 0) + r.dt; s.dtN = (s.dtN || 0) + 1;   // átlagos időzítés (a késleltetés-javaslathoz)
      this.judged[ev.i] = "hit";
    } else {
      s.streak = 0; s.mult = 1; s.miss++;
      this.judged[ev.i] = "miss";
    }
    this.emit("judge", ev, r);
    this.emit("stats", this.stats());
  }
};
