// audio/engine.js — граф микшера на любом BaseAudioContext: группы, реверб, лимитер, голоса, панорама по камере.
import { clamp, gardenImpulse, makeRand } from './dsp.js';
import { createBank } from './bank.js';

const MAX_VOICES = 24;
const REF = 22; // м: расстояние базовой камеры до центра сада, там усиление = 1

/** Параметр с памятью: лишние автоматизации не ставятся. */
export class Knob {
  constructor(param, v) { this.p = param; this.v = v; param.value = v; }
  to(v, tau, now) { if (Math.abs(v - this.v) <= Math.abs(this.v) * 0.015 + 1e-5) return; this.v = v; this.p.setTargetAtTime(v, now, tau); }
}

export class Engine {
  constructor(actx, { mobile = false, seed = Date.now() } = {}) {
    this.ac = actx; this.rand = makeRand(seed); this.bank = createBank(actx, this.rand);
    this.voices = []; this.maxSeen = 0; this.dropped = 0;
    const g = (v = 1) => { const n = actx.createGain(); n.gain.value = v; return n; };

    // мастер: сумма → срез инфраниза → мягкий компрессор → мягкое ограничение → громкость
    this.sum = g(); const hp = actx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 32; hp.Q.value = 0.6;
    const comp = actx.createDynamicsCompressor();
    comp.threshold.value = -15; comp.knee.value = 12; comp.ratio.value = 3.5; comp.attack.value = 0.004; comp.release.value = 0.24;
    const clip = actx.createWaveShaper(), N = 2049, curve = new Float32Array(N), T = 0.72, C = 0.93;
    for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 2 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < T ? a : T + (C - T) * Math.tanh((a - T) / (C - T))); }
    clip.curve = curve;
    this.fade = g(0); this.masterGain = g(1);
    const trim = g(1.35); // итоговый уровень: смесь ≈ −26 LUFS, пики ниже −3 дБ
    this.sum.connect(hp).connect(comp).connect(trim).connect(clip).connect(this.fade).connect(this.masterGain).connect(actx.destination);

    // общий реверб открытого сада
    this.rev = actx.createConvolver(); this.rev.normalize = false;
    this.revOut = g(0.5); this.rev.connect(this.revOut).connect(this.sum);
    this.mobile = mobile;

    // группы громкости: сухой вход и посыл
    this.buses = {};
    for (const name of ['music', 'nature', 'fx']) {
      const dry = g(), send = g(); dry.connect(this.sum); send.connect(this.rev);
      this.buses[name] = { dry, send, dryK: new Knob(dry.gain, 1), sendK: new Knob(send.gain, 1) };
    }
    this.masterK = new Knob(this.masterGain.gain, 1);
    this.lx = 0; this.ly = 9; this.lz = 18; this.rx = 1; this.ry = 0; this.rz = 0; // слушатель
    this.pan = 0; this.att = 1; this.air = 12000;
  }

  /** Импульс реверба считается отдельным шагом, чтобы не держать жест разблокировки. */
  buildReverb() {
    const actx = this.ac;
    const ir = gardenImpulse(actx.sampleRate, this.mobile ? 1.3 : 2.1, this.rand), ib = actx.createBuffer(2, ir[0].length, actx.sampleRate);
    ir.forEach((c, i) => ib.getChannelData(i).set(c)); this.rev.buffer = ib;
  }

  get now() { return this.ac.currentTime; }

  setListener(camera) {
    const e = camera?.matrixWorld?.elements; if (!e) return;
    this.rx = e[0]; this.ry = e[1]; this.rz = e[2]; this.lx = e[12]; this.ly = e[13]; this.lz = e[14];
  }

  /** Пишет this.pan / att / air для точки мира. */
  locate(x, y, z) {
    const dx = x - this.lx, dy = y - this.ly, dz = z - this.lz, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    this.pan = clamp(((dx * this.rx + dy * this.ry + dz * this.rz) / Math.max(d, 3)) * 1.35, -0.85, 0.85);
    this.att = Math.sqrt((1 + (REF / 9) ** 2) / (1 + (d / 9) ** 2)); // вблизи до ×2.6 (+8 дБ)
    this.air = clamp(15000 - d * 260, 5200, 14500);
  }

  panner(v = 0) {
    if (this.ac.createStereoPanner) { const p = this.ac.createStereoPanner(); p.pan.value = v; return p; }
    return this.ac.createGain();
  }

  /** Место под голос: при нехватке гасится самый старый голос с приоритетом не выше. */
  room(prio) {
    if (this.voices.length < MAX_VOICES) return true;
    let k = -1; for (let i = 0; i < this.voices.length; i++) if (this.voices[i].prio <= prio && (k < 0 || this.voices[i].prio < this.voices[k].prio)) k = i;
    if (k < 0) { this.dropped++; return false; }
    this.voices[k].stop(0.03); this.voices.splice(k, 1); return true;
  }

  /**
   * Голос из банка. o: bus, gain, rate, when, x,y,z | pan, send, lp, offset, dur, fadeIn, fadeOut, prio, loop, detune(param, t).
   */
  play(name, o = {}) {
    const prio = o.prio ?? 1; if (!this.room(prio)) return null;
    const ac = this.ac, now = ac.currentTime, t = Math.max(now, o.when ?? now), bus = this.buses[o.bus || 'fx'];
    let gain = o.gain ?? 0.5, pan = o.pan ?? 0, lp = o.lp ?? 0;
    if (o.x !== undefined) { this.locate(o.x, o.y || 0, o.z); gain *= this.att; pan = this.pan; lp = lp ? Math.min(lp, this.air) : this.air; }
    const src = ac.createBufferSource(), g = ac.createGain(), p = this.panner(pan);
    src.buffer = this.bank.get(name); src.playbackRate.value = o.rate ?? 1; src.loop = !!o.loop;
    let head = src, f = null;
    if (lp) { f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.5; src.connect(f); head = f; }
    head.connect(g); g.connect(p); p.connect(bus.dry);
    let s = null; if (o.send) { s = ac.createGain(); s.gain.value = o.send; p.connect(s); s.connect(bus.send); }
    if (o.fadeIn) { g.gain.setValueAtTime(0, now); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + o.fadeIn); } else g.gain.value = gain;
    if (o.dur) {
      const fo = o.fadeOut ?? 0.1; g.gain.setValueAtTime(gain, t + Math.max(o.fadeIn || 0, o.dur - fo)); g.gain.linearRampToValueAtTime(0, t + o.dur); 
    }
    src.start(t, o.offset || 0); if (o.dur) src.stop(t + o.dur + 0.02);
    const v = { prio, src, g, p, f, stop: (tau = 0.05) => { const n = ac.currentTime; g.gain.cancelScheduledValues(n); g.gain.setTargetAtTime(0, n, tau); try { src.stop(n + tau * 7); } catch { /* уже остановлен */ } } };
    src.onended = () => { src.disconnect(); f?.disconnect(); g.disconnect(); p.disconnect(); s?.disconnect(); const i = this.voices.indexOf(v); if (i >= 0) this.voices.splice(i, 1); };
    this.voices.push(v); if (this.voices.length > this.maxSeen) this.maxSeen = this.voices.length;
    return v;
  }

  /** Постоянный слой: петля → фильтр → громкость → панорама. Не входит в лимит голосов. */
  layer(name, { bus = 'nature', type = 'lowpass', freq = 8000, q = 0.6, send = 0, rate = 1, gain = 0 } = {}) {
    const ac = this.ac, src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), p = this.panner(0), b = this.buses[bus];
    src.buffer = this.bank.get(name); src.loop = true;
    f.type = type; src.connect(f).connect(g).connect(p).connect(b.dry);
    const s = ac.createGain(); s.gain.value = send; p.connect(s).connect(b.send);
    const L = { src, g: new Knob(g.gain, gain), f: new Knob(f.frequency, freq), rate: new Knob(src.playbackRate, rate), pan: p.pan ? new Knob(p.pan, 0) : { to() {} },
      stop(at) { src.onended = () => { src.disconnect(); f.disconnect(); g.disconnect(); p.disconnect(); s.disconnect(); }; src.stop(at); } };
    f.Q.value = q; src.start(ac.currentTime, this.rand() * src.buffer.duration);
    return L;
  }

  /** Отражение от ограды и дома: тихие тёмные копии с противоположной стороны. */
  echo(name, o) {
    const now = this.now; this.locate(o.x, o.y || 0, o.z); const p = this.pan, a = (o.gain ?? 0.5) * this.att;
    this.play(name, { bus: o.bus, rate: o.rate, gain: a * 0.2, pan: clamp(-p * 0.8 - 0.25, -0.8, 0.8), lp: 2100, when: now + 0.105, send: 0.5, prio: 1 });
    this.play(name, { bus: o.bus, rate: (o.rate || 1) * 0.997, gain: a * 0.09, pan: clamp(p * 0.5 + 0.35, -0.8, 0.8), lp: 1300, when: now + 0.232, send: 0.6, prio: 0 });
  }

  setVolumes({ master, music, nature } = {}) {
    const n = this.now, sq = (v) => (clamp(v) / 0.75) ** 1.6; // 0.75 — эталонный баланс, 1 — +4 дБ
    if (master !== undefined) this.masterK.to(sq(master), 0.08, n);
    if (music !== undefined) { this.buses.music.dryK.to(sq(music), 0.15, n); this.buses.music.sendK.to(sq(music), 0.15, n); }
    if (nature !== undefined) { this.buses.nature.dryK.to(sq(nature), 0.15, n); this.buses.nature.sendK.to(sq(nature), 0.15, n); }
  }
  fadeTo(v, sec) { const p = this.fade.gain, n = this.now; p.cancelScheduledValues(n); p.setTargetAtTime(v, n, sec / 4); }
}
