/* RS Jam – közös segédek, beállítások. Klasszikus szkriptek (nem modulok), hogy helyi fájlként is fussanak. */
"use strict";
const RSJ = (window.RSJ = window.RSJ || {});

RSJ.$ = (sel, root = document) => root.querySelector(sel);
RSJ.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

RSJ.el = function (tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "text") e.textContent = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
};

/* Egyszerű eseménykibocsátó */
RSJ.Emitter = class {
  constructor() { this._h = {}; }
  on(ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); return () => this.off(ev, fn); }
  off(ev, fn) { this._h[ev] = (this._h[ev] || []).filter((f) => f !== fn); }
  emit(ev, ...a) { for (const f of this._h[ev] || []) { try { f(...a); } catch (e) { console.error(e); } } }
};

/* Húrszínek (Rocksmith-hagyomány): mély E piros, A sárga, D kék, G narancs, B zöld, magas e lila.
   A játék a beállítható palettát használja (instrument.js: RSJ.stringColor). */
RSJ.STRING_COLORS = ["#e5484d", "#e2cb3b", "#3d8bf2", "#f08a24", "#3fbf6a", "#a95cf2"];
RSJ.NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
RSJ.midiName = (m) => RSJ.NOTE_NAMES[((Math.round(m) % 12) + 12) % 12];
RSJ.midiHz = (m, cents = 0) => 440 * Math.pow(2, (m - 69) / 12 + cents / 1200);
RSJ.fmtTime = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60); return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`; };
RSJ.TYPE_NAMES = { lead: "Lead", rhythm: "Rhythm", combo: "Combo", bass: "Bass" };

/* Beállítások – a böngészőben (localStorage); ha nem elérhető, csak erre a látogatásra */
RSJ.settings = (function () {
  const KEY = "rsjam.settings.v1";
  const defaults = {
    name: "", latencyMs: 0, sensitivity: 1.0, sensBass: 1.15, noteSpeed: 1.0, lowLeft: true,
    volume: 0.85, inputId: "", lastArr: "lead", showNames: true, tolerance: "normal",
    instGuitar: "orig", instBass: "orig", palette: null,
    ampOn: false, ampMode: "auto", ampVol: 0.8, guideLine: "off", boardPreview: true,
  };
  let s = { ...defaults };
  try { Object.assign(s, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* privát mód */ }
  if (s.guideLine === true) s.guideLine = "board"; else if (s.guideLine === false) s.guideLine = "off";   // régi (be/ki) beállítás
  const api = new RSJ.Emitter();
  api.get = (k) => s[k];
  api.all = () => ({ ...s });
  api.set = (k, v) => {
    s[k] = v;
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* nem baj */ }
    api.emit("change", k, v);
  };
  return api;
})();

/* Egy közös AudioContext – csak felhasználói kattintás után indulhat */
RSJ.audioCtx = null;
RSJ.ensureAudio = async function () {
  if (!RSJ.audioCtx) RSJ.audioCtx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "interactive" });
  if (RSJ.audioCtx.state !== "running") { try { await RSJ.audioCtx.resume(); } catch (e) { /* később */ } }
  return RSJ.audioCtx;
};

/* Egy arrangement eseményei a játékhoz: hangmagasság, sávok */
RSJ.prepareArrangement = function (arr) {
  const capo = arr.capo || 0;
  const evs = arr.events.map((e, i) => {
    const notes = e.n.map(([s, f]) => ({ s, f, midi: arr.open[s] + (f === 0 && capo ? capo : f) }));
    return { ...e, i, notes, end: e.t + (e.d || 0) };
  });
  return { ...arr, prepared: evs, cents: arr.cent_offset || 0 };
};

/* Bináris keresés: az első index, ahol evs[i].t >= t */
RSJ.lowerBound = function (arr, t, key = "t") {
  let lo = 0, hi = arr.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid][key] < t) lo = mid + 1; else hi = mid; }
  return lo;
};
