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
    return { x: g.W / 2 + this.Fx * (X - this.cam.x) * q, y: g.hy + g.F * (1 - Y) * q, q };
  }

  /* visszajelzés egy elbírált hangra: találatnál felvillanás, szikrák, rezgő húr; hibánál piros jel */
  noteFlash(s, ok, f, perfect) {
    const sparks = [];
    if (ok) for (let k = 0; k < (perfect ? 14 : 8); k++) {
      const a = -Math.PI * (0.1 + 0.8 * Math.random()), v = 0.6 + Math.random() * 0.9;
      sparks.push({ vx: Math.cos(a) * v, vy: Math.sin(a) * v });
    }
    this.flash.push({ s, f: f || 0, ok, perfect: !!perfect, t0: performance.now(), sparks });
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
      const span = Math.max(8, Math.min(25, view.hi - view.lo + 4));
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
    const c = this.cx, n = arr.strings, g = this.geom(n), evs = arr.prepared;
    this._follow(evs, now);
    const cam = this.cam;
    this.Fx = (g.W * 0.94) / cam.span;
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

    // hangok – hátulról előre
    let j1 = RSJ.lowerBound(evs, now + this.look);
    const j0 = Math.max(0, RSJ.lowerBound(evs, now - 4) - 1);
    for (let i = j1 - 1; i >= j0; i--) {
      const ev = evs[i], dt = ev.t - now;
      if (ev.end < now - 0.2 && dt < -0.2) continue;
      const res = judged[ev.i];
      this._sustain(g, ev, now, res === "hit");
      if (dt < -0.12 || (res === "hit" && dt < -0.02)) continue;
      this._event(g, ev, dt, res === "miss");
    }

    // visszajelzés a fogólapon (találat / hiba)
    const tnow = performance.now();
    this.flash = this.flash.filter((f) => tnow - f.t0 < 600);
    for (const fl of this.flash) {
      const age = (tnow - fl.t0) / 1000, a = Math.max(0, 1 - age / 0.6);
      const olo = Math.max(0, Math.round(cam.lo));
      const X = fl.f > 0 ? fl.f - 0.5 : olo + 2;
      const p = this.P(g, X, this.Y(g, fl.s), 0);
      const fw = this.Fx, gh = g.sp * g.F;
      if (!fl.ok) {                                   // hiba: piros keret és ×
        c.globalAlpha = a; c.strokeStyle = "#e0524a"; c.lineWidth = 3 * g.k;
        const r = gh * 0.45;
        c.beginPath(); c.moveTo(p.x - r, p.y - r); c.lineTo(p.x + r, p.y + r); c.moveTo(p.x + r, p.y - r); c.lineTo(p.x - r, p.y + r); c.stroke();
        c.globalAlpha = 1; continue;
      }
      const col = RSJ.stringColor(this.arr, fl.s);
      // a bund oszlopa felvillan a fogólapon
      const x0 = this.P(g, fl.f > 0 ? fl.f - 1 : olo, 0, 0).x, x1 = this.P(g, fl.f > 0 ? fl.f : olo + 4, 0, 0).x;
      c.globalAlpha = a * 0.35; c.fillStyle = col; c.fillRect(x0, this.yTop, x1 - x0, g.floor0 - this.yTop);
      // „kipattanó” hang
      c.globalAlpha = a; c.fillStyle = fl.perfect ? "#fffaf0" : col;
      const sc = 1 + age * 1.2;
      this._rr(p.x - fw * 0.34 * sc, p.y - gh * 0.33 * sc, fw * 0.68 * sc, gh * 0.66 * sc, gh * 0.2); c.fill();
      // táguló gyűrű
      c.strokeStyle = fl.perfect ? "#f2b84b" : col; c.lineWidth = 3 * g.k * a + 1;
      c.beginPath(); c.ellipse(p.x, p.y, fw * (0.4 + age * 1.6), gh * (0.5 + age * 1.6), 0, 0, Math.PI * 2); c.stroke();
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
    if (!fr.length) { const lo = Math.max(0, Math.round(this.cam.lo)); return { lo, hi: lo + 4 }; }
    const lo = Math.min(...fr) - 1;
    return { lo, hi: Math.max(Math.max(...fr), lo + 4) };
  }

  /* kitartott hang: szalag a húr magasságában. slide → a célbund felé úszik; bend → felível (a végén
     a mértéke); vibrato → hullámos; tremolo → cikcakk; „unpitched” slide → elhalványul */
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
        if (ev.v) X += Math.sin(tt * 2 * Math.PI * 6) * 0.09;                 // vibrato: hullám
        if (ev.tr) X += (Math.round(tt * 24) % 2 ? 1 : -1) * 0.1;             // tremolo: cikcakk
        const Yy = Yb + bend * Math.min(1, u * 3);
        const Z = this.Z(tt - now);
        pts.push({ L: this.P(g, X - w, Yy, Z), R: this.P(g, X + w, Yy, Z), u });
      }
      c.fillStyle = col;
      for (let k = 0; k < K; k++) {
        const A = pts[k], B = pts[k + 1];
        const fadeU = ev.us ? Math.max(0, 1 - B.u) : 1;                      // unpitched slide: elhal
        c.globalAlpha = (active ? 0.75 : 0.38) * fadeU;
        c.beginPath(); c.moveTo(A.L.x, A.L.y); c.lineTo(B.L.x, B.L.y); c.lineTo(B.R.x, B.R.y); c.lineTo(A.R.x, A.R.y); c.closePath(); c.fill();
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

  _event(g, ev, dt, missed) {
    const c = this.cx, Z = this.Z(dt);
    const chord = ev.notes.length > 1;
    const { lo, hi } = this._span(ev);
    const q = 1 / (Z + 1);
    const fade = dt < 0 ? Math.max(0, 1 + dt / 0.12) : 1;
    c.globalAlpha = fade;

    if (chord) {                                       // akkordkeret + név
      const yT = g.y0 + (g.n - 1) * g.sp + g.sp * 0.65;
      const p0 = this.P(g, lo, 0, Z), p1 = this.P(g, hi, yT, Z);
      c.fillStyle = missed ? "rgba(90,86,96,0.18)" : "rgba(237,230,214,0.07)";
      c.fillRect(p0.x, p1.y, p1.x - p0.x, p0.y - p1.y);
      c.strokeStyle = missed ? "rgba(120,116,126,0.7)" : "rgba(237,230,214,0.85)";
      c.lineWidth = Math.max(1, 2 * q * g.k + 0.5);
      c.strokeRect(p0.x, p1.y, p1.x - p0.x, p0.y - p1.y);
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
        if (ev.pm && !missed) this._markPM((p0.x + p1.x) / 2, p0.y, gh * 1.6, gh * 1.1, q, col);
        c.globalAlpha = fade;
        continue;
      }
      const X = nt.f - 0.5, p = this.P(g, X, Yn, Z), pf = this.P(g, X, 0, Z);
      const gw = Math.max(6, 0.64 * this.Fx * q);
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
     flageolett: céltábla; pinch harmonic: egymásba írt ellipszisek; slap / pop: megdöntött hang ✓ / ∧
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
      if (ev.ph) {                                     // pinch harmonic: egymásba írt ellipszisek
        this._icon(() => c.ellipse(0, 0, 0.6 * w, 0.78 * H, 0, 0, Math.PI * 2), "line", edge, mid, L * 0.7);
        this._icon(() => c.ellipse(0, 0, 0.36 * w, 0.46 * H, 0, 0, Math.PI * 2), "line", edge, mid, L * 0.7);
        this._icon(() => c.ellipse(0, 0, 0.13 * w, 0.17 * H, 0, 0, Math.PI * 2), "fill", edge, mid, L * 0.4);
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
