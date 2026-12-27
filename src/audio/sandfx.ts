// audio/sandfx.ts — непрерывный голос песка: две петли разной длины, управляемые скоростью инструмента.
import { clamp } from './dsp.ts';
import type { BusEvents } from '../core/types.ts';
import type { Engine, Layer } from './engine.ts';

// hf/hg — частота и громкость шороха, gf/gg — крупинок, r — базовая скорость петли, w — «дрожь» руки
interface SandTone { hf: number; hg: number; gf: number; gg: number; r: number; w: number }
const TOOLS: Record<BusEvents['sand:rake']['tool'], SandTone> = {
  rake5: { hf: 1650, hg: 0.35, gf: 3000, gg: 0.29, r: 0.92, w: 0.05 },
  rake3: { hf: 2050, hg: 0.29, gf: 3600, gg: 0.27, r: 1.04, w: 0.06 },
  stick: { hf: 1050, hg: 0.21, gf: 2300, gg: 0.39, r: 0.7, w: 0.1 },
  smooth: { hf: 820, hg: 0.40, gf: 1900, gg: 0.06, r: 0.66, w: 0.03 },
  ring: { hf: 1250, hg: 0.26, gf: 2700, gg: 0.32, r: 0.8, w: 0.12 },
};

export class SandVoice {
  declare e: Engine; declare h: Layer | null; declare g: Layer | null; declare lastT: number; declare idle: number; declare tool: SandTone;
  declare v: number; declare x: number; declare z: number; declare acc: number; declare on: boolean;
  constructor(engine: Engine) { this.e = engine; this.h = this.g = null; this.lastT = -9; this.idle = 0; this.tool = TOOLS.rake5; this.v = 0; this.x = this.z = 0; this.acc = 0; this.on = false; }

  rake(d: BusEvents['sand:rake']) { // только запоминаем: событие приходит каждый кадр
    this.tool = TOOLS[d.tool] || TOOLS.rake5; this.v += (1 - Math.exp(-Math.max(0, +d.speed || 0) / 1.3) - this.v) * 0.35;
    this.x = d.x ?? 0; this.z = d.z ?? 3; this.lastT = this.e.now; this.on = true;
  }
  end() { this.on = false; }

  update(dt: number) {
    const e = this.e, now = e.now;
    if (!this.h) { if (!this.on) return; this.h = e.layer('hiss', { bus: 'hands', type: 'bandpass', freq: 1200, q: 0.55, send: 0.08 }); this.g = e.layer('grit', { bus: 'hands', type: 'bandpass', freq: 2800, q: 0.7, send: 0.08 }); this.acc = 1; }
    this.acc += dt; if (this.acc < 0.035) return; this.acc = 0;
    if (now - this.lastT > 0.12) this.on = false;
    const { h, g, tool: T } = this as SandVoice & { h: Layer; g: Layer }; // петли заводятся парой
    if (!this.on) {
      this.v = 0; h.g.to(0, 0.09, now); g.g.to(0, 0.06, now); this.idle += 0.035;
      if (this.idle > 2.5) { h.stop(now + 0.05); g.stop(now + 0.05); this.h = this.g = null; this.idle = 0; } // тишина — узлы сняты
      return;
    }
    this.idle = 0; const s = this.v, j = 1 + e.rand.bi() * T.w * 2, lvl = clamp(s) ** 0.85;
    e.locate(this.x, 0, this.z);
    h.g.to(T.hg * lvl * e.att * j, 0.06, now); g.g.to(T.gg * lvl * e.att * (1 + e.rand.bi() * T.w * 3), 0.045, now);
    h.f.to(T.hf * (0.72 + 0.6 * s) * j, 0.08, now); g.f.to(T.gf * (0.8 + 0.4 * s), 0.08, now);
    h.rate.to(T.r * (0.85 + 0.3 * s), 0.12, now); g.rate.to(T.r * (0.75 + 0.5 * s), 0.1, now);
    h.pan.to(e.pan, 0.08, now); g.pan.to(e.pan, 0.08, now);
  }
}
