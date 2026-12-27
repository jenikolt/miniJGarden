// art/landscape/builder.ts — сборка дальнего плана в одну геометрию. Порядок добавления = порядок наложения: от дальнего к ближнему.
import * as THREE from 'three';
import { TEA } from '../../core/layout.ts';
import { rng, smoothstep } from '../../core/kit.ts';
import { ATLAS_W, ATLAS_H } from './atlas.ts';
import type { Rect } from './atlas.ts';
import { KIND } from './shader.ts';

const D = Math.PI / 180;
/** Композиция построена из-за чайного столика: азимут 0 — на +Z, плюс — влево; высоты в градусах от глаз. */
const C = { x: TEA.eye.x, y: TEA.eye.y, z: TEA.eye.z };

/** Озеро — чаша с пологими краями: из сада видна широкая полоса воды, а не щель у горизонта. */
export const LAKE = { y: -1.64, flat: 34, slope: 0.075, shore: 150 };
export const lakeY = (x: number, z: number) => LAKE.y + LAKE.slope * Math.max(0, Math.hypot(x, z) - LAKE.flat);

export interface PictureOpts {
  az: number; r: number;
  /** ширина, град */ w: number;
  /** высота подножия, град; water — стоит на воде */ el?: number; water?: boolean;
  flip?: boolean; dep?: number; fog?: number; side?: number; seed?: number;
  /** ход лодки или (< 0) качание кроны, м */ move?: number;
  /** поворачивать к камере */ face?: boolean;
  /** отражение: доля высоты */ mirror?: number;
  /** часть картинки: доли x0, y0 (сверху), x1, y1 */ part?: [number, number, number, number];
  /** подъём левого и правого края, град, и даль у краёв: соседние картинки сходятся без шва */ ends?: [number, number, number, number];
  /** сила света окон, 0 — без огней */ light?: number;
}
interface Quad { x: number; y: number; z: number; w: number; h: number; tx: number; tz: number; face: boolean; lift?: [number, number]; deps?: [number, number] }

export class LandBuilder {
  private pos: number[] = []; private off: number[] = []; private uv: number[] = []; private loc: number[] = []; private k: number[] = []; private m: number[] = []; private idx: number[] = [];

  private vert(p: [number, number, number], off: [number, number], uv: [number, number], loc: [number, number], k: number[], m: number[]) { this.pos.push(...p); this.off.push(...off); this.uv.push(...uv); this.loc.push(...loc); this.k.push(...k); this.m.push(...m); }
  /** Прямоугольник от нижней середины q; y0..y1 — его высоты в долях, для отражения — вниз. */
  private quad(q: Quad, a: { x0: number; x1: number; y0: number; y1: number }, uv: [number, number, number, number], loc: [number, number, number, number], k: number[], m: number[]) {
    const b = this.pos.length / 3;
    for (let i = 0; i < 4; i++) {
      const fx = i & 1 ? a.x1 : a.x0, sx = fx * q.w, sy = (i & 2 ? a.y1 : a.y0) * q.h + (q.lift ? q.lift[0] + (q.lift[1] - q.lift[0]) * (fx + 0.5) : 0), kk = q.deps && k[0] !== KIND.glow ? [k[0], q.deps[0] + (q.deps[1] - q.deps[0]) * (fx + 0.5), k[2], k[3]] : k;
      this.vert(q.face ? [q.x, q.y, q.z] : [q.x + q.tx * sx, q.y + sy, q.z + q.tz * sx], q.face ? [sx, sy] : [0, 0], [i & 1 ? uv[2] : uv[0], i & 2 ? uv[3] : uv[1]], [i & 1 ? loc[2] : loc[0], i & 2 ? loc[3] : loc[1]], kk, m);
    }
    this.idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }
  /** Место на луче от глаз. tx, tz — вправо для смотрящего из сада. */
  private place(az: number, r: number, y: number, w: number, h: number, face: boolean): Quad {
    const s = Math.sin(az * D), c = Math.cos(az * D); return { x: C.x + s * r, y, z: C.z + c * r, w, h, tx: -c, tz: s, face };
  }
  elevation(r: number, el: number) { return C.y + r * Math.tan(el * D); }

  /** Картинка из атласа, её отражение, окна с огнями. mirrorOnly/upOnly — рисовать только часть: отражения кладут раньше всех берегов. */
  picture(rect: Rect, o: PictureOpts, pass: 'mirror' | 'up' | 'both' = 'both') {
    const [ax, ay, aw, ah] = rect.uv, [px0, py0, px1, py1] = o.part ?? [0, 0, 1, 1];
    const w = 2 * o.r * Math.tan((o.w * D) / 2), h = (w * ah * (py1 - py0)) / (aw * (px1 - px0)), s = Math.sin(o.az * D) * o.r + C.x, c = Math.cos(o.az * D) * o.r + C.z;
    const y = o.water ? lakeY(s, c) : this.elevation(o.r, o.el ?? 0), q = this.place(o.az, o.r, y, w, h, !!o.face), seed = o.seed ?? 0;
    if (o.ends) { const [l, r, dl, dr] = o.ends; q.lift = [Math.tan(l * D) * o.r, Math.tan(r * D) * o.r]; q.deps = [dl, dr]; }
    const e = o.ends ? 2.5 : 0.5; if (o.ends) q.w *= 1.0015; // внутрь от края: соседи по атласу не подтекают, стыки кольца чуть внахлёст
    let u0 = (ax + aw * px0 + e) / ATLAS_W, u1 = (ax + aw * px1 - e) / ATLAS_W; const v0 = (ay + ah * py1 - 0.5) / ATLAS_H, v1 = (ay + ah * py0 + 0.5) / ATLAS_H; if (o.flip) [u0, u1] = [u1, u0];
    const k = [KIND.picture, o.dep ?? 0, seed, o.move ?? 0], box = { x0: -0.5, x1: 0.5, y0: 0, y1: 1 };
    const win = (mirror: number) => {
      if (!o.light) return;
      rect.win?.forEach(([wx, wy, ww, wh], i) => {
        const x0 = (wx / aw - px0) / (px1 - px0), x1 = ((wx + ww) / aw - px0) / (px1 - px0), y1 = 1 - (wy / ah - py0) / (py1 - py0), y0 = 1 - ((wy + wh) / ah - py0) / (py1 - py0);
        if (x0 < 0 || x1 > 1 || y0 < 0 || y1 > 1) return;
        const X0 = (o.flip ? 1 - x1 : x0) - 0.5, X1 = (o.flip ? 1 - x0 : x1) - 0.5, sd = (i * 0.618 + seed) % 1, f = mirror ? -mirror : 1, U = (t: number) => u0 + (u1 - u0) * (t + 0.5), V = (t: number) => v0 + (v1 - v0) * t;
        const hw = (X1 - X0) * 1.6, hh = (y1 - y0) * 2.6, cx = (X0 + X1) / 2, cy = (y0 + y1) / 2;
        this.quad(q, { x0: X0, x1: X1, y0: y0 * f, y1: y1 * f }, [U(X0), V(y0), U(X1), V(y1)], [0, y0, 1, y1], [KIND.window, o.dep ?? 0, sd, o.move ?? 0], [0, 0, mirror ? 1 : 0, o.light!]);
        this.quad(q, { x0: cx - hw, x1: cx + hw, y0: (cy - hh) * f, y1: (cy + hh) * f }, [0, 0, 0, 0], [0, 0, 1, 1], [KIND.glow, 0, sd, o.move ?? 0], [0, 0, mirror ? 1 : 0, o.light! * 0.5]);
      });
    };
    if (o.mirror && pass !== 'up') { this.quad(q, { ...box, y1: -o.mirror }, [u0, v0, u1, v1], [0, 0, 1, 1], k, [0, o.side ?? 0, 1, 0]); win(o.mirror); }
    if (pass !== 'mirror') { this.quad(q, box, [u0, v0, u1, v1], [0, 0, 1, 1], k, [o.fog ?? 0, o.side ?? 0, 0, 0]); win(0); }
  }
  /** Огонёк; reflect — со световой дорожкой на воде. */
  light(az: number, r: number, el: number, size: number, power: number, { move = 0, water = false, seed = 0.2, core = 1 } = {}) {
    const s = Math.sin(az * D) * r + C.x, c = Math.cos(az * D) * r + C.z, y = water ? lakeY(s, c) + size * 0.16 : this.elevation(r, el), q = this.place(az, r, y, size, size, true);
    if (water) this.quad(q, { x0: -0.34, x1: 0.34, y0: -1.9, y1: 0.1 }, [0, 0, 0, 0], [0, 0, 1, 1], [KIND.glow, 0, seed, move], [0, 0, 1, power]);
    this.quad(q, { x0: -0.5, x1: 0.5, y0: -0.5, y1: 0.5 }, [0, 0, 0, 0], [0, 0, 1, 1], [KIND.glow, 0, seed, move], [core, 0, 0, power]);
  }
  smoke(az: number, r: number, el: number, w: number, h: number, power: number, seed: number, dep = 0) { this.quad(this.place(az, r, this.elevation(r, el), w, h, true), { x0: -0.5, x1: 0.5, y0: 0, y1: 1 }, [0, 0, 0, 0], [0, 0, 1, 1], [KIND.smoke, dep, seed, 0], [0, 0, 0, power]); }
  /** Полоса тумана: дуга от az0 до az1 на высотах el0..el1. */
  mist(az0: number, az1: number, r: number, el0: number, el1: number, power: number, seed: number, dep = 0.3) {
    const n = Math.max(2, Math.ceil(Math.abs(az1 - az0) / 6)), b = this.pos.length / 3, y0 = this.elevation(r, el0), y1 = this.elevation(r, el1), full = Math.abs(az1 - az0) >= 359;
    for (let i = 0; i <= n; i++) {
      const a = (az0 + ((az1 - az0) * i) / n) * D, x = C.x + Math.sin(a) * r, z = C.z + Math.cos(a) * r;
      for (const j of [0, 1]) this.vert([x, j ? y1 : y0, z], [0, 0], [0, 0], [i / n, j], [KIND.mist, dep, seed, 0], [0, full ? 0 : 0.25, 0, power]);
      if (i < n) { const q = b + i * 2; this.idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    }
  }
  /** Стая: n птиц клином, плывёт по дуге со скоростью v. */
  birds(az: number, r: number, el: number, n: number, size: number, v: number) {
    for (let i = 0; i < n; i++) { const row = Math.ceil(i / 2), sgn = i % 2 ? 1 : -1; this.quad(this.place(az + sgn * row * 1.05 + 0.2 * sgn, r + row, this.elevation(r, el - row * 0.42 + sgn * 0.12), size, size, true), { x0: -0.5, x1: 0.5, y0: -0.5, y1: 0.5 }, [0, 0, 0, 0], [0, 0, 1, 1], [KIND.bird, 0.2, 0.013 * i, v], [0, 0, 0, 0.9]); }
  }
  /** Кольцо гребней вокруг сада. f(угол, i) → высота, м; base — уровень подножия; melt — таяние книзу; tint — доля осеннего цвета. */
  ridge(r: number, dep: number, seg: number, base: number, f: (a: number, i: number) => number, { melt = 1, tint = 0, mirror = 0 } = {}) {
    for (const up of mirror ? [0, 1] : [1]) {
      const b = this.pos.length / 3;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r, h = Math.max(0.02, f(a, i % seg)), y = up ? base + h : base - h * mirror;
        const k = [KIND.ridge, dep, 0, 0], m = [melt, 0, up ? 0 : 1, tint];
        this.vert([x, melt ? base - 0.6 : base, z], [0, 0], [0, 0], [0, 0], k, m); this.vert([x, y, z], [0, 0], [0, 0], [0, smoothstep(0, 1.6, h)], k, m);
        if (i < seg) { const q = b + i * 2; this.idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
      }
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), F = (n: string, a: number[], s: number) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
    F('position', this.pos, 3); F('aOff', this.off, 2); F('uv', this.uv, 2); F('aL', this.loc, 2); F('aK', this.k, 4); F('aM', this.m, 4); g.setIndex(this.idx); return g;
  }
}

/** Гладкий периодический шум по углу: сумма синусов со случайными фазами. */
export function waves(seed: number, freqs: number[]) {
  const r = rng(seed), w = freqs.map((f) => [f, r() * 6.283, 0.7 + r() * 0.6]);
  return (a: number) => { let s = 0, n = 0; w.forEach(([f, p, k], i) => { const g = k / (1 + i * 0.7); s += Math.sin(a * f + p) * g; n += g; }); return s / n; };
}
/** Зубчики крон по гребню: зонтики сосен (sharp = 0.6) или шпили кедров (1.4) разного роста. */
export function crowns(seed: number, seg: number, w: number, sharp = 0.6) {
  const r = rng(seed), v = new Float32Array(seg);
  for (let c = 0; c < seg; c += w * 0.55) { const at = c + r() * w * 0.6, hw = w * (0.45 + r() * 0.5), top = 0.35 + r() * 0.65; for (let i = Math.floor(at - hw); i <= at + hw; i++) { const u = (i - at) / hw; if (u * u < 1) v[(i + seg) % seg] = Math.max(v[(i + seg) % seg], top * (1 - u * u) ** sharp); } }
  return (i: number) => v[i];
}
