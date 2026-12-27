// audio/nature.ts — непрерывная среда: ручей, пруд, ветер, бамбук; редкие голоса птиц и сверчков.
import { PLACES, POND } from '../core/layout.ts';
import type { Env, PointXYZ, Vec3 } from '../core/types.ts';
import { clamp } from './dsp.ts';
import type { Rand } from './dsp.ts';
import type { Engine, Layer } from './engine.ts';

type BugName = 'suzumushi' | 'korogi';
type BirdName = 'owl' | 'uguisu' | 'tit' | 'robin' | 'dove';
type LoopName = 'brook' | 'brook2' | 'pond' | 'wind' | 'leaves';

const SPOUT = { x: PLACES.shishi.x + 0.6, y: 0.2, z: PLACES.shishi.z };
const SHORE = { x: (POND.a.x + POND.b.x) / 2, y: 0, z: (POND.a.z + POND.b.z) / 2 };
const GROVE = { x: (PLACES.bamboo.x0 + PLACES.bamboo.x1) / 2, y: 2, z: PLACES.bamboo.z };
const FAR_TREES: Vec3[] = [[-19, 5, -15], [16, 6, -17], [2, 7, -22], [-15, 4, 6]];
const BUGS: [x: number, y: number, z: number, name: BugName, rate: number][] = [[-9.5, 0.1, 6.6, 'suzumushi', 1], [10.4, 0.1, 5.6, 'suzumushi', 0.955], [4.6, 0.1, -6.9, 'korogi', 1]];

export class Nature {
  declare e: Engine; declare env: Env; declare R: Rand; declare L: Partial<Record<LoopName, Layer>>; declare acc: number;
  declare nextBird: number; declare nextDrip: number; declare nextCulm: number; declare lastBird: number; declare lastBug: number; declare nextBug: number[];
  declare swellWind: number; declare swellWater: number;
  constructor(engine: Engine, env: Env) {
    this.e = engine; this.env = env; this.R = engine.rand; this.L = {}; this.acc = 0; this.swellWind = this.swellWater = -1;
    const t = engine.now, R = this.R;
    this.nextBird = t + R.range(9, 22); this.nextDrip = t + 2; this.nextCulm = t + 5; this.lastBird = -99; this.lastBug = -99;
    this.nextBug = BUGS.map((_, i) => t + 2 + i * 3.7 + R() * 3);
  }

  /** Шаги запуска: петли считаются по одной, чтобы не задержать кадр. */
  steps() {
    const e = this.e, L = this.L;
    return [
      () => { L.brook = e.layer('brook', { bus: 'water', freq: 5200, send: 0.18 }); },
      () => { L.brook2 = e.layer('brook2', { bus: 'water', freq: 5200, send: 0.18 }); },
      () => { L.pond = e.layer('pondLoop', { bus: 'water', freq: 2400, send: 0.12 }); },
      () => { L.wind = e.layer('wind', { freq: 420, q: 0.5 }); },
      () => { L.leaves = e.layer('leaves', { freq: 5000, send: 0.22 }); },
    ];
  }

  /** Ненадолго поднять слой — пример для ползунка. Ведут те же сглаженные ручки, поэтому без щелчка. */
  swell(what: 'wind' | 'water', sec: number) { const till = this.e.now + sec; if (what === 'wind') this.swellWind = till; else this.swellWater = till; this.acc = 1; }
  calm() { this.swellWind = this.swellWater = -1; this.acc = 1; }

  update(dt: number) {
    this.acc += dt; if (this.acc < 0.12) return; this.acc = 0; // ~8 Гц достаточно: параметры сглажены
    const { e, L, env, R } = this, now = e.now, w = env.wind, gust = clamp(w.gust), night = env.night, windy = now < this.swellWind, wet = now < this.swellWater ? 2.1 : 1, V = e.view;
    e.locate(SPOUT.x, SPOUT.y, SPOUT.z); this.stream(L.brook, 0.057 * V.stream * wet, now); this.stream(L.brook2, 0.05 * V.stream * wet, now);
    if (L.pond) { e.locate(SHORE.x, SHORE.y, SHORE.z); L.pond.g.to(0.033 * V.pond * wet * e.att ** 1.2, 0.5, now); L.pond.f.to(2400 * V.bright, 0.6, now); L.pond.pan.to(e.pan, 0.4, now); }
    if (L.wind) { const s = windy ? Math.max(w.strength, 0.75) : w.strength; L.wind.g.to((0.02 + 0.055 * s + 0.05 * (windy ? 1 : gust)) * V.wind, windy ? 0.35 : 0.7, now); L.wind.f.to(260 + 620 * s, 0.8, now); }
    if (L.leaves) { const gust = windy ? Math.max(0.6, w.gust) : clamp(w.gust); e.locate(GROVE.x, GROVE.y, GROVE.z); L.leaves.g.to((0.006 + 0.13 * gust ** 1.4 + 0.012 * w.strength) * e.att, 0.35, now); L.leaves.pan.to(e.pan * 0.8, 0.4, now); L.leaves.f.to(2600 + 3400 * gust, 0.5, now); }

    if (now > this.nextDrip) { // редкая внятная капля поверх журчания
      this.nextDrip = now + R.log(1.6, 9);
      e.play('drip', { bus: 'water', ...SPOUT, gain: R.range(0.025, 0.07), rate: R.log(0.65, 1.5), send: 0.35, prio: 0 });
    }
    if (gust > 0.45 && now > this.nextCulm) { // стволы бамбука касаются друг друга
      this.nextCulm = now + R.log(0.7, 5);
      e.play('culm', { bus: 'wind', ...GROVE, x: GROVE.x + R.bi() * 2.5, gain: 0.05 + 0.07 * R() * gust, rate: R.log(0.8, 1.3), send: 0.4, prio: 0 });
    }
    if (now > this.nextBird) {
      this.nextBird = now + (night > 0.6 ? R.range(70, 160) : R.range(26, 75));
      if (night < 0.3 || night > 0.6) { const p = R.pick(FAR_TREES); this.bird(p[0], p[1], p[2], 0.6); }
    }
    if (night > 0.12) for (let i = 0; i < BUGS.length; i++) {
      if (now < this.nextBug[i]) continue;
      const [x, y, z, name, rate] = BUGS[i];
      this.nextBug[i] = now + (R() < 0.18 ? R.range(12, 24) : name === 'korogi' ? R.range(3.5, 8) : R.range(4.6, 9)); // паузы разной длины
      this.bug(name, x, y, z, rate * R.range(0.99, 1.01), 1);
    }
  }

  stream(l: Layer | undefined, k: number, now: number) { if (!l) return; l.g.to(k * this.e.att ** 1.35, 0.4, now); l.pan.to(this.e.pan, 0.3, now); l.f.to(this.e.air * 0.42, 0.5, now); }

  bug(name: BugName, x: number, y: number, z: number, rate: number, k: number) {
    const n = clamp((this.env.night - 0.05) * 1.4); if (n <= 0) return;
    this.e.play(name, { bus: 'life', x, y, z, gain: (name === 'korogi' ? 0.024 : 0.017) * n * k, rate, send: 0.3, prio: 0 });
  }
  cricket(p: Partial<PointXYZ>) { // событие аниматора
    const now = this.e.now; if (now - this.lastBug < 1.1) return; this.lastBug = now;
    this.bug('korogi', p.x ?? 0, p.y ?? 0, p.z ?? 5, this.R.range(0.94, 1.06), 1.2);
  }
  bird(x: number, y: number, z: number, k = 1) {
    const now = this.e.now, R = this.R; if (now - this.lastBird < 5) return; this.lastBird = now;
    const n = this.env.night, name: BirdName = n > 0.6 ? 'owl' : R.pick(['uguisu', 'uguisu', 'tit', 'robin', 'dove']);
    const g = { owl: 0.045, uguisu: 0.055, tit: 0.03, robin: 0.034, dove: 0.07 }[name];
    this.e.play(name, { bus: 'life', x, y, z, gain: g * k, rate: R.range(0.96, 1.05), send: 0.75, lp: 6500, prio: 1 });
  }
}
