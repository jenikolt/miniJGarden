// audio/tea.ts — голос чаепития: струя в чашку, чей тон растёт с уровнем, глоток, посуда, створки сёдзи.
import { clamp } from './dsp.ts';
import type { BusEvents, Parts, PointXYZ } from '../core/types.ts';
import type { Engine, Layer } from './engine.ts';

const FILL = 2.8;   // с: сколько льётся чашка, если уровень неизвестен
const LIMIT = 7;    // с: струя без события конца гаснет сама

export class TeaVoice {
  declare e: Engine; declare parts: Parts | undefined; declare body: Layer | null; declare splash: Layer | null;
  declare on: boolean; declare t0: number; declare offT: number; declare u: number; declare known: boolean; declare last: string;
  constructor(engine: Engine, parts?: Parts) { this.e = engine; this.parts = parts; this.body = this.splash = null; this.on = false; this.t0 = 0; this.offT = 0; this.u = 0; this.known = false; this.last = ''; }

  pour(d: BusEvents['tea:pour']) {
    if (!d.on) { this.end(d); return; }
    const e = this.e; this.on = true; this.t0 = e.now; this.u = 0; this.known = false;
    if (!this.body) { const o = { near: true, bus: 'hands', type: 'bandpass' } as const; this.body = e.layer('teaStream', { ...o, freq: 820, q: 4 }); this.splash = e.layer('teaStream', { ...o, freq: 1500, q: 0.5, rate: 1.19 }); }
    this.place(d);
  }
  place(d: Partial<PointXYZ>) { const e = this.e; e.locate(d.x ?? e.lx, d.y ?? e.ly, d.z ?? e.lz); this.body?.pan.to(e.pan, 0.05, e.now); this.splash?.pan.to(e.pan, 0.05, e.now); }

  /** Струя кончилась: тон гаснет, две последние капли падают в чашку. */
  end(d: Partial<PointXYZ> = {}, drops = true) {
    if (!this.on) return; const e = this.e, now = e.now; this.on = false; this.offT = now;
    this.body?.g.to(0, 0.08, now); this.splash?.g.to(0, 0.06, now); if (!drops) return;
    const x = d.x ?? e.lx, y = d.y ?? e.ly, z = d.z ?? e.lz;
    e.play('teaDrop', { near: true, x, y, z, gain: 0.03, rate: 0.95 + 0.35 * this.u, when: now + 0.25 });
    e.play('teaDrop', { near: true, x, y, z, gain: 0.016, rate: 1.05 + 0.35 * this.u, when: now + 0.65 });
  }

  update() {
    const { e, body, splash } = this, now = e.now; if (!body || !splash) return;
    if (!this.on) { if (now - this.offT > 0.8) { body.stop(now + 0.05); splash.stop(now + 0.05); this.body = this.splash = null; } return; }
    const t = now - this.t0; if (t > LIMIT) { this.end({}, false); return; }
    // уровень — у чаепития; пока его нет, по времени. Назад тон не идёт
    const lv = this.parts?.tea?.level ?? 0; if (lv > 0.02 && lv < 0.98) this.known = true;
    this.u = Math.max(this.u, clamp(this.known ? lv : t / FILL));
    const u = this.u, hz = 34300 / (4 * (1.6 + 8.2 * (1 - u))); // столб воздуха в чашке: четверть волны, см
    body.f.to(hz, 0.07, now); splash.f.to(1500 + 900 * u, 0.1, now); body.rate.to(0.95 + 0.25 * u, 0.1, now);
    const grow = clamp(t / 0.25); body.g.to(0.4 * (1 - 0.3 * u) * grow, 0.06, now); splash.g.to((0.05 + 0.02 * u) * grow, 0.06, now);
  }

  sip(d: BusEvents['tea:sip']) {
    const R = this.e.rand, final = Number.isFinite(d.left) && d.left < 0.05;
    this.e.play(final ? 'sipLast' : this.vary('sip', 3), { near: true, x: d.x, y: d.y, z: d.z, gain: 0.03, rate: R.range(0.96, 1.05), prio: 2 });
  }
  ware(d: BusEvents['tea:ware']) {
    const R = this.e.rand, pot = d.what === 'pot', set = d.move === 'set', name = set ? this.vary(pot ? 'potSet' : 'cupSet', 2) : pot ? 'potLift' : 'cupLift';
    this.e.play(name, { near: true, x: d.x, y: d.y, z: d.z, gain: (set ? (pot ? 0.09 : 0.06) : pot ? 0.032 : 0.024) * R.range(0.9, 1.08), rate: R.range(0.96, 1.05), prio: 2 });
  }
  slide(d: BusEvents['shoji:slide']) { this.e.play(d.open ? 'shojiOpen' : 'shojiClose', { near: true, x: d.x, y: d.y, z: d.z, gain: 0.075, send: 0.04, prio: 2 }); }
  /** Вариант, не равный прошлому. */
  vary(name: string, n: number) { let i = 1 + Math.floor(this.e.rand() * n); if (name + i === this.last) i = (i % n) + 1; return (this.last = name + i); }
}
