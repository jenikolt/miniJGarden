// audio/bank.ts — банк звуков: каждый рецепт один раз считает буфер, дальше голос = дешёвый BufferSource.
import * as D from './dsp.ts';
import { alloc, noise, biquad, sweep, mode, bubble, grain, norm, edges, shape, mix, smooth, TAU } from './dsp.ts';
import type { Buf, Rand } from './dsp.ts';

/** Готовый звук: частота дискретизации и каналы. */
interface Sound { sr: number; ch: Buf[] }
type Recipe = (R: Rand) => Sound;
type StrikeMode = [f: number, a: number, d: number];
type BellPart = [ratio: number, a: number, d: number, beat: number];
type WhistleNote = [t0: number, dur: number, f0: number, f1: number, a: number, trill?: number, depth?: number, curve?: number];
interface StrikeOpts { click?: number; clickF?: number; ms?: number; R: Rand }

const HI = 44100, LO = 22050;
const one = (sr: number, x: Buf, a = 0.0006, b = 0.03, p = 0.9): Sound => ({ sr, ch: [norm(edges(x, sr, a, b), p)] });
export const KOTO_BASES = [50, 55, 60, 65, 70, 75, 80];

/** Удар по дереву/бамбуку/камню: набор мод + щелчок касания. */
function strike(sr: number, sec: number, modes: StrikeMode[], { click = 0.2, clickF = 3000, ms = 2.2, R }: StrikeOpts) {
  const o = alloc(sec, sr);
  for (const [f, a, d] of modes) mode(o, sr, 0, f, a, d);
  const n = noise(Math.round(0.03 * sr), R); biquad(n, sr, 'bp', clickF, 0.7);
  for (let i = 0; i < n.length; i++) n[i] *= Math.exp((-i / sr) * (1000 / ms));
  return mix(o, n, click * 2.2);
}

/** Металл/чаша: каждая мода — пара чуть расстроенных тонов, отсюда живое биение. */
function bell(sr: number, sec: number, f0: number, parts: BellPart[], R: Rand) {
  const o = alloc(sec, sr);
  for (const [ratio, a, d, beat] of parts) { const f = f0 * ratio; mode(o, sr, 0, f - beat / 2, a * 0.58, d); mode(o, sr, R() * 0.0004, f + beat / 2, a * 0.42, d * 0.93); }
  return o;
}

/** Петля ручья: облако пузырьков с «дышащей» плотностью и тихая подложка потока. */
function waterLoop(sec: number, rate: number, fLo: number, fHi: number, bedF: number, bedA: number, R: Rand) {
  const sr = LO, L = alloc(sec, sr), Rr = alloc(sec, sr), count = Math.round(sec * rate);
  const p1 = R() * TAU, p2 = R() * TAU;
  for (let i = 0; i < count; i++) {
    const t = R() * sec, dens = 0.55 + 0.25 * Math.sin((TAU * 3 * t) / sec + p1) + 0.2 * Math.sin((TAU * 7 * t) / sec + p2);
    if (R() > dens) continue;
    const f = R.log(fLo, fHi), a = 0.12 + 0.5 * R() ** 3; // без ярких одиночек: они выдали бы петлю, их роль у живых капель
    bubble(L, Rr, sr, t, f, a * (fLo / f) ** 0.35, R.bi() * 0.8, R.range(0.02, 0.2), R.range(1.2, 2.6));
  }
  for (const c of [L, Rr]) { const n = noise(c.length, R); biquad(n, sr, 'bp', bedF, 0.55, true); biquad(n, sr, 'lp', bedF * 2.2, 0.6, true); mix(c, n, bedA); }
  norm([L, Rr], 0.8);
  return { sr, ch: [L, Rr] };
}

function splash(R: Rand, big: boolean) {
  const sr = HI, sec = big ? 1.3 : 0.9, o = alloc(sec, sr);
  const n = noise(o.length, R); sweep(n, sr, (t: number) => 2600 * Math.exp(-t * 3) + 500, 0.6); shape(n, (t: number) => smooth(t / 0.012) * Math.exp(-t * 11));
  mix(o, n, big ? 0.5 : 0.3);
  bubble(o, null, sr, 0.03, big ? 260 : 420, 0.55, 0, 0.18, 2.4);
  for (let i = 0; i < (big ? 34 : 18); i++) { const t = 0.03 + R() ** 1.8 * (sec - 0.25); bubble(o, null, sr, t, R.log(450, 2400), 0.34 * (1 - t / sec) * R(), 0, 0.14, 2); }
  return one(sr, o, 0.002, 0.12);
}

/** Свистовая песня: список [начало, длит, f0, f1, громкость, трель Гц, глубина]. */
function whistle(sec: number, notes: WhistleNote[]) {
  const sr = HI, o = alloc(sec, sr);
  for (const [t0, dur, f0, f1, a, trill = 0, depth = 0, curve = 1] of notes) {
    const s = Math.round(t0 * sr), n = Math.round(dur * sr); let ph = 0;
    for (let i = 0; i < n && s + i < o.length; i++) {
      const t = i / n, f = f0 * (f1 / f0) ** (t ** curve) * (1 + depth * Math.sin((TAU * trill * i) / sr)); ph += (TAU * f) / sr;
      o[s + i] += (Math.sin(ph) + 0.06 * Math.sin(2 * ph)) * a * smooth(t / 0.12) * smooth((1 - t) / 0.3);
    }
  }
  return one(sr, o, 0.002, 0.03, 0.8);
}

function koto(m: number, R: Rand) {
  const sr = HI, f = D.midi(m), sec = 3.6;
  const x = D.pluck(sr, f, sec, { t60: D.lerp(4.6, 2.2, (m - 50) / 30), bright: 0.42, pick: 0.13, soft: 3000 + f * 2.4, R });
  const body = x.slice(); biquad(body, sr, 'bp', 240, 1.6); const b2 = x.slice(); biquad(b2, sr, 'bp', 620, 1.8);
  mix(x, body, 0.7); mix(x, b2, 0.45);
  const tick = noise(Math.round(0.02 * sr), R); biquad(tick, sr, 'bp', 2600, 0.8); shape(tick, (t: number) => Math.exp(-t * 9)); mix(x, tick, 0.16);
  biquad(x, sr, 'hp', 70, 0.7); shape(x, (t: number) => 1 - smooth((t - 0.6) / 0.4));
  return one(sr, x, 0.0012, 0.05, 0.85);
}

const RECIPES: Record<string, Recipe> = {
  // --- петли среды ---
  brook: (R) => waterLoop(9.1, 55, 480, 2600, 720, 0.10, R), // две петли разной длины не повторяются вместе
  brook2: (R) => waterLoop(7.3, 50, 560, 2300, 860, 0.08, R),
  pondLoop: (R) => waterLoop(8.7, 44, 230, 900, 330, 0.12, R),
  wind(R) {
    const sr = LO, ch = [0, 1].map(() => { const n = noise(9 * sr, R), a = n.slice(); biquad(a, sr, 'lp', 190, 0.6, true); biquad(n, sr, 'bp', 520, 0.45, true); mix(n, a, 1.5); return n; });
    norm(ch, 0.8); return { sr, ch };
  },
  leaves(R) {
    const sec = 6.7, sr = LO, o = alloc(sec, sr);
    for (let i = 0; i < 3000; i++) { const t = R() * sec, clump = 0.35 + 0.65 * Math.sin((TAU * 5 * t) / sec + 1) ** 2; grain(o, sr, t, R.log(1700, 6800), R() ** 3 * clump, R.range(0.0008, 0.005)); }
    const n = noise(o.length, R); biquad(n, sr, 'bp', 3400, 0.5, true);
    for (let i = 0; i < n.length; i++) n[i] *= 0.6 + 0.4 * Math.sin((TAU * 11 * i) / n.length); mix(o, n, 0.10);
    biquad(o, sr, 'lp', 6500, 0.6, true);
    return { sr, ch: [norm(o, 0.8)] };
  },
  grit(R) {
    const sec = 5.3, sr = 32000, o = alloc(sec, sr);
    for (let i = 0; i < 11000; i++) grain(o, sr, R() * sec, R.log(1300, 7200), 0.06 + R() ** 4, R.range(0.0002, 0.0011));
    biquad(o, sr, 'hp', 500, 0.6, true);
    return { sr, ch: [norm(o, 0.85)] };
  },
  hiss(R) {
    const sec = 7.1, sr = HI, n = noise(Math.round(sec * sr), R), slow = alloc(sec, sr);
    let v = 0, tgt = 0; const N = n.length;
    for (let i = 0; i < N; i++) { if (i % 900 === 0) tgt = R(); v += (tgt - v) * 0.002; slow[i] = 0.62 + 0.6 * v; }
    const X = 4000; for (let i = 0; i < X; i++) slow[N - X + i] = D.lerp(slow[N - X + i], slow[0], i / X);
    for (let i = 0; i < N; i++) n[i] *= slow[i];
    biquad(n, sr, 'lp', 4800, 0.5, true); biquad(n, sr, 'hp', 260, 0.6, true);
    return { sr, ch: [norm(n, 0.85)] };
  },
  // Гладкий тон ре малой октавы: все частоты кратны 1/8 Гц — петля точно сходится.
  tone(R) {
    const sr = LO, sec = 8, o = alloc(sec, sr), N = o.length;
    for (const [k, a] of [[1, 1], [2, 0.42], [3, 0.2], [4, 0.09], [5, 0.05], [6, 0.025]]) for (const d of [-1, 0, 1]) {
      const f = Math.round(146.83 * k * 8 + d * (k > 2 ? 2 : 1)) / 8, w = (TAU * f) / sr, p = R() * TAU, c = 2 * Math.cos(w); let y1 = Math.sin(p - w), y2 = Math.sin(p - 2 * w);
      for (let i = 0; i < N; i++) { const y = c * y1 - y2; y2 = y1; y1 = y; o[i] += y * a * (d < 0 ? 0.15 : d ? 0.09 : 0.7); }
    }
    return { sr, ch: [norm(o, 0.8)] };
  },
  breath(R) { const sr = LO, n = noise(5 * sr, R); return { sr, ch: [norm(n, 0.8)] }; },

  // --- сиси-одоси ---
  knock1: (R) => one(HI, strike(HI, 0.55, [[392, 1, 0.2], [418, 0.45, 0.15], [806, 0.5, 0.1], [1270, 0.36, 0.07], [2140, 0.2, 0.04], [178, 0.45, 0.13]], { click: 0.3, clickF: 2100, R })),
  knock2: (R) => one(HI, strike(HI, 0.55, [[384, 1, 0.22], [431, 0.4, 0.14], [776, 0.55, 0.11], [1330, 0.3, 0.06], [2010, 0.22, 0.045], [172, 0.5, 0.14]], { click: 0.24, clickF: 1800, R })),
  pour(R) {
    const sr = HI, sec = 2.3, o = alloc(sec, sr);
    for (let i = 0; i < 260; i++) { const t = R() ** 1.35 * (sec - 0.15), e = smooth(t / 0.18) * (1 - t / sec) ** 0.9; bubble(o, null, sr, t, R.log(380, 1900) * (1 + 0.35 * t), e * (0.12 + R() ** 3), 0, 0.12, 2); }
    const n = noise(o.length, R); sweep(n, sr, (t: number) => 900 + 500 * t, 0.7); shape(n, (t: number) => smooth(t / 0.1) * (1 - t) ** 2); mix(o, n, 0.28);
    return one(sr, o, 0.004, 0.2, 0.8);
  },
  drip(R) { const o = alloc(0.3, HI); bubble(o, null, HI, 0.002, 760, 1, 0, 0.3, 4); bubble(o, null, HI, 0.06, 1180, 0.35, 0, 0.2, 3); return one(HI, o); },

  // --- кромка крыши ---
  furin: (R) => one(HI, bell(HI, 3.4, 1174.66, [[1, 1, 3.0, 1.7], [2.32, 0.42, 1.7, 3.1], [2.78, 0.16, 1.3, 2.3], [4.21, 0.2, 0.8, 5], [6.53, 0.08, 0.35, 7]], R), 0.0015, 0.3, 0.8),
  ema1: (R) => one(HI, strike(HI, 0.16, [[720, 0.8, 0.05], [1490, 1, 0.04], [2380, 0.55, 0.025], [3550, 0.25, 0.015]], { click: 0.35, clickF: 2600, ms: 1.2, R })),
  ema2: (R) => one(HI, strike(HI, 0.16, [[640, 0.9, 0.055], [1310, 0.9, 0.04], [2650, 0.5, 0.022], [3900, 0.2, 0.014]], { click: 0.3, clickF: 2300, ms: 1.4, R })),
  culm: (R) => one(HI, strike(HI, 0.3, [[265, 1, 0.13], [540, 0.6, 0.09], [980, 0.35, 0.05], [1720, 0.15, 0.03]], { click: 0.12, clickF: 1500, R })),

  // --- песок и камни ---
  lift(R) {
    const sr = HI, o = alloc(0.5, sr), n = noise(o.length, R); sweep(n, sr, (t: number) => 700 + 1500 * t, 0.6); shape(n, (t: number) => smooth(t / 0.16) * (1 - t) ** 2.4);
    for (let i = 0; i < 150; i++) { const t = 0.05 + R() ** 1.5 * 0.36; grain(o, sr, t, R.log(1500, 5200), 0.3 * R() ** 2, 0.0007); }
    return one(sr, mix(o, n, 1), 0.004, 0.08);
  },
  place(R) {
    const sr = HI, sec = 0.7, o = alloc(sec, sr); let ph = 0;
    for (let i = 0; i < o.length; i++) { const t = i / sr; ph += (TAU * (92 + 95 * Math.exp(-t * 34))) / sr; o[i] = (Math.sin(ph) + 0.35 * Math.sin(2.02 * ph)) * Math.exp(-t * 15) * smooth(t / 0.004); }
    const n = noise(o.length, R); sweep(n, sr, (t: number) => 420 + 1100 * Math.exp(-t * 14), 0.6); shape(n, (t: number) => smooth(t / 0.01) * Math.exp(-t * 15)); mix(o, n, 0.75);
    mode(o, sr, 0, 236, 0.42, 0.17); mode(o, sr, 0, 371, 0.26, 0.11); // корпус удара: слышен и на динамике телефона
    for (let i = 0; i < 170; i++) { const t = 0.015 + R() ** 2.4 * 0.5; grain(o, sr, t, R.log(1200, 4600), 0.17 * (1 - t / sec) * R() ** 2, 0.0008); }
    return one(sr, o, 0.001, 0.12);
  },
  clack1: (R) => one(HI, strike(HI, 0.22, [[930, 0.8, 0.07], [1760, 1, 0.05], [2930, 0.6, 0.035], [4410, 0.3, 0.02], [310, 0.4, 0.06]], { click: 0.3, clickF: 3300, ms: 1, R })),
  clack2: (R) => one(HI, strike(HI, 0.22, [[1040, 0.9, 0.06], [1950, 0.9, 0.05], [3210, 0.5, 0.03], [4830, 0.25, 0.018], [280, 0.5, 0.07]], { click: 0.26, clickF: 2900, ms: 1, R })),
  bush(R) {
    const sr = HI, o = alloc(0.75, sr);
    for (let i = 0; i < 420; i++) { const t = R() ** 1.3 * 0.6; grain(o, sr, t, R.log(1500, 6000), 0.7 * R() ** 3 * smooth(t / 0.05) * (1 - t / 0.6), R.range(0.0008, 0.004)); }
    mode(o, sr, 0.07, 145, 0.5, 0.16); mode(o, sr, 0.07, 262, 0.22, 0.09);
    return one(sr, o, 0.002, 0.1);
  },
  reset(R) {
    const sr = HI, sec = 3.8, o = noise(Math.round(sec * sr), R); // длинный выдох: разравнивание
    sweep(o, sr, (t: number) => 420 + 1500 * Math.sin(Math.PI * t ** 0.7) ** 2, 0.55); shape(o, (t: number) => smooth(t / 0.24) * (1 - smooth((t - 0.3) / 0.7)));
    const g = alloc(sec, sr); for (let i = 0; i < 2600; i++) { const t = R() * 3.3; grain(g, sr, t, R.log(1500, 5000), 0.2 * R() ** 3 * Math.sin((Math.PI * t) / 3.5) ** 2, 0.0007); }
    norm(o, 0.8); return one(sr, mix(o, g, 1), 0.01, 0.3, 0.8);
  },

  // --- живность ---
  splash1: (R) => splash(R, false),
  splash2: (R) => splash(R, true),
  plop(R) {
    const sr = HI, o = alloc(0.8, sr); bubble(o, null, sr, 0.03, 330, 1, 0, 0.42, 5.5); bubble(o, null, sr, 0.1, 620, 0.35, 0, 0.3, 4);
    const n = noise(Math.round(0.12 * sr), R); biquad(n, sr, 'bp', 1500, 0.7); shape(n, (t: number) => smooth(t / 0.05) * (1 - t) ** 3); mix(o, n, 0.4);
    for (let i = 0; i < 9; i++) bubble(o, null, sr, 0.14 + R() * 0.45, R.log(600, 1900), 0.13 * R(), 0, 0.15, 2.5);
    return one(sr, o, 0.001, 0.1);
  },
  purr(R) {
    const sr = LO, sec = 4.2, o = alloc(sec, sr); let t = 0.02;
    while (t < sec - 0.12) { // выдох и вдох звучат по-разному
      const ph = (t / 2.1) % 1, out = ph < 0.55, u = out ? ph / 0.55 : (ph - 0.55) / 0.45, e = Math.sin(Math.PI * clampU(u)) ** 0.6 * (out ? 1 : 0.62);
      mode(o, sr, t, (out ? 172 : 205) * R.range(0.94, 1.06), e * 0.6, 0.05); mode(o, sr, t, (out ? 330 : 390) * R.range(0.93, 1.07), e * 0.5, 0.035); mode(o, sr, t, 610 * R.range(0.9, 1.1), e * 0.22, 0.02);
      t += (1 / (out ? 25 : 28)) * R.range(0.96, 1.04);
    }
    const n = noise(o.length, R); biquad(n, sr, 'bp', 480, 0.6); shape(n, (x: number) => 0.05 * (0.4 + Math.abs(Math.sin(x * TAU)))); mix(o, n, 1);
    biquad(o, sr, 'lp', 1100, 0.6); biquad(o, sr, 'hp', 70, 0.6); return one(sr, shape(o, (x: number) => smooth(x / 0.08) * smooth((1 - x) / 0.14)), 0.01, 0.2);
  },
  meow(R) {
    const sr = LO, sec = 0.78, o = alloc(sec, sr); let ph = 0;
    for (let i = 0; i < o.length; i++) {
      const t = i / o.length, f0 = 470 + 210 * Math.sin(Math.PI * t ** 0.62) - 110 * t + 5 * Math.sin(t * 34); ph += (TAU * f0) / sr;
      const open = Math.sin(Math.PI * clampU(t * 1.05)) ** 0.8, F1 = 430 + 520 * open, F2 = 2300 - 1050 * smooth(t * 1.35), F3 = 3300; let v = 0;
      for (let k = 1; k * f0 < 5200; k++) { const f = k * f0, r = (F: number, b: number) => 1 / (1 + ((f - F) / b) ** 2); v += Math.sin(ph * k) * (r(F1, 190) + 0.5 * r(F2, 260) + 0.14 * r(F3, 350) + 0.02) / k ** 0.35; }
      o[i] = v * smooth(t / 0.16) * smooth((1 - t) / 0.42);
    }
    const n = noise(o.length, R); biquad(n, sr, 'bp', 2100, 0.8); shape(n, (t: number) => 0.05 * Math.sin(Math.PI * t)); mix(o, n, 1);
    return one(sr, o, 0.006, 0.05);
  },
  // угуису: долгое «хооо» и росчерк «хокэкё»
  uguisu: () => whistle(2.1, [[0, 1.02, 1480, 1500, 0.5], [1.1, 0.13, 2100, 3050, 0.8], [1.26, 0.12, 3300, 2350, 0.9], [1.4, 0.34, 2500, 1750, 0.75, 0, 0, 0.6]]),
  tit: () => whistle(1.5, [0, 1, 2].flatMap((i): WhistleNote[] => [[i * 0.42, 0.11, 4300, 4150, 0.7 - i * 0.12], [i * 0.42 + 0.15, 0.17, 3250, 3150, 0.75 - i * 0.12]])),
  robin: () => whistle(1.7, [[0, 0.09, 2900, 3400, 0.5], [0.14, 0.12, 3500, 2700, 0.6], [0.32, 0.5, 2850, 3000, 0.5, 21, 0.05], [0.9, 0.1, 3300, 3800, 0.4], [1.04, 0.32, 3500, 2500, 0.5, 14, 0.03]]),
  dove: () => { const b = whistle(2.4, [[0, 0.2, 520, 500, 0.5], [0.3, 0.2, 530, 505, 0.55], [0.62, 0.5, 455, 430, 0.8, 17, 0.02], [1.24, 0.6, 440, 415, 0.7, 15, 0.015]]); return b; },
  owl: () => whistle(2.6, [[0, 0.42, 335, 325, 0.8, 0, 0], [0.62, 0.22, 330, 322, 0.5], [0.95, 1.15, 345, 310, 0.75, 9, 0.012]]),
  suzumushi(R) { // колокольчиковый сверчок: «риин-риин»
    const sr = HI, sec = 2.6, o = alloc(sec, sr);
    for (let i = 0; i < o.length; i++) {
      const s = i / sr, u = (s % 0.86) / 0.86, e = smooth(u / 0.35) * smooth((1 - u) / 0.3) * (s < 2.58 ? 1 : 0);
      o[i] = (Math.sin(TAU * 3850 * s) + 0.5 * Math.sin(TAU * 3893 * s)) * e * (0.62 + 0.38 * Math.sin(TAU * 31 * s));
    }
    return one(sr, o, 0.01, 0.06, 0.7);
  },
  korogi(R) { // полевой сверчок: «коро-коро-ри»
    const sr = HI, o = alloc(1.05, sr);
    for (let k = 0; k < 13; k++) { const s = Math.round((0.01 + k * 0.074) * sr), n = Math.round(0.05 * sr), f = 3150 + 55 * Math.sin(k); for (let i = 0; i < n; i++) { const t = i / n; o[s + i] += Math.sin((TAU * f * (1 - 0.03 * t) * i) / sr) * Math.sin(Math.PI * t) ** 2 * smooth((k + 2) / 5) * smooth((14 - k) / 5); } }
    return one(sr, o, 0.004, 0.03, 0.7);
  },

  // --- фонарь, интерфейс, чаши ---
  flame(R) {
    const sr = LO, sec = 1.1, o = noise(Math.round(sec * sr), R); sweep(o, sr, (t: number) => 260 + 620 * Math.sin(Math.PI * t ** 0.6), 0.7);
    return one(sr, shape(o, (t: number) => smooth(t / 0.22) * (1 - t) ** 2 * (1 + 0.25 * Math.sin(t * 60))), 0.01, 0.1);
  },
  tick: (R) => one(HI, strike(HI, 0.12, [[1180, 1, 0.045], [2050, 0.5, 0.03], [610, 0.4, 0.05]], { click: 0.12, clickF: 2200, ms: 1.2, R })),
  paper(R) {
    const sr = HI, sec = 0.34, o = noise(Math.round(sec * sr), R); sweep(o, sr, (t: number) => 1100 + 1500 * t, 0.6); shape(o, (t: number) => smooth(t / 0.3) * smooth((1 - t) / 0.55) * (0.75 + 0.25 * Math.sin(t * 90)));
    return one(sr, o, 0.004, 0.05);
  },
  bowl: (R) => one(HI, bell(HI, 6, 293.66, [[1, 1, 6.2, 0.5], [2.74, 0.42, 4.2, 1.1], [5.1, 0.14, 2.3, 2.1], [8.1, 0.045, 1, 3]], R), 0.004, 0.8, 0.85),
  rin: (R) => { const x = bell(HI, 8, 587.33, [[1, 1, 8.5, 0.8], [2.71, 0.5, 5.5, 1.6], [5.03, 0.2, 3, 2.7], [7.9, 0.07, 1.3, 4], [0.5, 0.3, 7, 0.4]], R); return one(HI, x, 0.003, 1.2, 0.85); },
};
const clampU = (v: number) => Math.min(1, Math.max(0, v));
for (const m of KOTO_BASES) RECIPES['koto' + m] = (R) => koto(m, R);

export function createBank(actx: BaseAudioContext, R: Rand) {
  const map = new Map<string, AudioBuffer>();
  return {
    names: Object.keys(RECIPES),
    has: (n: string) => map.has(n),
    get(name: string) {
      let b = map.get(name);
      if (!b) {
        const { sr, ch } = RECIPES[name](R);
        b = actx.createBuffer(ch.length, ch[0].length, sr);
        ch.forEach((c, i) => { if (b!.copyToChannel as AudioBuffer['copyToChannel'] | undefined) b!.copyToChannel(c, i); else b!.getChannelData(i).set(c); });
        map.set(name, b);
      }
      return b;
    },
  };
}
