// decor/props/physics.ts — физика мелочей без Three.js: фурины, эма, сиси-одоси.
import type { Wind } from '../../core/types.ts';
import type { Rng } from '../../core/kit.ts';
// Чистые состояния и шаги, поэтому легко проверить в node.
const G = 9.81, STEP = 1 / 120;

/** Порывистая сила ветра у подвеса: фон почти не двигает, порыв раскачивает (степень скорости + турбулентность). */
export function windForce(strength: number, t: number, phase: number) {
  const turb = 0.5 * Math.sin(t * 1.73 + phase) + 0.42 * Math.sin(t * 4.1 + phase * 2.3) + 0.5 * Math.sin(t * 6.05 + phase * 3.7) * Math.sin(t * 0.63 + phase * 5.1);
  return 0.8 * Math.pow(strength, 1.5) * (0.62 + turb);
}

/** Фурин: купол на коротком шнуре и язычок с бумажной полоской — связанный двойной маятник по двум осям. */
export class ChimeSim {
  /** a — купол, b — язычок: углы и скорости по двум осям. */
  declare phase: number; declare size: number; declare ax: number; declare az: number; declare avx: number; declare avz: number; declare bx: number; declare bz: number; declare bvx: number; declare bvz: number;
  declare yaw: number; declare yawV: number; declare quiet: number; declare acc: number; declare t: number; declare hit: number; declare gap: number; declare reach: number; declare L1: number; declare L2: number;
  constructor(phase: number, size = 1) {
    this.phase = phase; this.size = size;
    this.ax = this.az = this.avx = this.avz = 0; // купол: угол и скорость
    this.bx = this.bz = this.bvx = this.bvz = 0; // язычок
    this.yaw = phase; this.yawV = 0;
    this.quiet = 0; this.acc = 0; this.t = phase * 7; this.hit = 0;
    this.gap = 0.0165 * size; this.reach = 0.072 * size; this.L1 = 0.11 * size; this.L2 = 0.25 * size;
  }
  push(p = 1) { const a = this.t * 3.1; this.bvx += 3.2 * p * Math.cos(a); this.bvz += 2.6 * p * (0.4 + Math.abs(Math.sin(a))); this.avx -= 0.8 * p; }
  /** Возвращает силу удара 0…1 за кадр (0 — тишина). */
  step(dt: number, wind: Wind) {
    this.acc = Math.min(this.acc + dt, 0.07); this.hit = 0;
    while (this.acc >= STEP) { this.acc -= STEP; this._sub(STEP, wind); }
    return this.hit;
  }
  _sub(h: number, w: Wind) {
    this.t += h; this.quiet += h;
    const f = windForce(w.strength, this.t, this.phase), s = windForce(w.strength, this.t * 1.13, this.phase + 2.1) - 0.5 * Math.pow(w.strength, 1.5);
    const fx = f * w.x + s * 0.35 * w.z, fz = f * w.z + s * 0.4 * w.x; // вдоль ветра и поперечный флаттер полоски
    const ddax = -(G / this.L1) * this.ax - 2.2 * this.avx + fx * 5, ddaz = -(G / this.L1) * this.az - 2.2 * this.avz + fz * 5;
    this.avx += ddax * h; this.avz += ddaz * h;
    const k = (this.L1 / this.L2) * 0.18;
    this.bvx += (-(G / this.L2) * this.bx - 0.9 * this.bvx + fx * 24 - k * ddax) * h;
    this.bvz += (-(G / this.L2) * this.bz - 0.9 * this.bvz + fz * 24 - k * ddaz) * h;
    this.ax += this.avx * h; this.az += this.avz * h; this.bx += this.bvx * h; this.bz += this.bvz * h;
    this.yawV += (f * 9 - Math.sin(this.yaw - this.phase) * 3 - this.yawV * 0.8) * h; this.yaw += this.yawV * h;
    // удар язычка о стенку купола
    const rx = (this.bx - this.ax) * this.reach, rz = (this.bz - this.az) * this.reach, d = Math.hypot(rx, rz);
    if (d > this.gap) {
      const nx = rx / d, nz = rz / d, vn = ((this.bvx - this.avx) * nx + (this.bvz - this.avz) * nz) * this.reach;
      if (vn > 0) {
        const j = (1.45 * vn) / this.reach;
        this.bvx -= j * 0.78 * nx; this.bvz -= j * 0.78 * nz; this.avx += j * 0.22 * nx; this.avz += j * 0.22 * nz;
        if (vn > 0.012 && this.quiet > 0.42) { this.hit = Math.max(this.hit, Math.min(1, 0.1 + vn / 0.26)); this.quiet = 0; }
      }
      const e = (d - this.gap) / this.reach; this.bx -= nx * e; this.bz -= nz * e;
    }
  }
}

/** Ряд эма: таблички — маятники на общей жерди, соседи сталкиваются кромками. */
export class EmaSim {
  declare n: number; declare gap: number; declare L: number; declare acc: number; declare t: number; declare quiet: number; declare hitIndex: number; declare hit: number;
  declare x: Float32Array; declare vx: Float32Array; declare z: Float32Array; declare vz: Float32Array; declare yaw: Float32Array; declare vy: Float32Array;
  constructor(n: number, spacing: number, width: number, L = 0.2) {
    this.n = n; this.gap = spacing - width; this.L = L; this.acc = 0; this.t = 3; this.quiet = 0;
    const z = () => new Float32Array(n);
    this.x = z(); this.vx = z(); this.z = z(); this.vz = z(); this.yaw = z(); this.vy = z();
    this.hitIndex = -1; this.hit = 0;
  }
  push(i: number, p = 1) { this.vx[i] += 3 * p; this.vz[i] -= 2.5 * p; this.vy[i] += 3 * p; }
  step(dt: number, w: Wind) {
    this.acc = Math.min(this.acc + dt, 0.07); this.hit = 0; this.hitIndex = -1;
    while (this.acc >= STEP) { this.acc -= STEP; this._sub(STEP, w); }
    return this.hit;
  }
  _sub(h: number, w: Wind) {
    this.t += h; this.quiet += h;
    const K = G / this.L;
    for (let i = 0; i < this.n; i++) {
      const ph = i * 1.37 + (i % 3) * 0.8, f = windForce(w.strength, this.t, ph), g = windForce(w.strength, this.t * 0.93, ph + 4);
      this.vx[i] += (-K * this.x[i] - 1.3 * this.vx[i] + f * w.x * 11) * h;
      this.vz[i] += (-K * this.z[i] - 1.5 * this.vz[i] + (f * w.z + g * 0.5) * 11) * h;
      this.vy[i] += (-34 * this.yaw[i] - 1.6 * this.vy[i] + (f - g) * 16) * h;
      this.x[i] += this.vx[i] * h; this.z[i] += this.vz[i] * h; this.yaw[i] += this.vy[i] * h;
    }
    for (let i = 0; i + 1 < this.n; i++) {
      const over = (this.x[i] - this.x[i + 1]) * this.L - this.gap;
      if (over <= 0) continue;
      const vn = (this.vx[i] - this.vx[i + 1]) * this.L, fix = over / this.L / 2;
      this.x[i] -= fix; this.x[i + 1] += fix;
      if (vn <= 0) continue;
      const j = (vn * 1.4) / this.L / 2; this.vx[i] -= j; this.vx[i + 1] += j;
      this.vy[i] += j * 0.5; this.vy[i + 1] += j * 0.4;
      if (vn > 0.045 && this.quiet > 0.12) { const p = Math.min(1, vn / 0.42); if (p > this.hit) { this.hit = p; this.hitIndex = i; } this.quiet = 0; }
    }
  }
}

/**
 * Сиси-одоси: f — вода в колене (1 ≈ полно), a — угол (плюс — раструб вверх).
 * Хвост тяжелее пустого раструба; вода смещает центр масс вперёд, при наклоне перетекает к краю — срыв, слив, возврат.
 */
export const SHISHI_REST = 0.36, SHISHI_DUMP = -0.52;
export class ShishiSim {
  declare rand: Rng; declare a: number; declare v: number; declare f: number; declare rate: number; declare acc: number; declare pour: number; declare knock: number; declare pouring: boolean; declare poured: boolean; declare armed: boolean;
  constructor(rand: Rng) {
    this.rand = rand; this.a = SHISHI_REST; this.v = 0; this.f = 0.45; this.rate = 0.1; this.acc = 0;
    this.pour = 0; this.pouring = false; this.poured = false; this.knock = 0; this.armed = false;
  }
  /** Доплеснуть воды: качалка перевесит сама. */
  tip() { if (this.a > 0.2) this.f = Math.max(this.f, 0.93); }
  step(dt: number) {
    this.acc = Math.min(this.acc + dt, 0.07); this.knock = 0; this.poured = false;
    while (this.acc >= STEP) { this.acc -= STEP; this._sub(STEP); }
  }
  _sub(h: number) {
    if (this.a > 0.1) this.f += this.rate * h; // струя попадает в раструб только в верхнем положении
    const water = 10 * this.f * (0.45 + 0.35 * this.f + 0.75 * Math.max(0, SHISHI_REST - this.a));
    this.v += ((6 - water) * Math.cos(this.a) - 1.1 * this.v) * h; this.a += this.v * h;
    const tilt = 0.04 - this.a, out = tilt > 0 && this.f > 0.02 ? (0.5 + 5.5 * tilt) * Math.sqrt(this.f) : 0;
    this.f = Math.max(0, this.f - out * h); this.pour = out;
    if (out > 0.5 && !this.pouring) { this.pouring = true; this.poured = true; }
    if (this.a < SHISHI_DUMP) { this.a = SHISHI_DUMP; if (this.v < 0) this.v *= -0.18; }
    if (this.a < 0.1) this.armed = true;
    if (this.a > SHISHI_REST) {
      this.a = SHISHI_REST;
      if (this.v > 0) {
        if (this.armed && this.v > 0.7) { this.knock = Math.min(1, this.v / 3.4); this.armed = false; this.pouring = false; this.rate = 0.088 + this.rand() * 0.034; }
        this.v = this.v > 0.15 ? -this.v * 0.27 : 0;
      }
    }
  }
}
