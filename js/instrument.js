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
RSJ.instKind = (arr) => (arr.type === "bass" || arr.strings === 4 ? "bass" : "guitar");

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
   info: rövid magyarázat; arr === null, ha ezen a hangolásón nem játszható. */
RSJ.remapArrangement = function (arr, instId, tuningId) {
  const kind = RSJ.instKind(arr);
  const inst = RSJ.INSTRUMENTS[kind].find((x) => x.id === instId);
  const tun = inst && (inst.tunings.find((t) => t.id === tuningId) || inst.tunings.find((t) => t.id === inst.def));
  if (!inst || !tun || tun.id === "song") return { arr: { ...arr, lowExtra: 0 }, info: "" };
  const capo = arr.capo || 0, m = arr.strings;
  if (tun.id === "auto") {
    const extraHigh = inst.n - m - inst.low;
    const lows = Array.from({ length: inst.low }, (_, k) => arr.open[0] - 5 * (inst.low - k));
    const highs = Array.from({ length: Math.max(0, extraHigh) }, (_, k) => arr.open[m - 1] + 5 * (k + 1));
    const open = [...lows, ...arr.open, ...highs];
    const events = arr.events.map((e) => ({ ...e, n: e.n.map(([s, f]) => [s + inst.low, f]) }));
    return { arr: { ...arr, strings: open.length, open, events, lowExtra: inst.low, instName: `${inst.name}, ${tunName(open)}` },
      info: `A dal húrjai változatlanok, a bundok ugyanazok; plusz húr: ${[...lows, ...highs].map(RSJ.midiName).join(", ")}.` };
  }
  // rögzített hangolás: a capót beleszámoljuk a hangmagasságba (a hangszeren nincs capo)
  const src = arr.open.map((o) => o + capo);
  const frets = Array.from({ length: m }, () => []);
  let lowest = 1e9;
  for (const e of arr.events) for (const [s, f] of e.n) {
    const rf = f === 0 ? 0 : f - capo;
    frets[s].push(rf); lowest = Math.min(lowest, src[s] + rf);
  }
  const map = lowest < tun.open[0] ? null : assignStrings(src, frets, tun.open);
  if (!map) return { arr: null, info: `Ez a dal mélyebb hangot is kér, mint a hangszer legmélyebb húrja (${tun.name}). ${inst.tunings.some((t) => t.id === "auto") ? "Válaszd „A dalhoz igazítva” hangolást." : "Hangold át a hangszert a dal hangolására (első lehetőség), vagy válassz mélyebb hangolást."}` };
  const d = map.map((t, s) => src[s] - tun.open[t]);
  let moved = 0;
  const events = arr.events.map((e) => {
    const used = new Set();
    const n = e.n.map(([s, f]) => {
      let t = map[s], nf = (f === 0 ? 0 : f - capo) + d[s];
      if (nf < 0) {                                // ezen a húron nem szól: egy mélyebb húrra kerül
        const pitch = src[s] + (f === 0 ? 0 : f - capo);
        for (let u = t - 1; u >= 0; u--) if (!used.has(u) && pitch - tun.open[u] >= 0) { t = u; nf = pitch - tun.open[u]; moved++; break; }
      }
      used.add(t);
      return [t, Math.max(0, nf)];
    });
    const s0 = e.n.length ? e.n[0][0] : 0;
    const out = { ...e, n };
    if (e.sl != null && e.sl >= 0) out.sl = Math.max(0, e.sl - capo + d[s0]);
    return out;
  });
  const lowExtra = tun.low != null ? tun.low : inst.low;
  // magyarázat: melyik kottahúr lefogása hány bunddal kerül arrébb (és ha másik húrra, melyikre)
  const ord = (s) => `${RSJ.midiName(src[s] - capo)}(${m - s}.)`;
  const sameD = d.every((x) => x === d[0]) && map.every((t, s) => t - s === map[0]);
  const shifts = !d.some((x) => x) ? [] : sameD ? [`minden lefogás ${d[0] > 0 ? "+" : ""}${d[0]} bund (pl. ${ord(1)} húr 3. bund → ${3 + d[0]}. bund)`]
    : d.map((x, s) => {
        const same = map[s] - s === map[0] - 0 || tun.open.length === m;
        const target = same ? "" : ` → ${RSJ.midiName(tun.open[map[s]])} húr`;
        return x || target ? `${ord(s)} húr${target} ${x > 0 ? "+" : ""}${x} bund` : null;
      }).filter(Boolean);
  const movedTxt = moved ? ` ${moved} hang (ahol az a húr nem szól elég mélyen) egy mélyebb húrra került.` : "";
  const used = map[0] === 0 ? "alsó" : map[m - 1] === tun.open.length - 1 ? "felső" : "középső";
  return {
    arr: { ...arr, strings: tun.open.length, open: tun.open, capo: 0, tuning: null, events, lowExtra, instName: `${inst.name}, ${tun.name}` },
    info: (shifts.length ? `Átírva: ${shifts.join(", ")}.` : m === tun.open.length ? "A hangolásod megegyezik a daléval – a lefogások nem változnak."
      : `A dal a hangszer ${used} ${m} húrjára esik, ugyanazokon a bundokon.`)
      + movedTxt + (capo ? ` (A capo ${capo} beleszámolva.)` : ""),
  };
};
function tunName(open) { return open.map(RSJ.midiName).join(" "); }

/* A választott hangszer (beállításokban, hangszerfajtánként): "g7:b" stb. */
RSJ.instChoice = function (arr) {
  const v = RSJ.settings.get(RSJ.instKind(arr) === "bass" ? "instBass" : "instGuitar") || "orig";
  const [id, tun] = v.split(":");
  return { id, tun };
};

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
