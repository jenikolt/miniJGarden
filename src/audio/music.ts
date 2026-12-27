// audio/music.ts — генеративная медитация: дрон, кото, сякухати и много тишины (ма).
import { midi, clamp } from './dsp.ts';
import { KOTO_BASES } from './bank.ts';
import type { Rand } from './dsp.ts';
import type { Engine, Layer } from './engine.ts';
import type { Env } from '../core/types.ts';

/** Нота в очереди: время, MIDI, сила, нажим и вибрато струны. */
interface Note { t: number; m: number; g: number; bend?: boolean; vib?: boolean; pan?: number }
type PhraseKind = 'flute' | 'sparse' | 'gliss' | 'phrase';
/** Голос дрона: доля громкости и фаза дыхания. */
interface DroneLayer extends Layer { k: number; ph: number }

const ROOT = 50; // ре малой октавы: общий тон всех ладов
const MODES = {
  dawn: [0, 2, 5, 7, 10],  // рицу
  day: [0, 2, 5, 7, 9],    // ё
  dusk: [0, 1, 5, 7, 10],  // ин-сэн
  night: [0, 2, 3, 7, 8],  // хирадзёси
};
const LEVEL = { koto: 0.12, flute: 0.034, drone: 0.028, mist: 0.016 };

export class Music {
  declare e: Engine; declare env: Env; declare R: Rand; declare q: Note[]; declare mode: number[]; declare motif: number[] | null;
  declare start: number; declare next: number; declare armed: number; declare count: number; declare lastKind: PhraseKind | '';
  declare quiet: number; declare quietTill: number; declare duckTill: number; declare acc: number;
  declare drone: DroneLayer[] | null; declare flute: OscillatorNode | null; declare wave?: PeriodicWave;
  constructor(engine: Engine, env: Env) {
    this.e = engine; this.env = env; this.R = engine.rand; this.q = []; this.mode = MODES.day; this.motif = null;
    this.start = engine.now; this.next = this.start + 7; this.armed = -1; this.count = 0; this.lastKind = ''; this.quiet = 1; this.quietTill = 0; this.duckTill = 0; this.acc = 0; this.drone = null; this.flute = null;
    this.pickMode();
  }

  steps() {
    const e = this.e, s: (() => unknown)[] = [() => {
      // нижний тон слышен и на телефоне: основа ре+ля малой октавы, октава вниз — едва
      this.drone = [[0.5, 0.75, -0.1], [1, 0.8, -0.35], [1.5, 0.5, 0.35]].map(([rate, k, pan], i) => { const L = e.layer('tone', { bus: 'music', freq: 620, q: 0.5, rate, send: 0.35 }) as DroneLayer; L.pan.to(pan, 0.01, e.now); L.k = k; L.ph = i * 2.1; return L; });
    }];
    for (const m of [60, 65, 70, 55, 75, 50, 80]) s.push(() => e.bank.get('koto' + m));
    return s;
  }

  pickMode() { const v = this.env; this.mode = v.night > 0.75 ? MODES.night : v.dusk > 0.3 || v.night > 0.2 ? (v.hour < 12 ? MODES.dawn : MODES.dusk) : MODES.day; }
  /** Ступень лада → MIDI. 0 = ре3, 5 = ре4. */
  note(deg: number) { return ROOT + 12 * Math.floor(deg / 5) + this.mode[((deg % 5) + 5) % 5]; }
  duck(sec: number) { this.duckTill = this.e.now + sec; }

  onKnock() { // фраза рождается из отзвука бамбука
    const now = this.e.now;
    if (this.armed >= 0) { this.begin(now + this.R.range(0.95, 1.5)); return; }
    if (!this.q.length && now > this.quietTill && this.next - now > 4 && this.R() < 0.22) this.q.push({ t: now + 1.15, m: this.note(this.R.pick([5, 8, 10])), g: 0.45, pan: -0.15 }); // одинокий ответ
  }

  update(dt: number) {
    const now = this.e.now, q = this.q;
    while (q.length && q[0].t < now + 0.3) { const n = q.shift()!; this.koto(n); }
    this.acc += dt; if (this.acc < 0.5) return; this.acc = 0;
    if (this.drone) {
      const age = now - this.start, silent = now < this.quietTill ? 0.22 : 1, duck = now < this.duckTill ? 0.45 : 1;
      this.quiet += (silent * duck - this.quiet) * 0.08;
      for (const L of this.drone) L.g.to(LEVEL.drone * L.k * this.quiet * clamp(age / 14) * (0.72 + 0.28 * Math.sin(age * 0.074 + L.ph)), 1.2, now);
    }
    if (this.armed < 0 && now >= this.next && !q.length) this.armed = now;
    if (this.armed >= 0 && now - this.armed > 13) this.begin(now + 0.4); // бамбук молчит — начинаем сами
  }

  begin(t: number) {
    const R = this.R; this.armed = -1; this.count++; this.pickMode();
    let kind: PhraseKind = R() < 0.3 && this.lastKind !== 'flute' ? 'flute' : R() < 0.24 ? 'sparse' : R() < 0.1 ? 'gliss' : 'phrase';
    if (this.count === 1) kind = 'sparse';
    this.lastKind = kind;
    const end = kind === 'flute' ? this.fluteLine(t) : this[kind](t);
    if (R() < 0.4) this.mist(t + R.range(0.5, 3));
    const ma = this.count % 5 === 0; // раз в несколько фраз — долгая тишина
    this.next = end + (ma ? R.range(34, 60) : R.range(9, 21)); if (ma) this.quietTill = this.next - 5;
  }

  /** Мелодический контур: шаги по ступеням, устой на ре или ля. */
  contour(n: number) {
    const R = this.R;
    if (this.motif && R() < 0.42) { const sh = R.pick([0, 0, 5, -5, 2]); const m = this.motif.map((d) => d + sh); if (Math.min(...m) >= 2 && Math.max(...m) <= 14) return m; }
    let d = R.pick([5, 7, 8, 10, 12]); const out = [d], dir = R() < 0.62 ? -1 : 1;
    for (let i = 1; i < n - 1; i++) { let s = R() < 0.72 ? dir : -dir; if (R() < 0.16) s *= 2; if (R() < 0.12) s = 0; d += s; if (d < 3) d += 2; if (d > 13) d -= 2; out.push(d); }
    const rests = [3, 5, 8, 10, 13]; let best = 5; for (const r of rests) if (Math.abs(r - d) < Math.abs(best - d) && r !== d) best = r; // 3, 8, 13 — ля
    out.push(best); this.motif = out; return out;
  }

  phrase(t: number) {
    const R = this.R, n = 4 + Math.floor(R() * 5), line = this.contour(n), beat = R.range(0.82, 1.18); let at = t;
    line.forEach((deg, i) => {
      const lastOne = i === line.length - 1, m = this.note(deg), g = (0.62 + 0.3 * Math.sin((Math.PI * (i + 1)) / (line.length + 1))) * R.range(0.88, 1.06);
      const bend = R() < 0.16 && !lastOne; // осидэ: нажим струны за кобылкой
      this.q.push({ t: at, m, g, bend, vib: lastOne || R() < 0.2, pan: (deg - 8) * 0.045 - 0.12 });
      if (lastOne && R() < 0.6) this.q.push({ t: at + 0.035, m: m - 12 < 50 ? m + 12 : m - 12, g: g * 0.55, pan: -0.2 });
      at += beat * (R() < 0.2 && i < line.length - 2 ? 0.5 : R() < 0.24 ? 2 : 1) * (1 + 0.05 * i) * R.range(0.97, 1.04);
    });
    this.sort(); return at + 2;
  }

  sparse(t: number) { // две-три ноты через большие паузы
    const R = this.R, a = R.pick([5, 8, 10]); let at = t;
    for (const [d, g] of [[a, 0.8], [a + R.pick([-2, 2, 3]), 0.6], [R.pick([5, 3]), 0.65]]) { this.q.push({ t: at, m: this.note(d), g, vib: true, pan: R.bi() * 0.25 }); at += R.range(2.1, 3.4); }
    return at + 1;
  }

  gliss(t: number) { // сарарин: лёгкий нисходящий перебор
    let at = t, dt = 0.2; for (let d = 14; d >= 6; d--) { this.q.push({ t: at, m: this.note(d), g: 0.26 + 0.02 * (14 - d), pan: 0.3 - (14 - d) * 0.06 }); at += dt; dt *= d > 10 ? 0.84 : 1.17; }
    this.q.push({ t: at + 0.8, m: this.note(5), g: 0.75, vib: true, pan: -0.15 }); return at + 3;
  }
  sort() { this.q.sort((a, b) => a.t - b.t); }

  koto({ t, m, g, bend, vib, pan = 0 }: Note) {
    let b = KOTO_BASES[0]; for (const k of KOTO_BASES) if (Math.abs(k - m) < Math.abs(b - m)) b = k;
    const e = this.e, rate = midi(m) / midi(b), when = Math.max(t, e.now);
    const v = e.play('koto' + b, { bus: 'music', gain: LEVEL.koto * g * (now2(this) ? 0.5 : 1), rate, when, pan, lp: 1500 + 3000 * g, send: 0.55, prio: 1 }); if (!v) return;
    const p = v.src.playbackRate;
    if (bend) { p.setValueAtTime(rate / 1.0595, when); p.setTargetAtTime(rate, when + 0.16, 0.07); } else if (vib) { p.setValueAtTime(rate, when + 0.35); for (let i = 0; i < 9; i++) p.linearRampToValueAtTime(rate * (1 + (i % 2 ? -1 : 1) * 0.0045 * (1 - i / 10)), when + 0.45 + i * 0.105); p.linearRampToValueAtTime(rate, when + 1.5); }
  }

  mist(t: number) { // дымка: два мягких тона лада приплывают и уходят
    const R = this.R, deg = R.pick([[5, 8], [7, 10], [8, 12], [5, 7]]);
    deg.forEach((d, i) => this.e.play('tone', { bus: 'music', loop: true, rate: midi(this.note(d)) / 146.83, gain: LEVEL.mist * (i ? 0.7 : 1), when: t + i * 2.2, fadeIn: 5.5, dur: 17, fadeOut: 8, pan: i ? 0.4 : -0.4, lp: 1100, send: 0.6, prio: 1 }));
  }

  /** Сякухати: один живой голос на фразу — тон, дыхание, портаменто, мури-ики, юри. */
  fluteLine(t: number) {
    const e = this.e, ac = e.ac, R = this.R; if (this.flute) return t + 4;
    const line = this.contour(3 + Math.floor(R() * 3)).slice(0, 5).map((d) => Math.min(d + (d < 6 ? 5 : 0), 13));
    if (!this.wave) this.wave = ac.createPeriodicWave(new Float32Array([0, 0, 0, 0, 0, 0, 0]), new Float32Array([0, 1, 0.3, 0.2, 0.06, 0.035, 0.012]));
    const osc = ac.createOscillator(), tone = ac.createGain(), lp = ac.createBiquadFilter(), lfo = ac.createOscillator(), yuri = ac.createGain(), trem = ac.createGain();
    const air = ac.createBufferSource(), bp = ac.createBiquadFilter(), ag = ac.createGain(), out = ac.createGain(), pan = e.panner(0.22), send = ac.createGain(), all = [osc, tone, lp, lfo, yuri, trem, air, bp, ag, out, pan, send];
    osc.setPeriodicWave(this.wave); lp.type = 'lowpass'; lp.frequency.value = 1900; lp.Q.value = 0.4; lfo.frequency.value = 4.6; yuri.gain.value = 0; trem.gain.value = 0;
    air.buffer = e.bank.get('breath'); air.loop = true; bp.type = 'bandpass'; bp.Q.value = 2.4; ag.gain.value = 0; tone.gain.value = 0; out.gain.value = LEVEL.flute * (now2(this) ? 0.5 : 1); send.gain.value = 0.75;
    osc.connect(lp).connect(tone).connect(out); lfo.connect(yuri).connect(osc.detune); lfo.connect(trem).connect(tone.gain); air.connect(bp).connect(ag).connect(out); out.connect(pan).connect(e.buses.music.dry); pan.connect(send).connect(e.buses.music.send);
    let at = t; const f = osc.frequency, tg = tone.gain;
    f.setValueAtTime(midi(this.note(line[0])) * 0.965, t); tg.setValueAtTime(0, t); ag.gain.setValueAtTime(0, t); bp.frequency.setValueAtTime(midi(this.note(line[0])) * 1.6, t);
    line.forEach((d, i) => {
      const hz = midi(this.note(d)), len = R.range(1.5, 2.7) * (i === line.length - 1 ? 1.5 : 1), a = 0.72 + 0.28 * Math.sin((Math.PI * (i + 1)) / (line.length + 1)), mura = R() < 0.22;
      f.setTargetAtTime(hz, at + (i ? 0 : 0.06), i ? 0.055 : 0.09); bp.frequency.setTargetAtTime(hz * (mura ? 2.6 : 1.7), at, 0.05);
      ag.gain.setTargetAtTime(mura ? 0.62 : 0.3, at, 0.05); ag.gain.setTargetAtTime(0.13, at + 0.28, 0.16);     // дыхание впереди тона
      tg.setTargetAtTime(a * 0.62, at + 0.05, 0.12); tg.setTargetAtTime(a, at + 0.5, 0.35); tg.setTargetAtTime(a * 0.3, at + len * 0.72, len * 0.14);
      yuri.gain.setTargetAtTime(0, at, 0.05); yuri.gain.setTargetAtTime(15, at + len * 0.4, 0.4); trem.gain.setTargetAtTime(0, at, 0.05); trem.gain.setTargetAtTime(a * 0.1, at + len * 0.4, 0.4);
      at += len;
    });
    f.setTargetAtTime(midi(this.note(line[line.length - 1])) * 0.978, at - 0.25, 0.25); tg.setTargetAtTime(0, at - 0.2, 0.22); ag.gain.setTargetAtTime(0, at, 0.3); trem.gain.setTargetAtTime(0, at - 0.3, 0.1);
    osc.start(t); lfo.start(t); air.start(t, R() * 3); const stop = at + 2.4; osc.stop(stop); lfo.stop(stop); air.stop(stop);
    this.flute = osc; osc.onended = () => { for (const n of all) n.disconnect(); this.flute = null; };
    return at + 1;
  }
}
const now2 = (m: Music) => m.e.now < m.duckTill; // музыка уступает чаше
