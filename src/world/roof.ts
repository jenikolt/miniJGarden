// world/roof.ts — черепичная крыша иримоя: волна рядов кавара, коньки, фронтоны, свес со стропилами.
import * as THREE from 'three';
import { rng, cyl, tube, mat4, type Batch } from '../core/kit.ts';
import { HOUSE } from '../core/layout.ts';
import { aged, ribbon, type Builder } from './util.ts';
import type { Vec2, Vec3 } from '../core/types.ts';

const E = HOUSE.eave;
export const ROOF = { x0: E.x0, x1: E.x1, z1: E.z, z0: E.z - 7, y0: E.y + 0.18, run: 3.5, rise: 1.85, over: 0.95, gable: 1.3 };
const { x0, x1, z0, z1, y0, run, rise, over, gable } = ROOF, W = x1 - x0, D = z1 - z0;

/** Высота ската на расстоянии d от карниза: лёгкий прогиб, круче у конька. */
export const slope = (d: number) => { const t = d / run; return y0 + rise * (t * 0.8 + 0.2 * t * t); };
const f = (d: number) => Math.max(0, 1 - d / 2.4) ** 2;
/** Мягкий подъём углов карниза. */
const lift = (dx: number, dz: number) => 0.1 * f(dx) * f(dz);
const edge = (v: number, L: number) => Math.min(v, L - v);

// Четыре ската: точка по (a — вдоль карниза, d — вверх по скату)
/** A — длина карниза, max — глубина ската, lim — отступ от угла на глубине d, n — нормаль наружу (x, z). */
interface Face { A: number; max: number; lim(d: number): number; pos(a: number, d: number, h: number): Vec3; n: Vec2 }
const FACES: Face[] = [
  { A: W, max: run, lim: (d) => Math.min(d, over), pos: (a, d, h) => [x0 + a, slope(d) + lift(edge(a, W), d) + h, z1 - d], n: [0, 1] },
  { A: W, max: run, lim: (d) => Math.min(d, over), pos: (a, d, h) => [x1 - a, slope(d) + lift(edge(a, W), d) + h, z0 + d], n: [0, -1] },
  { A: D, max: gable, lim: (d) => d, pos: (a, d, h) => [x1 - d, slope(d) + lift(edge(a, D), d) + h, z1 - a], n: [1, 0] },
  { A: D, max: gable, lim: (d) => d, pos: (a, d, h) => [x0 + d, slope(d) + lift(edge(a, D), d) + h, z0 + a], n: [-1, 0] },
];
const R = 0.062, PITCH = 0.267, STEP = 0.03;

/** Точка профиля ряда: a — вдоль карниза, h — над скатом, c — номер колонки. */
interface RowPoint { a: number; h: number; c: number }
function tiles(face: Face, seed: number, B: Batch) {
  const r = rng(seed), cols = Math.round(face.A / PITCH), p = face.A / cols, rows = Math.round(face.max / 0.28);
  const prof = [[-R, 0], [-R * 0.62, R * 0.8], [0, R * 1.02], [R * 0.62, R * 0.8], [R, 0], [p / 2, -0.014]];
  if (seed === 32) prof.splice(3, 1), prof.splice(1, 1); // тыльный скат проще
  const A: RowPoint[] = []; for (let c = 0; c < cols; c++) for (const [s, h] of prof) A.push({ a: (c + 0.5) * p + s, h, c });
  A.unshift({ a: 0, h: -0.014, c: 0 });
  const heightA = (a: number) => { const s = Math.abs((((a / p) % 1) + 1) % 1 - 0.5) * p; return s < R ? Math.sqrt(R * R - s * s) : -0.014 * Math.min(1, (s - R) / 0.03); };
  const pos: number[] = [], col: number[] = [], idx: number[] = [], uv: number[] = [];
  const put = (q: RowPoint, d: number, h: number, t: number[]) => { const lo = face.lim(d), a = Math.min(face.A - lo, Math.max(lo, q.a)), v = face.pos(a, d, (a === q.a ? q.h : heightA(a)) + h); pos.push(...v); col.push(...t); uv.push(a, d + h); return a; };
  for (let k = 0; k < rows; k++) {
    const d0 = (face.max * k) / rows, d1 = (face.max * (k + 1)) / rows, tone: number[][] = [];
    for (let c = 0; c < cols; c++) { const v = 1.12 * r.range(0.8, 1.16) * (r() < 0.05 ? 0.72 : 1), m = r() < 0.14 + 0.1 * +(k < 2) ? 0.1 : 0; tone.push([v * (1 - m * 0.6), v * (1 + m * 0.3), v * (1 - m)]); }
    const strip = (dA: number, hA: number, dB: number, hB: number, shade: number) => {
      const s = pos.length / 3; let prev: Vec2 | null = null;
      A.forEach((q, i) => {
        const t = tone[q.c].map((v) => v * shade), a0 = put(q, dA, hA, t), a1 = put(q, dB, hB, t);
        if (i && (a0 - prev![0] > 1e-4 || a1 - prev![1] > 1e-4)) { const o = s + i * 2; idx.push(o - 2, o, o + 1, o - 2, o + 1, o - 1); }
        prev = [a0, a1];
      });
    };
    strip(d0, k ? 0 : -0.055, d0, STEP, 0.55); // торец ряда
    strip(d0, STEP, d1, 0, 1);                 // сама черепица
  }
  const g = new THREE.BufferGeometry(); g.setIndex(idx);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals(); B.add(g, 'roof');
  // круглые торцы нокимаругавара
  const disc = cyl(R + 0.008, R + 0.008, 0.035, 9), ry = Math.atan2(face.n[0], face.n[1]);
  for (let c = 0; c < cols; c++) { const v = face.pos((c + 0.5) * p, 0, 0.022); B.add(disc, 'roof', mat4(v[0] + face.n[0] * 0.008, v[1], v[2] + face.n[1] * 0.008, Math.PI / 2, 0, 0).premultiply(rotAbout(v, ry)), 0xb8b8b8); }
}
const rotAbout = (v: Vec3, ry: number) => mat4(v[0], v[1], v[2], 0, ry).multiply(mat4(-v[0], -v[1], -v[2]));

/** Подшивка: та же форма ската, на 6 см ниже, смотрит вниз; она же отбрасывает тень всей крыши. */
function soffit(face: Face, B: Batch) {
  const nA = 40, nD = Math.max(5, Math.round(face.max / 0.3)), pos = [], idx = [], uv = [];
  for (let j = 0; j <= nD; j++) { const d = (face.max * j) / nD, lo = face.lim(d); for (let i = 0; i <= nA; i++) { const a = lo + ((face.A - 2 * lo) * i) / nA; pos.push(...face.pos(a, d, -0.06)); uv.push(d, a); } }
  for (let j = 0; j < nD; j++) for (let i = 0; i < nA; i++) { const o = j * (nA + 1) + i, u = o + nA + 1; idx.push(o, u + 1, o + 1, o, u, u + 1); }
  const g = new THREE.BufferGeometry(); g.setIndex(idx);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); B.add(g, 'wood', null, aged('wood', 0x9a8f84));
}

/** Накопитель черепицы, цвет проходит через aged. */
interface Tiler { add(g: THREE.BufferGeometry, m: string, x: THREE.Matrix4 | null, c: THREE.ColorRepresentation): Batch }
/** tilesB — без отбрасывания тени, b — общий накопитель дома. */
export function buildRoof(b: Builder, tilesB: Batch) {
  FACES.forEach((q, i) => { tiles(q, 31 + i, tilesB); soffit(q, b.B); });
  const T: Tiler = { add: (g, m, x, c) => tilesB.add(g, m, x, aged(m, c)) }, dark = 0xa3a3a3, zc = (z0 + z1) / 2;
  // ---- стропила и обвязка свеса ----
  const DROP = 0.06 + 0.036, wallF = z1 - HOUSE.z1, wallB = HOUSE.z0 - z0, wallS = x1 - HOUSE.x1;
  for (const [q, inner] of [[FACES[0], wallF], [FACES[1], wallB], [FACES[2], wallS], [FACES[3], wallS]] as [Face, number][]) {
    const n = Math.round(q.A / 0.32);
    for (let i = 1; i < n; i++) {
      const a = (q.A * i) / n, e = edge(a, q.A), top = e < over ? Math.min(inner, e) : inner;
      if (top > 0.2) b.beam('wood', q.pos(a, 0.09, -DROP), q.pos(a, top + 0.06, -DROP), 0.05, 0.07, 0x8f8378);
    }
    // лобовая доска: низ прямой (к нему крепят колокольчики), верх повторяет подъём углов
    const top: Vec3[] = [], bot: Vec3[] = [], m = 24, low = E.y + (q === FACES[0] ? 0 : 0.03);
    for (let i = 0; i <= m; i++) { const a = 0.04 + ((q.A - 0.08) * i) / m, v = q.pos(a, 0.035, -0.045); top.push(v); bot.push([v[0], low, v[2]]); }
    b.add(ribbon(top, bot, [-q.n[0] * 0.05, 0, -q.n[1] * 0.05]), 'woodDark', null, 0xd8c8b8);
  }
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const P = (d: number, h: number): Vec3 => [sx > 0 ? x1 - d : x0 + d, slope(d) + lift(d, d) + h, sz > 0 ? z1 - d : z0 + d];
    b.beam('wood', P(0.07, -DROP - 0.02), P(0.8, -DROP - 0.02), 0.09, 0.1, 0x8a7a6c);
    // вальмовый конёк: подкладка и круглая черепица
    const pts = [0.03, 0.2, 0.45, 0.7, 0.88, 1.0].map((d) => P(d, 0));
    const lo = pts.map((v): Vec3 => [v[0], v[1] - 0.02, v[2]]), hi = pts.map((v): Vec3 => [v[0], v[1] + 0.1, v[2]]), side: Vec3 = [0.075 * sz, 0, -0.075 * sx];
    T.add(ribbon(hi.map((v) => v.map((c, i) => c - side[i] / 1) as Vec3), lo.map((v) => v.map((c, i) => c - side[i] / 1) as Vec3), side.map((c) => c * 2) as Vec3), 'roof', null, dark);
    T.add(tube(pts.map((v): Vec3 => [v[0], v[1] + 0.12, v[2]]), 0.068, 10, 8), 'roof', null, 0xc4c4c4); cap(T, pts[5][0], pts[5][1] + 0.12, pts[5][2], 0.07);
    ornament(T, pts[0][0], pts[0][1] + 0.03, pts[0][2], Math.atan2(sx, sz), 0.62);
  }
  // ---- кромки верхнего щипца, ветровые доски, фронтон ----
  for (const s of [1, -1]) {
    const X = (d: number) => (s > 0 ? x1 - d : x0 + d), fx = X(gable);
    for (const q of [1, -1]) {
      const Z = (d: number) => (q > 0 ? z1 - d : z0 + d), ds = [0.98, 1.5, 2, 2.5, 3, 3.5];
      T.add(tube(ds.map((d): Vec3 => [X(over + 0.04), slope(d) + 0.05, Z(d)]), 0.072, 12, 8), 'roof', null, 0xc4c4c4);
      T.add(tube(ds.slice(0, 6).map((d): Vec3 => [X(over + 0.3), slope(d) + 0.075, Z(d)]), 0.066, 12, 7), 'roof', null, 0xbdbdbd);
      cap(T, X(over + 0.04), slope(0.98) + 0.05, Z(0.98), 0.076); cap(T, X(over + 0.3), slope(0.98) + 0.075, Z(0.98), 0.07);
      const top = ds.map((d): Vec3 => [X(over + 0.02), slope(d) - 0.005, Z(d)]), bot = ds.map((d): Vec3 => [X(over + 0.02), slope(d) - 0.2 + 0.02 * (d - 1), Z(d)]);
      b.add(ribbon(top, bot, [-s * 0.05, 0, 0]), 'woodDark', null, 0xe0cdb8);
      const t2 = ds.map((d): Vec3 => [X(over + 0.09), slope(d) - 0.06, Z(d)]), b2 = ds.map((d): Vec3 => [X(over + 0.09), slope(d) - 0.3, Z(d)]);
      b.add(ribbon(t2, b2, [-s * 0.03, 0, 0]), 'woodDark', null, 0x9a8a7c);
    }
    // треугольник фронтона: штукатурка и частая решётка
    const sh = [], n = 12, base = slope(gable) - 0.05;
    for (let i = 0; i <= n; i++) { const d = gable + ((D - 2 * gable) * i) / n; sh.push([z1 - d, slope(edge(d, D)) - 0.06]); }
    const pos = [], c = [zc, base]; for (let i = 0; i < n; i++) { const A = sh[i], B2 = sh[i + 1], tri = s > 0 ? [c, A, B2] : [c, B2, A]; for (const v of tri) pos.push(fx, v[1], v[0]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); b.add(g, 'plaster', null, 0xd8d0c4);
    for (let z = zc - 1.95; z < zc + 1.96; z += 0.195) { const top = slope(D / 2 - Math.abs(z - zc)) - 0.08; if (top - base > 0.08) b.span('woodDark', fx, fx + s * 0.035, base, top, z - 0.018, z + 0.018, 0xb0a090); }
    for (const [y, half] of [[base + 0.1, 2.1], [base + 0.5, 1.35]]) b.span('woodDark', fx, fx + s * 0.05, y - 0.03, y + 0.03, zc - half, zc + half, 0xc0b0a0);
    gegyo(b, X(over + 0.02) + s * 0.015, slope(run) - 0.2, zc, s);
  }
  // ---- главный конёк ----
  const a = x0 + over - 0.04, e = x1 - over + 0.04, top = slope(run);
  for (const [w, lo, hi, c] of [[0.34, -0.06, 0.05, 0x8d8d8d], [0.27, 0.05, 0.1, 0xb5b5b5], [0.25, 0.108, 0.155, 0x9d9d9d], [0.23, 0.163, 0.21, 0xb5b5b5]]) T.add(barX(e - a, hi - lo, w), 'roof', mat4((a + e) / 2, top + (hi + lo) / 2, zc), c);
  const caps = 24, L = (e - a) / caps;
  for (let i = 0; i < caps; i++) T.add(cyl(0.083, 0.09, L + 0.02, 10, true), 'roof', mat4(a + (i + 0.5) * L, top + 0.215, zc, 0, 0, Math.PI / 2), i % 3 ? 0xc8c8c8 : 0xb2b2b2);
  ornament(T, e + 0.02, top + 0.02, zc, Math.PI / 2, 1.15); ornament(T, a - 0.02, top + 0.02, zc, -Math.PI / 2, 1.15);
}
const cap = (B: Tiler, x: number, y: number, z: number, r: number) => B.add(new THREE.SphereGeometry(r, 8, 6), 'roof', mat4(x, y, z), 0xc4c4c4); // закрыть торец трубы
const barX = (l: number, h: number, w: number) => new THREE.BoxGeometry(l, h, w);

/** Онигавара — концевая черепица: силуэт с «плечами» и круглый щиток. */
function ornament(B: Tiler, x: number, y: number, z: number, ry: number, k: number) {
  const s = new THREE.Shape(); s.moveTo(-0.17, -0.04); s.quadraticCurveTo(-0.24, 0.1, -0.15, 0.17); s.quadraticCurveTo(-0.12, 0.3, 0, 0.36); s.quadraticCurveTo(0.12, 0.3, 0.15, 0.17); s.quadraticCurveTo(0.24, 0.1, 0.17, -0.04); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1, curveSegments: 4 }), m = mat4(x, y, z, 0, ry, 0, k);
  B.add(g, 'roof', m, 0xb0b0b0); g.dispose();
  B.add(cyl(0.075, 0.085, 0.04, 12), 'roof', m.clone().multiply(mat4(0, 0.17, 0.075, Math.PI / 2)), 0xd0d0d0);
}
/** Гэгё — резная подвеска под коньком фронтона. */
function gegyo(b: Builder, x: number, y: number, z: number, s: number) {
  const h = new THREE.Shape(); h.moveTo(0, 0.12); h.lineTo(0.13, 0.06); h.quadraticCurveTo(0.2, -0.08, 0.08, -0.12); h.quadraticCurveTo(0.05, -0.22, 0, -0.27); h.quadraticCurveTo(-0.05, -0.22, -0.08, -0.12); h.quadraticCurveTo(-0.2, -0.08, -0.13, 0.06); h.closePath();
  const g = new THREE.ExtrudeGeometry(h, { depth: 0.035, bevelEnabled: false, curveSegments: 5 });
  b.add(g, 'woodDark', mat4(x, y, z, 0, (s * Math.PI) / 2, 0), 0xe8d6c0);
  b.add(cyl(0.035, 0.035, 0.05, 8), 'gold', mat4(x + s * 0.03, y - 0.02, z, 0, 0, Math.PI / 2), 0xb0a090);
}
