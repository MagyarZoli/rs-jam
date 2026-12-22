/* Dalkönyvtár: .rsjam csomagok (zip: chart.json + audio.ogg) betöltése és tárolása a böngészőben
   (IndexedDB). Ha az IndexedDB nem érhető el (pl. privát ablak), csak erre a látogatásra marad meg. */
"use strict";
RSJ.Library = class extends RSJ.Emitter {
  constructor() {
    super();
    this.mem = new Map();
    this.db = null;
  }

  async open() {
    try {
      this.db = await new Promise((res, rej) => {
        const rq = indexedDB.open("rsjam", 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore("songs", { keyPath: "id" });
        rq.onsuccess = () => res(rq.result);
        rq.onerror = () => rej(rq.error);
      });
      const all = await this._tx("readonly", (st) => st.getAll());
      for (const r of all || []) this.mem.set(r.id, r);
    } catch (e) {
      console.warn("IndexedDB nem elérhető – a dalok csak erre a látogatásra maradnak meg", e);
      this.db = null;
    }
    this.emit("change");
  }

  _tx(mode, fn) {
    return new Promise((res, rej) => {
      const tx = this.db.transaction("songs", mode);
      const rq = fn(tx.objectStore("songs"));
      tx.oncomplete = () => res(rq && rq.result);
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error);
    });
  }

  list() {
    return Array.from(this.mem.values()).sort((a, b) =>
      (a.artist + a.title).localeCompare(b.artist + b.title, "hu"));
  }
  get(id) { return this.mem.get(id) || null; }
  ids() { return Array.from(this.mem.keys()); }

  async importFile(file) {
    if (!window.JSZip) throw new Error("A zip-olvasó nem töltődött be – kell internetkapcsolat.");
    const zip = await JSZip.loadAsync(file);
    const cj = zip.file("chart.json");
    if (!cj) throw new Error(`${file.name}: nem .rsjam csomag (nincs benne chart.json)`);
    const chart = JSON.parse(await cj.async("string"));
    if (!String(chart.format || "").startsWith("rsjam-")) throw new Error(`${file.name}: ismeretlen formátum`);
    const af = zip.file(chart.audio || "audio.ogg");
    if (!af) throw new Error(`${file.name}: hiányzik a dalhang`);
    const audio = new Blob([await af.async("arraybuffer")], { type: "audio/ogg" });
    const cf = chart.cover ? zip.file(chart.cover) : null;      // albumborító (ha a csomagban van)
    const cover = cf ? new Blob([await cf.async("arraybuffer")], { type: "image/jpeg" }) : null;
    const rec = {
      id: chart.id, title: chart.title || file.name, artist: chart.artist || "", album: chart.album || "",
      duration: chart.duration || 0, added: Date.now(),
      arrs: chart.arrangements.map((a, i) => ({ i, name: a.name, type: a.type, strings: a.strings, tuning: a.tuning, capo: a.capo })),
      chart, audio, cover,
    };
    this.mem.set(rec.id, rec);
    if (this.db) { try { await this._tx("readwrite", (st) => st.put(rec)); } catch (e) { console.warn(e); } }
    this.emit("change");
    return rec;
  }

  async remove(id) {
    this.mem.delete(id);
    if (this.db) { try { await this._tx("readwrite", (st) => st.delete(id)); } catch (e) { console.warn(e); } }
    this.emit("change");
  }
};

/* Hangolás szöveggel: E standard, Eb standard, Drop D … */
RSJ.tuningName = function (arr) {
  const t = arr.tuning || [];
  const capo = arr.capo ? ` · capo ${arr.capo}` : "";
  if (t.every((x) => x === 0)) return "E standard" + capo;
  if (t.every((x) => x === t[0])) {
    const names = { "-1": "Eb standard", "-2": "D standard", "-3": "C# standard", "-4": "C standard", "1": "F standard" };
    if (names[t[0]]) return names[t[0]] + capo;
  }
  if (t[0] === -2 && t.slice(1).every((x) => x === 0)) return "Drop D" + capo;
  if (t[0] === t[1] - 2 && t.slice(1).every((x) => x === t[1])) {
    const base = RSJ.midiName(40 + t[0]);
    return `Drop ${base}` + capo;
  }
  const open = arr.strings === 4 ? [28, 33, 38, 43] : [40, 45, 50, 55, 59, 64];
  return open.map((o, i) => RSJ.midiName(o + (t[i] || 0))).join(" ") + capo;
};
