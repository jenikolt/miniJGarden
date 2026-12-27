// audio/bank-tea.ts — звуки комнаты: струя чая, глоток, посуда о столик, створки сёдзи. Близкие, сухие, с деревянным откликом.
import { alloc, noise, biquad, sweep, mode, bubble, grain, norm, shape, mix, smooth, one, strike, HI, TAU } from './dsp.ts';
import type { Buf, Rand, Recipe, StrikeMode } from './dsp.ts';

/** Короткий отклик деревянной комнаты: несколько ранних отражений, каждое темнее прежнего. */
function room(x: Buf, sr: number, a = 0.3) {
  const wet = x.slice(); biquad(wet, sr, 'lp', 1900, 0.6);
  for (const [ms, k] of [[7.3, 1], [12.1, 0.7], [18.7, 0.5], [27.9, 0.3], [41.3, 0.16]]) mix(x, wet, a * k, Math.round((ms / 1000) * sr));
  return x;
}

/** Глоток: тихий вдох у края чашки, мягкое «гм» горла, на последнем — выдох. Без дрожи и пузырей: они дали бы чавканье. */
function sip(R: Rand, throat: number, last: boolean) {
  const sr = HI, o = alloc(last ? 2 : 1.25, sr);
  const n = noise(Math.round(0.42 * sr), R); sweep(n, sr, (t) => 1150 + 900 * t, 0.9); shape(n, (t) => smooth(t / 0.45) * smooth((1 - t) / 0.3)); mix(o, n, 0.4, Math.round(0.03 * sr));
  const gulp = (t0: number, f0: number, f1: number, a: number, len: number) => { const s = Math.round(t0 * sr), m = Math.round(len * sr); let ph = 0; for (let i = 0; i < m; i++) { const t = i / m; ph += (TAU * f0 * (f1 / f0) ** t) / sr; o[s + i] += (Math.sin(ph) + 0.35 * Math.sin(2 * ph)) * a * smooth(t / 0.3) * smooth((1 - t) / 0.6); } };
  gulp(0.6, throat, throat * 1.35, 0.3, 0.085); gulp(0.7, throat * 1.5, throat * 0.95, 0.24, 0.11);
  const g = noise(Math.round(0.22 * sr), R); biquad(g, sr, 'bp', 520, 0.8); shape(g, (t) => smooth(t / 0.3) * (1 - t) ** 2); mix(o, g, 0.3, Math.round(0.59 * sr));
  if (last) { const h = noise(Math.round(0.85 * sr), R); sweep(h, sr, (t) => 1250 - 450 * t, 0.8); shape(h, (t) => smooth(t / 0.25) * (1 - t) ** 1.6); mix(o, h, 0.3, Math.round(1.02 * sr)); }
  return one(sr, room(o, sr, 0.15), 0.004, 0.08);
}

/** Посуда о дерево: дерево столешницы отвечает низом, тело посуды — коротким звоном. */
function ware(R: Rand, wood: StrikeMode[], body: StrikeMode[], clickF: number, rattle = 0) {
  const sr = HI, o = strike(sr, 0.5, [...wood, ...body], { click: 0.16, clickF, ms: 1.8, R });
  const again = strike(sr, 0.3, [...wood.map(([f, a, d]): StrikeMode => [f * 1.02, a * 0.22, d * 0.7]), ...body.map(([f, a, d]): StrikeMode => [f, a * 0.2, d])], { click: 0.05, clickF, R }); // донце ложится на стол вторым касанием
  mix(o, again, 1, Math.round(R.range(0.036, 0.05) * sr));
  if (rattle) for (const t of [0.028, 0.061]) mode(o, sr, t, 2350 * R.range(0.97, 1.03), rattle * (t < 0.05 ? 1 : 0.5), 0.07); // крышка чайника
  return one(sr, room(o, sr), 0.0012, 0.08);
}
/** Взяли со стола: шорох донца и едва слышное тело. */
function lift(R: Rand, body: StrikeMode[], rubF: number) {
  const sr = HI, o = alloc(0.4, sr), n = noise(Math.round(0.2 * sr), R); sweep(n, sr, (t) => rubF * (1 + 0.5 * t), 0.8); shape(n, (t) => smooth(t / 0.3) * (1 - t) ** 1.7);
  mix(o, n, 0.8); for (const [f, a, d] of body) mode(o, sr, 0.05, f, a, d);
  return one(sr, room(o, sr), 0.004, 0.08);
}

/** Створка по пазу: 1,4 с — гул рамы, шорох дерева с мелкой дрожью, в конце мягкий стук. */
function shoji(R: Rand, f: number, knock: number) {
  const sr = HI, sec = 1.95, run = 1.38, o = alloc(sec, sr), N = Math.round(run * sr);
  const speed = (t: number) => Math.sin(Math.PI * Math.min(1, t)) ** 0.75 * (0.8 + 0.2 * Math.sin(t * 23 + f));
  const hiss = noise(N, R); sweep(hiss, sr, (t) => f * (0.75 + 0.6 * speed(t)), 0.7); shape(hiss, speed); mix(o, hiss, 0.5);
  const low = noise(N, R); biquad(low, sr, 'bp', 175, 1.1); shape(low, speed); mix(o, low, 0.75);
  for (let t = 0.06; t < run - 0.08;) { const v = speed(t / run); grain(o, sr, t, R.log(380, 1500), 0.16 * v * R(), R.range(0.002, 0.005)); t += 0.011 / (0.25 + v) * R.range(0.6, 1.6); } // неровности паза
  const end = strike(sr, 0.4, [[148, 1, 0.13], [236, 0.75, 0.11], [412, 0.4, 0.07], [760, 0.16, 0.04]], { click: 0.1, clickF: 1100, ms: 3, R }); norm(end, 1); mix(o, end, knock, Math.round(run * sr));
  const rustle = noise(Math.round(0.12 * sr), R); biquad(rustle, sr, 'bp', 2100, 0.7); shape(rustle, (t) => (1 - t) ** 3); mix(o, rustle, knock * 0.12, Math.round((run + 0.004) * sr)); // бумага вздрогнула
  return one(sr, room(o, sr, 0.22), 0.01, 0.15);
}

export const TEA_RECIPES: Record<string, Recipe> = {
  // Петля тонкой струи; высоту по мере наполнения ведёт фильтр в tea.ts
  teaStream(R) {
    const sr = HI, sec = 3.7, o = alloc(sec, sr);
    for (let i = 0; i < 620; i++) bubble(o, null, sr, R() * sec, R.log(650, 3000), 0.15 + 0.5 * R() ** 3, 0, 0.12, 2);
    const n = noise(o.length, R); biquad(n, sr, 'bp', 1700, 0.5, true); mix(o, n, 0.2);
    return { sr, ch: [norm(o, 0.8)] };
  },
  teaDrop(R) { const o = alloc(0.25, HI); bubble(o, null, HI, 0.002, 1350, 1, 0, 0.25, 3); return one(HI, room(o, HI, 0.2)); },
  sip1: (R) => sip(R, 172, false), sip2: (R) => sip(R, 158, false), sip3: (R) => sip(R, 185, false), sipLast: (R) => sip(R, 165, true),
  potSet1: (R) => ware(R, [[128, 1, 0.15], [214, 0.75, 0.12], [372, 0.35, 0.07]], [[840, 0.2, 0.17], [1390, 0.1, 0.12]], 1300, 0.05),
  potSet2: (R) => ware(R, [[122, 1, 0.16], [226, 0.7, 0.11], [391, 0.32, 0.07]], [[815, 0.18, 0.18], [1430, 0.11, 0.11]], 1150, 0.035),
  cupSet1: (R) => ware(R, [[292, 0.9, 0.08], [505, 0.5, 0.06]], [[1720, 0.3, 0.055], [2890, 0.14, 0.035]], 2400),
  cupSet2: (R) => ware(R, [[310, 0.9, 0.08], [476, 0.55, 0.06]], [[1650, 0.28, 0.06], [3040, 0.12, 0.032]], 2200),
  potLift: (R) => lift(R, [[840, 0.1, 0.15], [1390, 0.05, 0.1], [214, 0.12, 0.1]], 620),
  cupLift: (R) => lift(R, [[1720, 0.06, 0.05], [310, 0.1, 0.07]], 1150),
  shojiOpen: (R) => shoji(R, 760, 0.62), shojiClose: (R) => shoji(R, 700, 0.8),
};
