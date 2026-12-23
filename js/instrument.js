/* Hangszerek és húrszínek.

   Hangszer: az eredeti (a kotta húrszáma, a dal hangolására hangolva), vagy bővített: gitárnál 7 és
   8 húros, basszusnál 5 és 6 húros. A kottát átírjuk a választott hangszerre (remap):
   - „a dalhoz igazítva”: a dal húrjai változatlanok, a plusz húr(ok) egy kvarttal mélyebben
     (6 húros basszusnál egy mély és egy magas) – ugyanazok a bundok;
   - rögzített hangolás (pl. 7 húros B standard): minden kottabeli húrhoz a hangszer egy húrját
     rendeljük, sorrendtartóan, a lehető legkisebb bundeltolással. Pl. egy B standard (6 húros) dal
     a 7 húros B standard alsó 6 húrjára esik, eltolás nélkül; egy Drop D dal mély D húrja a B húrra,
     +3 bunddal.
   A húr sorszáma mindig mélytől magasig megy (0 = legmélyebb). */
"use strict";

RSJ.INSTRUMENTS = {
  guitar: [
    // 6 húros: a dal hangolására hangolva, VAGY a saját hangolásodban – ekkor a lefogások
    // átkerülnek (pl. E standard dal Eb standard gitáron: minden bund +1; Drop D gitáron a mély
    // húr +2), áthangolás nélkül
    { id: "orig", n: 6, name: "6 húros", low: 0, def: "song", tunings: [
      { id: "song", name: "A dal hangolása (áthangolod a hangszert)" },
      { id: "e", name: "E standard (E A D G B E)", open: [40, 45, 50, 55, 59, 64] },
      { id: "eb", name: "Eb standard", open: [39, 44, 49, 54, 58, 63] },
      { id: "d", name: "D standard", open: [38, 43, 48, 53, 57, 62] },
      { id: "cs", name: "C# standard", open: [37, 42, 47, 52, 56, 61] },
      { id: "c", name: "C standard", open: [36, 41, 46, 51, 55, 60] },
      { id: "b6", name: "B standard (B E A D F# B)", open: [35, 40, 45, 50, 54, 59] },
      { id: "dropd", name: "Drop D (D A D G B E)", open: [38, 45, 50, 55, 59, 64] },
      { id: "dropcs", name: "Drop C# (C# G# C# F# A# D#)", open: [37, 44, 49, 54, 58, 63] },
      { id: "dropc", name: "Drop C (C G C F A D)", open: [36, 43, 48, 53, 57, 62] },
      { id: "dropb", name: "Drop B (B F# B E G# C#)", open: [35, 42, 47, 52, 56, 61] },
    ] },
    { id: "g7", n: 7, name: "7 húros", low: 1, def: "b", tunings: [
      { id: "b", name: "B standard (B E A D G B E)", open: [35, 40, 45, 50, 55, 59, 64] },
      { id: "a", name: "A standard (A D G C F A D)", open: [33, 38, 43, 48, 53, 57, 62] },
      { id: "dropa", name: "Drop A (A E A D G B E)", open: [33, 40, 45, 50, 55, 59, 64] },
      { id: "auto", name: "A dalhoz igazítva (+1 mély húr)" },
    ] },
    { id: "uke", n: 4, name: "Ukulele", low: 0, def: "gcea", tunings: [
      { id: "gcea", name: "Standard (G C E A, magas G)", open: [67, 60, 64, 69] },
      { id: "lowg", name: "Mély G (G C E A)", open: [55, 60, 64, 69] },
      { id: "adfb", name: "D-hangolás (A D F# B)", open: [69, 62, 66, 71] },
      { id: "dgbe", name: "Bariton (D G B E)", open: [50, 55, 59, 64] },
    ] },
    { id: "g8", n: 8, name: "8 húros", low: 2, def: "fs", tunings: [
      { id: "fs", name: "F# standard (F# B E A D G B E)", open: [30, 35, 40, 45, 50, 55, 59, 64] },
      { id: "e", name: "E standard (E A D G C F A D)", open: [28, 33, 38, 43, 48, 53, 57, 62] },
      { id: "drope", name: "Drop E (E B E A D G B E)", open: [28, 35, 40, 45, 50, 55, 59, 64] },
      { id: "auto", name: "A dalhoz igazítva (+2 mély húr)" },
    ] },
  ],
  bass: [
    { id: "orig", n: 4, name: "4 húros", low: 0, def: "song", tunings: [
      { id: "song", name: "A dal hangolása (áthangolod a hangszert)" },
      { id: "e", name: "E standard (E A D G)", open: [28, 33, 38, 43] },
      { id: "eb", name: "Eb standard", open: [27, 32, 37, 42] },
      { id: "d", name: "D standard", open: [26, 31, 36, 41] },
      { id: "c", name: "C standard", open: [24, 29, 34, 39] },
      { id: "dropd", name: "Drop D (D A D G)", open: [26, 33, 38, 43] },
      { id: "dropc", name: "Drop C (C G C F)", open: [24, 31, 36, 41] },
    ] },
    { id: "b5", n: 5, name: "5 húros", low: 1, def: "std", tunings: [
      { id: "std", name: "B E A D G", open: [23, 28, 33, 38, 43] },
      { id: "high", name: "E A D G C (magas C)", open: [28, 33, 38, 43, 48], low: 0 },
      { id: "auto", name: "A dalhoz igazítva (+1 mély húr)" },
    ] },
    { id: "b6", n: 6, name: "6 húros", low: 1, def: "std", tunings: [
      { id: "std", name: "B E A D G C", open: [23, 28, 33, 38, 43, 48] },
      { id: "auto", name: "A dalhoz igazítva (+1 mély, +1 magas húr)" },
    ] },
  ],
};
RSJ.instKind = (arr) => (arr.type ? (arr.type === "bass" ? "bass" : "guitar") : arr.strings === 4 ? "bass" : "guitar");   // ukulele: gitárkotta

/* a kottabeli húrok hozzárendelése a hangszer húrjaihoz: sorrendtartó, minimális bundeltolás.
   frets[i]: az i. kottahúron használt bundok (a capóhoz mérten); ha egy hozzárendelésnél valamelyik
   bund negatív lenne, az a hang később másik húrra kerül – ezt büntetjük, de nem tiltjuk. */
function assignStrings(srcOpen, frets, dstOpen) {
  const m = srcOpen.length, n = dstOpen.length, INF = 1e9;
  const cost = (i, j) => {
    const d = srcOpen[i] - dstOpen[j];          // ennyivel nő a bund
    let bad = 0;
    if (d < 0) for (const f of frets[i]) if (f + d < 0) bad++;
    return Math.abs(d) * 10 + bad * 15 + (d < 0 ? 1 : 0);
  };
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(INF));
  const from = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(-1));
  for (let j = 0; j <= n; j++) dp[0][j] = 0;
  for (let i = 1; i <= m; i++)
    for (let j = i; j <= n; j++) {
      // i-edik kottahúr a j-edik hangszerhúrra, vagy a j-edik hangszerhúr kimarad
      const take = dp[i - 1][j - 1] + cost(i - 1, j - 1);
      if (take < dp[i][j - 1]) { dp[i][j] = take; from[i][j] = 1; } else { dp[i][j] = dp[i][j - 1]; from[i][j] = 0; }
    }
  if (dp[m][n] >= INF) return null;
  const map = new Array(m);
  for (let i = m, j = n; i > 0; j--) if (from[i][j] === 1) { map[i - 1] = j - 1; i--; }
  return map;
}

/* A kotta átírása a hangszerre. Visszaad: {arr, info} – arr: a kotta új húrokkal/bundokkal;
   info: rövid magyarázat (mi változott, hány hang marad ki).
   capo: a játékos capója (bund), vagy null = a dal szerinti (a dal hangolásánál a dal capója).
   Ami a hangszeren nem szólaltatható meg (nincs hozzá elég mély húr, vagy a capo alá esne és nincs
   mélyebb húr), az KIMARAD: nem látszik, nem számít a pontozásba. */
RSJ.remapArrangement = function (arr, instId, tuningId, capo) {
  const kind = RSJ.instKind(arr);
  const inst = RSJ.INSTRUMENTS[kind].find((x) => x.id === instId) || RSJ.INSTRUMENTS[kind][0];
  const tun = inst.tunings.find((t) => t.id === tuningId) || inst.tunings.find((t) => t.id === inst.def);
  const songCapo = arr.capo || 0, m = arr.strings;
  const c = capo == null ? (tun.id === "song" ? songCapo : 0) : capo;
  if (tun.id === "song" && c === songCapo) return { arr: { ...arr, lowExtra: 0 }, info: "" };
  if (tun.id === "auto" && c === songCapo) {
    const extraHigh = inst.n - m - inst.low;
    const lows = Array.from({ length: inst.low }, (_, k) => arr.open[0] - 5 * (inst.low - k));
    const highs = Array.from({ length: Math.max(0, extraHigh) }, (_, k) => arr.open[m - 1] + 5 * (k + 1));
    const open = [...lows, ...arr.open, ...highs];
    const events = arr.events.map((e) => ({ ...e, n: e.n.map(([s, f]) => [s + inst.low, f]) }));
    return { arr: { ...arr, strings: open.length, open, events, lowExtra: inst.low, instName: `${inst.name}, ${tunName(open)}` },
      info: `A dal húrjai változatlanok, a bundok ugyanazok; plusz húr: ${[...lows, ...highs].map(RSJ.midiName).join(", ")}.` };
  }
  let T = tun.open;
  if (tun.id === "song") T = arr.open;
  if (tun.id === "auto") {
    const lows = Array.from({ length: inst.low }, (_, k) => arr.open[0] - 5 * (inst.low - k));
    const highs = Array.from({ length: Math.max(0, inst.n - m - inst.low) }, (_, k) => arr.open[m - 1] + 5 * (k + 1));
    T = [...lows, ...arr.open, ...highs];
  }
  const lowExtra = inst.id === "uke" ? -2 : tun.low != null ? tun.low : inst.low || 0;
  const name = `${inst.name}, ${tun.id === "song" || tun.id === "auto" ? tunName(T) : tun.name}${c ? `, capo ${c}` : ""}`;
  const res = inst.id === "uke" ? remapUke(arr, T, c) : remapFixed(arr, T, c);
  const capoTxt = c ? ` Capo a ${c}. bundon: az üres húr a capónál szól, a bundszámok a nyakon mért (abszolút) számok.` : "";
  const dropTxt = res.dropped ? ` ${res.dropped} hang kimarad (nincs hozzá húr ezen a hangszeren / hangoláson) – nem látszik és nem számít a pontozásba.` : "";
  return { arr: { ...arr, strings: T.length, open: T, capo: c, tuning: null, events: res.events, lowExtra, instName: name },
    info: (res.info || "") + capoTxt + dropTxt };
};

/* hangonként: hangmagasság (a dal capójával együtt) */
function notePitch(arr, s, f) { return arr.open[s] + (f === 0 ? arr.capo || 0 : f); }

/* rögzített hangolás (+ capo): húronkénti hozzárendelés, ahol nem fér, mélyebb húrra; ha az sincs: kimarad */
function remapFixed(arr, T, c) {
  const songCapo = arr.capo || 0, m = arr.strings;
  const src = arr.open.map((o) => o + songCapo);        // a dal húrjainak legmélyebb hangja (capóval)
  const E = T.map((o) => o + c);                          // a hangszer húrjainak legmélyebb hangja (capóval)
  const frets = Array.from({ length: m }, () => []);
  for (const e of arr.events) for (const [s, f] of e.n) frets[s].push(f === 0 ? 0 : f - songCapo);
  const map = assignStrings(src, frets, E) || src.map((_, s) => Math.min(E.length - 1, s + Math.max(0, E.length - m)));
  const d = map.map((t, s) => src[s] - E[t]);
  let moved = 0, dropped = 0;
  const events = [];
  for (const e of arr.events) {
    const used = new Set(), n = [];
    for (const [s, f] of e.n) {
      const p = notePitch(arr, s, f);
      let t = map[s], nf = p - E[t];
      if (nf < 0 || used.has(t)) {                         // ezen a húron nem szól: egy mélyebb húrra kerül
        t = -1;
        for (let u = map[s] - 1; u >= 0; u--) if (!used.has(u) && p - E[u] >= 0) { t = u; nf = p - E[u]; moved++; break; }
      }
      if (t < 0 || nf + c > 24) { dropped++; continue; }    // nincs rá húr: kimarad
      used.add(t);
      n.push([t, nf === 0 ? 0 : nf + c]);
    }
    if (!n.length) continue;
    const out = { ...e, n };
    if (e.sl != null && e.sl >= 0 && e.n.length) {
      const s0 = e.n[0][0], ps = arr.open[s0] + e.sl, nsl = ps - E[n[0][0]];
      if (nsl >= 0) out.sl = nsl + c; else delete out.sl;
    }
    events.push(out);
  }
  // magyarázat: melyik kottahúr lefogása hány bunddal kerül arrébb (a capóhoz mérten)
  const ord = (s) => `${RSJ.midiName(arr.open[s])}(${m - s}.)`;
  const sameD = d.every((x) => x === d[0]) && map.every((t, s) => t - s === map[0]);
  const shifts = !d.some((x) => x) ? [] : sameD ? [`minden lefogás ${d[0] > 0 ? "+" : ""}${d[0]} bund (pl. ${ord(Math.min(1, m - 1))} húr 3. bund → ${3 + d[0]}. bund${c ? " a capótól" : ""})`]
    : d.map((x, s) => {
        const same = map[s] - s === map[0] || E.length === m;
        const target = same ? "" : ` → ${RSJ.midiName(T[map[s]])} húr`;
        return x || target ? `${ord(s)} húr${target} ${x > 0 ? "+" : ""}${x} bund` : null;
      }).filter(Boolean);
  const used = map[0] === 0 ? "alsó" : map[m - 1] === E.length - 1 ? "felső" : "középső";
  const info = (shifts.length ? `Átírva: ${shifts.join(", ")}.` : m === E.length ? "A lefogások (a capóhoz mérten) nem változnak."
    : `A dal a hangszer ${used} ${m} húrjára esik, ugyanazokon a bundokon.`)
    + (moved ? ` ${moved} hang egy mélyebb húrra került.` : "");
  return { events, dropped, info };
}

/* ukulele: a hangok oktávval feljebb/lejjebb kerülnek a hangszer hangterjedelmébe (a hangnév marad),
   hangonként a kéz helyéhez legközelebbi húrra; akkordból a hangnévben ismétlődők és a 4 húrnál
   többek kimaradnak */
function remapUke(arr, T, c) {
  const E = T.map((o) => o + c), lo = Math.min(...E), hi = Math.max(...E) + 12;
  const all = [];
  for (const e of arr.events) for (const [s, f] of e.n) all.push(notePitch(arr, s, f));
  let k = 0, best = -1;                                   // egységes oktáveltolás: a legtöbb hang férjen bele
  for (let sh = -24; sh <= 36; sh += 12) { const cnt = all.filter((p) => p + sh >= lo && p + sh <= hi).length; if (cnt > best) { best = cnt; k = sh; } }
  let hand = 2, dropped = 0;
  const events = [];
  for (const e of arr.events) {
    const ps = [];
    for (const [s, f] of e.n) {
      let p = notePitch(arr, s, f) + k;
      while (p < lo) p += 12;
      while (p > hi + 3) p -= 12;
      if (!ps.includes(p)) ps.push(p); else dropped++;
    }
    ps.sort((a, b) => b - a);                             // a legmagasabb hang (dallam) kerül először húrra
    const used = new Set(), n = [];
    for (const p of ps) {
      let bt = -1, bf = 0, bc = 1e9;
      for (let u = 0; u < E.length; u++) {
        const fr = p - E[u];
        if (used.has(u) || fr < 0 || fr + c > 18) continue;
        const cost = Math.abs((fr ? fr + c : c) - hand) + (fr === 0 ? 0.5 : 0);
        if (cost < bc) { bc = cost; bt = u; bf = fr; }
      }
      if (bt < 0) { dropped++; continue; }
      used.add(bt);
      n.push([bt, bf === 0 ? 0 : bf + c]);
    }
    if (!n.length) continue;
    const fr = n.map(([, f]) => f).filter((f) => f > 0);
    if (fr.length) hand = hand * 0.5 + (fr.reduce((a, b) => a + b, 0) / fr.length) * 0.5;
    const out = { ...e, n };
    delete out.sl;                                        // a slide célja ukulelén nem követhető megbízhatóan
    events.push(out);
  }
  const sh = k ? ` A hangok ${Math.abs(k / 12)} oktávval ${k > 0 ? "feljebb" : "lejjebb"} szólnak (a hangnév ugyanaz).` : "";
  return { events, dropped, info: `Ukulelére átírva: hangonként a kezedhez legközelebbi húrra.${sh}` };
}

function tunName(open) { return open.map(RSJ.midiName).join(" "); }

/* A választott hangszer (beállításokban, hangszerfajtánként): "g7:b" stb. */
RSJ.instChoice = function (arr, songId) {
  const v = RSJ.settings.get(RSJ.instKind(arr) === "bass" ? "instBass" : "instGuitar") || "orig";
  const [id, tun] = v.split(":");
  const cm = RSJ.settings.get("capo") || {};
  const cv = songId ? cm[songId + ":" + (id || "orig")] : undefined;     // a capo dalonként és hangszerenként marad meg
  return { id, tun, capo: cv == null ? null : cv };
};
/* a választás egy szövegben (a társaknak küldve): "orig:eb:1" – capo nélkül "orig:eb:" */
RSJ.insKey = (ch) => `${ch.id}:${ch.tun || ""}:${ch.capo == null ? "" : ch.capo}`;
RSJ.parseIns = (k) => { const [id, tun, cp] = (k || "orig").split(":"); return { id, tun, capo: cp === "" || cp == null ? null : +cp }; };

/* --- Húrszínek ----------------------------------------------------------------------------------- */
/* Sorrend: mély E, A, D, G, B, magas e, 7. húr (mély B), 8. húr (mély F#) */
RSJ.PALETTES = {
  rocksmith: { name: "Rocksmith", c: ["#e5484d", "#e2cb3b", "#3d8bf2", "#f08a24", "#3fbf6a", "#a95cf2", "#2fc4c4", "#c53096"] },
  okabe: { name: "Színtévesztő-barát", c: ["#d55e00", "#f0e442", "#0072b2", "#e69f00", "#009e73", "#cc79a7", "#56b4e9", "#bbbbbb"] },
  neon: { name: "Neon", c: ["#ff3b6b", "#ffe14d", "#3bc8ff", "#ff9a3b", "#5cff8a", "#c77dff", "#e6e6e6", "#00e5c3"] },
  pastel: { name: "Pasztell", c: ["#e88a8a", "#e8d48a", "#8ab4e8", "#e8b08a", "#94d6a4", "#c3a2e0", "#b8bec6", "#8fd3d0"] },
};
RSJ.ROLE_NAMES = ["Mély E (6.)", "A (5.)", "D (4.)", "G (3.)", "B (2.)", "Magas e (1.)", "7. húr (mély B)", "8. húr (mély F#)"];
const OLD_ROCKSMITH = "#e5484d,#f2c230,#3d8bf2,#f08a24,#3fbf6a,#a95cf2,#9aa3ad,#2fc4c4";   // 0.8.0-ig
RSJ.palette = function () {
  let p = RSJ.settings.get("palette");
  if (Array.isArray(p) && p.join() === OLD_ROCKSMITH) { p = null; RSJ.settings.set("palette", null); }  // a régi alapot az újra cseréli
  return Array.isArray(p) && p.length === 8 ? p : RSJ.PALETTES.rocksmith.c;
};
/* a húr „szerepe” a 6 húros gitárhoz mérten: 0 = mély E … 5 = magas e, 6/7 = plusz mély húrok */
RSJ.stringRole = function (arr, s) {
  const r = s - ((arr && arr.lowExtra) || 0);
  return r >= 0 ? Math.min(r, 5) : 5 - r;           // −1 → 6, −2 → 7
};
RSJ.stringColor = (arr, s) => RSJ.palette()[RSJ.stringRole(arr, s)];
RSJ.stringLabel = function (arr, s, midi) {
  const nm = RSJ.midiName(midi);
  return RSJ.stringRole(arr, s) === 5 && arr.strings >= 6 && nm === "E" ? "e" : nm;
};
