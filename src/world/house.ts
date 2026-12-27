// world/house.ts — чайный дом сукия: каркас, стены, сёдзи, веранда энгава.
import * as THREE from 'three';
import type { Vec2 } from '../core/types.ts';
import { rng, cyl, tube, mat4 } from '../core/kit.ts';
import { HOUSE } from '../core/layout.ts';
import { ROOF, slope } from './roof.ts';
import { roughStone, type Builder } from './util.ts';

const { x0, x1, z0, z1, floorY: FY } = HOUSE, EN = HOUSE.engawa;
const FRAME = 0xb8a593, BEAM = 0xc6b19c, KOSHI = 0xa08c7a, KAMOI = 2.3, TOP = 3.05;
export const BAYS = [x0, x0 + 2.15, x0 + 4.3, x0 + 6.45, x1];
export const ROOM = { x0: BAYS[1], x1: BAYS[3], z0: -7.15, z1, ceil: 2.72 };
export const OPENING = { x0: BAYS[2] - 0.02, x1: BAYS[2] + 0.88 };

/** Створка сёдзи: рамка, нижняя филёнка, решётка кумико снаружи, бумага позади неё. */
export function shoji(b: Builder, cx: number, z: number, w: number, y0: number, h: number, out = 1) {
  const S = 0.034, T = 0.03, K = 0.3, l = cx - w / 2, r = cx + w / 2, z2 = z + (out * T) / 2, z1b = z - (out * T) / 2;
  b.span('woodDark', l, l + S, y0, y0 + h, z1b, z2, 0xd8bfa4); b.span('woodDark', r - S, r, y0, y0 + h, z1b, z2, 0xd8bfa4);
  for (const [a, c] of [[0, 0.05], [K, K + 0.035], [h - 0.045, h]]) b.span('woodDark', l + S, r - S, y0 + a, y0 + c, z1b, z2, 0xd8bfa4);
  b.span('wood', l + S, r - S, y0 + 0.05, y0 + K, z - 0.006, z + 0.006, 0xb89c80);
  const py0 = y0 + K + 0.035, py1 = y0 + h - 0.045, zb = z + out * 0.012, t = 0.0055;
  b.span('paper', l + S, r - S, py0, py1, z - 0.004, z + 0.002);
  for (let i = 1; i < 4; i++) { const x = l + S + ((w - 2 * S) * i) / 4; b.span('woodDark', x - t, x + t, py0, py1, z, zb, 0xd2b89c); }
  for (let i = 1; i < 7; i++) { const y = py0 + ((py1 - py0) * i) / 7; b.span('woodDark', l + S, r - S, y - t, y + t, z, zb - out * 0.002, 0xd2b89c); }
}

/** Глухая стена вдоль оси: столбы, обвязка, нижняя дощатая обшивка, штукатурка. axis 'x'|'z', out — внешняя сторона. */
function wall(b: Builder, axis: 'x' | 'z', fix: number, stops: number[], out: number, { window = -1 } = {}) {
  const P = (mat: string, a0: number, a1: number, y0: number, y1: number, n0: number, n1: number, c?: THREE.ColorRepresentation, bev?: number) => (axis === 'x' ? b.span(mat, a0, a1, y0, y1, fix + n0 * out, fix + n1 * out, c, bev) : b.span(mat, fix + n0 * out, fix + n1 * out, y0, y1, a0, a1, c, bev));
  const a = stops[0], e = stops[stops.length - 1];
  P('stone', a - 0.08, e + 0.08, -0.12, 0.16, -0.1, 0.12, 0xb8b4aa, 0.02);                // каменная лента
  P('woodDark', a - 0.07, e + 0.07, 0.36, 0.52, -0.08, 0.085, FRAME, 0.008);              // нижняя обвязка
  P('woodDark', a, e, 0.16, 0.36, -0.06, -0.04, 0x3c3630);                                 // тёмный продух
  P('plaster', a, e, 0.5, TOP - 0.05, -0.05, 0.03, 0xf4ede0);
  P('woodDark', a - 0.05, e + 0.05, TOP - 0.13, TOP + 0.01, -0.07, 0.075, BEAM, 0.008);
  P('woodDark', a, e, 1.22, 1.29, -0.06, 0.062, FRAME); P('woodDark', a, e, 2.3, 2.37, -0.06, 0.058, FRAME);
  stops.forEach((s) => P('woodDark', s - 0.065, s + 0.065, 0.16, TOP, -0.07, 0.07, FRAME, 0.01));
  const n = Math.round((e - a) / 0.175), r = rng(61);
  for (let i = 0; i < n; i++) { const p = a + ((e - a) * i) / n, w = (e - a) / n, t = r.range(0.85, 1.12); P('woodDark', p + 0.003, p + w - 0.003, 0.52, 1.22, 0.028, 0.044, new THREE.Color(KOSHI).multiplyScalar(t)); }
  for (let i = 1; i < n; i += 2) { const p = a + ((e - a) * i) / n; P('woodDark', p - 0.012, p + 0.012, 0.52, 1.22, 0.04, 0.056, 0x8f7e70); }
  if (window >= 0) {
    const m = (stops[window] + stops[window + 1]) / 2, w = 0.52, lo = 1.46, hi = 2.14;
    P('paper', m - w, m + w, lo, hi, 0.028, 0.034);
    for (const [q0, q1, y0, y1] of [[m - w - 0.045, m - w, lo - 0.045, hi + 0.045], [m + w, m + w + 0.045, lo - 0.045, hi + 0.045], [m - w, m + w, hi, hi + 0.045], [m - w - 0.09, m + w + 0.09, lo - 0.05, lo]]) P('woodDark', q0, q1, y0, y1, 0.02, 0.085, 0xc8b19a, 0.005);
    for (let i = 1; i < 9; i++) { const p = m - w + (2 * w * i) / 9; const g = cyl(0.013, 0.013, hi - lo, 6, true); b.add(g, 'bamboo', axis === 'x' ? mat4(p, (lo + hi) / 2, fix + 0.062 * out) : mat4(fix + 0.062 * out, (lo + hi) / 2, p), 0xd8c8a0); }
    for (const y of [lo + 0.2, hi - 0.2]) P('bamboo', m - w, m + w, y - 0.008, y + 0.008, 0.045, 0.053, 0xc0ae88);
  }
}

/** Круглое окно марумадо в глухой части фасада. */
function moonWindow(b: Builder, a: number, e: number) {
  const cx = (a + e) / 2, cy = 1.52, R = 0.6, y0 = 0.52, y1 = KAMOI;
  const s = new THREE.Shape(); s.moveTo(a, y0); s.lineTo(e, y0); s.lineTo(e, y1); s.lineTo(a, y1); s.closePath();
  const hole = new THREE.Path(); hole.absarc(cx, cy, R, 0, Math.PI * 2, true); s.holes.push(hole);
  b.add(new THREE.ExtrudeGeometry(s, { depth: 0.09, bevelEnabled: false, curveSegments: 22 }), 'plaster', mat4(0, 0, z1 - 0.055), 0xf4ede0);
  b.add(new THREE.CircleGeometry(R + 0.02, 40), 'paper', mat4(cx, cy, z1 - 0.045));
  b.add(new THREE.TorusGeometry(R - 0.006, 0.026, 7, 44), 'woodDark', mat4(cx, cy, z1 + 0.034), 0xc8b19a);
  const rod = (x0_: number, y0_: number, x1_: number, y1_: number, r: number, dz: number) => b.add(tube([[x0_, y0_, z1 + dz], [(x0_ + x1_) / 2, (y0_ + y1_) / 2, z1 + dz], [x1_, y1_, z1 + dz]], r, 2, 6), 'bamboo', null, 0xb09a78);
  for (const u of [-0.42, -0.21, -0.17, 0.12, 0.35]) { const h = Math.sqrt(R * R - u * u); rod(cx + u, cy - h, cx + u, cy + h, 0.0095, 0.0); }
  for (const v of [-0.28, 0.06, 0.3]) { const h = Math.sqrt(R * R - v * v); rod(cx - h, cy + v, cx + h, cy + v, 0.0085, 0.017); }
}

function facade(b: Builder) {
  const z = z1;
  b.span('woodDark', x0 - 0.07, x1 + 0.07, 0.36, 0.515, z - 0.08, z + 0.07, FRAME, 0.008);
  b.span('woodDark', x0 - 0.05, x1 + 0.05, KAMOI, KAMOI + 0.09, z - 0.075, z + 0.075, FRAME, 0.006); // камои
  b.span('woodDark', x0 - 0.05, x1 + 0.05, TOP - 0.13, TOP + 0.01, z - 0.07, z + 0.08, BEAM, 0.008);
  BAYS.forEach((x, i) => b.span('woodDark', x - 0.068, x + 0.068, 0.3, i === 2 ? 0.5 : TOP, z - 0.07, z + 0.072, FRAME, 0.01));
  b.span('woodDark', BAYS[2] - 0.05, BAYS[2] + 0.05, KAMOI + 0.09, TOP - 0.13, z - 0.06, z + 0.062, FRAME);
  b.span('plaster', x0, x1, KAMOI + 0.06, TOP - 0.1, z - 0.045, z + 0.03, 0xf4ede0); // коабэ
  // верх фасада до ската (прячется под свесом)
  const s = new THREE.Shape(), g = ROOF.gable, px = (d: number) => ROOF.x0 + d, qx = (d: number) => ROOF.x1 - d, hi = slope(1.8) - 0.09;
  s.moveTo(x0, TOP - 0.02); s.lineTo(x1, TOP - 0.02); s.lineTo(x1, slope(0.5) - 0.08); s.lineTo(qx(g), slope(g) - 0.08); s.lineTo(qx(g), hi); s.lineTo(px(g), hi); s.lineTo(px(g), slope(g) - 0.08); s.lineTo(x0, slope(0.5) - 0.08); s.closePath();
  b.add(new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false }), 'plaster', mat4(0, 0, z - 0.04), 0xd8d0c0);
  moonWindow(b, BAYS[0] + 0.05, BAYS[1] - 0.05);
  // раммa-транец с тонкой решёткой над раздвижными проёмами
  for (const [a, e] of [[BAYS[1], BAYS[2]], [BAYS[2], BAYS[3]], [BAYS[3], BAYS[4]]]) {
    b.span('paper', a + 0.3, e - 0.3, 2.5, 2.8, z + 0.028, z + 0.036);
    for (let i = 0; i <= 14; i++) { const x = a + 0.3 + ((e - a - 0.6) * i) / 14; b.span('woodDark', x - 0.007, x + 0.007, 2.5, 2.8, z + 0.03, z + 0.052, 0xd2b89c); }
    for (const y of [2.485, 2.8]) b.span('woodDark', a + 0.28, e - 0.28, y, y + 0.022, z + 0.026, z + 0.06, 0xc8b19a);
  }
  const H = KAMOI - 0.515, W = (BAYS[3] - BAYS[1]) / 4 + 0.02, c = (i: number) => BAYS[1] + ((BAYS[3] - BAYS[1]) * (i + 0.5)) / 4, zo = z + 0.026, zi = z - 0.018;
  shoji(b, c(0) + 0.03, zi, W, 0.515, H); shoji(b, c(1) - 0.01, zo, W, 0.515, H); shoji(b, c(2) + 0.88, zo, W, 0.515, H); shoji(b, c(3) - 0.03, zi, W, 0.515, H);
  const W2 = (BAYS[4] - BAYS[3]) / 2; shoji(b, BAYS[3] + W2 / 2 + 0.03, zi, W2, 0.515, H); shoji(b, BAYS[4] - W2 / 2 - 0.03, zo, W2, 0.515, H);
}

function engawa(b: Builder) {
  const r = rng(12), n = 9, d0 = z1 + 0.075, d1 = EN.z1, w = (d1 - d0) / n;
  for (let i = 0; i < n; i++) { // доски вдоль фасада, стыки вразбежку
    let x = x0; const z = d0 + w * i, cuts = [x0, x0 + r.range(1.6, 3.4)]; while (cuts[cuts.length - 1] < x1 - 3.6) cuts.push(cuts[cuts.length - 1] + r.range(2.2, 3.2)); cuts.push(x1);
    for (let k = 1; k < cuts.length; k++) { const t = r.range(0.84, 1.14), c = new THREE.Color(0xf0dcc4).multiplyScalar(t); b.span('wood', x + 0.002, cuts[k] - 0.002, EN.y - 0.045, EN.y - r() * 0.003, z + 0.003, z + w - 0.003, c, 0.005); x = cuts[k]; }
  }
  b.span('woodDark', x0, x1, EN.y - 0.062, EN.y - 0.046, d0, d1 - 0.02, 0x2c2622);                // тень в щелях
  b.span('woodDark', x0 - 0.02, x1 + 0.02, EN.y - 0.18, EN.y - 0.047, d1 - 0.11, d1 - 0.025, FRAME, 0.008);
  for (const x of [x0, x1 - 0.08]) b.span('woodDark', x, x + 0.08, EN.y - 0.18, EN.y - 0.063, d0, d1 - 0.11, FRAME);
  // лаги и стойки на камнях
  const zp = -2.41;
  for (let i = 0; i <= 8; i++) {
    const x = x0 + 0.08 + ((x1 - x0 - 0.16) * i) / 8, post = i % 2 === 0 && i !== 4;
    const s = roughStone(r, 0.17, 0.1, 0.16, 1); b.add(s, 'stone', mat4(x, -0.045, zp, 0, r() * 6), 0xc4c0b6);
    if (post) { // тонкие столбы-брёвна свеса
      b.add(cyl(0.05, 0.057, 2.95, 12, true), 'wood', mat4(x, 0.03 + 1.475, zp), 0xb49a80);
    } else b.span('woodDark', x - 0.045, x + 0.045, 0.02, EN.y - 0.17, zp - 0.045, zp + 0.045, FRAME);
    if (i % 2) b.span('woodDark', x - 0.035, x + 0.035, EN.y - 0.15, EN.y - 0.062, d0, d1 - 0.11, 0x6a5e54);
  }
  b.add(cyl(0.062, 0.062, x1 - x0 + 0.5, 12), 'wood', mat4((x0 + x1) / 2, 2.985, zp, 0, 0, Math.PI / 2), 0xb49a80); // бревно-прогон
  for (let i = 0; i <= 4; i++) b.span('woodDark', BAYS[i] - 0.035, BAYS[i] + 0.035, 2.9, 3.0, z1, zp, 0x9a8878); // связи к стене
  // камень для обуви
  b.add(slab(1.35, 0.2, 0.48), 'stone', mat4(-5.65, 0.1, -2.03, 0, 0.02), 0xe0dcd2);
}

/** Тёсаный камень: скруглённый в плане, с мягкой фаской. */
function slab(w: number, h: number, d: number) {
  const s = new THREE.Shape(), x = w / 2 - 0.03, y = d / 2 - 0.03, q = 0.13;
  s.moveTo(-x + q, -y); s.lineTo(x - q * 0.7, -y + 0.015); s.quadraticCurveTo(x, -y, x, -y + q); s.lineTo(x - 0.02, y - q); s.quadraticCurveTo(x, y, x - q, y); s.lineTo(-x + q, y - 0.01); s.quadraticCurveTo(-x, y, -x, y - q); s.lineTo(-x + 0.015, -y + q); s.quadraticCurveTo(-x, -y, -x + q, -y);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - 0.05, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.025, bevelSegments: 2, curveSegments: 4 });
  g.rotateX(-Math.PI / 2).translate(0, -h / 2 + 0.025, 0); return g;
}

function under(b: Builder) { // тёмный объём под полом, чтобы не просвечивало
  b.span('woodDark', x0 + 0.08, x1 - 0.08, -0.05, 0.4, z0 + 0.08, z1 - 0.12, 0x1c1815);
  b.span('woodDark', x0 + 0.05, x1 - 0.05, 2.9, 2.94, z0 + 0.05, z1 - 0.05, 0x2a2420); // чердачное перекрытие
}

function rainChain(b: Builder) { // кусари-дои: цепь чашечек на переднем правом углу
  const x = HOUSE.eave.x1 + 0.1, z = HOUSE.eave.z + 0.1, y0 = 0.2, y1 = 2.78, n = 13, link = tube([[0, 0.045, 0], [0.016, 0, 0], [0, -0.045, 0], [-0.016, 0, 0], [0, 0.045, 0]], 0.0035, 10, 4);
  for (let i = 0; i < n; i++) { const y = y1 - ((y1 - y0) * (i + 0.5)) / n; b.add(cyl(0.048, 0.024, 0.075, 8, true), 'metal', mat4(x, y, z), 0xc89878); b.add(cyl(0.024, 0.006, 0.02, 8), 'metal', mat4(x, y - 0.046, z), 0xa87c60); b.add(link, 'metal', mat4(x, y + 0.095, z, 0, i, 0), 0xa87c60); }
  const pts = ([[0.001, 0.06], [0.15, 0.07], [0.2, 0.17], [0.235, 0.17], [0.23, 0.05], [0.17, 0], [0.001, 0]] as Vec2[]).map((v) => new THREE.Vector2(...v)).reverse();
  b.add(new THREE.LatheGeometry(pts, 16), 'stone', mat4(x, -0.01, z), 0xb8b6ae);
  const r = rng(5); for (let i = 0; i < 12; i++) { const a = r() * 6.3, q = Math.sqrt(r()) * 0.13; b.add(roughStone(r, 0.04, 0.03, 0.035, 0), 'stoneDark', mat4(x + Math.cos(a) * q, 0.06, z + Math.sin(a) * q, 0, a), 0xb0b0b0); }
}

export function buildHouse(b: Builder) {
  const zs = [z1, z1 - 1.5, z1 - 3.1, z0].reverse();
  wall(b, 'z', x1, zs, 1, { window: 1 }); wall(b, 'z', x0, zs, -1);
  wall(b, 'x', z0, BAYS, -1);
  facade(b); engawa(b); under(b); rainChain(b);
}
