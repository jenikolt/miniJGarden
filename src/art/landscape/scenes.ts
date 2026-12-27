// art/landscape/scenes.ts — три композиции дальнего плана. Азимут 0 — прямо из-за столика, плюс — влево; высоты в градусах от глаз.
import type * as THREE from 'three';
import { ATLAS } from './atlas.ts';
import { LandBuilder, LAKE, crowns, waves } from './builder.ts';
import type { PictureOpts } from './builder.ts';
import { rng, smoothstep } from '../../core/kit.ts';

const D = Math.PI / 180;
/** Угол гребня (от +X к +Z) → азимут, −180..180. */
const azOf = (a: number) => { const d = 90 - a / D; return ((((d + 180) % 360) + 360) % 360) - 180; };
const bump = (x: number, c: number, w: number) => Math.exp(-(((x - c) / w) ** 2));
/** Точка картинки (доли от левого верха) → азимут и высота для дыма и огней. */
function spot(b: LandBuilder, o: PictureOpts, aspect: number, x: number, y: number) {
  const w = 2 * o.r * Math.tan((o.w * D) / 2), X = ((o.flip ? 1 - x : x) - 0.5) * w, r = Math.hypot(o.r, X);
  return { az: o.az - Math.atan(X / o.r) / D, r: r * 0.985, el: Math.atan(Math.tan((o.el ?? 0) * D) * (o.r / r) + ((1 - y) * w * aspect) / r) / D };
}

/** «Горы в тумане»: скалы с соснами встают из моря облаков, пагода на уступе. */
export function mistScene(): THREE.BufferGeometry {
  const b = new LandBuilder(), A = ATLAS.mist, base = -2.5, m = waves(5, [7, 13, 22, 31]), w1 = waves(21, [5, 9, 14, 23, 37]), w2 = waves(33, [4, 7, 12, 19, 33]);
  b.ridge(172, 0.98, 360, base, (a) => 14 + 7 * m(a) + 3 * m(a * 3) + 26 * Math.max(0, 1 - Math.abs(azOf(a) - 201 + (azOf(a) < 0 ? 360 : 0)) / 15) ** 1.6);
  b.ridge(118, 0.72, 1000, base, (a) => 7 + 8 * w1(a) + 1.1 * w1(a * 5) + 0.35 * w1(a * 17));
  // дальние скалы: те же вершины, но в дымке и под другими углами
  const L: [number, number, number, number] = [0, 0, 0.58, 1], R: [number, number, number, number] = [0.555, 0.18, 1, 1];
  const rock = (az: number, r: number, w: number, el: number, dep: number, part: typeof L, flip = false) => b.picture(A.peaks, { az, r, w, el, dep, part, flip, fog: 0.42, side: 0.07 });
  rock(-20, 150, 13, -4, 0.74, L, true); rock(31, 146, 12, -4, 0.72, R); rock(62, 140, 17, -5, 0.62, L); rock(96, 150, 15, -4, 0.7, R, true); rock(-52, 145, 16, -5, 0.68, L); rock(-92, 150, 14, -4, 0.72, R); rock(140, 140, 20, -4, 0.6, L, true); rock(-140, 145, 18, -4, 0.66, R, true);
  b.mist(-180, 180, 135, -5, 4.2, 0.7, 0.13, 0.6);
  b.birds(6, 105, 11, 7, 1.7, 1.1);
  rock(13, 112, 16.5, -6, 0.36, L); rock(78, 105, 18, -6, 0.4, R); rock(-70, 110, 20, -6.5, 0.42, L, true);
  b.ridge(82, 0.45, 1000, base, (a) => { const h = 9 * (w2(a) - 0.12); return h <= 0 ? 0 : h + smoothstep(0, 2, h) * (0.6 * w2(a * 7) + 0.3 * w2(a * 19)); });
  b.mist(-180, 180, 92, -6, 2.6, 0.72, 0.47, 0.35);
  const near: PictureOpts = { az: -4, r: 78, w: 13.5, el: -6, dep: 0.2, part: R, flip: true, fog: 0.36, side: 0.07 }; b.picture(A.peaks, near);
  for (const [x, y, s] of [[0.73, 0.52, 0.1], [0.70, 0.525, 0.35], [0.765, 0.53, 0.6], [0.785, 0.47, 0.75]] as const) { const p = spot(b, near, (998 * 0.82) / (1536 * 0.445), x, y); b.light(p.az, p.r, p.el, 1.15, 0.6, { seed: s }); }
  b.mist(-60, 70, 62, -7, 0.4, 0.75, 0.71, 0.2);
  // ближние камни с соснами у самой кромки облаков
  b.picture(A.islet, { az: 22, r: 52, w: 6.5, el: -5.6, dep: 0.08, fog: 0.4, face: true }); b.picture(A.islet, { az: 60, r: 48, w: 9, el: -6.5, dep: 0.08, fog: 0.4, face: true, flip: true }); b.picture(A.pine, { az: 102, r: 50, w: 9, el: -6, dep: 0.06, fog: 0.4, face: true, flip: true, move: -0.05 });
  b.mist(-180, 180, 44, -9, -1.8, 0.7, 0.29, 0.1);
  return b.build();
}

/** «Озеро и Фудзи»: гора над водой, рыбацкая деревня, тории, лодка; вечером огни и плывущие фонарики. */
export function lakeScene(): THREE.BufferGeometry {
  const b = new LandBuilder(), A = ATLAS.lake, R = rng(77), base = LAKE.y + LAKE.slope * (LAKE.shore - LAKE.flat);
  const m = waves(12, [5, 8, 13, 21]), w1 = waves(29, [4, 7, 11, 17, 29]), w2 = waves(63, [3, 6, 10, 17]), cr = crowns(4, 1100, 7, 1.1);
  const fuji: PictureOpts = { az: 1.5, r: 165, w: 32, el: 1.9, dep: 0.36, fog: 0.16, mirror: 0.62 };
  const village: PictureOpts = { az: 16.5, r: 114, w: 16.5, water: true, dep: 0.13, mirror: 0.8, light: 1, seed: 0.1 }, far: PictureOpts = { az: 97, r: 118, w: 24, water: true, dep: 0.2, mirror: 0.8, light: 1, flip: true, seed: 0.4 }, west: PictureOpts = { az: -78, r: 128, w: 20, water: true, dep: 0.28, mirror: 0.8, light: 1, seed: 0.7 };
  const isle: PictureOpts = { az: -8.5, r: 84, w: 5, water: true, dep: 0.1, mirror: 0.8, face: true }, isle2: PictureOpts = { az: 52, r: 70, w: 8, water: true, dep: 0.07, mirror: 0.8, face: true, flip: true };
  const torii: PictureOpts = { az: -3.2, r: 55, w: 6.6, water: true, dep: 0.04, mirror: 0.9, face: true }, boat: PictureOpts = { az: 5.6, r: 60, w: 4, water: true, dep: 0.04, mirror: 0.8, face: true, move: 3.2, seed: 0.3 }, boat2: PictureOpts = { ...boat, az: 72, r: 58, w: 4.4, flip: true, seed: 0.8, move: 4 };
  const shoreH = (a: number, i: number) => { const z = azOf(a), low = 1 - 0.75 * bump(z, 0, 16); return Math.max(0.5, (4.4 + 3.4 * w1(a) + 1.2 * w2(a * 3)) * low) + cr(i) * 1.15; };
  b.ridge(176, 0.95, 300, base - 1, (a) => { const z = azOf(a); return (12 + 8 * m(a) + 2 * m(a * 3)) * (1 - 0.55 * bump(z, 2, 24)); }, { melt: 0.6 });
  b.picture(A.fuji, fuji, 'up');
  b.ridge(160, 0.6, 420, base - 0.5, (a) => (7.5 + 6 * w2(a) + w1(a * 4)) * (1 - 0.86 * bump(azOf(a), 2, 21)), { melt: 0.5 });
  b.mist(-180, 180, 154, 0.6, 5.2, 0.62, 0.21, 0.6);
  b.ridge(LAKE.shore, 0.3, 1100, base, shoreH, { melt: 0, mirror: 0.75 });
  // отражения — раньше всего, что стоит на воде
  b.picture(A.fuji, fuji, 'mirror'); for (const o of [village, far, west]) b.picture(A.shore, o, 'mirror');
  b.mist(-180, 180, 146, 0.2, 3.2, 0.5, 0.66, 0.5);
  for (const o of [west, far, village]) b.picture(A.shore, o, 'up');
  for (const [x, y, s] of [[0.29, 0.52, 0.2], [0.81, 0.58, 0.6], [0.12, 0.62, 0.85]] as const) { const p = spot(b, { ...village, el: 1.4 }, 494 / 1536, x, y); b.smoke(p.az, p.r, p.el, 3.2, 9, 0.7, s, 0.2); }
  // фонари на пристани
  for (let i = 0; i < 4; i++) b.light(13.6 - i * 1.0, 113, 2.3, 1.7, 0.6, { seed: 0.15 + i * 0.2 });
  b.birds(9, 100, 9.5, 7, 1.5, 1.3); b.birds(80, 95, 12, 5, 1.6, 1.0);
  for (const [o, k] of [[village, 1], [far, 1], [west, 1]] as const) for (const e of [-1, 1]) b.picture(A.islet, { az: o.az + e * o.w * 0.485 * k, r: o.r - 3, w: o.w * 0.15, water: true, dep: o.dep, mirror: 0.7, face: true, flip: e > 0 }); // камни на мысах
  b.picture(A.islet, isle); b.picture(A.islet, isle2); b.picture(A.islet, { ...isle, az: -48, r: 74, w: 7, flip: true });
  // тоонагаси: бумажные фонарики на воде
  for (let i = 0; i < 26; i++) { const az = i < 15 ? 4 + R.range(-9, 15) : R.range(30, 105), r = R.range(46, 92); b.light(az, r, 0, 1.15, 0.85, { water: true, move: R.range(1, 3), seed: R() }); }
  b.picture(A.boat, boat); b.picture(A.boat, boat2); b.light(6.5, 59.6, 0, 1.3, 0.9, { water: true, move: 3.2, seed: 0.3 });
  b.picture(A.torii, torii);
  return b.build();
}

/** «Осенняя долина»: крутые соломенные крыши среди клёнов, террасы, дым из труб, туман между склонами. */
export function valleyScene(): THREE.BufferGeometry {
  const b = new LandBuilder(), A = ATLAS.valley, R = rng(31), base = -4, m = waves(8, [5, 9, 15, 24]), w1 = waves(44, [4, 7, 12, 19, 31]);
  b.ridge(176, 0.96, 300, base, (a) => 26 + 8 * m(a) + 3 * m(a * 3), { melt: 0.7, tint: 0.2 });
  b.ridge(158, 0.72, 420, base, (a) => 20 + 8 * w1(a) + 1.5 * w1(a * 5), { melt: 0.7, tint: 0.45 });
  b.mist(-180, 180, 150, 1, 12.5, 0.6, 0.37, 0.65);
  b.birds(4, 112, 14, 7, 1.7, 1.1);
  // кольцо из десяти склонов: соседние зеркальны и на стыке стоят на одной высоте в одной дымке, поэтому шва нет
  const N = 10, main: PictureOpts = { az: 3, r: 104, w: 360 / N, el: -8, dep: 0.1, light: 1, fog: 0.1 }, drop = [0, -2.4, 2.4, -1, 3, 0.5, 3.2, -1, 2.6, 0], haze = [0.12, 0.28, 0.2, 0.34, 0.24, 0.36, 0.24, 0.32, 0.2, 0.12], ring: PictureOpts[] = [];
  // стык i — левый край картинки i и правый край картинки i+1 (азимут растёт влево)
  for (let i = N - 1; i >= 0; i--) { const L = i, R = (i + N - 1) % N, front = (j: number) => (j === 0 || j === N - 1); const o: PictureOpts = { ...main, az: main.az + (i * 360) / N, flip: i % 2 === 1, seed: i * 0.13, ends: [front(L) ? 0 : drop[L], front(R) ? 0 : drop[R], front(L) ? 0.14 : haze[L], front(R) ? 0.14 : haze[R]] }; ring.unshift(o); b.picture(A.valley, o); }
  for (const [x, y, s] of [[0.302, 0.385, 0.1], [0.45, 0.42, 0.42], [0.585, 0.41, 0.7], [0.74, 0.41, 0.9], [0.31, 0.53, 0.3], [0.65, 0.55, 0.55]] as const) for (const i of [0, 1, 2, 8, 9]) { if (i && s > 0.5) continue; const o = ring[i], u = o.flip ? 1 - x : x, p = spot(b, o, 852 / 1536, x, y); b.smoke(p.az, p.r, p.el + o.ends![0] * (1 - u) + o.ends![1] * u, 3.6, 11, 0.75, (s + i * 0.17) % 1, 0.15); }
  b.mist(-180, 180, 98, 2.5, 8, 0.26, 0.83, 0.3); b.mist(-180, 180, 90, -8, -1.2, 0.6, 0.55, 0.15);
  // ближние кроны ниже ограды: алое, золотое, тёмные кедры
  const tree = (kind: 'maple' | 'beech' | 'cedar', az: number, r: number, w: number, top: number, flip = false) => { const [, , aw, ah] = A[kind].uv; b.picture(A[kind], { az, r, w, el: top - (w * ah) / aw, dep: 0.05, fog: 0.3, face: true, flip, seed: R(), move: kind === 'cedar' ? -0.06 : -0.12 }); };
  const kinds = ['maple', 'cedar', 'beech', 'maple', 'cedar', 'maple'] as const;
  for (let i = 0; i < 58; i++) { const az = -180 + i * 6.2 + R.range(-2, 2), calm = Math.abs(az - 2) < 19, r = R.range(58, 80), k = calm ? (R() < 0.6 ? 'maple' : 'beech') : kinds[Math.floor(R() * 6)]; tree(k, az, r, R.range(6, 9.5), (calm ? -3.4 : -0.5) + R.range(-1, 1.2), R() < 0.5); }
  b.mist(-180, 180, 56, -9, -2.6, 0.55, 0.05, 0.1);
  tree('cedar', 31.5, 50, 9, 9.5); tree('maple', 25.5, 46, 13, 5.2); tree('beech', -23, 48, 11, 4.5, true); tree('maple', -31, 46, 13, 4, true); tree('beech', 58, 46, 12, 5); tree('maple', 84, 45, 14, 5.5); tree('cedar', 97, 48, 10, 10); tree('maple', 128, 48, 13, 5); tree('cedar', -60, 50, 10, 9); tree('maple', -84, 47, 13, 6);
  return b.build();
}
