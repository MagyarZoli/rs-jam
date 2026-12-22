/* Dallista a menüben: lejátszási listák, keresés (mező szerint), rendezés, borítók, belehallgatás.

   Lejátszási listák: a beállításokban ({id, name, songs: [dal-azonosítók]}), az aktív lista is.
   Az „Összes dal” mindig az első. A listát kiválasztva csak a benne lévő dalok látszanak.
   Belehallgatás: a dal hangjából ~20 mp (a refrénnél, ha van ilyen szakasz, különben a dal
   harmadánál), be- és kiúsztatva. */
"use strict";
RSJ.SongList = class {
  constructor(opts) {
    this.o = opts;                    // {lib, onPick(id), currentId(), toast(msg, err)}
    this.lib = opts.lib;
    this.urls = new Map();            // dal-azonosító → borító objectURL
    this.preview = { audio: null, id: null, timer: null };
    const $ = RSJ.$;
    $("#search").addEventListener("input", () => this.renderSongs());
    $("#sfield").value = RSJ.settings.get("searchField") || "all";
    $("#ssort").value = RSJ.settings.get("searchSort") || "asc";
    $("#sfield").addEventListener("change", (e) => { RSJ.settings.set("searchField", e.target.value); this.renderSongs(); });
    $("#ssort").addEventListener("change", (e) => { RSJ.settings.set("searchSort", e.target.value); this.renderSongs(); });
    $("#plnew").addEventListener("click", () => { const pl = this.createList(); this.select(pl.id); this.renderLists(pl.id); });
    document.addEventListener("pointerdown", (e) => { if (this.menu && !this.menu.contains(e.target)) this.closeMenu(); }, true);
    this.lib.on("change", () => this.render());
  }

  /* --- lejátszási listák ---------------------------------------------------------------------- */
  lists() { const l = RSJ.settings.get("playlists"); return Array.isArray(l) ? l : []; }
  saveLists(l) { RSJ.settings.set("playlists", l); }
  active() {
    const id = RSJ.settings.get("activePl") || "all";
    return id === "all" || this.lists().some((p) => p.id === id) ? id : "all";
  }
  select(id) { RSJ.settings.set("activePl", id); this.render(); }
  createList(name, songs) {
    const l = this.lists();
    let n = l.length + 1;
    while (l.some((p) => p.name === `Lista ${n}`)) n++;
    const pl = { id: "pl" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: name || `Lista ${n}`, songs: songs || [] };
    l.push(pl); this.saveLists(l);
    return pl;
  }
  toggleSong(plId, songId) {
    const l = this.lists(), pl = l.find((p) => p.id === plId);
    if (!pl) return;
    const i = pl.songs.indexOf(songId);
    if (i >= 0) pl.songs.splice(i, 1); else pl.songs.push(songId);
    this.saveLists(l); this.render();
    return i < 0;
  }

  renderLists(renameId) {
    const ul = RSJ.$("#plist"), el = RSJ.el, act = this.active();
    ul.textContent = "";
    const total = this.lib.list().length;
    const row = (id, name, count, editable) => {
      const li = el("li", { class: id === act ? "sel" : "", tabindex: 0, title: name });
      if (renameId === id) {
        const inp = el("input", { type: "text", value: name, maxlength: 40, "aria-label": "A lista neve" });
        let finished = false;
        const done = (save) => {
          if (finished) return;
          finished = true;
          if (save && inp.value.trim()) { const l = this.lists(); const pl = l.find((p) => p.id === id); if (pl) { pl.name = inp.value.trim(); this.saveLists(l); } }
          this.renderLists();
        };
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") done(true); if (e.key === "Escape") done(false); });
        inp.addEventListener("blur", () => done(true));
        li.append(inp);
        ul.append(li);
        inp.focus(); inp.select();
        return;
      }
      li.append(el("span", { class: "pn", text: name }), el("span", { class: "pc", text: String(count) }));
      if (editable) {
        li.append(
          el("button", { title: "Átnevezés", "aria-label": `${name} átnevezése`, onclick: (e) => { e.stopPropagation(); this.renderLists(id); } }, "✎"),
          el("button", { title: "Lista törlése (a dalok megmaradnak)", "aria-label": `${name} törlése`, onclick: (e) => {
            e.stopPropagation();
            if (e.currentTarget.dataset.sure) {
              this.saveLists(this.lists().filter((p) => p.id !== id));
              if (this.active() === id || RSJ.settings.get("activePl") === id) RSJ.settings.set("activePl", "all");
              this.render();
            } else { e.currentTarget.dataset.sure = 1; e.currentTarget.textContent = "Törlöd?"; }
          } }, "×"));
      } else li.append(el("span", {}), el("span", {}));
      const pick = () => this.select(id);
      li.addEventListener("click", pick);
      li.addEventListener("keydown", (e) => { if (e.key === "Enter") pick(); });
      ul.append(li);
    };
    row("all", "Összes dal", total, false);
    const have = new Set(this.lib.ids());
    for (const pl of this.lists()) row(pl.id, pl.name, pl.songs.filter((x) => have.has(x)).length, true);
    const sel = ul.querySelector("li.sel");
    if (sel && !renameId) sel.scrollIntoView({ block: "nearest" });
  }

  /* --- dalok ------------------------------------------------------------------------------------ */
  coverURL(s) {
    if (!s.cover) return null;
    if (!this.urls.has(s.id)) this.urls.set(s.id, URL.createObjectURL(s.cover));
    return this.urls.get(s.id);
  }

  filtered() {
    const field = RSJ.$("#sfield").value, dir = RSJ.$("#ssort").value === "desc" ? -1 : 1;
    const q = RSJ.$("#search").value.trim().toLowerCase();
    const act = this.active();
    let songs = this.lib.list();
    if (act !== "all") {
      const pl = this.lists().find((p) => p.id === act);
      const ids = new Set(pl ? pl.songs : []);
      songs = songs.filter((s) => ids.has(s.id));
    }
    const val = (s) => (field === "all" ? `${s.artist} ${s.album} ${s.title}` : s[field] || "").toLowerCase();
    if (q) songs = songs.filter((s) => val(s).includes(q));
    const key = (s) => field === "album" ? [s.album, s.artist, s.title] : field === "title" ? [s.title, s.artist, ""] : [s.artist, s.album, s.title];
    songs.sort((a, b) => {
      const ka = key(a), kb = key(b);
      for (let i = 0; i < 3; i++) {
        const c = (ka[i] || "").localeCompare(kb[i] || "", "hu", { sensitivity: "base" });
        if (c) return c * dir;
      }
      return 0;
    });
    return songs;
  }

  renderSongs() {
    const ul = RSJ.$("#songs"), el = RSJ.el, act = this.active();
    ul.textContent = "";
    const songs = this.filtered();
    if (!songs.length) {
      const empty = !this.lib.list().length ? "Még nincs dal a könyvtárban – a „Dalok hozzáadása” gombbal vagy behúzással adhatsz hozzá."
        : act !== "all" && !RSJ.$("#search").value ? "Ez a lista üres. Az „Összes dal” között a dal melletti + gombbal adhatsz hozzá."
        : "Nincs találat.";
      ul.append(el("li", { class: "hint", text: empty }));
      return;
    }
    const cur = this.o.currentId();
    for (const s of songs) {
      const kinds = s.arrs.map((a) => RSJ.TYPE_NAMES[a.type] || a.type).filter((v, i, a) => a.indexOf(v) === i).join(", ");
      const url = this.coverURL(s);
      const playing = this.preview.id === s.id;
      const pbtn = el("button", { class: playing ? "on" : "", title: playing ? "Belehallgatás leállítása" : "Belehallgatás",
        "aria-label": `${s.title} – belehallgatás`, onclick: (e) => { e.stopPropagation(); this.togglePreview(s); } }, playing ? "■" : "▶");
      const cover = el("div", { class: "cover", style: url ? "" : `background:${this._tint(s)}` },
        url ? el("img", { src: url, alt: "", loading: "lazy" }) : document.createTextNode(this._initials(s)), pbtn);
      const acts = el("div", { class: "acts" },
        el("button", { title: "Lejátszási listához adás", "aria-label": `${s.title} – lejátszási listák`, onclick: (e) => { e.stopPropagation(); this.openMenu(e.currentTarget, s); } }, "+"),
        act === "all"
          ? el("button", { title: "Törlés a könyvtárból", "aria-label": `${s.title} törlése`, onclick: (e) => {
              e.stopPropagation();
              if (e.currentTarget.dataset.sure) this.lib.remove(s.id);
              else { e.currentTarget.dataset.sure = 1; e.currentTarget.textContent = "?"; e.currentTarget.title = "Kattints újra a törléshez"; }
            } }, "×")
          : el("button", { title: "Kivétel ebből a listából", "aria-label": `${s.title} kivétele a listából`, onclick: (e) => { e.stopPropagation(); this.toggleSong(act, s.id); } }, "−"));
      const li = el("li", { class: cur === s.id ? "sel" : "", tabindex: 0 },
        cover,
        el("div", { class: "info" },
          el("div", { class: "t", text: s.title }),
          el("div", { class: "a", text: [s.artist, s.album].filter(Boolean).join(" · ") || "–" }),
          el("div", { class: "d", text: `${RSJ.fmtTime(s.duration)} · ${kinds}` })),
        acts);
      li.addEventListener("click", () => this.o.onPick(s.id));
      li.addEventListener("keydown", (e) => { if (e.key === "Enter") this.o.onPick(s.id); });
      ul.append(li);
    }
  }

  render() { this.renderLists(); this.renderSongs(); }

  _initials(s) { return ((s.artist || s.title || "?").match(/\p{L}|\d/gu) || ["?"]).slice(0, 2).join("").toUpperCase(); }
  _tint(s) {
    let h = 0; for (const ch of s.artist + s.album) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return `hsl(${h % 360} 35% 32%)`;
  }

  /* --- „+” menü: melyik listákban legyen a dal ---------------------------------------------------- */
  openMenu(btn, s) {
    this.closeMenu();
    const el = RSJ.el;
    const m = el("div", { class: "popmenu", role: "menu" }, el("div", { class: "ttl", text: "Lejátszási listák" }));
    for (const pl of this.lists()) {
      const inIt = pl.songs.includes(s.id);
      m.append(el("button", { role: "menuitemcheckbox", "aria-checked": inIt, onclick: () => {
        const added = this.toggleSong(pl.id, s.id);
        this.o.toast(`${s.title} ${added ? "hozzáadva: " : "kivéve: "}${pl.name}`);
        this.closeMenu();
      } }, `${inIt ? "✓" : "  "} ${pl.name}`));
    }
    m.append(el("button", { role: "menuitem", onclick: () => {
      const pl = this.createList(null, [s.id]);
      this.o.toast(`Új lista: ${pl.name} – a ✎ gombbal átnevezheted.`);
      this.closeMenu(); this.render();
    } }, "+ Új lista ezzel a dallal"));
    document.body.append(m);
    const r = btn.getBoundingClientRect();
    m.style.left = `${Math.min(r.right + 4, window.innerWidth - m.offsetWidth - 8)}px`;
    m.style.top = `${Math.min(r.top, window.innerHeight - m.offsetHeight - 8)}px`;
    this.menu = m;
  }
  closeMenu() { if (this.menu) { this.menu.remove(); this.menu = null; } }

  /* --- belehallgatás -------------------------------------------------------------------------- */
  previewStart(s) {
    const secs = (s.chart && s.chart.sections) || [];
    const ch = secs.find((x) => /chorus|refr/i.test(x.name) && x.t > 10);
    const d = s.duration || 120;
    return Math.max(0, Math.min(ch ? ch.t : d * 0.33, d - 22));
  }
  togglePreview(s) {
    if (this.preview.id === s.id) { this.stopPreview(); return; }
    this.stopPreview(true);
    const a = new Audio(URL.createObjectURL(s.audio));
    a.volume = 0;
    const vol = RSJ.settings.get("volume") ?? 0.85;
    a.addEventListener("loadedmetadata", () => {
      a.currentTime = this.previewStart(s);
      a.play().catch(() => this.stopPreview());
    }, { once: true });
    const t0 = performance.now();
    this.preview = { audio: a, id: s.id, timer: setInterval(() => {          // be- és kiúsztatás, 20 mp
      const t = (performance.now() - t0) / 1000;
      if (t > 20) { this.stopPreview(); return; }
      a.volume = vol * Math.max(0, Math.min(1, t / 0.8, (20 - t) / 1.5));
    }, 50) };
    this.renderSongs();
  }
  stopPreview(quiet) {
    const p = this.preview;
    if (p.audio) { p.audio.pause(); URL.revokeObjectURL(p.audio.src); }
    clearInterval(p.timer);
    this.preview = { audio: null, id: null, timer: null };
    if (!quiet) this.renderSongs();
  }
};
