// audio/dsp.ts — чистая математика синтеза над Float32Array: фильтры, моды, пузырьки, струна. Без Web Audio.
export const TAU = Math.PI * 2;
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const midi = (m: number) => 440 * 2 ** ((m - 69) / 12);
export const smooth = (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x); };

/** Моно-буфер отсчётов. */
export type Buf = Float32Array<ArrayBuffer>;
export interface Rand { (): number; range(a: number, b: number): number; log(a: number, b: number): number; pick<T>(arr: readonly T[]): T; bi(): number }

/** Быстрый генератор случайных чисел (mulberry32). */
export function makeRand(seed = 1): Rand {
  let s = seed >>> 0 || 1;
  const f = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (a: number, b: number) => a + (b - a) * f();
  f.log = (a: number, b: number) => a * (b / a) ** f();
  f.pick = <T>(arr: readonly T[]): T => arr[Math.floor(f() * arr.length)];
  f.bi = () => f() * 2 - 1;
  return f;
}

export const alloc = (sec: number, sr: number) => new Float32Array(Math.round(sec * sr));
export function noise(n: number, R: () => number) { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = R() * 2 - 1; return o; }

/** Биквад RBJ на месте. loop — два прохода по кругу: установившийся режим, стык петли бесшовный. */
export function biquad(x: Buf, sr: number, type: 'lp' | 'hp' | 'bp', f: number, q = 0.707, loop = false) {
  const w = (TAU * Math.min(f, sr * 0.47)) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
  let b0, b1, b2;
  if (type === 'lp') { b1 = (1 - c) / a0; b0 = b2 = b1 / 2; } else if (type === 'hp') { b1 = -(1 + c) / a0; b0 = b2 = -b1 / 2; } else { b0 = al / a0; b1 = 0; b2 = -b0; }
  const a1 = (-2 * c) / a0, a2 = (1 - al) / a0, n = x.length;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  if (loop) for (let i = Math.max(0, n - Math.round(sr * 0.5)); i < n; i++) { const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; }
  for (let i = 0; i < n; i++) { const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
  return x;
}

/** Фильтр с переменной частотой (SVF): fc(t 0..1) → Гц. type: lp | bp. */
export function sweep(x: Buf, sr: number, fc: (t: number) => number, q = 0.8, type: 'lp' | 'bp' = 'bp') {
  let lp = 0, bp = 0, g = 0, k = 1 / q, a1 = 0, a2 = 0;
  const n = x.length;
  for (let i = 0; i < n; i++) {
    if ((i & 31) === 0) { g = Math.tan((Math.PI * Math.min(fc(i / n), sr * 0.45)) / sr); a1 = 1 / (1 + g * (g + k)); a2 = g * a1; }
    const v3 = x[i] - lp, v1 = a1 * bp + a2 * v3, v2 = lp + g * v1;
    bp = 2 * v1 - bp; lp = 2 * v2 - lp;
    x[i] = type === 'lp' ? v2 : v1 * k;
  }
  return x;
}

/** Затухающая мода (резонатор-рекурсия), старт с нуля синуса. d — время спада до −60 дБ, c. */
export function mode(out: Buf, sr: number, t0: number, f: number, a: number, d: number) {
  if (f > sr * 0.46) return out;
  const r = 10 ** (-3 / (d * sr)), w = (TAU * f) / sr, k1 = 2 * r * Math.cos(w), k2 = -r * r;
  const s = Math.round(t0 * sr), e = Math.min(out.length, s + Math.round(d * 1.25 * sr));
  let y1 = 0, y2 = (-a * Math.sin(w)) / r;
  for (let i = s; i < e; i++) { const y = k1 * y1 + k2 * y2; out[i] += y; y2 = y1; y1 = y; }
  return out;
}

/** Пузырёк воздуха в воде: короткий синус с подъёмом тона. L/R — запись по кругу для петель. */
export function bubble(L: Buf, R: Buf | null, sr: number, t0: number, f: number, a: number, pan = 0, rise = 0.12, stretch = 1) {
  const d = (0.13 * f + 0.0072 * f ** 1.5) / stretch, n = Math.min(L.length, Math.round((6.2 / d) * sr)), s = Math.round(t0 * sr), len = L.length;
  const gl = a * Math.sqrt(0.5 - pan * 0.5), gr = a * Math.sqrt(0.5 + pan * 0.5), att = Math.max(4, sr * 0.0007);
  let ph = 0, env = 1; const dec = Math.exp(-d / sr);
  for (let i = 0; i < n; i++) {
    ph += (TAU * f * (1 + rise * (i / sr) * d)) / sr; env *= dec;
    const v = Math.sin(ph) * env * Math.min(1, i / att), j = (s + i) % len;
    if (R) { L[j] += v * gl; R[j] += v * gr; } else L[j] += v * a;
  }
}

/** Крупинка: короткий резонансный щелчок песка. По кругу. */
export function grain(out: Buf, sr: number, t0: number, f: number, a: number, tau: number) {
  const n = Math.round(tau * 6 * sr), s = Math.round(t0 * sr), w = (TAU * f) / sr, len = out.length, dec = Math.exp(-1 / (tau * sr));
  let e = a; for (let i = 0; i < n; i++) { e *= dec; out[(s + i) % len] += Math.sin(w * i) * e; }
}

export interface PluckOpts { t60?: number; bright?: number; pick?: number; soft?: number; R: () => number }
/** Струна Карплуса–Стронга: точная настройка всепропускающим звеном, место щипка — гребёнка. */
export function pluck(sr: number, f: number, sec: number, { t60 = 3, bright = 0.5, pick = 0.12, soft = 5200, R }: PluckOpts) {
  const n = Math.round(sec * sr), out = new Float32Array(n), s = lerp(0.5, 0.12, bright);
  const D = sr / f - s, L = Math.floor(D - 0.2), fr = D - L, C = (1 - fr) / (1 + fr), g = 10 ** (-3 / (f * t60));
  const ex = noise(L, R); biquad(ex, sr, 'lp', soft, 0.6, true);
  let mean = 0; for (let i = 0; i < L; i++) mean += ex[i] / L;
  const p = Math.max(1, Math.round(L * pick)), line = new Float32Array(L);
  for (let i = 0; i < L; i++) line[i] = ex[i] - mean - 0.85 * (ex[(i - p + L) % L] - mean);
  let j = 0, prev = 0, ax = 0, ay = 0;
  for (let i = 0; i < n; i++) {
    const x = line[j]; out[i] = x;
    const v = g * ((1 - s) * x + s * prev); prev = x;
    const y = C * v + ax - C * ay; ax = v; ay = y;
    line[j] = y; if (++j === L) j = 0;
  }
  return out;
}

export function peak(...chs: Buf[]) { let m = 0; for (const c of chs) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (v > m) m = v; } return m; }
export function norm<T extends Buf | Buf[]>(chs: T, p = 0.9): T { const list: Buf[] = Array.isArray(chs) ? chs : [chs], k = p / (peak(...list) || 1); for (const c of list) for (let i = 0; i < c.length; i++) c[i] *= k; return chs; }
/** Плавные края: защита от щелчков. */
export function edges(x: Buf, sr: number, a = 0.0008, b = 0.03) {
  const na = Math.round(a * sr), nb = Math.min(x.length, Math.round(b * sr)), n = x.length;
  for (let i = 0; i < na; i++) x[i] *= i / na;
  for (let i = 0; i < nb; i++) x[n - 1 - i] *= i / nb;
  return x;
}
export function shape(x: Buf, fn: (t: number) => number) { const n = x.length; for (let i = 0; i < n; i++) x[i] *= fn(i / n); return x; }
export function mix(dst: Buf, src: Buf, a = 1, off = 0) { const n = Math.min(src.length, dst.length - off); for (let i = 0; i < n; i++) dst[off + i] += src[i] * a; return dst; }

/** Импульс открытого сада: редкие отражения от дома и ограды, затем короткий тёмный шлейф. */
export function gardenImpulse(sr: number, sec: number, R: () => number) {
  const n = Math.round(sec * sr), chs = [new Float32Array(n), new Float32Array(n)];
  chs.forEach((c, k) => {
    const raw = noise(n, R);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n, sec1 = i / sr, a = 0.62 * Math.exp(-sec1 * 9) + 0.05; // верх гаснет раньше низа
      lp += a * (raw[i] - lp);
      c[i] = lp * 10 ** ((-3 * sec1) / (sec * 0.92)) * smooth((sec1 - 0.012) / 0.05) * (1 - smooth((t - 0.85) / 0.15)) * 0.16;
    }
    for (const [ms, a] of [[17, 0.4], [29, 0.3], [41, 0.26], [58, 0.2], [83, 0.14]]) {
      const at = Math.round(((ms + (k ? 2.7 : 0) + R() * 3) / 1000) * sr);
      for (let i = 0; i < 40; i++) c[at + i] += (R() * 2 - 1) * a * Math.exp(-i / 9) * 0.45;
    }
    biquad(c, sr, 'hp', 170, 0.6);
  });
  let e = 0; for (const c of chs) for (let i = 0; i < n; i++) e += c[i] * c[i];
  const k = 1 / Math.sqrt(e / 2); for (const c of chs) for (let i = 0; i < n; i++) c[i] *= k; // единичная энергия
  return chs;
}

/** Готовый звук: частота дискретизации и каналы. */
export interface Sound { sr: number; ch: Buf[] }
export type Recipe = (R: Rand) => Sound;
export type StrikeMode = [f: number, a: number, d: number];
export interface StrikeOpts { click?: number; clickF?: number; ms?: number; R: Rand }
export const HI = 44100, LO = 22050;
export const one = (sr: number, x: Buf, a = 0.0006, b = 0.03, p = 0.9): Sound => ({ sr, ch: [norm(edges(x, sr, a, b), p)] });

/** Удар по дереву/бамбуку/камню: набор мод + щелчок касания. */
export function strike(sr: number, sec: number, modes: StrikeMode[], { click = 0.2, clickF = 3000, ms = 2.2, R }: StrikeOpts) {
  const o = alloc(sec, sr);
  for (const [f, a, d] of modes) mode(o, sr, 0, f, a, d);
  const n = noise(Math.round(0.03 * sr), R); biquad(n, sr, 'bp', clickF, 0.7);
  for (let i = 0; i < n.length; i++) n[i] *= Math.exp((-i / sr) * (1000 / ms));
  return mix(o, n, click * 2.2);
}
