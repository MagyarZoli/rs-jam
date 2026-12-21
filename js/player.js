/* Dallejátszó. HTMLAudioElement (preservesPitch: lassításnál a hangmagasság marad, mint a Rocksmith
   „riff repeater”-ében), a hang a közös AudioContext-en át szól (ugyanaz a késleltetés, mint a
   kalibráló kattogásé). A „dalidő” a currentTime-ból, képkockánként simítva. */
"use strict";
RSJ.SongPlayer = class extends RSJ.Emitter {
  constructor() {
    super();
    this.audio = new Audio();
    this.audio.preload = "auto";
    this.audio.preservesPitch = true;
    this.audio.mozPreservesPitch = true;
    this.audio.webkitPreservesPitch = true;
    this.rate = 1;
    this.anchor = { pos: 0, perf: performance.now() };
    this.lastCt = -1;
    this.url = null;
    this.node = null;
    this.gain = null;
    this.audio.addEventListener("ended", () => this.emit("ended"));
  }

  async attach() {
    const ctx = await RSJ.ensureAudio();
    if (!this.node) {
      this.node = ctx.createMediaElementSource(this.audio);
      this.gain = ctx.createGain();
      this.node.connect(this.gain).connect(ctx.destination);
      this.setVolume(RSJ.settings.get("volume"));
    }
  }

  setVolume(v) { if (this.gain) this.gain.gain.value = v; else this.audio.volume = v; }

  async load(blob) {
    await this.attach();
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(blob);
    this.audio.src = this.url;
    await new Promise((res, rej) => {
      const ok = () => { cleanup(); res(); };
      const bad = () => { cleanup(); rej(new Error("A dalhangot a böngésző nem tudja lejátszani (Ogg Vorbis).")); };
      const cleanup = () => { this.audio.removeEventListener("canplaythrough", ok); this.audio.removeEventListener("error", bad); };
      this.audio.addEventListener("canplaythrough", ok);
      this.audio.addEventListener("error", bad);
      this.audio.load();
    });
    this.anchor = { pos: 0, perf: performance.now() };
  }

  get duration() { return this.audio.duration || 0; }
  get playing() { return !this.audio.paused; }

  /* dalidő most (mp) */
  now() {
    const ct = this.audio.currentTime;
    const t = performance.now();
    if (this.audio.paused) { this.anchor = { pos: ct, perf: t }; this.lastCt = ct; return ct; }
    if (ct !== this.lastCt) { this.lastCt = ct; this.anchor = { pos: ct, perf: t }; }
    const est = this.anchor.pos + ((t - this.anchor.perf) / 1000) * this.audio.playbackRate;
    if (Math.abs(est - ct) > 0.15) { this.anchor = { pos: ct, perf: t }; return ct; }
    return est;
  }

  /* egy dalidőhöz tartozó performance.now() idő (a mostani lejátszás szerint) */
  perfAt(songT) {
    const now = this.now();
    return performance.now() + ((songT - now) / Math.max(this.audio.playbackRate, 0.05)) * 1000;
  }

  setRate(r) { this.rate = r; this.audio.playbackRate = r; }
  nudgeRate(f) { this.audio.playbackRate = this.rate * f; }

  seek(t) { this.audio.currentTime = Math.max(0, t); this.anchor = { pos: this.audio.currentTime, perf: performance.now() }; }
  async play() { try { await this.audio.play(); } catch (e) { this.emit("blocked", e); throw e; } }
  pause() { this.audio.pause(); }

  /* indítás egy adott performance.now() pillanatban, adott dalidőről */
  startAt(localPerf, pos) {
    clearTimeout(this._tm);
    this.pause();
    this.seek(pos);
    const fire = () => {
      const left = localPerf - performance.now();
      if (left > 4) { this._tm = setTimeout(fire, Math.max(0, left - 4)); return; }
      while (performance.now() < localPerf) { /* utolsó néhány ms: pontos indítás */ }
      this.play().catch(() => {});
    };
    fire();
  }
  cancelStart() { clearTimeout(this._tm); }
};
