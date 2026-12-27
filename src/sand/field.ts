// sand/field.ts — карта высот песка: борозды, валики, осыпание, отпечатки. Без three-сцены, только числа и текстура.
import * as THREE from 'three';
import type { FieldSnapshot, HandTool, Pattern, SandStats, Vec2 } from '../core/types.ts';
import { SAND } from '../core/layout.ts';
import { clamp, smoothstep } from '../core/kit.ts';

export const TINE = 0.112;          // шаг зубцов, м
const AMP = 0.0125;                 // половина глубины борозды
const REPOSE = 0.86;                // тангенс угла осыпания влажного песка
const FLOW = 0.15;                  // ячейка грубой карты направлений, м
const EDGE = 0.07;                  // у бортика грабли не достают

/** Приближённое расстояние до эллипса (в его осях). */
export function ellipseDist(px: number, pz: number, rx: number, rz: number): number {
  const a = px / rx, b = pz / rz, k0 = Math.hypot(a, b);
  if (k0 < 1e-4) return -Math.min(rx, rz);
  return (k0 * (k0 - 1)) / Math.hypot(a / rx, b / rz);
}

/** Пятно камня на песке: всё, что нужно полю. */
export interface Footprint { x: number; z: number; rot: number; rx: number; rz: number }
/** Прямоугольник ячеек [i0, j0, i1, j1]. */
type Cells = [number, number, number, number];

export class SandField {
  declare readonly cpm: number; declare readonly cell: number; declare readonly w: number; declare readonly h: number;
  /** Высоты, м. */
  declare readonly H: Float32Array; declare private half: Uint16Array<ArrayBuffer>; declare private grain: Float32Array;
  /** Грубая карта направлений: cos2θ, sin2θ, есть ли узор. */
  declare readonly flow: Float32Array; declare private fw: number; declare private fh: number;
  declare readonly texture: THREE.DataTexture;
  declare private dirty: Cells | null; declare private relaxing: { box: Cells; times: number }[]; declare private ready: boolean;
  declare statsDirty: boolean; declare private _stats: SandStats | undefined; declare private _n: number;
  constructor({ cellsPerMeter = 88 } = {}) {
    this.cpm = cellsPerMeter; this.cell = 1 / cellsPerMeter;
    const w = (this.w = Math.round(SAND.w * cellsPerMeter)), h = (this.h = Math.round(SAND.d * cellsPerMeter));
    this.H = new Float32Array(w * h);
    this.half = new Uint16Array(w * h);
    this.grain = new Float32Array(4096); let s = 7;
    for (let i = 0; i < 4096; i++) { s = (s * 16807) % 2147483647; this.grain[i] = (s / 2147483647 - 0.5) * 0.0011; }
    this.fw = Math.round(SAND.w / FLOW); this.fh = Math.round(SAND.d / FLOW);
    this.flow = new Float32Array(this.fw * this.fh * 3); // cos2θ, sin2θ, есть ли узор
    this.texture = new THREE.DataTexture(this.half, w, h, THREE.RedFormat, THREE.HalfFloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.dirty = null; this.relaxing = []; this.statsDirty = true;
    this.flat();
  }
  private X(x: number) { return (x - SAND.x0) * this.cpm - 0.5; }
  private Z(z: number) { return (z - SAND.z0) * this.cpm - 0.5; }
  private noise(i: number, j: number) { return this.grain[(i * 73 + j * 191 + ((i * j) >> 3)) & 4095]; }

  private mark(i0: number, j0: number, i1: number, j1: number) {
    const d = this.dirty; this.statsDirty = true;
    if (!d) this.dirty = [i0, j0, i1, j1];
    else { d[0] = Math.min(d[0], i0); d[1] = Math.min(d[1], j0); d[2] = Math.max(d[2], i1); d[3] = Math.max(d[3], j1); }
  }
  private rect(x0: number, z0: number, x1: number, z1: number): Cells {
    return [clamp(Math.floor(this.X(x0)), 0, this.w - 1), clamp(Math.floor(this.Z(z0)), 0, this.h - 1), clamp(Math.ceil(this.X(x1)), 0, this.w - 1), clamp(Math.ceil(this.Z(z1)), 0, this.h - 1)];
  }
  flat() {
    for (let j = 0, k = 0; j < this.h; j++) for (let i = 0; i < this.w; i++, k++) this.H[k] = this.noise(i, j);
    this.flow.fill(0); this.mark(0, 0, this.w - 1, this.h - 1);
  }
  /** Поперечный профиль инструмента: [высота, вес] в out. u — отступ от оси, м. */
  private profile(tool: HandTool, u: number, out: Vec2) {
    const a = Math.abs(u);
    if (tool === 'stick') {
      out[0] = a < 0.03 ? -0.026 * (1 - (a / 0.03) ** 2) + 0.004 * (a / 0.03) : 0.011 * Math.exp(-(((a - 0.045) / 0.018) ** 2));
      out[1] = 1 - smoothstep(0.045, 0.085, a);
    } else if (tool === 'smooth') {
      out[0] = a > 0.36 ? 0.008 * Math.exp(-(((a - 0.39) / 0.02) ** 2)) : 0;
      out[1] = 0.8 * (1 - smoothstep(0.37, 0.42, a));
    } else {
      const n = tool === 'rake3' ? 3 : 5, hw = (n * TINE) / 2;
      out[0] = a < hw ? -AMP * Math.cos((u / TINE) * Math.PI * 2 + (n % 2 ? 0 : Math.PI)) : AMP * Math.exp(-(((a - hw) / 0.025) ** 2));
      out[1] = 1 - smoothstep(hw, hw + 0.045, a);
    }
  }
  static halfWidth(tool: HandTool): number { return tool === 'stick' ? 0.09 : tool === 'smooth' ? 0.43 : (tool === 'rake3' ? 1.5 : 2.5) * TINE + 0.05; }

  /** Провести инструмент по отрезку. prev — предыдущее направление (для заполнения угла поворота). */
  stroke(tool: HandTool, x0: number, z0: number, x1: number, z1: number, prev: Vec2 | null) {
    const L = Math.hypot(x1 - x0, z1 - z0); if (L < 1e-5) return;
    const dx = (x1 - x0) / L, dz = (z1 - z0) / L, R = SandField.halfWidth(tool), out: Vec2 = [0, 0];
    const [i0, j0, i1, j1] = this.rect(Math.min(x0, x1) - R, Math.min(z0, z1) - R, Math.max(x0, x1) + R, Math.max(z0, z1) + R);
    const c = this.cell, H = this.H, eps = c * 0.6;
    for (let j = j0; j <= j1; j++) {
      const z = SAND.z0 + (j + 0.5) * c, ez = Math.min(z - SAND.z0, SAND.z1 - z);
      for (let i = i0; i <= i1; i++) {
        const x = SAND.x0 + (i + 0.5) * c, px = x - x0, pz = z - z0, t = px * dx + pz * dz;
        let u;
        if (t >= -eps && t <= L + eps) { u = pz * dx - px * dz; if (u > R || u < -R) continue; } else if (prev && t < 0 && px * prev[0] + pz * prev[1] > 0) { // клин на внешней стороне поворота
          const d = Math.hypot(px, pz); if (d > R) continue; u = (pz * dx - px * dz) >= 0 ? d : -d;
        } else continue;
        this.profile(tool, u, out);
        const k = j * this.w + i, wgt = out[1] * smoothstep(EDGE * 0.4, EDGE, Math.min(ez, x - SAND.x0, SAND.x1 - x));
        H[k] += (out[0] + this.noise(i, j) - H[k]) * wgt;
      }
    }
    this.mark(i0, j0, i1, j1);
    this.setFlow(x0, z0, x1, z1, dx, dz, R - 0.04, tool);
    if (tool === 'stick') this.relax([i0, j0, i1, j1], 3);
  }
  private setFlow(x0: number, z0: number, x1: number, z1: number, dx: number, dz: number, R: number, tool: HandTool) {
    const c2 = dx * dx - dz * dz, s2 = 2 * dx * dz, on = tool === 'smooth' ? 0 : tool === 'stick' ? 0.4 : 1;
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / (FLOW * 0.7)));
    const r = Math.max(1, Math.ceil(R / FLOW));
    for (let s = 0; s <= n; s++) {
      const x = x0 + ((x1 - x0) * s) / n, z = z0 + ((z1 - z0) * s) / n, ci = Math.floor((x - SAND.x0) / FLOW), cj = Math.floor((z - SAND.z0) / FLOW);
      for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
        if (i < 0 || j < 0 || i >= this.fw || j >= this.fh || Math.hypot((i + 0.5) * FLOW + SAND.x0 - x, (j + 0.5) * FLOW + SAND.z0 - z) > R) continue;
        const k = (j * this.fw + i) * 3; if (tool === 'stick' && this.flow[k + 2] > 0.5) continue;
        this.flow[k] = c2; this.flow[k + 1] = s2; this.flow[k + 2] = on;
      }
    }
  }
  /** Кольца вокруг эллипса-камня в секторе углов [a0,a1]. others — соседи с кольцами: узор делится по середине. */
  rings(st: Footprint, count: number, a0: number, a1: number, others: Footprint[] = []) {
    const reach = count * TINE, R = Math.max(st.rx, st.rz) + reach + 0.06, cs = Math.cos(st.rot), sn = Math.sin(st.rot);
    const [i0, j0, i1, j1] = this.rect(st.x - R, st.z - R, st.x + R, st.z + R), c = this.cell, span = a1 - a0;
    for (let j = j0; j <= j1; j++) {
      const z = SAND.z0 + (j + 0.5) * c, ez = Math.min(z - SAND.z0, SAND.z1 - z);
      for (let i = i0; i <= i1; i++) {
        const x = SAND.x0 + (i + 0.5) * c, px = x - st.x, pz = z - st.z;
        const d = ellipseDist(px * cs - pz * sn, px * sn + pz * cs, st.rx, st.rz);
        if (d < -0.02 || d > reach + 0.045) continue;
        let a = Math.atan2(pz, px) - a0; a -= Math.floor(a / (Math.PI * 2)) * Math.PI * 2; if (a > span) continue;
        let skip = false;
        for (const o of others) { const oc = Math.cos(o.rot), os = Math.sin(o.rot), qx = x - o.x, qz = z - o.z; if (ellipseDist(qx * oc - qz * os, qx * os + qz * oc, o.rx, o.rz) < d) { skip = true; break; } }
        if (skip) continue;
        const k = j * this.w + i, wgt = (1 - smoothstep(reach, reach + 0.045, d)) * smoothstep(EDGE * 0.4, EDGE, Math.min(ez, x - SAND.x0, SAND.x1 - x));
        const h = d < reach ? AMP * Math.cos((d / TINE) * Math.PI * 2) : AMP;
        this.H[k] += (h + this.noise(i, j) - this.H[k]) * wgt;
      }
    }
    this.mark(i0, j0, i1, j1);
    const [fi0, fj0, fi1, fj1] = [Math.floor((st.x - R - SAND.x0) / FLOW), Math.floor((st.z - R - SAND.z0) / FLOW), Math.ceil((st.x + R - SAND.x0) / FLOW), Math.ceil((st.z + R - SAND.z0) / FLOW)];
    for (let j = Math.max(0, fj0); j <= Math.min(this.fh - 1, fj1); j++) for (let i = Math.max(0, fi0); i <= Math.min(this.fw - 1, fi1); i++) {
      const px = (i + 0.5) * FLOW + SAND.x0 - st.x, pz = (j + 0.5) * FLOW + SAND.z0 - st.z, d = ellipseDist(px * cs - pz * sn, px * sn + pz * cs, st.rx, st.rz);
      let a = Math.atan2(pz, px) - a0; a -= Math.floor(a / (Math.PI * 2)) * Math.PI * 2;
      if (d < 0 || d > reach || a > span) continue;
      const l = Math.hypot(px, pz), tx = -pz / l, tz = px / l, k = (j * this.fw + i) * 3;
      this.flow[k] = tx * tx - tz * tz; this.flow[k + 1] = 2 * tx * tz; this.flow[k + 2] = 1;
    }
  }
  /** Узор на всю площадку, полосой по X: type 'straight' | 'waves' | 'none'. Для плавной анимации зовётся кусками. */
  pattern(type: Pattern, angle: number, xa: number, xb: number) {
    const [i0, , i1] = this.rect(xa, SAND.z0, xb, SAND.z1), c = this.cell, ca = Math.cos(angle), sa = Math.sin(angle);
    for (let j = 0; j < this.h; j++) {
      const z = SAND.z0 + (j + 0.5) * c, ez = Math.min(z - SAND.z0, SAND.z1 - z);
      for (let i = i0; i <= i1; i++) {
        const x = SAND.x0 + (i + 0.5) * c, k = j * this.w + i, along = (x - SAND.cx) * ca + (z - SAND.cz) * sa;
        let u = (z - SAND.cz) * ca - (x - SAND.cx) * sa;
        if (type === 'waves') u += 0.13 * Math.sin((along / 1.5) * Math.PI * 2);
        const h = type === 'none' ? 0 : -AMP * Math.cos((u / TINE) * Math.PI * 2), wgt = smoothstep(EDGE * 0.4, EDGE, Math.min(ez, x - SAND.x0, SAND.x1 - x));
        this.H[k] = h * wgt + this.noise(i, j);
      }
    }
    this.mark(i0, 0, i1, this.h - 1);
    const c2 = Math.cos(2 * angle), s2 = Math.sin(2 * angle);
    for (let i = Math.max(0, Math.floor((xa - SAND.x0) / FLOW)); i < Math.min(this.fw, Math.ceil((xb - SAND.x0) / FLOW)); i++) for (let j = 0; j < this.fh; j++) { const k = (j * this.fw + i) * 3; this.flow[k] = c2; this.flow[k + 1] = s2; this.flow[k + 2] = type === 'none' ? 0 : 1; }
  }
  /** Отпечаток камня: ямка по эллипсу и выдавленный валик. force 0…1. */
  imprint(st: Footprint, force = 1) {
    const w = 0.05 + 0.05 * force, R = Math.max(st.rx, st.rz) + w * 2.4, cs = Math.cos(st.rot), sn = Math.sin(st.rot), c = this.cell;
    const box = this.rect(st.x - R, st.z - R, st.x + R, st.z + R), depth = -0.012 - 0.03 * force, berm = 0.007 + 0.014 * force;
    for (let j = box[1]; j <= box[3]; j++) for (let i = box[0]; i <= box[2]; i++) {
      const px = SAND.x0 + (i + 0.5) * c - st.x, pz = SAND.z0 + (j + 0.5) * c - st.z;
      const d = ellipseDist(px * cs - pz * sn, px * sn + pz * cs, st.rx * 0.93, st.rz * 0.93);
      if (d > w * 2) continue;
      const k = j * this.w + i, n = this.noise(i, j);
      if (d < 0) this.H[k] += (depth * smoothstep(0, -0.05, d) + n * 3 - this.H[k]) * 0.9;
      else { const b = Math.exp(-(((d - w * 0.5) / (w * 0.55)) ** 2)); this.H[k] += (berm * (1 + n * 300) - this.H[k]) * b * 0.85; }
    }
    this.mark(...box); this.relax(box, 14);
  }
  private relax(box: Cells, times: number) { this.relaxing.push({ box, times }); if (this.relaxing.length > 24) this.relaxing.shift(); }
  /** Осыпание: избыток крутизны перетекает к соседу; масса сохраняется. Бюджет ячеек на кадр. */
  settle(budget = 45000) {
    const w = this.w, H = this.H, lim = REPOSE * this.cell;
    while (this.relaxing.length && budget > 0) {
      const r = this.relaxing[0], [i0, j0, i1, j1] = r.box;
      for (let j = Math.max(0, j0); j < Math.min(this.h - 1, j1); j++) for (let i = i0, k = j * w + i0; i < Math.min(w - 1, i1); i++, k++) {
        let d = H[k] - H[k + 1]; if (d > lim) { d = (d - lim) * 0.3; H[k] -= d; H[k + 1] += d; } else if (d < -lim) { d = (-d - lim) * 0.3; H[k] += d; H[k + 1] -= d; }
        d = H[k] - H[k + w]; if (d > lim) { d = (d - lim) * 0.3; H[k] -= d; H[k + w] += d; } else if (d < -lim) { d = (-d - lim) * 0.3; H[k] += d; H[k + w] -= d; }
      }
      this.mark(i0, j0, i1, j1); budget -= (i1 - i0 + 1) * (j1 - j0 + 1);
      if (--r.times <= 0) this.relaxing.shift(); else { this.relaxing.shift(); this.relaxing.push(r); }
    }
  }
  /** Перенести изменённый прямоугольник в half-текстуру. */
  upload() {
    const d = this.dirty; if (!d) return false;
    const [i0, j0, i1, j1] = d, f = THREE.DataUtils.toHalfFloat;
    for (let j = j0; j <= j1; j++) for (let k = j * this.w + i0, e = j * this.w + i1; k <= e; k++) this.half[k] = f(this.H[k]);
    // three считает диапазоны по 4 компонента (RGBA), поэтому для одноканальной текстуры индекс ×4; одна строка — один диапазон
    if (this.ready && j1 - j0 < 160) for (let j = j0; j <= j1; j++) this.texture.addUpdateRange((j * this.w + i0) * 4, (i1 - i0 + 1) * 4);
    else this.texture.clearUpdateRanges();
    this.ready = true; this.texture.needsUpdate = true; this.dirty = null;
    return true;
  }
  snapshot(): FieldSnapshot { return { H: Int8Array.from(this.H, (v) => clamp(Math.round(v / 0.0005), -127, 127)), flow: this.flow.slice(), w: this.w, h: this.h }; }
  restore(s: FieldSnapshot) {
    if (s.w === this.w && s.h === this.h) for (let k = 0; k < this.H.length; k++) this.H[k] = s.H[k] * 0.0005;
    else for (let j = 0, k = 0; j < this.h; j++) for (let i = 0; i < this.w; i++, k++) this.H[k] = s.H[Math.floor((j * s.h) / this.h) * s.w + Math.floor((i * s.w) / this.w)] * 0.0005;
    if (s.flow?.length === this.flow.length) this.flow.set(s.flow);
    this.relaxing.length = 0; this.mark(0, 0, this.w - 1, this.h - 1);
  }
  private flowAt(x: number, z: number) {
    const i = Math.floor((x - SAND.x0) / FLOW), j = Math.floor((z - SAND.z0) / FLOW);
    return i < 0 || j < 0 || i >= this.fw || j >= this.fh ? -1 : (j * this.fw + i) * 3;
  }
  /** Сводка для игры: доля узора, направление, кольца у камней. */
  stats(stones: (Footprint & { id: number })[]): SandStats {
    if (!this.statsDirty && this._stats && this._n === stones.length) return this._stats;
    const f = this.flow; let c = 0, s = 0, n = 0;
    for (let k = 0; k < f.length; k += 3) { const w = f[k + 2]; c += f[k] * w; s += f[k + 1] * w; n += w; }
    const rings = stones.map((st) => {
      let hit = 0; const cs = Math.cos(st.rot), sn = Math.sin(st.rot);
      for (let q = 0; q < 28; q++) {
        const a = (q / 28) * Math.PI * 2, lx = Math.cos(a) * (st.rx + 0.17), lz = Math.sin(a) * (st.rz + 0.17), px = lx * cs + lz * sn, pz = -lx * sn + lz * cs, k = this.flowAt(st.x + px, st.z + pz);
        if (k < 0 || !f[k + 2]) continue;
        const l = Math.hypot(px, pz), tx = -pz / l, tz = px / l;
        if (f[k] * (tx * tx - tz * tz) + f[k + 1] * 2 * tx * tz > 0.62) hit++;
      }
      return { id: st.id, coverage: clamp((hit / 28 - 0.3) / 0.6) }; // прямые линии случайно совпадают примерно в трети точек
    });
    this.statsDirty = false; this._n = stones.length;
    return (this._stats = { raked: n / (this.fw * this.fh), direction: { angle: Math.atan2(s, c) / 2, coherence: n ? Math.hypot(c, s) / n : 0 }, rings });
  }
}
