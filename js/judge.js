/* Hangellenőrzés: szól-e a VÁRT hang a várt időben? Nem általános hangfelismerés (az több hangnál
   megbízhatatlan), hanem ellenőrzés: Goertzel-energia az alaphangon és a felhangjain, a szomszéd
   félhangokhoz mérve (rossz bund = a szomszéd erősebb). Több ablakot próbál a várt idő körül,
   a legjobbat veszi; ebből jön az időzítés is.

   Tűrés (beállítás: szigorú / normál / laza):
   - hangmagasság: a várt hangot ±cent eltéréssel is keresi (kissé elhangolt gitár, húzott hang),
     a szomszéd félhangot ugyanazzal az eltolással méri – így a rossz bundot továbbra is kiszűri;
   - időzítés: ennyivel korábban / később pengetett hangot fogad el;
   - küszöbök: mennyivel legyen erősebb a várt hang a szomszédnál, az akkord hányad része szóljon.

   A játék ablakonként, a hang beérkezése után azonnal ítél (evalAt), nem várja meg az utolsó
   ablakot: ha egy korai ablakban már megvan a hang, rögtön jön a visszajelzés. */
"use strict";
RSJ.Judge = (function () {
  const HANN = new Map();
  function hann(n) {
    if (!HANN.has(n)) { const w = new Float32Array(n); for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)); HANN.set(n, w); }
    return HANN.get(n);
  }
  function goertzel(x, w, f, sr) {
    const k = (2 * Math.cos((2 * Math.PI * f) / sr));
    let s1 = 0, s2 = 0;
    for (let i = 0; i < x.length; i++) { const s0 = x[i] * w[i] + k * s1 - s2; s2 = s1; s1 = s0; }
    return s1 * s1 + s2 * s2 - k * s1 * s2;
  }
  // felhangösszeg; az alacsonyabb felhangok többet számítanak (1/h), így egy MÁSIK hang felhangjai
  // (pl. a power chord kvintje egy szólóhang helyén) kevésbé tévesztenek meg
  function harm(x, w, f, sr, nh) {
    let s = 0;
    for (let h = 1; h <= nh; h++) { const fh = f * h; if (fh > sr * 0.42) break; s += goertzel(x, w, fh, sr) / h; }
    return s;
  }
  function rms(x) { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return Math.sqrt(s / x.length); }
  // pengetés-tranziens: a jel változásának (első differencia) energiája – egy újrapengetett, még
  // csengő hangnál is megugrik, a hangerő (RMS) viszont alig
  function flux(x) { let s = 0; for (let i = 1; i < x.length; i++) { const d = x[i] - x[i - 1]; s += d * d; } return Math.sqrt(s / x.length); }

  const SEMI = Math.pow(2, 1 / 12);
  const SUB_THR = 1.3;

  /* a tűrésszintek */
  const TOL = {
    strict: { cents: 20, early: 0.06, late: 0.12, single: 1.7, chord: 1.3, part: 0.6, onset: 1.3 },
    normal: { cents: 35, early: 0.09, late: 0.15, single: 1.5, chord: 1.2, part: 0.55, onset: 1.2 },
    loose:  { cents: 50, early: 0.12, late: 0.21, single: 1.3, chord: 1.1, part: 0.5, onset: 1.12 },
  };
  function offsets(t) {
    const out = [];
    for (let o = -t.early; o <= t.late + 1e-6; o += 0.03) out.push(Math.round(o * 1000) / 1000);
    return out;
  }

  /* Egy hang (esemény) ítéletének előkészítése */
  function prepare(mic, ev, cents, sens, tolName) {
    const t = TOL[tolName] || TOL.normal;
    const sr = mic.sr;
    const freqs = ev.notes.map((n) => RSJ.midiHz(n.midi, cents));
    const fmin = Math.min(...freqs);
    const n = Math.round((fmin < 60 ? 8192 : fmin < 110 ? 4096 : fmin < 220 ? 3072 : 2048) * (sr / 48000));
    const single = ev.notes.length === 1;
    return {
      t, sr, freqs, n, single, sens,
      nh: fmin < 60 ? 10 : 6,                    // mély (basszus) hangnál az alaphang szomszédai nem válnak el – a felhangok igen
      w: hann(n),
      tw: Math.round(0.035 * sr),
      legato: !!(ev.ho || ev.po || ev.tap),
      mute: !!ev.x,
      thr: (single ? t.single : t.chord) / sens,
      dets: [Math.pow(2, -t.cents / 1200), 1, Math.pow(2, t.cents / 1200)],
      offsets: offsets(t),
      need: ev.x ? 1 : Math.max(1, Math.round(t.part * freqs.length)),
    };
  }

  /* hány mintát kell a hang után megvárni, hogy az `off` eltolású ablak kiértékelhető legyen */
  function framesNeeded(ctx, off) { return off * ctx.sr + 0.008 * ctx.sr + ctx.n; }

  /* Egy ablak kiértékelése. null: még nincs meg hozzá a jel. */
  function evalAt(mic, ctx, centerFrame, off) {
    const { sr, n, w, nh, freqs, single, thr, tw } = ctx;
    const x = mic.read(centerFrame + off * sr + 0.008 * sr, n);
    const post = mic.read(centerFrame + off * sr - 0.005 * sr, tw);
    const pre = mic.read(centerFrame + off * sr - 0.015 * sr - tw, tw);
    if (!x || !pre || !post) return null;
    const lv = rms(x);
    const gate = Math.max(mic.noise * 2.5, 0.0025 / ctx.sens);
    const loud = lv >= gate;
    const fr = flux(post) / (flux(pre) + 1e-9);     // a pengetés-tranziens erőssége ebben az ablakban
    const onset = ctx.legato || fr > ctx.t.onset;
    let pass = 0, sum = 0;
    if (loud && ctx.mute) {                          // tompított („x”) pengetés: elég a hangindítás
      if (onset) { pass = 1; sum = 2; }
    } else if (loud) {
      const own = new Set(freqs.map((f) => Math.round(f)));
      const isOwn = (g) => freqs.some((f) => Math.abs(f / g - 1) < 0.03);
      for (const f0 of freqs) {
        // elhangolás-tűrés: a legerősebb eltolás számít (kissé hamis gitár, enyhén húzott hang)
        let h = -1, f = f0;
        for (const d of ctx.dets) { const v = harm(x, w, f0 * d, sr, nh); if (v > h) { h = v; f = f0 * d; } }
        let nb = 0;
        for (const g of [f * SEMI, f / SEMI]) {
          if (!single && own.has(Math.round(g))) continue;
          nb = Math.max(nb, harm(x, w, g, sr, nh));
        }
        // mélyebb alaphang: ha egy oktávval/kvinttel/kvarttal lejjebb szóló hang jobban magyarázza a
        // spektrumot, akkor az szól, nem a várt (a várt hang csak annak felhangja). Akkordban kivétel,
        // ha az a mélyebb hang maga is az akkord része (pl. a power chord alaphangja a kvint alatt).
        let sub = 0;
        for (const g of [f / 2, (2 * f) / 3, (3 * f) / 4]) {
          if (g < 28 || isOwn(g)) continue;
          sub = Math.max(sub, harm(x, w, g, sr, nh));
        }
        const r = h / (nb + 1e-12);
        const rs = sub ? h / sub : 9;
        sum += Math.min(r, 6);
        if (r > thr && rs > SUB_THR / ctx.sens) pass++;
      }
    }
    const pitch = loud && pass >= ctx.need;
    const hit = pitch && (onset || sum / freqs.length > thr * 2);
    return { hit, loud, onset: loud && onset, pitch, fr: ctx.legato ? 0 : fr, score: sum / freqs.length + (hit ? 10 : 0) - Math.abs(off) * 2, dt: off };
  }

  /* Összesítés: a legjobb ablak + ha nincs találat, az ok (a visszajelzéshez) */
  function combine(rs) {
    let best = { hit: false, score: -1, dt: 0 }, loud = false, onset = false, pitch = false;
    for (const r of rs) {
      if (!r) continue;
      loud ||= r.loud; onset ||= r.onset; pitch ||= r.pitch;
      // találatok közül az számít, ahol a pengetés-tranziens a legerősebb – az a valódi pengetés ideje
      const better = r.hit && best.hit ? (r.fr || 0) > (best.fr || 0) || ((r.fr || 0) === (best.fr || 0) && r.score > best.score)
        : r.hit !== best.hit ? r.hit : r.score > best.score;
      if (better) best = r;
    }
    const reason = best.hit ? null : !loud ? "silent" : pitch ? "noonset" : "wrong";
    return { hit: best.hit, dt: best.dt, score: best.score, reason };
  }

  /* Egyben (tesztekhez): minden ablak */
  function judge(mic, ev, centerFrame, cents, sens, tolName) {
    const ctx = prepare(mic, ev, cents, sens, tolName);
    return combine(ctx.offsets.map((o) => evalAt(mic, ctx, centerFrame, o)));
  }

  /* Monofon hangmagasság (hangolóhoz): YIN */
  function yin(x, sr, fmin = 35, fmax = 1200) {
    const tmin = Math.floor(sr / fmax), tmax = Math.min(Math.floor(sr / fmin), (x.length >> 1) - 1);
    const d = new Float32Array(tmax + 1);
    for (let t = tmin; t <= tmax; t++) {
      let s = 0;
      for (let i = 0; i < tmax; i++) { const v = x[i] - x[i + t]; s += v * v; }
      d[t] = s;
    }
    let run = 0, best = -1;
    for (let t = tmin; t <= tmax; t++) {
      run += d[t];
      const c = (d[t] * (t - tmin + 1)) / (run || 1);
      if (c < 0.15) { while (t + 1 <= tmax && d[t + 1] < d[t]) t++; best = t; break; }
    }
    if (best < 0) return 0;
    const a = d[best - 1] || d[best], b = d[best], c = d[best + 1] || d[best];
    const shift = (a - c) / (2 * (a - 2 * b + c) || 1);
    return sr / (best + (isFinite(shift) ? shift : 0));
  }

  return { judge, prepare, evalAt, combine, framesNeeded, yin, rms, TOL };
})();
