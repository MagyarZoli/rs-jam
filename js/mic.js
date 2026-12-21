/* Gitárbemenet (mikrofon vagy hangkártya). AudioWorklet gyűjti a mintákat egy 4 mp-es körpufferbe,
   abszolút mintasorszámmal; a sorszám ↔ performance.now() átváltás az AudioContext időbélyegéből.
   A bemenet és a kimenet állandó késését a kalibráció (latencyMs) fedi le. */
"use strict";
RSJ.MicInput = class extends RSJ.Emitter {
  constructor() {
    super();
    this.active = false;
    this.sr = 48000;
    this.ring = null;
    this.endFrame = 0;       // a pufferben lévő utolsó minta UTÁNI sorszám
    this.level = 0;
    this.noise = 0.002;
    this.stream = null;
    this.source = null;
  }

  static CAPTURE_CODE = `
    class Cap extends AudioWorkletProcessor {
      constructor() { super(); this.buf = new Float32Array(512); this.n = 0; }
      process(inputs) {
        const ch = inputs[0] && inputs[0][0];
        if (ch) {
          for (let i = 0; i < ch.length; i++) {
            this.buf[this.n++] = ch[i];
            if (this.n === this.buf.length) {
              this.port.postMessage({ end: currentFrame + i + 1, data: this.buf }, [this.buf.buffer]);
              this.buf = new Float32Array(512); this.n = 0;
            }
          }
        }
        return true;
      }
    }
    registerProcessor("rsj-capture", Cap);`;

  async _ensureNode(ctx) {
    if (this.node) return;
    this.sr = ctx.sampleRate;
    this.ring = new Float32Array(Math.ceil(this.sr * 4));
    if (ctx.audioWorklet) {
      const url = URL.createObjectURL(new Blob([RSJ.MicInput.CAPTURE_CODE], { type: "application/javascript" }));
      await ctx.audioWorklet.addModule(url);
      this.node = new AudioWorkletNode(ctx, "rsj-capture", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
      this.node.port.onmessage = (ev) => this._push(ev.data.data, ev.data.end);
    } else {                                    // régi böngésző
      this.node = ctx.createScriptProcessor(1024, 1, 1);
      this.node.onaudioprocess = (ev) => {
        const d = ev.inputBuffer.getChannelData(0);
        this._push(new Float32Array(d), Math.round(ev.playbackTime * this.sr) + d.length);
      };
    }
    const mute = ctx.createGain();
    mute.gain.value = 0;
    this.node.connect(mute).connect(ctx.destination);
  }

  async listDevices() {
    try {
      const ds = await navigator.mediaDevices.enumerateDevices();
      return ds.filter((d) => d.kind === "audioinput");
    } catch (e) { return []; }
  }

  async start(deviceId) {
    const ctx = await RSJ.ensureAudio();
    await this._ensureNode(ctx);
    this.stop();
    const c = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 };
    if (deviceId) c.deviceId = { exact: deviceId };
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: c });
    this.source = ctx.createMediaStreamSource(this.stream);
    this.source.connect(this.node);
    this.active = true;
    this.emit("state", true);
  }

  /* Teszthez: egy hangfájl játszik „gitárként” (?testmic=…) – pontosan a dal indításakor */
  async startTestSignal(buffer, whenCtxTime, offset = 0, rate = 1) {
    const ctx = await RSJ.ensureAudio();
    await this._ensureNode(ctx);
    this.stop();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    src.connect(this.node);
    src.start(whenCtxTime, offset);
    this.source = src;
    this.active = true;
    this.emit("state", true);
  }

  stop() {
    if (this.source) { try { this.source.disconnect(); } catch (e) {} try { this.source.stop && this.source.stop(); } catch (e) {} }
    if (this.stream) for (const t of this.stream.getTracks()) t.stop();
    this.stream = null; this.source = null;
    if (this.active) { this.active = false; this.emit("state", false); }
  }

  _push(data, end) {
    const N = this.ring.length;
    const start = end - data.length;
    for (let i = 0; i < data.length; i++) this.ring[(start + i) % N] = data[i];
    this.endFrame = end;
    let s = 0;
    for (let i = 0; i < data.length; i++) s += data[i] * data[i];
    const rms = Math.sqrt(s / data.length);
    this.level = Math.max(rms, this.level * 0.9);
    // zajszint: lassan követő minimum
    this.noise = rms < this.noise ? this.noise * 0.9 + rms * 0.1 : this.noise * 0.999 + rms * 0.001;
  }

  /* [start, start+len) minták – null, ha (még vagy már) nincs a pufferben */
  read(start, len) {
    start = Math.round(start);
    const N = this.ring.length;
    if (start < this.endFrame - N + 1 || start + len > this.endFrame || start < 0) return null;
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) out[i] = this.ring[(start + i) % N];
    return out;
  }

  _stamp() {
    const ctx = RSJ.audioCtx;
    const ts = ctx.getOutputTimestamp ? ctx.getOutputTimestamp() : null;
    if (ts && ts.performanceTime) return ts;
    return { contextTime: ctx.currentTime, performanceTime: performance.now() };
  }
  perfToFrame(perf) {
    const ts = this._stamp();
    return (ts.contextTime + (perf - ts.performanceTime) / 1000) * this.sr;
  }
  frameToPerf(frame) {
    const ts = this._stamp();
    return ts.performanceTime + (frame / this.sr - ts.contextTime) * 1000;
  }
};
