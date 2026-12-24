/* RS Jam – a felület és az összekötés. Módok: egyedül (solo), host (irányít), vendég (client).
   A lejátszás parancsait (indítás/szünet/ugrás/sebesség) mindig a host adja – egyedül te vagy a host. */
"use strict";
(function () {
  const $ = RSJ.$, el = RSJ.el, S = RSJ.settings;
  const params = new URLSearchParams(location.search);
  const LOCAL = params.has("local");                 // helyi teszt (két lap, BroadcastChannel)

  const lib = new RSJ.Library();
  const player = new RSJ.SongPlayer();
  const mic = new RSJ.MicInput();
  const hw = new RSJ.Highway($("#hw"));
  const tuner = new RSJ.Tuner(mic);
  const amp = new RSJ.AmpSim(mic);                     // a gitár hangja a dal erősítőjével (amp.js)

  /* melyik hangzás szóljon most: a dal hangzása (váltásokkal), vagy egy választott alap */
  let toneKey = null;
  function currentTone(t) {
    const mode = S.get("ampMode");
    const src = app.song ? app.song.chart.arrangements[app.arrIndex] : null;
    const isBass = !!src && RSJ.instKind(src) === "bass";
    if (mode !== "auto") return { key: "preset:" + mode, name: RSJ.TONE_PRESETS[mode].name, prof: () => RSJ.presetProfile(mode) };
    if (!src || !src.tones) return { key: "preset:" + (isBass ? "bass" : "crunch"), name: isBass ? "Basszus" : "Crunch (a dalnak nincs hangzásleírása)", prof: () => RSJ.presetProfile(isBass ? "bass" : "crunch") };
    const tone = RSJ.toneAt(src.tones, t);
    return { key: app.song.id + "/" + app.arrIndex + "/" + tone.name, name: tone.name, prof: () => RSJ.toneProfile(tone, isBass) };
  }
  function updateTone(force) {
    const ct = currentTone(app.song ? player.now() : 0);
    if (!force && ct.key === toneKey) return;
    toneKey = ct.key;
    const p = ct.prof();
    amp.setProfile(p);
    const el = $("#l-tone");
    el.hidden = !S.get("ampOn");
    el.textContent = `Erősítő: ${ct.name} – ${RSJ.toneSummary(p)}`;
  }
  async function setAmp() {
    await amp.enable(S.get("ampOn"));
    amp.setVolume(S.get("ampVol"));
    updateTone(true);
    const lat = amp.latencyMs();
    $("#amphint").textContent = (lat != null && S.get("ampOn") ? `A böngésző kimenete kb. ${lat} ms-ot késik (ehhez jön a bemenet késése). ` : "")
      + "Fejhallgatóval használd (hangszóró + mikrofon gerjedhet). Ha a hangkártyád közvetlen monitorozásával hallod a gitárt, azt kapcsold le, különben duplán szól.";
  }

  const app = (RSJ.app = {
    mode: "solo", room: null, song: null, arrIndex: 0, game: null, ready: false,
    scores: {}, rate: 1, missWhy: {}, testBuffer: null, lastStats: null, hostSong: null,
  });
  const isCtl = () => app.mode !== "client";

  /* --- apróságok ---------------------------------------------------------------------------------- */
  let toastTm;
  function toast(msg, err) {
    const old = $(".toast"); if (old) old.remove();
    const t = el("div", { class: "toast" + (err ? " err" : ""), role: "status", text: msg });
    document.body.append(t);
    clearTimeout(toastTm); toastTm = setTimeout(() => t.remove(), err ? 7000 : 3500);
  }
  function show(id) { for (const o of ["ov-empty", "ov-lobby", "ov-count", "ov-res"]) $("#" + o).hidden = o !== id; }
  function myName() { return (S.get("name") || "").trim() || (app.mode === "client" ? "Vendég" : app.mode === "host" ? "Host" : "Te"); }
  function arrLabel() {
    if (!app.song) return null;
    const a = app.song.arrs[app.arrIndex];
    return a ? `${a.name}` : null;
  }
  function insKey() {
    if (!app.song) return "orig";
    return RSJ.insKey(RSJ.instChoice(app.song.chart.arrangements[app.arrIndex], app.song.id));
  }
  function me() { return { name: myName(), arr: arrLabel(), ai: app.arrIndex, ins: insKey(), has: !!app.song && (!app.hostSong || app.song.id === app.hostSong.id), ready: app.ready }; }
  function syncMe() { if (app.room) app.room.setMe(me()); }

  /* --- könyvtár ----------------------------------------------------------------------------------- */
  /* a dallista (lejátszási listák, keresés, borítók, belehallgatás): songlist.js */
  const songList = new RSJ.SongList({
    lib, toast,
    currentId: () => (app.song ? app.song.id : null),
    onPick: (id) => { if (isCtl()) selectSong(id); else toast("A dalt a host választja."); },
  });
  function renderLibrary() { songList.render(); }

  async function importFiles(files) {
    let ok = 0;
    for (const f of files) {
      try { await lib.importFile(f); ok++; } catch (e) { toast(e.message, true); }
    }
    if (ok) toast(`${ok} dal hozzáadva.`);
    if (app.mode === "client" && app.hostSong && !app.song && lib.get(app.hostSong.id)) await loadSong(app.hostSong.id);
  }

  /* --- dal betöltése -------------------------------------------------------------------------------- */
  async function loadSong(id) {
    const s = lib.get(id);
    if (!s) return false;
    player.pause();
    await player.load(s.audio);
    app.song = s;
    const pref = S.get("lastArr");
    const idx = s.arrs.findIndex((a) => a.type === pref);
    app.arrIndex = idx >= 0 ? idx : 0;
    makeGame();
    fillLobby();
    renderLibrary();
    syncPeers();
    return true;
  }

  function makeGame() {
    if (!app.song) { app.game = null; return; }
    app.segs = null;
    app.game = new RSJ.Game(app.song, app.arrIndex, player, mic, RSJ.instChoice(app.song.chart.arrangements[app.arrIndex], app.song.id));
    app.game.on("stats", updateHud);
    app.game.on("judge", onJudge);
    fillSections();
    updateHud(app.game.stats());
    if (S.get("ampOn")) updateTone(true);
  }

  async function selectSong(id) {
    songList.stopPreview();
    await RSJ.ensureAudio();
    if (!(await loadSong(id))) return;
    setDrawer(false);
    app.ready = false;
    if (app.mode === "host") app.room.selectSong(app.song);
    show("ov-lobby");
    syncMe();
    updateTransport();
  }

  function fillLobby() {
    const s = app.song, hs = app.hostSong;
    if (app.mode === "client" && hs && (!s || s.id !== hs.id)) {
      $("#l-title").textContent = hs.title;
      $("#l-by").textContent = hs.artist;
      $("#arrsel").textContent = "";
      $("#arrsel").disabled = true;
      $("#l-tuning").textContent = "";
      $("#l-missing").hidden = false;
      $("#l-missing").textContent = "Ez a dal nincs meg nálad. Készítsd el ugyanabból a CDLC-ből a csomagolóval (rsjam-pack), és add hozzá (Menü → Dalok hozzáadása) – utána itt választhatsz sávot.";
    } else if (s) {
      $("#l-title").textContent = s.title;
      $("#l-by").textContent = [s.artist, s.album].filter(Boolean).join(" · ");
      $("#l-missing").hidden = true;
      const sel = $("#arrsel"); sel.textContent = ""; sel.disabled = false;
      s.arrs.forEach((a, i) => sel.append(el("option", { value: i, text: `${a.name} – ${RSJ.tuningName(a)}`, selected: i === app.arrIndex })));
      $("#l-tuning").textContent = `${s.chart.arrangements[app.arrIndex].events.length} hang/akkord · ${RSJ.fmtTime(s.duration)}`;
      fillInstrument();
    }
    $("#instsel").closest(".field").hidden = !s || (hs && s.id !== hs.id);
    $("#start").hidden = !isCtl();
    $("#ready").hidden = isCtl();
    $("#ready").textContent = app.ready ? "Mégsem vagyok kész" : "Kész vagyok";
    $("#ready").disabled = !s || (hs && s.id !== hs.id);
    lobbyNote();
  }

  /* hangszerválasztás: eredeti / 7–8 húros gitár / 5–6 húros basszus, és a hangolása */
  function fillInstrument() {
    const src = app.song.chart.arrangements[app.arrIndex];
    const list = RSJ.INSTRUMENTS[RSJ.instKind(src)];
    const ch = RSJ.instChoice(src, app.song.id);
    const isel = $("#instsel"), tsel = $("#tunsel"), csel = $("#caposel");
    isel.textContent = "";
    for (const it of list) isel.append(el("option", { value: it.id, selected: it.id === ch.id,
      text: it.id === "orig" ? `${it.name} (a dal: ${RSJ.tuningName(src)})` : it.name }));
    const inst = list.find((x) => x.id === ch.id) || list[0];
    tsel.textContent = "";
    tsel.hidden = false;
    for (const t of inst.tunings) tsel.append(el("option", { value: t.id, text: t.name, selected: t.id === (ch.tun || inst.def) }));
    // capo: dalonként megjegyezve; alapból a dal hangolásánál a dal capója, egyébként nincs
    const tunId = (inst.tunings.find((t) => t.id === ch.tun) || inst.tunings.find((t) => t.id === inst.def)).id;
    const defCapo = tunId === "song" ? src.capo || 0 : 0;
    const cur = ch.capo == null ? defCapo : ch.capo;
    csel.textContent = "";
    for (let k = 0; k <= 12; k++) csel.append(el("option", { value: k, selected: k === cur,
      text: (k ? `Capo: ${k}. bund` : "Capo nélkül") + (k === defCapo && ch.capo == null && tunId === "song" && k ? " (a dal szerint)" : "") }));
    const g = app.game;
    const info = $("#l-inst");
    const songTun = inst.id === "orig" && (ch.tun || inst.def) === "song";
    info.textContent = songTun && !(g && g.instInfo) ? "Hangold a hangszert a dal hangolására (Hangoló), vagy válaszd ki a saját hangolásodat – akkor a lefogások átkerülnek." : g ? g.instInfo : "";
    info.style.color = g && !g.instOk ? "var(--red)" : "";
  }
  function setInstrument() {
    const src = app.song.chart.arrangements[app.arrIndex];
    const id = $("#instsel").value;
    const inst = RSJ.INSTRUMENTS[RSJ.instKind(src)].find((x) => x.id === id);
    const prev = RSJ.instChoice(src, app.song.id);
    const tun = prev.id === id && $("#tunsel").value ? $("#tunsel").value : inst.def;
    RSJ.settings.set(RSJ.instKind(src) === "bass" ? "instBass" : "instGuitar", id + (tun ? ":" + tun : ""));
    makeGame(); fillLobby(); syncMe();
  }
  function setCapo() {
    const src = app.song.chart.arrangements[app.arrIndex];
    const cm = { ...(RSJ.settings.get("capo") || {}) };
    cm[app.song.id + ":" + RSJ.instChoice(src).id] = +$("#caposel").value;
    RSJ.settings.set("capo", cm);
    makeGame(); fillLobby(); syncMe();
  }


  function lobbyNote() {
    let note = "";
    if (app.mode === "host") {
      const others = Object.values(app.room.state.players).filter((p) => !p.host);
      const notReady = others.filter((p) => !p.ready || !p.has).map((p) => p.name);
      note = !others.length ? "Még senki nem csatlakozott – a kódot küldd el a barátodnak." :
        notReady.length ? `Még nincs kész: ${notReady.join(", ")}. Indíthatod így is.` : "Mindenki kész.";
    } else if (app.mode === "client") note = "A host indítja a dalt. A „Kész vagyok” jelzi neki, hogy mehet.";
    else note = mic.active ? "" : "Pontozás nélkül fut, amíg a gitár nincs bekapcsolva (fent).";
    $("#l-note").textContent = note;
  }

  /* --- lejátszás -------------------------------------------------------------------------------- */
  function ctlNow() { return app.room ? app.room.hostNow() : performance.now(); }
  function control(m) {
    if (app.room) app.room.control(m); else onPlay(m);
  }
  function startAt(pos, fresh, segs) {
    if (!app.song) return;
    // a dal vége után nem folytatódik a régi menet: új menet, nulláról (különben az előző pontjaihoz adódna)
    if (app.runEnded) { fresh = true; if (segs === undefined) segs = app.segs && pos < app.segs[app.segs.length - 1][1] ? app.segs : null; }
    if (!fresh) segs = app.segs;
    app.runEnded = false;
    control({ type: "start", at: ctlNow() + 3000, pos, rate: app.rate, fresh: !!fresh, segs: segs || null, song: app.song.id });
  }

  let countTm = null;
  async function onPlay(m) {
    if (!app.song || !app.game) { if (m.type === "start") toast("A dal nincs betöltve nálad – nem tudsz együtt játszani.", true); return; }
    if (m.song && m.song !== app.song.id) return;
    if (m.type === "start") {
      await RSJ.ensureAudio();
      const local = app.room ? app.room.toLocal(m.at) : m.at;
      app.rate = m.rate || 1;
      player.setRate(app.rate);
      if (m.fresh) { app.game.reset(m.segs || null); app.missWhy = {}; app.segs = m.segs || null; app.segDone = false; }
      songList.stopPreview(true);
      setDrawer(false);
      app.game.rewindTo(m.pos);
      player.startAt(local, m.pos);
      if (app.testBuffer) {                                      // teszt: a „gitár” egy hangfájl, a dallal együtt
        const ts = RSJ.audioCtx.getOutputTimestamp();
        mic.startTestSignal(app.testBuffer, ts.contextTime + (local - ts.performanceTime) / 1000, m.pos, app.rate);
      }
      show("ov-count");
      clearInterval(countTm);
      const tick = () => {
        const left = (local - performance.now()) / 1000;
        if (left <= 0) { clearInterval(countTm); show(null); return; }
        $("#count").textContent = String(Math.ceil(left));
      };
      tick(); countTm = setInterval(tick, 50);
    } else if (m.type === "pause") {
      clearInterval(countTm); player.cancelStart(); player.pause(); player.seek(m.pos); show(null);
      if (app.testBuffer && mic.source) { try { mic.source.stop(); } catch (e) {} }
    } else if (m.type === "stop") {
      clearInterval(countTm); player.cancelStart(); player.pause();
      app.runEnded = true;
      if (m.ended) showResults(); else { player.seek(0); show("ov-lobby"); fillLobby(); }
      app.ready = false; syncMe();
    } else if (m.type === "tick" && app.mode === "client") {
      if (!m.playing || !player.playing) return;
      const expected = m.pos + ((app.room.hostNow() - m.th) / 1000) * (m.rate || 1);
      const diff = expected - player.audio.currentTime;
      if (Math.abs(diff) > 0.25) player.seek(expected);
      else if (Math.abs(diff) > 0.025) {                     // finom igazítás: 1 mp-ig kicsit gyorsabb/lassabb
        player.nudgeRate(1 + Math.max(-0.04, Math.min(0.04, diff)));
        clearTimeout(app._nudge); app._nudge = setTimeout(() => player.nudgeRate(1), 1000);
      }
    }
    updateTransport();
  }

  player.on("ended", () => { if (isCtl()) control({ type: "stop", ended: true, song: app.song && app.song.id }); });

  function updateTransport() {
    const ctl = isCtl() && !!app.song;
    for (const id of ["pp", "restart", "secbtn", "speed"]) $("#" + id).disabled = !ctl;
    if (!ctl) secPop(false);
    $("#pp").textContent = player.playing ? "Szünet" : "Lejátszás";
  }

  /* --- szakaszok ------------------------------------------------------------------------------
     A menüben kijelölhető, mely szakaszokat játszod: csak azok szólnak (a köztük lévő részeket
     átugorja, előtte 1,5 mp bevezetővel), és csak azok hangjai számítanak a pontba. */
  function songSecs() {
    const secs = (app.song && app.song.chart.sections) || [];
    const end = (player.duration || app.song?.duration || 0) + 1;
    return secs.map((s, i) => ({ name: s.name, t0: s.t, t1: i + 1 < secs.length ? secs[i + 1].t : Math.max(end, s.t + 1) }));
  }
  function fillSections() {
    if (app.secFor !== (app.song && app.song.id)) { app.secFor = app.song && app.song.id; app.secSel = null; }
    const list = $("#seclist"); list.textContent = "";
    const secs = songSecs(), count = {};
    secs.forEach((s, i) => {
      count[s.name] = (count[s.name] || 0) + 1;
      const cb = el("input", { type: "checkbox" });
      cb.checked = !app.secSel || app.secSel.has(i);
      cb.addEventListener("change", () => {
        const sel = app.secSel ? new Set(app.secSel) : new Set(secs.map((_, k) => k));
        if (cb.checked) sel.add(i); else sel.delete(i);
        app.secSel = sel.size === secs.length ? null : sel;
        secLabel();
      });
      const one = el("button", { class: "one", title: "Csak ez a szakasz", text: "▶" });
      one.addEventListener("click", () => { app.secSel = new Set([i]); fillSections(); playRun(); });
      list.append(el("li", {}, el("label", {}, cb,
        el("span", { class: "nm", text: `${s.name}${count[s.name] > 1 ? " " + count[s.name] : ""}` }),
        el("span", { class: "tm", text: RSJ.fmtTime(s.t0) })), one));
    });
    if (!secs.length) list.append(el("li", {}, el("span", { class: "nm", text: "Ennek a dalnak nincsenek szakaszai." })));
    secLabel();
  }
  function secLabel() {
    const n = songSecs().length, k = app.secSel ? app.secSel.size : n;
    $("#secbtn").textContent = app.secSel ? `Szakaszok (${k}/${n})` : "Szakaszok";
    $("#secbtn").classList.toggle("part", !!app.secSel);
    $("#secplay").disabled = k === 0;
  }
  /* a kijelölt szakaszok összevont időtartományai; null = az egész dal */
  function selSegs() {
    if (!app.secSel) return null;
    const segs = [];
    songSecs().forEach((s, i) => {
      if (!app.secSel.has(i)) return;
      const last = segs[segs.length - 1];
      if (last && Math.abs(last[1] - s.t0) < 0.01) last[1] = s.t1; else segs.push([s.t0, s.t1]);
    });
    return segs.length ? segs : null;
  }
  /* új menet: az egész dal, vagy a kijelölt szakaszok – a pont nulláról indul */
  function playRun() {
    secPop(false);
    const segs = selSegs();
    if (app.secSel && !segs) return toast("Jelölj ki legalább egy szakaszt.", true);
    startAt(segs ? Math.max(0, segs[0][0] - 1.5) : 0, true, segs);
  }
  function secPop(open) {
    const pop = $("#secpop"), btn = $("#secbtn");
    if (open == null) open = pop.hidden;
    pop.hidden = !open; btn.setAttribute("aria-expanded", String(open));
    if (open) {
      fillSections();
      const r = btn.getBoundingClientRect();
      pop.style.left = Math.max(12, Math.min(r.left, window.innerWidth - pop.offsetWidth - 12)) + "px";
    }
  }
  /* lejátszás közben: a kijelölt szakaszok közti részeket átugorja; az utolsó után vége */
  function segGuard(now) {
    const segs = app.segs;
    if (!segs || !player.playing) return;
    const k = segs.findIndex((s) => now < s[1] + 0.3);
    if (k < 0) {
      if (!app.segDone && isCtl()) { app.segDone = true; control({ type: "stop", ended: true, song: app.song.id }); }
      return;
    }
    const pre = Math.max(0, segs[k][0] - 1.5);
    if (now < pre - 0.25) {                              // a két szakasz közti rész: ugrás
      player.seek(pre);
      app.game.rewindTo(pre);
      if (app.testBuffer) {
        const ts = RSJ.audioCtx.getOutputTimestamp();
        mic.startTestSignal(app.testBuffer, ts.contextTime + 0.02, pre + 0.02 * (app.rate || 1), app.rate);
      }
    }
  }

  /* --- pontok ------------------------------------------------------------------------------------- */
  let scoreTm = 0;
  function updateHud(st) {
    app.lastStats = st;
    $("#score").textContent = st.score.toLocaleString("hu-HU");
    $("#mult").textContent = "×" + st.mult;
    $("#mult").classList.toggle("on", st.mult > 1);
    $("#streak").textContent = st.streak;
    $("#acc").textContent = st.done ? Math.round(st.acc * 100) + "%" : "–%";
    $("#pg").textContent = `${st.perfect} / ${st.good}`;
    $("#miss").textContent = st.miss;
    $("#nomic").hidden = mic.active;
    if (app.room) sendScoreSoon();
    if (!app.room) { app.scores = { me: { name: myName(), arr: arrLabel(), ...scorePayload() } }; renderBoard(); }
  }
  const JCH = { hit: "h", miss: "m", skip: "s", off: "o" };
  function scorePayload() {
    const s = app.lastStats || {};
    // j: minden hang állapota egy-egy betűvel – ebből rajzolják a többiek a te sávodat
    const j = app.game ? app.game.judged.map((v) => JCH[v] || ".").join("") : "";
    return { score: s.score || 0, acc: s.acc || 0, streak: s.streak || 0, best: s.best || 0, done: s.done || 0, miss: s.miss || 0,
      mult: s.mult || 1, ai: app.arrIndex, ins: insKey(), song: app.song ? app.song.id : null, j };
  }
  let scoreTimer = null;
  function sendScoreSoon() {                    // legfeljebb 4× másodpercenként, de az utolsó állapot mindig kimegy
    if (scoreTimer) return;
    const wait = Math.max(0, 250 - (performance.now() - scoreTm));
    scoreTimer = setTimeout(() => { scoreTimer = null; scoreTm = performance.now(); if (app.room) app.room.sendScore(scorePayload()); }, wait);
  }

  /* --- a társak sávjai (felül, kicsiben) ----------------------------------------------------------- */
  const peers = new Map();                       // id → {box, hw, nm, pts, msg, j}
  function syncPeers() {
    const box = $("#others");
    const players = app.room ? app.room.state.players : {};
    const myId = app.room ? app.room.myId : null;
    const ids = Object.keys(players).filter((id) => id !== myId);
    for (const [id, p] of peers) if (!ids.includes(id)) { p.box.remove(); peers.delete(id); }
    for (const id of ids) {
      if (peers.has(id)) continue;
      const cv = el("canvas", {});
      const nm = el("span", { class: "nm" }), pts = el("span", { class: "pts" }), msg = el("div", { class: "msg", hidden: true });
      const b = el("div", { class: "peer" }, cv, el("div", { class: "who" }, nm, pts), msg);
      box.append(b);
      peers.set(id, { box: b, hw: new RSJ.Highway(cv), nm, pts, msg, j: "" });
    }
    box.hidden = !ids.length;
    for (const id of ids) {
      const p = players[id], sc = (app.scores || {})[id] || {}, v = peers.get(id);
      v.nm.textContent = p.name || "?";
      v.nm.append(el("i", { text: p.arr || "" }));
      v.pts.textContent = (sc.score || 0).toLocaleString("hu-HU");
      if ((sc.mult || 1) > 1) v.pts.append(el("small", { class: "on", text: "×" + sc.mult }));
      v.ai = sc.ai != null ? sc.ai : p.ai;
      const sameSong = app.song && (sc.song ? sc.song === app.song.id : p.has);
      const ins = sc.ins || p.ins || "orig";
      const key = sameSong && app.song.chart.arrangements[v.ai] ? app.song.id + "/" + v.ai + "/" + ins : null;
      if (key !== v.key) {                       // a társ sávja az ő hangszerére átírva
        v.key = key; v.j = ""; v.judged = [];
        if (key) {
          const ic = RSJ.parseIns(ins);
          const src = app.song.chart.arrangements[v.ai];
          v.arr = RSJ.prepareArrangement(RSJ.remapArrangement(src, ic.id, ic.tun, ic.capo).arr || src);
        } else v.arr = null;
      }
      v.msg.hidden = !!v.arr;
      v.msg.textContent = !app.song ? "" : p.has === false ? "Nincs meg neki ez a dal." : "Sávválasztásra vár…";
      const j = sc.j || "";
      if (v.arr && j !== v.j) {                  // új ítéletek → felvillanás az ő sávján is
        for (let i = 0; i < j.length; i++) {
          if (j[i] === v.j[i] || (j[i] !== "h" && j[i] !== "m")) continue;
          const ev = v.arr.prepared[i] && v.arr.prepared[i].i === i ? v.arr.prepared[i] : v.arr.prepared.find((e) => e.i === i);
          if (ev && v.j.length) for (const note of ev.notes) v.hw.noteFlash(note.s, j[i] === "h", note.f, false, v.hw.spanOf(ev));
        }
        v.j = j;
        v.judged = Array.from(j, (ch) => (ch === "h" ? "hit" : ch === "m" ? "miss" : ch === "o" ? "off" : null));
      }
    }
  }
  function drawPeers(now) {
    for (const v of peers.values()) {
      if (!v.arr) { v.hw.cx.clearRect(0, 0, v.hw.W, v.hw.H); continue; }
      v.hw.draw({ arr: v.arr, now, beats: app.song.chart.beats || [], sections: null,
        judged: v.judged || [], lowLeft: S.get("lowLeft"), speed: S.get("noteSpeed"), guide: S.get("guideLine") });
    }
  }

  const JUDGE_TEXT = { perfect: ["Tökéletes", "var(--lamp)"], good: ["Jó", "var(--teal-hi)"], miss: ["Kimaradt", "var(--red)"] };
  let jTm;
  const MISS_WHY = { silent: "nem hallottam", noonset: "nem volt új pengetés", wrong: "más hang szólt" };
  function onJudge(ev, r) {
    const perfect = r.hit && Math.abs(r.dt) <= 0.05;
    const span = hw.spanOf(ev);                        // üres húrnál: a rögzített helyén villanjon
    for (const note of ev.notes) hw.noteFlash(note.s, r.hit, note.f, perfect, span);
    if (!r.hit && r.reason) app.missWhy[r.reason] = (app.missWhy[r.reason] || 0) + 1;
    const k = !r.hit ? "miss" : perfect ? "perfect" : "good";
    const j = $("#judgement");
    const extra = !r.hit ? (MISS_WHY[r.reason] ? " – " + MISS_WHY[r.reason] : "") : !perfect ? (r.dt < 0 ? " · korán" : " · későn") : "";
    j.textContent = JUDGE_TEXT[k][0] + extra; j.style.color = JUDGE_TEXT[k][1];
    j.classList.add("show"); clearTimeout(jTm); jTm = setTimeout(() => j.classList.remove("show"), 650);
  }

  function renderBoard() {
    const ul = $("#board"); ul.textContent = "";
    const entries = Object.entries(app.scores || {});
    const myId = app.room ? app.room.myId : "me";
    const players = app.room ? app.room.state.players : {};
    const ids = new Set(entries.map((e) => e[0]));
    for (const [id, p] of Object.entries(players)) if (!ids.has(id)) entries.push([id, { name: p.name, arr: p.arr, score: 0 }]);
    entries.sort((a, b) => (b[1].score || 0) - (a[1].score || 0));
    $("#rank").hidden = entries.length < 2;           // egyedül nincs rangsor
    entries.forEach(([id, s], k) => {
      ul.append(el("li", { class: id === myId ? "me" : "" },
        el("span", { class: "pos", text: String(k + 1) }),
        el("span", { class: "nm", text: s.name || "?" }, el("i", { text: s.arr || "" })),
        el("span", { class: "sc", text: (s.score || 0).toLocaleString("hu-HU") })));
    });
  }

  /* menü (közös játék, dalok) */
  function setDrawer(open) {
    $("#drawer").classList.toggle("open", open);
    $("#menubtn").setAttribute("aria-expanded", open);
  }

  function showResults() {
    const body = $("#r-body"); body.textContent = "";
    const rows = Object.values(app.room ? app.scores : { me: { name: myName(), arr: arrLabel(), ...scorePayload() } })
      .sort((a, b) => (b.score || 0) - (a.score || 0));
    for (const r of rows) body.append(el("tr", {}, el("td", { text: `${r.name}${r.arr ? " (" + r.arr + ")" : ""}` }),
      el("td", { class: "n", text: (r.score || 0).toLocaleString("hu-HU") }),
      el("td", { text: r.done ? Math.round(r.acc * 100) + "%" : "–" }), el("td", { text: r.best || 0 })));
    $("#r-song").textContent = app.song ? `${app.song.artist} – ${app.song.title}` : "";
    $("#r-again").hidden = !isCtl();
    resultTip();
    show("ov-res");
  }

  /* tanács a dal végén: rendszeres időzítés-eltérés → késleltetés; kihagyások oka */
  function resultTip() {
    const st = app.game ? app.game.st : {}, tip = $("#r-tip"), btn = $("#r-tipapply");
    tip.textContent = ""; btn.hidden = true;
    const n = st.dtN || 0, mean = n ? st.dtSum / n : 0;
    if (n >= 8 && Math.abs(mean) >= 0.035) {
      const ms = Math.round(mean * 1000 / 5) * 5;
      tip.textContent = `A pengetéseid átlagosan ${Math.abs(ms)} ms-mal ${ms > 0 ? "később" : "korábban"} szóltak, mint a kotta – a késleltetés állításával ez kiegyenlíthető.`;
      btn.textContent = `Késleltetés: ${S.get("latencyMs")} → ${S.get("latencyMs") + ms} ms`;
      btn.hidden = false;
      btn.onclick = () => { S.set("latencyMs", S.get("latencyMs") + ms); btn.hidden = true; toast(`Késleltetés: ${S.get("latencyMs")} ms`); };
      return;
    }
    const w = app.missWhy, tot = (w.silent || 0) + (w.noonset || 0) + (w.wrong || 0);
    if (tot < 5 || !st.miss || st.miss < 0.15 * (st.perfect + st.good + st.miss)) return;
    const top = Object.entries(w).sort((a, b) => b[1] - a[1])[0][0];
    tip.textContent = {
      silent: "A kihagyott hangok többségénél nem hallottam elég erős gitárjelet – növeld a bemenet hangerejét a hangkártyán, vagy az érzékenységet a Beállításokban.",
      noonset: "A kihagyott hangok többségénél szólt a hang, de nem hallottam új pengetést – minden hangot pengess meg külön (a hammer-on/pull-off kivétel).",
      wrong: "A kihagyott hangok többségénél más hang szólt – hangold be a gitárt (Hangoló), vagy válts Normál/Laza pontozásra a Beállításokban.",
    }[top];
  }

  /* --- szoba ---------------------------------------------------------------------------------- */
  function bindRoom(room) {
    room.on("state", (st) => {
      app.hostSong = app.mode === "client" ? st.song : null;
      renderPlayers(st);
      if (app.mode === "client") {
        if (st.song && (!app.song || app.song.id !== st.song.id)) {
          app.ready = false;
          if (lib.get(st.song.id)) loadSong(st.song.id).then(() => { show(st.status === "playing" ? null : "ov-lobby"); syncMe(); });
          else { app.song = null; app.game = null; show("ov-lobby"); fillLobby(); syncMe(); }
        } else if (!st.song) show("ov-empty");
        else if (st.status === "lobby" && !player.playing && $("#ov-res").hidden) { show("ov-lobby"); fillLobby(); }
      } else lobbyNote();
      renderBoard();
      syncPeers();
    });
    room.on("play", onPlay);
    room.on("scores", (sc) => { app.scores = sc; renderBoard(); syncPeers(); });
    room.on("left", (id) => toast("Egy játékos kilépett."));
    room.on("lost", () => { toast("Megszakadt a kapcsolat a hosttal.", true); leaveRoom(); });
  }

  function renderPlayers(st) {
    const ul = $("#players"); ul.textContent = "";
    for (const p of Object.values(st.players)) {
      const cls = !p.has && st.song ? "missing" : p.ready || p.host ? "ready" : "";
      ul.append(el("li", {}, el("span", { class: "dot " + cls, title: cls === "missing" ? "Nincs meg nála a dal" : cls ? "Kész" : "Még nincs kész" }),
        el("span", { text: p.name + (p.host ? " (host)" : "") }), el("span", { class: "arr", text: p.arr || "" })));
    }
  }

  async function createRoom() {
    try {
      await RSJ.ensureAudio();
      const room = new RSJ.Room(LOCAL);
      app.mode = "host"; app.room = room;
      bindRoom(room);
      const code = await room.createRoom(me());
      room.startTicks(() => (app.song ? { pos: player.audio.currentTime, playing: player.playing, rate: app.rate } : null));
      $("#roomcode").textContent = code; $("#roomtag").hidden = false;
      $("#lobby-out").hidden = true; $("#lobby-in").hidden = false;
      if (app.song) room.selectSong(app.song);
      fillLobby();
      toast(`Szoba létrehozva: ${code}. Küldd el a kódot a barátodnak.`);
    } catch (e) { toast(e.message, true); leaveRoom(); }
  }

  async function joinRoom() {
    const code = $("#joincode").value.trim().toUpperCase();
    if (code.length < 4) return toast("Írd be a host szobakódját.", true);
    try {
      await RSJ.ensureAudio();
      const room = new RSJ.Room(LOCAL);
      app.mode = "client"; app.room = room;
      bindRoom(room);
      app.song = null; app.game = null; player.pause();
      await room.joinRoom(code, me());
      $("#roomcode").textContent = code; $("#roomtag").hidden = false;
      $("#lobby-out").hidden = true; $("#lobby-in").hidden = false;
      renderLibrary();
      toast(`Csatlakoztál (${code}). Órakülönbség mérve, késés ${Math.round(room.rtt)} ms.`);
    } catch (e) { toast(e.message, true); leaveRoom(); }
  }

  function leaveRoom() {
    if (app.room) app.room.leave();
    app.room = null; app.mode = "solo"; app.hostSong = null; app.ready = false; app.scores = {};
    $("#roomtag").hidden = true; $("#lobby-out").hidden = false; $("#lobby-in").hidden = true;
    if (!app.song) show("ov-empty"); else { show("ov-lobby"); fillLobby(); }
    renderBoard(); syncPeers(); updateTransport();
  }

  /* --- gitár, beállítások, hangoló ---------------------------------------------------------------- */
  async function toggleMic() {
    try {
      if (mic.active) mic.stop();
      else { await mic.start(S.get("inputId")); toast("A gitár be van kapcsolva – pengess, a szintjelző fent mozog."); }
    } catch (e) { toast(e.name === "NotAllowedError" ? "A böngésző nem engedte a bemenetet – engedélyezd a címsorban." : `A bemenet nem indult: ${e.message}`, true); }
  }
  mic.on("state", (on) => { $("#micbtn").setAttribute("aria-pressed", on); $("#micbtn").textContent = on ? "Gitár kikapcsolása" : "Gitár bekapcsolása"; $("#nomic").hidden = on; lobbyNote(); });

  async function openSettings() {
    const d = $("#dlg-set");
    const devs = await mic.listDevices();
    const sel = $("#dev"); sel.textContent = "";
    sel.append(el("option", { value: "", text: "Alapértelmezett" }));
    for (const dv of devs) sel.append(el("option", { value: dv.deviceId, text: dv.label || "Bemenet", selected: dv.deviceId === S.get("inputId") }));
    $("#tol").value = S.get("tolerance");
    $("#sens").value = S.get("sensitivity"); $("#sensv").textContent = S.get("sensitivity").toFixed(2);
    $("#sensb").value = S.get("sensBass") ?? 1.15; $("#sensbv").textContent = (+(S.get("sensBass") ?? 1.15)).toFixed(2);
    $("#lat").value = S.get("latencyMs"); $("#latv").textContent = S.get("latencyMs");
    $("#nspeed").value = S.get("noteSpeed"); $("#nspeedv").textContent = S.get("noteSpeed").toFixed(1) + "×";
    $("#vol").value = S.get("volume");
    $("#ampon").checked = S.get("ampOn"); $("#ampmode").value = S.get("ampMode"); $("#ampvol").value = S.get("ampVol");
    $("#lowleft").checked = S.get("lowLeft");
    $("#guideline").value = S.get("guideLine") || "off";
    $("#bprev").checked = !!S.get("boardPreview");
    fillPalette();
    d.showModal();
    paintRanges();
  }

  /* csúszkák kitöltése (Chromium-alapú böngészőkben a sín bal része színes – CSS-változóval) */
  function paintRanges() {
    for (const r of document.querySelectorAll("input[type=range]")) {
      const p = ((r.value - r.min) / (r.max - r.min)) * 100;
      r.style.setProperty("--p", `${Math.max(0, Math.min(100, p))}%`);
    }
  }
  document.addEventListener("input", (e) => { if (e.target.matches && e.target.matches("input[type=range]")) paintRanges(); });

  /* húrszínek: előre megadott paletták + saját színek */
  function fillPalette() {
    const pal = RSJ.palette();
    const sel = $("#palsel"); sel.textContent = "";
    const cur = Object.entries(RSJ.PALETTES).find(([, p]) => p.c.join() === pal.join());
    for (const [id, p] of Object.entries(RSJ.PALETTES)) sel.append(el("option", { value: id, text: p.name, selected: cur && cur[0] === id }));
    if (!cur) sel.append(el("option", { value: "", text: "Saját", selected: true }));
    const box = $("#swatches"); box.textContent = "";
    pal.forEach((c, i) => {
      const inp = el("input", { type: "color", value: c, "aria-label": RSJ.ROLE_NAMES[i] + " színe" });
      inp.addEventListener("input", () => { const p = RSJ.palette().slice(); p[i] = inp.value; S.set("palette", p); });
      inp.addEventListener("change", fillPalette);
      box.append(el("label", { class: "sw" }, inp, el("span", { text: RSJ.ROLE_NAMES[i] })));
    });
  }
  $("#palsel").addEventListener("change", (e) => { if (RSJ.PALETTES[e.target.value]) { S.set("palette", RSJ.PALETTES[e.target.value].c.slice()); fillPalette(); } });
  $("#palreset").addEventListener("click", () => { S.set("palette", null); fillPalette(); });

  function openTuner() {
    const d = $("#dlg-tune");
    const arr = app.game ? app.game.arr : null;
    $("#tune-target").textContent = arr ? `${app.song.title} – ${arr.name}: ${arr.instName || RSJ.tuningName(arr)}${arr.cent_offset ? `, ${arr.cent_offset > 0 ? "+" : ""}${arr.cent_offset} cent (a felvétel elhangolása)` : ""}` : "E standard";
    const box = $("#tune-strings"); box.textContent = "";
    const n = arr ? arr.strings : 6;
    box.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
    const cells = [];
    for (let s = 0; s < n; s++) { const c = el("div", {}); cells.push(c); box.append(c); }
    tuner.start(arr, (u) => {
      u.strings.forEach((st, i) => { if (cells[i]) { cells[i].textContent = arr ? RSJ.stringLabel(arr, st.s, st.midi) : RSJ.midiName(st.midi); cells[i].style.color = RSJ.stringColor(arr, st.s); cells[i].classList.toggle("hit", u.string === st.s && Math.abs(u.cents) <= 5); } });
      $("#tune-note").textContent = u.note || "–";
      $("#tune-needle").style.left = u.note ? `${50 + Math.max(-50, Math.min(50, u.cents))}%` : "50%";
      $("#tune-cents").textContent = !mic.active ? "Kapcsold be a gitárt (fent)." : u.note ? `${u.cents > 0 ? "+" : ""}${u.cents} cent · ${u.f.toFixed(1)} Hz` : "Pengess meg egy húrt.";
    });
    d.showModal();
  }

  /* --- események ------------------------------------------------------------------------------- */
  $("#name").value = S.get("name");
  $("#name").addEventListener("change", (e) => { S.set("name", e.target.value.trim()); syncMe(); });
  $("#files").addEventListener("change", (e) => { importFiles(Array.from(e.target.files)); e.target.value = ""; });
  const drop = $("#drawer");                          // .rsjam fájlok behúzása a menübe
  for (const ev of ["dragenter", "dragover"]) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); });
  for (const ev of ["dragleave", "drop"]) drop.addEventListener(ev, (e) => { if (ev === "drop" || e.target === drop) { e.preventDefault(); drop.classList.remove("over"); } });
  drop.addEventListener("drop", (e) => importFiles(Array.from(e.dataTransfer.files)));

  $("#arrsel").addEventListener("change", (e) => {
    app.arrIndex = +e.target.value;
    S.set("lastArr", app.song.arrs[app.arrIndex].type);
    makeGame(); fillLobby(); syncMe();
  });
  $("#start").addEventListener("click", playRun);
  $("#ready").addEventListener("click", async () => { await RSJ.ensureAudio(); app.ready = !app.ready; fillLobby(); syncMe(); });
  $("#pp").addEventListener("click", () => {
    if (player.playing) control({ type: "pause", pos: player.now(), song: app.song.id });
    else startAt(player.now(), false);
  });
  $("#restart").addEventListener("click", playRun);
  $("#secbtn").addEventListener("click", (e) => { e.stopPropagation(); secPop(); });
  $("#secall").addEventListener("click", () => { app.secSel = null; fillSections(); });
  $("#secnone").addEventListener("click", () => { app.secSel = new Set(); fillSections(); });
  $("#secplay").addEventListener("click", playRun);
  document.addEventListener("pointerdown", (e) => { if (!$("#secpop").hidden && !e.target.closest("#secpop, #secbtn")) secPop(false); });
  $("#speed").addEventListener("change", (e) => { app.rate = +e.target.value; if (player.playing) startAt(player.now(), false); });
  $("#prog").addEventListener("click", (e) => {
    if (!isCtl() || !app.song) return;
    const r = e.currentTarget.getBoundingClientRect();
    const pos = ((e.clientX - r.left) / r.width) * player.duration;
    if (player.playing) startAt(pos, false); else control({ type: "pause", pos, song: app.song.id });
  });
  $("#r-again").addEventListener("click", playRun);
  $("#r-close").addEventListener("click", () => { show("ov-lobby"); fillLobby(); });
  $("#demo").addEventListener("click", async () => {
    try {
      const b = await (await fetch("demo/RS%20Jam%20-%20Demo%20riff.rsjam")).blob();
      await importFiles([new File([b], "RS Jam - Demo riff.rsjam")]);
      const d = lib.list().find((s) => s.title === "Demo riff");
      if (d && isCtl()) selectSong(d.id);
    } catch (e) { toast("A demó dal nem tölthető be: " + e.message, true); }
  });
  $("#create").addEventListener("click", createRoom);
  $("#menubtn").addEventListener("click", () => setDrawer(!$("#drawer").classList.contains("open")));
  $("#drawerclose").addEventListener("click", () => setDrawer(false));
  $("#stage").addEventListener("pointerdown", () => setDrawer(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { setDrawer(false); secPop(false); } });
  $("#join").addEventListener("click", joinRoom);
  $("#joincode").addEventListener("keydown", (e) => { if (e.key === "Enter") joinRoom(); });
  $("#leave").addEventListener("click", leaveRoom);
  $("#copycode").addEventListener("click", async () => { try { await navigator.clipboard.writeText(app.room.code); toast("A kód a vágólapon."); } catch (e) { toast(app.room.code); } });
  $("#micbtn").addEventListener("click", toggleMic);
  $("#setbtn").addEventListener("click", openSettings);
  $("#tunebtn").addEventListener("click", openTuner);
  $("#tune-ok").addEventListener("click", () => { tuner.stop(); $("#dlg-tune").close(); });
  $("#dlg-tune").addEventListener("close", () => tuner.stop());
  $("#set-ok").addEventListener("click", () => $("#dlg-set").close());
  $("#dev").addEventListener("change", async (e) => { S.set("inputId", e.target.value); if (mic.active) { mic.stop(); await toggleMic(); } });
  $("#instsel").addEventListener("change", setInstrument);
  $("#tunsel").addEventListener("change", setInstrument);
  $("#caposel").addEventListener("change", setCapo);
  $("#ampon").addEventListener("change", (e) => { S.set("ampOn", e.target.checked); setAmp(); });
  $("#ampmode").addEventListener("change", (e) => { S.set("ampMode", e.target.value); updateTone(true); });
  $("#ampvol").addEventListener("input", (e) => { S.set("ampVol", +e.target.value); amp.setVolume(+e.target.value); });
  $("#tol").addEventListener("change", (e) => S.set("tolerance", e.target.value));
  $("#sens").addEventListener("input", (e) => { S.set("sensitivity", +e.target.value); $("#sensv").textContent = (+e.target.value).toFixed(2); });
  $("#sensb").addEventListener("input", (e) => { S.set("sensBass", +e.target.value); $("#sensbv").textContent = (+e.target.value).toFixed(2); });
  $("#lat").addEventListener("input", (e) => { S.set("latencyMs", +e.target.value); $("#latv").textContent = e.target.value; });
  $("#nspeed").addEventListener("input", (e) => { S.set("noteSpeed", +e.target.value); $("#nspeedv").textContent = (+e.target.value).toFixed(1) + "×"; });
  $("#vol").addEventListener("input", (e) => { S.set("volume", +e.target.value); player.setVolume(+e.target.value); });
  $("#lowleft").addEventListener("change", (e) => S.set("lowLeft", e.target.checked));
  $("#guideline").addEventListener("change", (e) => S.set("guideLine", e.target.value));
  $("#bprev").addEventListener("change", (e) => S.set("boardPreview", e.target.checked));
  $("#calib").addEventListener("click", async () => {
    const msg = $("#calibmsg");
    try {
      if (player.playing) return toast("Állítsd le előbb a dalt.", true);
      msg.textContent = "Figyelj: 12 kattanás jön – pengess tompítva mindegyikre…";
      const ms = await RSJ.calibrate(mic, (p) => { msg.textContent = `Kattanások… ${Math.round(p * 100)}%`; });
      S.set("latencyMs", ms); $("#lat").value = ms; $("#latv").textContent = ms;
      msg.textContent = `Kész: ${ms} ms. Ha a pontozás mégis rendszeresen korainak vagy későnek érzi a pengetést, állítsd kézzel.`;
    } catch (e) { msg.textContent = e.message; }
  });
  document.addEventListener("keydown", (e) => {
    if (e.target.matches("input, select, textarea") || !isCtl() || !app.song) return;
    if (e.code === "Space") { e.preventDefault(); $("#pp").click(); }
  });

  /* --- rajzolás ------------------------------------------------------------------------------- */
  function frame() {
    requestAnimationFrame(frame);
    $("#meter").style.width = `${Math.min(100, Math.sqrt(mic.level) * 220)}%`;
    if (!app.game) { hw.cx.clearRect(0, 0, hw.W, hw.H); return; }
    app.game.update();
    const now = player.now();
    segGuard(now);
    if (S.get("ampOn") && (frame.n = (frame.n || 0) + 1) % 6 === 0) updateTone();   // hangzásváltás a dalban
    if (peers.size) drawPeers(now);
    hw.draw({ arr: app.game.arr, now, beats: app.song.chart.beats || [], sections: app.song.chart.sections,
      judged: app.game.judged, lowLeft: S.get("lowLeft"), speed: S.get("noteSpeed"),
      guide: S.get("guideLine"), preview: S.get("boardPreview"), sus: mic.active ? app.game.sus : null });
    const d = player.duration || app.song.duration || 1;
    $("#progbar").style.width = `${Math.min(100, (now / d) * 100)}%`;
    $("#time").textContent = `${RSJ.fmtTime(now)} / ${RSJ.fmtTime(d)}`;
    if (frame.playing !== player.playing) { frame.playing = player.playing; updateTransport(); }
  }

  /* --- indulás -------------------------------------------------------------------------------- */
  (async function init() {
    await lib.open();
    renderLibrary();
    renderBoard();
    updateTransport();
    setDrawer(true);                                   // induláskor: válassz dalt / szobát
    if (S.get("ampOn")) setAmp();
    if (params.get("testmic")) {                       // tesztelés: a „gitár” egy hangfájl
      try {
        const ctx = await RSJ.ensureAudio();
        const buf = await (await fetch(params.get("testmic"))).arrayBuffer();
        app.testBuffer = await ctx.decodeAudioData(buf);
      } catch (e) { console.warn("testmic", e); }
    }
    requestAnimationFrame(frame);
  })();
  RSJ.app.api = { selectSong, startAt, createRoom, joinRoom, leaveRoom, importFiles, lib, player, mic, control };
})();
