/* A kotta rajzolása Rocksmith-stílusban.

   Térbeli kép: vízszintesen a bundok (X = bundszám), mélységben az idő (Z), függőlegesen a húrok
   (Y). Lent a fogólap: vízszintes, színes húrok, függőleges bundpálcák, alatta a bundszámok.
   A hangok a távolból érkeznek a saját húrjuk magasságában, a lefogandó bund fölött; egy függőleges
   szár köti őket a padlóhoz, ahol a bundszám is olvasható. Akkord: keret a lefogott bundok fölött,
   rajta az akkord neve. Üres húr: a kéz helyén átívelő hosszú sáv. Kitartott hang: szalag; slide-nál
   a szalag átúszik a célbundra, bendnél felível.
   A kamera követi a kéz helyét (a következő hangok bundtartományát), a kiemelt bundok ezt mutatják.

   Technikák: jelek a hangon (lásd _gem) és a szalag alakja (lásd _sustain), szöveges címkék nélkül. */
"use strict";
RSJ.Highway = class {
  constructor(canvas) {
    this.cv = canvas;
    this.cx = canvas.getContext("2d");
    this.flash = [];                 // találatok felvillanása: {s, f, ok, t0}
    this.look = 2.4;                 // ennyi mp-et lát előre (100%-os hangsebességnél)
    this.cam = null;                 // {x, span, lo, hi} – simítva követi a kéz helyét
    this._lastT = performance.now();
    this.resize();
    if (window.ResizeObserver) new ResizeObserver(() => this.resize()).observe(canvas);
    else window.addEventListener("resize", () => this.resize());
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = this.cv.getBoundingClientRect();
    this.W = Math.max(120, r.width);
    this.H = Math.max(90, r.height);
    this.cv.width = Math.round(this.W * dpr);
    this.cv.height = Math.round(this.H * dpr);
    this.cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /* A vetítés állandói. Kamera: 1 egység magasan, 1 egységre a fogólap előtt. */
  geom(n) {
    const W = this.W, H = this.H;
    const k = Math.max(0.45, Math.min(1, W / 900, H / 520));       // a feliratok mérete
    const hy = H * 0.02;                                           // a látóhatár
    const floor0 = H * 0.885;                                       // a fogólap alja (padló) a képen
    const boardH = H * 0.27;                                       // a fogólap magassága a képen
    const F = floor0 - hy;
    const sp = boardH / F / (n - 0.2);                             // húrtávolság (térben)
    return { W, H, k, hy, F, floor0, sp, y0: sp * 0.8, n, Zmax: 4.5 };
  }
  Y(g, s) { return g.y0 + (this.lowTop ? g.n - 1 - s : s) * g.sp; }
  Z(dt) { return (Math.max(dt, -0.2) / this.look) * 4.5; }
  P(g, X, Y, Z) {
    const q = 1 / (Z + 1);
    return { x: g.W / 2 + this.Fx * (this._w(X) - this._cw) * q, y: g.hy + g.F * (1 - Y) * q, q };
  }

  /* Bundok helye, mint egy igazi gitáron: a nyereg felé szélesebbek, a test felé egyre keskenyebbek
     (bundszám → távolság a nyeregtől; 12 bundonként felére csökken a bundszélesség, kissé enyhítve,
     hogy a magas fekvések is jól olvashatók maradjanak). */
  _w(F) { const r = 0.94595; return (1 - Math.pow(r, F)) / (1 - r); }     // r = 2^(-0.96/12)
  /* egy bund szélessége a képen (a fogólapnál), az X bundközép körül */
  _fw(X) { return this.Fx * (this._w(X + 0.5) - this._w(X - 0.5)); }

  /* visszajelzés egy elbírált hangra: találatnál felvillanás, szikrák, rezgő húr; hibánál piros jel */
  noteFlash(s, ok, f, perfect, span) {
    const sparks = [];
    if (ok) for (let k = 0; k < (perfect ? 14 : 8); k++) {
      const a = -Math.PI * (0.1 + 0.8 * Math.random()), v = 0.6 + Math.random() * 0.9;
      sparks.push({ vx: Math.cos(a) * v, vy: Math.sin(a) * v });
    }
    this.flash.push({ s, f: f || 0, ok, perfect: !!perfect, t0: performance.now(), sparks, span });
  }

  /* Kamera és kéz helye.
     - A kéz helye (kiemelt bundok): a most következő hangok bundjai.
     - A kamera (látott bundtartomány): a most következő ÉS a még nem látható, közelgő hangok
       bundjainak uniója – a láthatár mögé is 1,2 mp-et előre néz. Ha messze lévő rész jön (pl. 1–4
       után 12–17), a kamera már akkor kinagyít az egészre (1–17), amikor az új hangok még nem
       látszanak; majd amikor a régiek elfogytak, ránagyít az újra.
     A mozgás csillapított rugó (lassan indul, lassan áll meg), nem ugrik. */
  _follow(evs, now) {
    const t = performance.now(), dtf = Math.min(0.1, (t - this._lastT) / 1000);
    this._lastT = t;
    this._dtf = dtf;
    const range = (t0, t1) => {
      let lo = 99, hi = -1;
      for (let i = Math.max(0, RSJ.lowerBound(evs, t0 - 4)); i < evs.length && evs[i].t < t1; i++) {
        const e = evs[i];
        if (e.t < t0 && !(e.end > t0)) continue;       // elmúlt (és már nem is szól)
        for (const nt of e.notes) if (nt.f > 0) { lo = Math.min(lo, nt.f - 1); hi = Math.max(hi, nt.f); }
      }
      return hi < 0 ? null : { lo, hi: Math.max(hi, lo + 4) };
    };
    const hand = range(now - 0.1, now + this.look * 0.45);
    const view = range(now - 0.1, now + this.look + 1.2);
    const tgt = this._tgt || { x: 2.5, span: 9, lo: 0, hi: 4 };
    if (view) {
      // basszusnál szélesebb a fogólap (kevesebb bund fér a képre, mint egy hosszabb menzúrán)
      const span = this.bass ? Math.max(5.5, Math.min(25, view.hi - view.lo + 2.6)) : Math.max(8, Math.min(25, view.hi - view.lo + 4));
      tgt.span = span;
      tgt.x = Math.max((view.lo + view.hi) / 2, span / 2 - 0.6);
    }
    const hd = hand || view;
    if (hd) { tgt.lo = hd.lo; tgt.hi = hd.hi; }
    this._tgt = tgt;
    const jump = this._lastNow != null && Math.abs(now - this._lastNow) > 1.5;   // ugrás/újraindítás: azonnal
    this._lastNow = now;
    if (!this.cam || jump) { this.cam = { ...tgt }; this._vel = { x: 0, span: 0, lo: 0, hi: 0 }; return; }
    // csillapított rugó (kritikus csillapítás): kb. 0,8 mp alatt simán beáll
    const K = 9, C = 2 * Math.sqrt(K);
    for (const k of ["x", "span", "lo", "hi"]) {
      const v = this._vel[k] + (K * (tgt[k] - this.cam[k]) - C * this._vel[k]) * dtf;
      this._vel[k] = v;
      this.cam[k] += v * dtf;
    }
  }

  font(px, w, fam) { return `${w} ${Math.max(7, Math.round(px))}px ${fam === "d" ? '"Big Shoulders Display", Barlow' : "Barlow, system-ui"}, sans-serif`; }

  draw(state) {
    const { arr, now, beats, sections, judged, speed } = state;
    this.lowTop = state.lowLeft !== false;          // beállítás: a mély húr felül (Rocksmith)
    this.look = 2.4 / Math.max(0.4, speed || 1);
    this.arr = arr;
    this.bass = RSJ.instKind(arr) === "bass";
    const c = this.cx, n = arr.strings, g = this.geom(n), evs = arr.prepared;
    this._follow(evs, now);
    const cam = this.cam;
    {                                                  // a látott bundtartomány kitölti a kép 94%-át
      const wa = this._w(cam.x - cam.span / 2), wb = this._w(cam.x + cam.span / 2);
      this._cw = (wa + wb) / 2; this.Fx = (g.W * 0.94) / (wb - wa);
    }
    c.clearRect(0, 0, g.W, g.H);

    const xl = Math.max(0, Math.floor(cam.x - cam.span)), xr = Math.min(24, Math.ceil(cam.x + cam.span));
    const Zf = g.Zmax;
    const yTop = this.P(g, 0, g.y0 + (n - 1) * g.sp + g.sp * 0.7, 0).y, yFloor = g.floor0;
    this.yTop = yTop;
    c.fillStyle = "rgba(12,11,15,0.6)";
    c.fillRect(0, yTop, g.W, yFloor - yTop);
    {                                                  // a kéz helye a fogólapon
      const p0 = this.P(g, cam.lo, 0, 0), p1 = this.P(g, cam.hi, 0, 0);
      c.fillStyle = "rgba(46,140,134,0.16)"; c.fillRect(p0.x, yTop, p1.x - p0.x, yFloor - yTop);
    }

    // padló: a kéz helye (kiemelt sáv) és a bundvonalak a távolba
    const a0 = this.P(g, cam.lo, 0, 0), a1 = this.P(g, cam.hi, 0, 0), a2 = this.P(g, cam.hi, 0, Zf), a3 = this.P(g, cam.lo, 0, Zf);
    const grad = c.createLinearGradient(0, a3.y, 0, a0.y);
    grad.addColorStop(0, "rgba(46,140,134,0.02)"); grad.addColorStop(1, "rgba(46,140,134,0.22)");
    c.fillStyle = grad;
    c.beginPath(); c.moveTo(a0.x, a0.y); c.lineTo(a1.x, a1.y); c.lineTo(a2.x, a2.y); c.lineTo(a3.x, a3.y); c.closePath(); c.fill();
    for (let f = xl; f <= xr; f++) {
      const p0 = this.P(g, f, 0, 0), p1 = this.P(g, f, 0, Zf);
      const inA = f >= Math.round(cam.lo) && f <= Math.round(cam.hi);
      c.strokeStyle = inA ? "rgba(63,179,171,0.55)" : "rgba(237,230,214,0.07)";
      c.lineWidth = inA ? 1.5 : 1;
      c.beginPath(); c.moveTo(p0.x, p0.y); c.lineTo(p1.x, p1.y); c.stroke();
    }

    // ütemvonalak a padlón
    const bx0 = cam.x - cam.span * 0.62, bx1 = cam.x + cam.span * 0.62;
    for (let i = RSJ.lowerBound(beats, now); i < beats.length; i++) {
      const b = beats[i], dt = b.t - now;
      if (dt > this.look) break;
      const Z = this.Z(dt), p0 = this.P(g, bx0, 0, Z), p1 = this.P(g, bx1, 0, Z);
      const bar = b.m >= 0;
      c.strokeStyle = bar ? "rgba(237,230,214,0.26)" : "rgba(237,230,214,0.08)";
      c.lineWidth = bar ? 1.5 : 1;
      c.beginPath(); c.moveTo(p0.x, p0.y); c.lineTo(p1.x, p1.y); c.stroke();
      if (bar && p0.q > 0.3) {
        c.fillStyle = "rgba(237,230,214,0.35)"; c.font = this.font(12 * g.k * (0.5 + p0.q * 0.5), 600);
        c.textAlign = "right"; c.fillText(String(b.m), p0.x - 6, p0.y + 4);
      }
    }
    if (sections) for (const sec of sections) {
      const dt = sec.t - now;
      if (dt < -0.1 || dt > this.look) continue;
      const p = this.P(g, bx0, 0, this.Z(dt));
      c.fillStyle = "rgba(242,184,75,0.9)"; c.font = this.font(20 * g.k * (0.45 + p.q * 0.55), 700, "d");
      c.textAlign = "right"; c.fillText(sec.name, p.x - 30 * g.k * p.q, p.y - 4);
    }

    // fogólap (a padló elején)
    for (let f = xl; f <= xr; f++) {
      const x = this.P(g, f, 0, 0).x;
      c.strokeStyle = f === 0 ? "rgba(237,230,214,0.9)" : "rgba(190,186,200,0.5)";
      c.lineWidth = f === 0 ? 4 * g.k : 2 * g.k;
      c.beginPath(); c.moveTo(x, yTop); c.lineTo(x, yFloor); c.stroke();
      if (f >= 1) {                                  // bundszám alul; a kéz helyén kiemelve
        const xm = this.P(g, f - 0.5, 0, 0).x;
        const inA = f > cam.lo + 0.4 && f <= cam.hi + 0.4;
        c.fillStyle = inA ? "#f2b84b" : "rgba(165,158,176,0.55)";
        c.font = this.font((inA ? 22 : 16) * g.k, 700, "d");
        c.textAlign = "center"; c.fillText(String(f), xm, yFloor + (inA ? 24 : 21) * g.k);
      }
    }
    // a most nem használt húrok halványak; amikor hang közeledik rájuk (vagy szól rajtuk), kivilágosodnak
    const act = new Array(n).fill(false);
    for (let i = Math.max(0, RSJ.lowerBound(evs, now - 4)); i < evs.length && evs[i].t < now + this.look * 0.6; i++) {
      const e = evs[i];
      if (e.t >= now - 0.15 || e.end > now) for (const nt of e.notes) act[nt.s] = true;
    }
    if (!this.sa || this.sa.length !== n) this.sa = act.map((v) => (v ? 1 : 0));
    const ka = 1 - Math.exp(-(this._dtf || 0.016) * 7);
    for (let s = 0; s < n; s++) this.sa[s] += ((act[s] ? 1 : 0) - this.sa[s]) * ka;
    for (let s = 0; s < n; s++) {                     // húrok
      const y = this.P(g, 0, this.Y(g, s), 0).y;
      const sa = 0.2 + 0.75 * this.sa[s];
      c.strokeStyle = RSJ.stringColor(this.arr, s);
      c.globalAlpha = sa;
      c.lineWidth = (1.2 + (n - 1 - s) * 0.45) * g.k + 0.6;
      const vib = this.flash.filter((fl) => fl.ok && fl.s === s);
      const age = vib.length ? (performance.now() - Math.max(...vib.map((v) => v.t0))) / 1000 : 9;
      if (age < 0.5) {                               // eltalált húr: rezeg és fényesebb
        const amp = (1 - age / 0.5) * g.sp * g.F * 0.12, ph = age * 90;
        c.lineWidth *= 1.6; c.shadowColor = RSJ.stringColor(this.arr, s); c.shadowBlur = 12 * (1 - age / 0.5);
        c.beginPath();
        for (let x = 0; x <= g.W; x += 6) { const yy = y + Math.sin(x * 0.045 + ph) * amp; x ? c.lineTo(x, yy) : c.moveTo(x, yy); }
        c.stroke(); c.shadowBlur = 0;
      } else { c.beginPath(); c.moveTo(0, y); c.lineTo(g.W, y); c.stroke(); }
      c.globalAlpha = 0.35 + 0.65 * this.sa[s];
      const open = arr.open[s] + (arr.capo || 0);
      c.fillStyle = RSJ.stringColor(this.arr, s); c.font = this.font(12 * g.k, 700); c.textAlign = "left";
      c.fillText(RSJ.stringLabel(arr, s, open), 5, y - 3);
      c.globalAlpha = 1;
    }

    const rep = this._repeats(evs);
    this._openSpans(evs);
    let j1 = RSJ.lowerBound(evs, now + this.look);
    const j0 = Math.max(0, RSJ.lowerBound(evs, now - 4) - 1);
    if (state.preview) this._preview(g, evs, now, judged);
    const gm = state.guide === true ? "board" : state.guide;
    if (gm === "board" || gm === "notes") this._guide(g, evs, now, j1, gm);

    // hangok – hátulról előre
    this.sus = state.sus || null;
    for (let i = j1 - 1; i >= j0; i--) {
      const ev = evs[i], dt = ev.t - now;
      if (ev.end < now - 0.2 && dt < -0.2) continue;
      const res = judged[ev.i];
      this._sustain(g, ev, now, res === "hit");
      if (dt < -0.12 || (res === "hit" && dt < -0.02)) continue;
      this._dim = res === "off" ? 0.22 : 1;            // a nem kijelölt szakaszok hangjai halványan
      this._event(g, ev, dt, res === "miss", rep.has(i));
      this._dim = 1;
    }

    // visszajelzés a fogólapon (találat / hiba)
    const tnow = performance.now();
    this.flash = this.flash.filter((f) => tnow - f.t0 < 600);
    for (const fl of this.flash) {
      const age = (tnow - fl.t0) / 1000, a = Math.max(0, 1 - age / 0.6);
      const olo = fl.span ? fl.span.lo : Math.max(0, Math.round(cam.lo));
      const X = fl.f > 0 ? fl.f - 0.5 : olo + 2;
      const p = this.P(g, X, this.Y(g, fl.s), 0);
      const fw = this._fw(X), gh = g.sp * g.F;
      if (!fl.ok) {                                   // hiba: piros keret és ×
        c.globalAlpha = a; c.strokeStyle = "#e0524a"; c.lineWidth = 3 * g.k;
        const r = gh * 0.45;
        c.beginPath(); c.moveTo(p.x - r, p.y - r); c.lineTo(p.x + r, p.y + r); c.moveTo(p.x + r, p.y - r); c.lineTo(p.x - r, p.y + r); c.stroke();
        c.globalAlpha = 1; continue;
      }
      const col = RSJ.stringColor(this.arr, fl.s);
      // „kipattanó” hang és táguló keret – a hang alakjával (lekerekített téglalap)
      const bw = fl.f > 0 ? fw * 0.64 : this.P(g, olo + 4, 0, 0).x - this.P(g, olo, 0, 0).x;
      const bh = fl.f > 0 ? Math.min(gh * 0.9, Math.max(gh * 0.62, bw * 0.5)) : gh * 0.44;
      c.globalAlpha = a; c.fillStyle = fl.perfect ? "#fffaf0" : col;
      const sc = 1 + age * 0.9;
      this._rr(p.x - bw / 2 * sc, p.y - bh / 2 * sc, bw * sc, bh * sc, bh * 0.3 * sc); c.fill();
      const rs = 1.15 + age * 2.4;
      c.strokeStyle = fl.perfect ? "#f2b84b" : col; c.lineWidth = 3 * g.k * a + 1;
      this._rr(p.x - bw / 2 * rs, p.y - bh / 2 * rs, bw * rs, bh * rs, bh * 0.3 * rs); c.stroke();
      // szikrák
      c.fillStyle = fl.perfect ? "#f2b84b" : col;
      for (const sp of fl.sparks) {
        const sx = p.x + sp.vx * age * fw * 2.2, sy = p.y + sp.vy * age * gh * 9 + age * age * gh * 14;
        c.beginPath(); c.arc(sx, sy, Math.max(1, 3.2 * g.k * a), 0, Math.PI * 2); c.fill();
      }
      c.globalAlpha = 1;
    }
  }

  /* a hang(ok) vízszintes kerete: lefogott hangoknál a legalsó bundtól legalább 4 bund széles
     (a kéz fogási mezeje); csak üres húroknál a kéz aktuális helye, szintén 4 bund */
  _span(ev) {
    const fr = ev.notes.filter((nt) => nt.f > 0).map((nt) => nt.f);
    if (!fr.length) {                                  // csak üres húr: rögzített hely (lásd _openSpans)
      const sp = this._openAt && this._openAt.get(ev);
      if (sp) return sp;
      const lo = Math.max(0, Math.round(this.cam.lo)); return { lo, hi: lo + 4 };
    }
    const lo = Math.min(...fr) - 1;
    return { lo, hi: Math.max(Math.max(...fr), lo + 4) };
  }

  /* Üres húros hang helye: a kézhez igazítva, ahol az előző lefogott hang volt (2 mp-en belül;
     ha nincs ilyen, a következőé), és ez a hely RÖGZÍTETT – nem csúszik a kamerával. Pl. sok E5
     után az üres E ugyanott, ahol az E5 E hangja; A húr 7 → üres E → A húr 3 → üres E: az első üres
     E a 7-es fekvésben marad, a második a 3-asban. */
  _openSpans(evs) {
    if (this._openFor === evs) return;
    const m = new Map();
    const fretted = (e) => e.notes.some((n) => n.f > 0);
    const spanOf = (e) => { const fr = e.notes.filter((n) => n.f > 0).map((n) => n.f); const lo = Math.min(...fr) - 1; return { lo, hi: Math.max(Math.max(...fr), lo + 4) }; };
    let last = null;
    for (let i = 0; i < evs.length; i++) {
      const e = evs[i];
      if (fretted(e)) { last = e; continue; }
      let ref = last && e.t - last.t <= 2 ? last : null;
      if (!ref) for (let k = i + 1; k < evs.length && evs[k].t - e.t <= 4; k++) if (fretted(evs[k])) { ref = evs[k]; break; }
      m.set(e, ref ? spanOf(ref) : { lo: 0, hi: 4 });
    }
    this._openAt = m; this._openFor = evs;
  }
  spanOf(ev) { return this._span(ev); }

  /* ismétlődő akkordok: ugyanaz az akkord közvetlenül az előző után (nincs köztük más hang, és
     1,5 mp-en belül) – ezeknél csak az üres keret látszik, mint a Rocksmithben */
  _repeats(evs) {
    if (this._repFor === evs) return this._rep;
    const rep = new Set();
    // a lefogás és a pengetés módja együtt: ha tisztán pengetett után palm mute-os (vagy tompított,
    // flageolettes, accentes…) jön, az új akkordként jelenik meg
    const key = (e) => e.notes.map((n) => n.s + ":" + n.f).sort().join(",") +
      "|" + ["pm", "x", "h", "ph", "ac", "tr"].map((k) => (e[k] ? 1 : 0)).join("");
    for (let i = 1; i < evs.length; i++) {
      const a = evs[i - 1], b = evs[i];
      // kitartott, bendes vagy slide-olt akkord: a lefogás mindig látszik (akkor is, ha előtte sokszor ismétlődött)
      const special = b.d > 0.12 || b.b || (b.sl != null && b.sl >= 0) || (b.us && b.sl != null);
      if (b.notes.length > 1 && a.notes.length > 1 && b.t - a.t <= 1.5 && key(a) === key(b) && !special) rep.add(i);
    }
    this._repFor = evs; this._rep = rep;
    return rep;
  }

  /* Segédvonal – két változat:
     - "board": a hangok bundhelyét köti össze a padlón (a bundszámok helyén);
     - "notes": magukat a hangokat köti össze (a húr magasságában), a szakasz színe a két összekötött
       hang után rögtön a következő hang húrjának színére vált (pl. D húr után e húr: e színű).
     Kitartott hangnál a vonal a szalag végéig egyenes, csak ott kanyarodik el.
     Mindkettő lágy ívű (Catmull–Rom görbe a térben), és akkordnál, üres húros hangnál vagy hosszabb
     szünetnél (> 1,2 mp) megszakad. A görbe a térben rögzített: a már lefogott hang után sem fordul
     el, hanem tovább fut a fogólap felé (ott levágva). A távolabbi rész halványabb. */
  _guide(g, evs, now, j1, mode) {
    const c = this.cx, onNotes = mode === "notes", ZMIN = onNotes ? -0.12 : -0.45;
    const chains = [];
    let cur = [], prevEnd = -1e9;
    for (let i = Math.max(0, RSJ.lowerBound(evs, now - 1.2)); i < j1; i++) {
      const ev = evs[i];
      const single = ev.notes.length === 1 && ev.notes[0].f > 0;
      if (!single || ev.t - prevEnd > 1.2) { if (cur.length > 1) chains.push(cur); cur = []; }
      if (!single) { prevEnd = -1e9; continue; }
      const nt = ev.notes[0];
      const pt = { X: nt.f - 0.5, Y: onNotes ? this.Y(g, nt.s) : 0, t: ev.t, col: this._rgb(RSJ.stringColor(this.arr, nt.s)) };
      cur.push(pt);
      // kitartott hang: a vonal a szalag végéig a szalagot követi (slide-nál a célbundig úszik),
      // és csak ott kanyarodik a következő hang felé
      const slide = ev.sl != null && ev.sl >= 0;
      if (ev.d > 0.12 || slide) cur.push({ ...pt, X: slide ? ev.sl - 0.5 : pt.X, t: ev.t + Math.max(ev.d || 0, 0.1), hold: true, us: !!ev.us });
      prevEnd = ev.t + Math.max(0, ev.d || 0);
    }
    if (cur.length > 1) chains.push(cur);
    c.save();
    c.beginPath(); c.rect(0, 0, g.W, onNotes ? g.H : g.floor0); c.clip();
    c.lineCap = "round"; c.lineJoin = "round";
    const zOf = (t) => ((t - now) / this.look) * 4.5;
    const cr = (a, b, d, e, u, u2, u3) => 0.5 * (2 * b + (-a + d) * u + (2 * a - 5 * b + 4 * d - e) * u2 + (-a + 3 * b - 3 * d + e) * u3);
    for (const ch of chains) {
      const pts = ch.map((p) => ({ ...p, Z: zOf(p.t) }));
      for (let k = 0; k + 1 < pts.length; k++) {
        let p0 = pts[Math.max(0, k - 1)], p1 = pts[k], p2 = pts[k + 1], p3 = pts[Math.min(pts.length - 1, k + 2)];
        const straight = p2.hold;                      // a kitartott hang alatt: egyenes
        if (p1.hold) p0 = p1;                          // a szalag végén innen indul az ív
        if (p3.hold && p3 !== p2) p3 = p2;
        if (p2.Z < ZMIN || p1.Z > g.Zmax + 1) continue;
        if (p2.hold) continue;                         // a kitartott / slide-olt rész alatt nincs vonal (a szalag mutatja)
        const N = 12, seg = [];
        for (let j = 0; j <= N; j++) {
          const u = j / N, u2 = u * u, u3 = u2 * u;
          // Catmull–Rom; a mélység (idő) lineáris, a bund (és a húr) irányú mozgás ível
          seg.push(straight ? { X: p1.X + (p2.X - p1.X) * (p2.us ? Math.pow(u, 0.6) : u), Y: p1.Y, Z: p1.Z + (p2.Z - p1.Z) * u, u }
            : { X: cr(p0.X, p1.X, p2.X, p3.X, u, u2, u3), Y: cr(p0.Y, p1.Y, p2.Y, p3.Y, u, u2, u3), Z: p1.Z + (p2.Z - p1.Z) * u, u });
        }
        for (let j = 0; j < N; j++) {
          let A = seg[j], B = seg[j + 1];
          if (B.Z < ZMIN) continue;
          if (A.Z < ZMIN) { const t = (ZMIN - A.Z) / (B.Z - A.Z); A = { X: A.X + (B.X - A.X) * t, Y: A.Y + (B.Y - A.Y) * t, Z: ZMIN, u: A.u }; }
          const pa = this.P(g, A.X, A.Y, A.Z), pb = this.P(g, B.X, B.Y, B.Z);
          const q = Math.min(1, Math.min(pa.q, pb.q));
          if (onNotes) {
            // a szakasz színe a KÖVETKEZŐ hang húrjának színe (a hang után rögtön arra vált)
            const b = p2.col;
            const fadeIn = Math.min(1, Math.max(0, (A.Z - ZMIN) / 0.25));
            c.strokeStyle = `rgba(${b[0]},${b[1]},${b[2]},${((0.3 + 0.6 * q) * fadeIn).toFixed(3)})`;
            c.lineWidth = Math.max(1.6, 4 * q * g.k);
          } else {
            c.strokeStyle = `rgba(255,255,255,${(0.14 + 0.5 * q).toFixed(3)})`;
            c.lineWidth = Math.max(1.3, 3.4 * q * g.k);
          }
          c.beginPath(); c.moveTo(pa.x, pa.y); c.lineTo(pb.x, pb.y); c.stroke();
        }
      }
    }
    c.restore();
  }

  /* Előnézet a fogólapon: a közeledő hangok halványan ott, ahová esni fognak (a húron, a bundnál);
     minél közelebb van a hang, annál erősebb. (Beállítások → Közeledő hangok a fogólapon) */
  _preview(g, evs, now, judged) {
    const c = this.cx, win = Math.min(2.4, this.look * 0.85);
    const seen = new Set();
    const i0 = RSJ.lowerBound(evs, now + 0.02), i1 = RSJ.lowerBound(evs, now + win);
    c.save();
    for (let i = i0; i < i1; i++) {                    // a legközelebbi előfordulás számít
      const ev = evs[i], k = 1 - (ev.t - now) / win;
      if (judged[ev.i] === "off") continue;
      for (const nt of ev.notes) {
        const key = nt.s * 100 + nt.f + (nt.f === 0 ? 1000 * Math.round(this._span(ev).lo) : 0);
        if (seen.has(key)) continue;
        seen.add(key);
        const Yn = this.Y(g, nt.s), col = ev.x ? "#8a8592" : RSJ.stringColor(this.arr, nt.s);
        const gh = Math.max(4, g.sp * 0.5 * g.F);
        c.globalAlpha = 0.12 + 0.5 * k * k;
        c.fillStyle = col;
        if (nt.f === 0) {
          const sp = this._span(ev), p0 = this.P(g, sp.lo + 0.1, Yn, 0), p1 = this.P(g, sp.hi - 0.1, Yn, 0);
          this._rr(p0.x, p0.y - gh * 0.2, p1.x - p0.x, gh * 0.4, gh * 0.2); c.fill();
        } else {
          const X = nt.f - 0.5, p = this.P(g, X, Yn, 0), w = Math.max(6, 0.62 * this._fw(X));
          this._rr(p.x - w / 2, p.y - gh / 2, w, gh, gh * 0.3); c.fill();
        }
      }
    }
    c.restore();
  }

  _rgb(col) {
    this._rgbC = this._rgbC || new Map();
    let v = this._rgbC.get(col);
    if (!v) {
      const h = String(col).replace("#", "");
      const x = h.length === 3 ? h.split("").map((ch) => ch + ch).join("") : h;
      v = [0, 2, 4].map((o) => { const n = parseInt(x.slice(o, o + 2), 16); return Number.isNaN(n) ? 255 : n; });
      this._rgbC.set(col, v);
    }
    return v;
  }

  /* kitartott hang: szalag a húr magasságában. slide → a célbund felé úszik; bend → felível (a végén
     a mértéke); vibrato → függőlegesen hullámos; tremolo → cikcakk; „unpitched” slide → elhalványul */
  _sustain(g, ev, now, active) {
    if (!(ev.d > 0.12) || ev.end <= now) return;
    const c = this.cx;
    const u0 = Math.max(0, (now - ev.t) / ev.d), u1 = Math.min(1, (now + this.look - ev.t) / ev.d);
    if (u1 <= u0) return;
    const sp = this._span(ev);
    const K = ev.tr || ev.v ? 48 : 16;
    for (const nt of ev.notes) {
      const open = nt.f === 0;
      const X0 = open ? (sp.lo + sp.hi) / 2 : nt.f - 0.5;
      const X1 = !open && ev.sl != null && ev.sl >= 0 ? ev.sl - 0.5 : X0;
      const Yb = this.Y(g, nt.s), bend = ev.b ? Math.min(2, ev.b) * g.sp * 0.7 : 0;
      const w = open ? (sp.hi - sp.lo) / 2 - 0.1 : 0.13;
      const col = RSJ.stringColor(this.arr, nt.s);
      const pts = [];
      for (let k = 0; k <= K; k++) {
        const u = u0 + ((u1 - u0) * k) / K;
        const tt = ev.t + u * ev.d;
        let X = X0 + (X1 - X0) * (ev.us ? Math.pow(u, 0.6) : u);
        if (ev.tr) X += (Math.round(tt * 24) % 2 ? 1 : -1) * 0.1;             // tremolo: cikcakk
        let Yy = Yb + bend * Math.min(1, u * 3);
        if (ev.v) Yy += Math.sin(tt * 2 * Math.PI * 5) * g.sp * 0.32;       // vibrato: függőleges hullám
        const Z = this.Z(tt - now);
        pts.push({ L: this.P(g, X - w, Yy, Z), R: this.P(g, X + w, Yy, Z), u });
      }
      // ha a játék figyeli: amíg a kitartott hang nem hallatszik, a szalag elhalványul, ha újra szól, visszaerősödik
      const heard = this.sus && this.sus[ev.i] != null && ev.t < now ? 0.25 + 0.75 * this.sus[ev.i] : 1;
      c.fillStyle = col;
      for (let k = 0; k < K; k++) {
        const A = pts[k], B = pts[k + 1];
        const fadeU = ev.us ? Math.max(0, 1 - B.u) : 1;                      // unpitched slide: elhal
        c.globalAlpha = (active ? 0.6 : 0.32) * fadeU * heard;
        c.beginPath(); c.moveTo(A.L.x, A.L.y); c.lineTo(B.L.x, B.L.y); c.lineTo(B.R.x, B.R.y); c.lineTo(A.R.x, A.R.y); c.closePath(); c.fill();
      }
      // a szalag két széle erősebb: jól látszik, meddig kell kitartani
      c.strokeStyle = col; c.lineWidth = Math.max(1.2, 2.2 * pts[0].L.q * g.k);
      for (const side of ["L", "R"]) {
        c.beginPath();
        for (let k = 0; k <= K; k++) { const P = pts[k][side]; k ? c.lineTo(P.x, P.y) : c.moveTo(P.x, P.y); }
        c.globalAlpha = (active ? 0.95 : 0.7) * (ev.us ? 0.6 : 1) * heard;
        c.stroke();
      }
      c.globalAlpha = 1;
      if (ev.b && !open) {                                // bend mértéke a szalag tetején
        const uPk = Math.min(Math.max(u0, 1 / 3), u1);
        const p = this.P(g, X0 + (X1 - X0) * uPk + 0.25, Yb + bend, this.Z(ev.t + uPk * ev.d - now));
        if (p.q > 0.22) {
          c.fillStyle = "#ede6d6"; c.font = this.font(18 * p.q * g.k + 5, 700, "d"); c.textAlign = "left";
          c.fillText(ev.b === 0.5 ? "½" : ev.b === 1.5 ? "1½" : String(ev.b), p.x, p.y);
        }
      }
    }
  }

  _event(g, ev, dt, missed, repeat) {
    const c = this.cx, Z = this.Z(dt);
    const chord = ev.notes.length > 1;
    const { lo, hi } = this._span(ev);
    const q = 1 / (Z + 1);
    const fade = (dt < 0 ? Math.max(0, 1 + dt / 0.12) : 1) * (this._dim ?? 1);
    c.globalAlpha = fade;

    if (chord) {                                       // akkordkeret + név
      const yT = g.y0 + (g.n - 1) * g.sp + g.sp * 0.65;
      const p0 = this.P(g, lo, 0, Z), p1 = this.P(g, hi, yT, Z);
      c.fillStyle = missed ? "rgba(90,86,96,0.16)" : "rgba(237,230,214,0.05)";
      c.fillRect(p0.x, p1.y, p1.x - p0.x, p0.y - p1.y);
      c.strokeStyle = missed ? "rgba(120,116,126,0.5)" : repeat ? "rgba(237,230,214,0.4)" : "rgba(237,230,214,0.42)";
      c.lineWidth = Math.max(1, (repeat ? 1.8 : 1.6) * q * g.k + 0.4);
      c.strokeRect(p0.x, p1.y, p1.x - p0.x, p0.y - p1.y);
      if (repeat) { c.globalAlpha = 1; return; }      // ismétlődő akkord: csak az üres keret
      if (ev.c && q > 0.22) {
        c.fillStyle = missed ? "rgba(160,156,166,0.7)" : "#ede6d6";
        c.font = this.font(26 * q * g.k + 4, 700, "d"); c.textAlign = "center";
        c.fillText(ev.c, (p0.x + p1.x) / 2, p1.y - 5 * q - 2);
      }
    }

    for (const nt of ev.notes) {
      const col = missed ? "#56525e" : ev.x ? "#8a8592" : RSJ.stringColor(this.arr, nt.s);
      const Yn = this.Y(g, nt.s);
      const gh = Math.max(4, g.sp * 0.62 * g.F * q);
      if (nt.f === 0) {                                // üres húr: sáv a fogási mező teljes szélességében
        const p0 = this.P(g, lo + 0.06, Yn, Z), p1 = this.P(g, hi - 0.06, Yn, Z);
        c.fillStyle = col; c.globalAlpha = fade * 0.9;
        this._rr(p0.x, p0.y - gh * 0.22, p1.x - p0.x, gh * 0.44, gh * 0.2); c.fill();
        if (ev.pm && !missed && !ev.x) this._markPM((p0.x + p1.x) / 2, p0.y, gh * 1.6, gh * 1.1, q, col);
        if (ev.x && q > 0.16) {                        // tompított üres húr: × (széle a húr színe, közepe fehér)
          c.globalAlpha = fade;
          this._markX((p0.x + p1.x) / 2, p0.y, gh * 1.5, gh * 1.1, missed ? "#56525e" : RSJ.stringColor(this.arr, nt.s), missed ? "rgba(200,196,206,0.85)" : "#fffaf0");
        }
        c.globalAlpha = fade;
        continue;
      }
      const X = nt.f - 0.5, p = this.P(g, X, Yn, Z), pf = this.P(g, X, 0, Z);
      const gw = Math.max(6, 0.64 * this._fw(X) * q);
      const ghF = Math.min(g.sp * 0.9 * g.F * q, Math.max(gh, gw * 0.5));   // a gem kb. 2:1 arányú
      if (!chord) {                                    // szár a padlóig
        c.strokeStyle = col; c.globalAlpha = fade * 0.75; c.lineWidth = Math.max(1, 3 * q * g.k);
        const yEnd = Math.min(pf.y, Math.max(this.yTop, p.y + gh / 2));
        c.beginPath(); c.moveTo(p.x, p.y + ghF / 2); c.lineTo(pf.x, yEnd); c.stroke();
        c.globalAlpha = fade;
      }
      this._gem(g, ev, p.x, p.y, gw, ghF, col, q, missed, RSJ.stringColor(this.arr, nt.s));
      if (q > 0.2 && pf.y < this.yTop - 6) {          // bundszám a padlón (a gem alatt), a fogólap előtt
        c.fillStyle = missed ? "rgba(160,156,166,0.6)" : chord ? "#f2b84b" : "#ede6d6";
        c.font = this.font(30 * q * g.k + 3, 700, "d"); c.textAlign = "center";
        c.fillText(String(nt.f), pf.x, pf.y + 26 * q * g.k + 4);
      }
    }
    c.globalAlpha = 1;
  }

  /* Egy lefogott hang („gem”) a technikája szerinti jellel – a Rocksmith jelölései szerint:
     palm mute: ×; tompított (fret hand mute): szürke téglalap ×-szel; hammer-on: ▼; pull-off: ▲;
     flageolett: céltábla; pinch harmonic: ugyanaz a céltábla fekete közepű; slap / pop: megdöntött hang ✓ / ∧
     jellel; tapping: V; accent: izzó, vastag keret.
     A jelek nagyobbak a téglalapnál, a szélük a húr színe, a közepük fehér (palm mute-nál fekete). */
  _gem(g, ev, x, y, w, h, col, q, missed, scol) {
    const c = this.cx, lw = Math.max(1, 1.6 * q * g.k + 0.4);
    const tilt = ev.sp ? -0.32 : ev.pp ? 0.32 : 0;
    c.save();
    c.translate(x, y);
    if (tilt) c.rotate(tilt);
    if (ev.ac && !missed) { c.shadowColor = col; c.shadowBlur = 16 * q + 4; }
    c.fillStyle = col;
    this._rr(-w / 2, -h / 2, w, h, Math.min(6 * q + 1, h / 2)); c.fill();
    c.shadowBlur = 0;
    c.strokeStyle = missed ? "rgba(140,136,146,0.6)" : ev.ac ? "#fffaf0" : "rgba(255,250,240,0.75)";
    c.lineWidth = ev.ac ? lw * 2 : lw; c.stroke();
    if (q > 0.16) {
      // a technika jele nagyobb, mint a hang téglalapja; a széle a húr színe, a közepe fehér
      // (palm mute-nál fekete) – így a téglalapon kívül is jól látszik, melyik húron van
      const edge = missed ? "#56525e" : scol || col;
      const mid = missed ? "rgba(200,196,206,0.85)" : "#fffaf0";
      const H = h, L = Math.max(3, H * 0.42);
      if (ev.x) this._markX(0, 0, w, h, edge, mid);                 // tompított: fehér közepű ×
      else if (ev.pm) this._markPM(0, 0, w, h, q, edge);
      if (ev.ho || ev.po) {                            // ▼ hammer-on, ▲ pull-off
        const s = ev.ho ? 1 : -1;
        this._icon(() => { c.moveTo(-0.66 * H, -s * 0.62 * H); c.lineTo(0.66 * H, -s * 0.62 * H); c.lineTo(0, s * 0.72 * H); c.closePath(); }, "fill", edge, mid, L * 0.7);
      }
      if (ev.h) {                                      // flageolett: céltábla
        this._icon(() => c.arc(0, 0, 0.62 * H, 0, Math.PI * 2), "line", edge, mid, L * 0.8);
        this._icon(() => c.arc(0, 0, 0.2 * H, 0, Math.PI * 2), "fill", edge, mid, L * 0.5);
      }
      if (ev.ph && !ev.h) {                            // pinch harmonic: mint a flageolett, de fekete közepű
        const dark = missed ? mid : "#121116";
        this._icon(() => c.arc(0, 0, 0.62 * H, 0, Math.PI * 2), "line", edge, dark, L * 0.8);
        this._icon(() => c.arc(0, 0, 0.2 * H, 0, Math.PI * 2), "fill", edge, dark, L * 0.5);
      }
      if (ev.tap) this._icon(() => { c.moveTo(-0.8 * H, -0.7 * H); c.lineTo(0, 0.72 * H); c.lineTo(0.8 * H, -0.7 * H); }, "line", edge, mid, L);  // tap: V
      if (ev.sp) this._icon(() => { c.moveTo(-0.7 * H, 0); c.lineTo(-0.15 * H, 0.6 * H); c.lineTo(0.85 * H, -0.7 * H); }, "line", edge, mid, L);   // slap ✓
      if (ev.pp) this._icon(() => { c.moveTo(-0.75 * H, 0.55 * H); c.lineTo(0, -0.7 * H); c.lineTo(0.75 * H, 0.55 * H); }, "line", edge, mid, L); // pop ∧
    }
    c.restore();
  }

  /* jel rajzolása kétszer: vastagon a húr színével (szél), rá vékonyabban / kitöltve a közép */
  _icon(path, mode, edge, mid, lw) {
    const c = this.cx;
    c.save();
    c.lineCap = "round"; c.lineJoin = "round";
    c.beginPath(); path();
    if (mode === "fill") {
      c.strokeStyle = edge; c.lineWidth = lw; c.stroke();
      c.fillStyle = mid; c.fill();
    } else {
      c.strokeStyle = edge; c.lineWidth = lw; c.stroke();
      c.strokeStyle = mid; c.lineWidth = lw * 0.45; c.stroke();
    }
    c.restore();
  }

  /* tompított (fret hand mute): nagy ×, a széle a húr színe, a közepe fehér */
  _markX(x, y, w, h, edge, mid) {
    const rx = w * 0.62, ry = h * 0.95, lw = Math.max(3, Math.min(w, h) * 0.42);
    this._icon(() => { const c = this.cx; c.moveTo(x - rx, y - ry); c.lineTo(x + rx, y + ry); c.moveTo(x + rx, y - ry); c.lineTo(x - rx, y + ry); }, "line", edge, mid, lw);
  }

  /* palm mute: a hangnál nagyobb ×, a széle a hang színe, a közepe fekete */
  _markPM(x, y, w, h, q, col) {
    const c = this.cx, rx = w * 0.62, ry = h * 0.95;
    const lw = Math.max(3, Math.min(w, h) * 0.42);
    c.save();
    c.lineCap = "round";
    const X = () => { c.beginPath(); c.moveTo(x - rx, y - ry); c.lineTo(x + rx, y + ry); c.moveTo(x + rx, y - ry); c.lineTo(x - rx, y + ry); c.stroke(); };
    c.strokeStyle = col; c.lineWidth = lw; X();
    c.strokeStyle = "#0d0c10"; c.lineWidth = lw * 0.45; X();
    c.restore();
  }

  _rr(x, y, w, h, r) {
    const c = this.cx;
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    c.beginPath();
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
};
