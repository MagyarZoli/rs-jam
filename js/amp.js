/* Gitárhang a dal erősítőjével (monitor): a bemenet egy erősítő-szimuláción át szól.

   Nem a Rocksmith erősítőmodelljei (azok nincsenek meg), hanem egy általános lánc, amit a dal
   hangzásának leírása állít be:
     bemenet → kompresszor → torzító pedál → erősítő (előfok-torzítás + hangszínszabályzó)
             → hangláda → moduláció (chorus / flanger / phaser / tremolo) → delay → zengető → kimenet
   A CDLC hangzásából (tones): az erősítő, a láda és a pedálok NEVÉBŐL és a gombok állásából
   következtet (pl. „Pedal_Chorus”, „Amp_Gain”: 85), és a jellemzőkből (clean, crunch, distortion,
   high gain, fuzz, acoustic, bass, chorus, delay, reverb…). Ha a dal vált hangzást, a monitor is vált.

   A böngészős hang késik (bemenet + kimenet, gépenként kb. 10–40 ms); fejhallgatóval használd,
   hangszóró + mikrofon esetén gerjedhet. */
"use strict";

/* --- a hangzás leírásából paraméterek ------------------------------------------------------------ */
RSJ.TONE_PRESETS = {
  clean:    { name: "Tiszta",          gain: 0.12, drive: 0, bass: 0.5, mid: 0.5, treble: 0.6, mod: "chorus", modMix: 0.2, reverb: 0.22 },
  crunch:   { name: "Crunch",          gain: 0.45, drive: 0, bass: 0.55, mid: 0.6, treble: 0.55, reverb: 0.12 },
  lead:     { name: "Torzított",       gain: 0.72, drive: 0.35, bass: 0.55, mid: 0.65, treble: 0.55, delay: 0.18, reverb: 0.15 },
  highgain: { name: "High gain",       gain: 0.92, drive: 0.5, bass: 0.65, mid: 0.4, treble: 0.6, reverb: 0.08 },
  bass:     { name: "Basszus",         gain: 0.15, drive: 0, bass: 0.6, mid: 0.5, treble: 0.45, cab: "bass", comp: 0.5 },
  acoustic: { name: "Akusztikus",      gain: 0.02, drive: 0, bass: 0.45, mid: 0.45, treble: 0.7, cab: "acoustic", comp: 0.4, reverb: 0.25 },
};

RSJ.toneProfile = function (tone, isBass) {
  const p = { gain: 0.4, drive: 0, driveType: "od", bass: 0.5, mid: 0.5, treble: 0.55, presence: 0.5, comp: 0,
    cab: isBass ? "bass" : "guitar", mod: null, modRate: 0.4, modDepth: 0.5, modMix: 0, delay: 0, delayTime: 0.38,
    delayFb: 0.3, reverb: 0, volume: 0, src: [] };
  if (!tone) return Object.assign(p, isBass ? RSJ.TONE_PRESETS.bass : RSJ.TONE_PRESETS.crunch);
  const norm = (v) => (v < 0 ? (v + 12) / 24 : v > 1 ? v / 100 : v);
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const desc = (tone.desc || []).join(" ") + " " + (tone.name || "").toLowerCase();
  const has = (re) => re.test(desc);
  // 1) jellemzők és név
  let base = isBass ? "bass" : has(/acoustic|akuszt/) ? "acoustic" : has(/high ?gain|metal|heavy/) ? "highgain"
    : has(/distort|lead|solo|fuzz/) ? "lead" : has(/crunch|overdrive|drive|rock/) ? "crunch" : has(/clean|tiszta/) ? "clean" : null;
  Object.assign(p, RSJ.TONE_PRESETS[base || "crunch"]);
  p.mod = null; p.modMix = 0; p.delay = 0; p.reverb = base === "clean" || base === "acoustic" ? 0.18 : 0.08;
  if (has(/chorus/)) { p.mod = "chorus"; p.modMix = 0.35; }
  if (has(/flang/)) { p.mod = "flanger"; p.modMix = 0.4; }
  if (has(/phas/)) { p.mod = "phaser"; p.modMix = 0.45; }
  if (has(/tremolo/)) { p.mod = "tremolo"; p.modMix = 0.5; }
  if (has(/delay|echo/)) p.delay = 0.25;
  if (has(/reverb/)) p.reverb = 0.3;
  if (has(/fuzz/)) { p.drive = Math.max(p.drive, 0.6); p.driveType = "fuzz"; }
  // 2) a felszerelés (GearList): nevek és gombok
  for (const [slot, g] of Object.entries(tone.gear || {})) {
    const key = (g.key || "").toLowerCase(), knobs = g.knobs || {};
    const kn = (re) => { for (const [k, v] of Object.entries(knobs)) if (re.test(k.toLowerCase())) return norm(v); return null; };
    p.src.push(g.key);
    if (/^amp/.test(slot.toLowerCase()) || /^amp_/.test(key)) {
      if (/bass/.test(key)) p.cab = "bass";
      const gain = kn(/gain|drive|overdrive|preamp/);
      if (gain != null) p.gain = clamp(isBass ? gain * 0.4 : gain);
      for (const [k, re] of [["bass", /bass|low/], ["mid", /mid/], ["treble", /treb|high/], ["presence", /pres/]]) {
        const v = kn(re); if (v != null) p[k] = clamp(v);
      }
    } else if (/cab/.test(slot.toLowerCase()) || /^cab_/.test(key)) {
      if (/bass/.test(key)) p.cab = "bass"; else if (/acoustic/.test(key)) p.cab = "acoustic"; else if (/1x12|1x10/.test(key)) p.cab = "small";
    } else {                                           // pedálok és rackek
      const mix = kn(/mix|level|blend|depth|wet/);
      if (/fuzz|muff/.test(key)) { p.drive = Math.max(p.drive, kn(/fuzz|drive|gain|sustain/) ?? 0.7); p.driveType = "fuzz"; }
      else if (/dist|drive|boost|screamer|metal|od\b|_od|rat|tube/.test(key)) { p.drive = Math.max(p.drive, kn(/drive|dist|gain/) ?? 0.5); p.driveType = /dist|metal|rat/.test(key) ? "dist" : "od"; }
      else if (/comp|sustain|squash/.test(key)) p.comp = Math.max(p.comp, kn(/comp|sustain|amount/) ?? 0.5);
      else if (/chorus/.test(key)) { p.mod = "chorus"; p.modMix = mix ?? 0.35; p.modRate = kn(/rate|speed/) ?? 0.35; }
      else if (/flang/.test(key)) { p.mod = "flanger"; p.modMix = mix ?? 0.4; p.modRate = kn(/rate|speed/) ?? 0.3; }
      else if (/phas|vibe/.test(key)) { p.mod = "phaser"; p.modMix = mix ?? 0.45; p.modRate = kn(/rate|speed/) ?? 0.3; }
      else if (/trem/.test(key)) { p.mod = "tremolo"; p.modMix = mix ?? 0.5; p.modRate = kn(/rate|speed/) ?? 0.5; }
      else if (/delay|echo/.test(key)) {
        p.delay = Math.max(0.12, mix ?? 0.25);
        let t = null;
        for (const [k, v] of Object.entries(knobs)) if (/time/.test(k.toLowerCase())) t = v > 100 ? v / 1000 : 0.05 + (v / 100) * 0.75;
        if (t) p.delayTime = t;
        p.delayFb = kn(/feedback|repeat|regen/) ?? p.delayFb;
      } else if (/verb|hall|plate|spring|room/.test(key)) p.reverb = Math.max(0.12, mix ?? 0.3);
      else if (/eq/.test(key)) { const b = kn(/bass|low/), t = kn(/treb|high/); if (b != null) p.bass = clamp(b); if (t != null) p.treble = clamp(t); }
    }
  }
  p.volume = tone.volume || 0;
  return p;
};

/* --- a hangszer-lánc -------------------------------------------------------------------------- */
RSJ.AmpSim = class {
  constructor(mic) {
    this.mic = mic;
    this.on = false;
    this.profile = null;
    mic.on("state", (active) => this._wire(active));
  }

  _shaperCurve(type) {
    const n = 2048, c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      if (type === "fuzz") c[i] = Math.sign(x) * (1 - Math.exp(-Math.abs(x) * 6));       // kemény levágás
      else if (type === "amp") c[i] = Math.tanh(x * 1.2 + 0.08) - Math.tanh(0.08);        // csöves, kissé aszimmetrikus
      else c[i] = (1.5 * x) / (1 + Math.abs(1.5 * x));                                      // lágy overdrive
    }
    return c;
  }

  _build(ctx) {
    if (this.ctx === ctx) return;
    this.ctx = ctx;
    const g = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    const f = (type, freq, Q = 0.7, gain = 0) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = freq; n.Q.value = Q; n.gain.value = gain; return n; };
    const N = (this.n = {});
    N.in = g(1);
    N.hp = f("highpass", 60);
    N.comp = ctx.createDynamicsCompressor(); N.comp.ratio.value = 1; N.comp.threshold.value = 0; N.comp.attack.value = 0.005; N.comp.release.value = 0.15;
    // torzító pedál (keverhető: száraz / torzított)
    N.dDry = g(1); N.dWet = g(0); N.dPre = g(1); N.dTone = f("lowpass", 4200);
    N.dShape = ctx.createWaveShaper(); N.dShape.oversample = "4x"; N.dShape.curve = this._shaperCurve("od");
    N.dSum = g(1);
    // erősítő: előfok + hangszín
    N.aPre = g(1); N.aShape = ctx.createWaveShaper(); N.aShape.oversample = "4x"; N.aShape.curve = this._shaperCurve("amp");
    N.aHp = f("highpass", 90);
    N.bass = f("lowshelf", 110); N.mid = f("peaking", 700, 0.8); N.treble = f("highshelf", 2800); N.pres = f("highshelf", 5200);
    N.aOut = g(1);
    // hangláda
    N.c1 = f("highpass", 75); N.c2 = f("peaking", 120, 1.0, 3); N.c3 = f("peaking", 2300, 1.2, 4); N.c4 = f("lowpass", 4800, 0.9); N.c5 = f("lowpass", 7000, 0.6);
    // moduláció
    N.mDry = g(1); N.mWet = g(0); N.mSum = g(1);
    N.mDelay = ctx.createDelay(0.05); N.mDelay.delayTime.value = 0.012; N.mFb = g(0);
    N.ap = [0, 1, 2, 3].map(() => f("allpass", 800, 0.6));
    N.trem = g(1);
    N.lfo = ctx.createOscillator(); N.lfo.frequency.value = 0.5; N.lfoDelay = g(0); N.lfoAp = g(0); N.lfoTrem = g(0);
    N.lfo.connect(N.lfoDelay).connect(N.mDelay.delayTime);
    for (const a of N.ap) N.lfoAp.connect(a.frequency);
    N.lfo.connect(N.lfoAp); N.lfo.connect(N.lfoTrem).connect(N.trem.gain);
    N.lfo.start();
    N.modSel = g(1);                                   // chorus/flanger: késleltetés; phaser: allpassok
    N.phSel = g(0);
    // delay + zengető
    N.dl = ctx.createDelay(2); N.dl.delayTime.value = 0.38; N.dlFb = g(0.3); N.dlWet = g(0); N.dlTone = f("lowpass", 3500);
    N.rv = ctx.createConvolver(); N.rv.buffer = this._reverbIR(ctx, 1.8); N.rvWet = g(0);
    N.out = g(0); N.master = g(1);

    const c = (a, b) => a.connect(b);
    c(N.in, N.hp); c(N.hp, N.comp);
    c(N.comp, N.dDry); c(N.comp, N.dPre); c(N.dPre, N.dShape); c(N.dShape, N.dTone); c(N.dTone, N.dWet);
    c(N.dDry, N.dSum); c(N.dWet, N.dSum);
    c(N.dSum, N.aPre); c(N.aPre, N.aHp); c(N.aHp, N.aShape); c(N.aShape, N.bass); c(N.bass, N.mid); c(N.mid, N.treble); c(N.treble, N.pres); c(N.pres, N.aOut);
    c(N.aOut, N.c1); c(N.c1, N.c2); c(N.c2, N.c3); c(N.c3, N.c4); c(N.c4, N.c5);
    c(N.c5, N.mDry); c(N.c5, N.modSel); c(N.c5, N.phSel);
    c(N.modSel, N.mDelay); c(N.mDelay, N.mFb); c(N.mFb, N.mDelay); c(N.mDelay, N.mWet);
    let prev = N.phSel; for (const a of N.ap) { c(prev, a); prev = a; } c(prev, N.mWet);
    c(N.mDry, N.trem); c(N.mWet, N.trem); c(N.trem, N.mSum);
    c(N.mSum, N.out);
    c(N.mSum, N.dl); c(N.dl, N.dlTone); c(N.dlTone, N.dlFb); c(N.dlFb, N.dl); c(N.dlTone, N.dlWet); c(N.dlWet, N.out);
    c(N.mSum, N.rv); c(N.rv, N.rvWet); c(N.rvWet, N.out);
    c(N.out, N.master); c(N.master, ctx.destination);
  }

  _reverbIR(ctx, secs) {
    const n = Math.round(ctx.sampleRate * secs), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2) * (i < 200 ? i / 200 : 1);
    }
    return b;
  }

  _wire(active) {
    if (this._src) { try { this._src.disconnect(this.n.in); } catch (e) {} this._src = null; }
    if (active && this.on && this.mic.source && this.n) { this.mic.source.connect(this.n.in); this._src = this.mic.source; }
  }

  async enable(on) {
    const ctx = await RSJ.ensureAudio();
    this._build(ctx);
    this.on = on;
    this._wire(this.mic.active);
    this._ramp(this.n.out.gain, on ? Math.pow(10, ((this.profile && this.profile.volume) || 0) / 20 + 0.6) * 0.5 : 0);
  }
  setVolume(v) { if (this.n) this._ramp(this.n.master.gain, v); }

  _ramp(param, v, t = 0.04) { param.setTargetAtTime(v, this.ctx.currentTime, t); }

  /* a hangzás beállítása (simán, kattanás nélkül) */
  setProfile(p) {
    this.profile = p;
    if (!this.n) return;
    const N = this.n, r = (x, v) => this._ramp(x, v);
    const db = (v) => (v - 0.5) * 24;                 // 0..1 gomb → ±12 dB
    r(N.comp.ratio, 1 + p.comp * 7); r(N.comp.threshold, -p.comp * 30);
    N.dShape.curve = this._shaperCurve(p.driveType === "fuzz" ? "fuzz" : "od");
    r(N.dPre.gain, 1 + p.drive * 30); r(N.dWet.gain, p.drive > 0 ? 0.7 : 0); r(N.dDry.gain, p.drive > 0 ? 0 : 1);
    const pre = 1 + Math.pow(p.gain, 2) * 80;
    r(N.aPre.gain, pre); r(N.aOut.gain, 0.9 / Math.pow(pre, 0.35));
    r(N.bass.gain, db(p.bass)); r(N.mid.gain, db(p.mid) * 0.8); r(N.treble.gain, db(p.treble)); r(N.pres.gain, db(p.presence) * 0.6);
    const cab = { guitar: [75, 4800, 3], small: [90, 5600, 2], bass: [35, 3200, 1], acoustic: [60, 14000, 0] }[p.cab] || [75, 4800, 3];
    r(N.c1.frequency, cab[0]); r(N.c4.frequency, cab[1]); r(N.c3.gain, cab[2]);
    r(N.c5.frequency, p.cab === "acoustic" ? 16000 : 7000);
    // moduláció
    const m = p.mod, rate = 0.15 + p.modRate * 5;
    r(N.lfo.frequency, m === "tremolo" ? 2 + p.modRate * 8 : rate);
    r(N.mWet.gain, m && m !== "tremolo" ? p.modMix : 0); r(N.mDry.gain, 1);
    r(N.modSel.gain, m === "chorus" || m === "flanger" ? 1 : 0); r(N.phSel.gain, m === "phaser" ? 1 : 0);
    r(N.mDelay.delayTime, m === "flanger" ? 0.003 : 0.014);
    r(N.lfoDelay.gain, m === "flanger" ? 0.0025 : m === "chorus" ? 0.004 * (0.5 + p.modDepth) : 0);
    r(N.mFb.gain, m === "flanger" ? 0.55 : 0);
    r(N.lfoAp.gain, m === "phaser" ? 600 : 0);
    r(N.lfoTrem.gain, m === "tremolo" ? p.modMix * 0.5 : 0);
    // delay, zengető
    r(N.dl.delayTime, Math.min(1.5, p.delayTime)); r(N.dlFb.gain, Math.min(0.75, p.delayFb)); r(N.dlWet.gain, p.delay);
    r(N.rvWet.gain, p.reverb);
    if (this.on) r(N.out.gain, Math.pow(10, (p.volume || 0) / 20 + 0.6) * 0.5);
  }

  /* becsült késés (ms): a böngésző kimenete; a bemenet késése ehhez jön még */
  latencyMs() {
    const c = this.ctx || RSJ.audioCtx;
    if (!c) return null;
    return Math.round(((c.baseLatency || 0) + (c.outputLatency || 0)) * 1000);
  }
};

RSJ.presetProfile = (key) => Object.assign(RSJ.toneProfile(null, key === "bass"), RSJ.TONE_PRESETS[key] || {});

/* rövid leírás a felületre: „Torzított · delay · zengető” */
RSJ.toneSummary = function (p) {
  const parts = [p.cab === "acoustic" ? "akusztikus" : p.cab === "bass" ? "basszus" : p.gain < 0.25 && !p.drive ? "tiszta" : p.gain < 0.55 && p.drive < 0.3 ? "crunch" : p.gain > 0.85 ? "high gain" : "torzított"];
  if (p.drive > 0) parts.push(p.driveType === "fuzz" ? "fuzz pedál" : "torzító pedál");
  if (p.mod) parts.push({ chorus: "chorus", flanger: "flanger", phaser: "phaser", tremolo: "tremolo" }[p.mod]);
  if (p.delay) parts.push("delay");
  if (p.reverb >= 0.2) parts.push("zengető");
  return parts.join(" · ");
};

/* Melyik hangzás szól a dalban az adott időpontban (a hangzásváltások szerint) */
RSJ.toneAt = function (tones, t) {
  if (!tones) return null;
  let name = tones.base;
  for (const ch of tones.changes || []) { if (ch.t <= t) name = ch.name; else break; }
  return (tones.list || []).find((x) => x.name === name) || { name, desc: [], gear: {} };
};
