/* Hangoló és késleltetés-kalibrálás. */
"use strict";
RSJ.Tuner = class {
  constructor(mic) { this.mic = mic; this.timer = null; }
  start(arr, onUpdate) {
    this.stop();
    const strings = arr ? arr.open.map((o, s) => ({ s, midi: o + (arr.capo || 0) })) : [40, 45, 50, 55, 59, 64].map((m, s) => ({ s, midi: m }));
    const cents0 = arr ? arr.cent_offset || 0 : 0;
    this.timer = setInterval(() => {
      if (!this.mic.active) return onUpdate({ strings, note: null });
      const n = Math.round(4096 * this.mic.sr / 48000);
      const x = this.mic.read(this.mic.endFrame - n, n);
      if (!x || RSJ.Judge.rms(x) < Math.max(this.mic.noise * 3, 0.004)) return onUpdate({ strings, note: null });
      const f = RSJ.Judge.yin(x, this.mic.sr);
      if (!f) return onUpdate({ strings, note: null });
      const midi = 69 + 12 * Math.log2(f / 440) - cents0 / 100;
      // a legközelebbi húr (a hangolás szerint), és attól az eltérés centben
      let best = strings[0];
      for (const st of strings) if (Math.abs(st.midi - midi) < Math.abs(best.midi - midi)) best = st;
      const near = Math.round(midi);
      onUpdate({ strings, note: RSJ.midiName(near), f, cents: Math.round((midi - near) * 100), string: Math.abs(best.midi - midi) < 0.5 ? best.s : null });
    }, 110);
  }
  stop() { clearInterval(this.timer); this.timer = null; }
};

/* Kalibrálás: 12 kattanás a dal útvonalán (ugyanazon a lejátszón át), a játékos tompítva pengeti
   mindet; a mikrofonban a pengetés-tranziens és a kattanás ideje közti eltérés mediánja a késés. */
RSJ.calibrate = async function (mic, onProgress) {
  if (!mic.active) throw new Error("Előbb kapcsold be a gitárt.");
  const ctx = await RSJ.ensureAudio();
  const sr = 44100, n = 12, gap = 0.6, lead = 1.5;
  const len = Math.ceil((lead + n * gap + 1) * sr);
  const buf = new Float32Array(len);
  const clicks = [];
  for (let k = 0; k < n; k++) {
    const t = lead + k * gap;
    clicks.push(t);
    const i0 = Math.round(t * sr);
    for (let i = 0; i < 0.03 * sr; i++) buf[i0 + i] = Math.sin(2 * Math.PI * (k % 4 ? 1500 : 2000) * i / sr) * Math.exp(-i / (0.006 * sr)) * 0.8;
  }
  const wav = RSJ.toWav(buf, sr);
  const p = new RSJ.SongPlayer();
  await p.load(wav);
  const perfs = [];
  await p.play();
  const t0 = performance.now();
  await new Promise((res) => {
    const iv = setInterval(() => {
      const now = p.now();
      for (const c of clicks) if (perfs.length < clicks.indexOf(c) + 1 && now > c - 0.2) perfs.push(p.perfAt(c));
      onProgress && onProgress(Math.min(1, now / (lead + n * gap)));
      if (now > lead + n * gap + 0.6 || performance.now() - t0 > 20000) { clearInterval(iv); res(); }
    }, 30);
  });
  p.pause();
  await new Promise((r) => setTimeout(r, 300));
  const hop = Math.round(mic.sr * 0.002), w = Math.round(mic.sr * 0.01);
  const diffs = [];
  for (const perf of perfs) {
    const f0 = Math.round(mic.perfToFrame(perf - 150)), span = Math.round(mic.sr * 0.6);
    const x = mic.read(f0, span);
    if (!x) continue;
    let bestK = -1, bestV = 0, prev = 0;
    for (let k = w; k + w < x.length; k += hop) {
      let s = 0;
      for (let i = k; i < k + w; i++) { const d = x[i] - x[i - 1]; s += d * d; }
      const v = s - prev;
      if (v > bestV) { bestV = v; bestK = k; }
      prev = s;
    }
    if (bestK > 0) diffs.push(mic.frameToPerf(f0 + bestK) - perf);
  }
  if (diffs.length < 6) throw new Error("Kevés pengetést hallottam – pengess erősebben, minden kattanásra.");
  diffs.sort((a, b) => a - b);
  return Math.round(diffs[Math.floor(diffs.length / 2)] / 5) * 5;
};

RSJ.toWav = function (f32, sr) {
  const b = new ArrayBuffer(44 + f32.length * 2), v = new DataView(b);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + f32.length * 2, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, f32.length * 2, true);
  for (let i = 0; i < f32.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, f32[i])) * 32767, true);
  return new Blob([b], { type: "audio/wav" });
};
