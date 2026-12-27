// life/koi-shape.ts — форма карпа длиной 1 (нос +Z): тело лофтом, пасть, глаза, усы и плавники с метками для вершинного шейдера.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Vec3 } from '../core/types.ts';
import { sheet } from './sculpt.ts';
import { lerp, smoothstep, clamp } from '../core/kit.ts';
import { wrapV } from './koi-skin.ts';

// s (0 нос … 1 корень хвоста): полуширина, верх, низ
const PROF = [[0, 0.03, 0.02, 0.026], [0.012, 0.04, 0.028, 0.034], [0.035, 0.053, 0.04, 0.045], [0.07, 0.066, 0.055, 0.057], [0.11, 0.079, 0.069, 0.069], [0.15, 0.09, 0.08, 0.08], [0.19, 0.098, 0.089, 0.089], [0.225, 0.1, 0.095, 0.094], [0.28, 0.106, 0.104, 0.102], [0.36, 0.11, 0.111, 0.108], [0.46, 0.107, 0.109, 0.106], [0.56, 0.096, 0.1, 0.096], [0.66, 0.08, 0.087, 0.082], [0.76, 0.062, 0.073, 0.067], [0.86, 0.045, 0.061, 0.055], [0.94, 0.034, 0.056, 0.051], [1.0, 0.022, 0.05, 0.046], [1.045, 0.004, 0.016, 0.014]];
/** Гладкий профиль (Катмулл — Ром по неравным узлам). */
const at = (s: number, k: number) => {
  let i = 0; while (i < PROF.length - 2 && PROF[i + 1][0] < s) i++;
  const p = PROF[Math.max(0, i - 1)], a = PROF[i], b = PROF[i + 1], n = PROF[Math.min(PROF.length - 1, i + 2)], h = b[0] - a[0], t = clamp((s - a[0]) / h);
  const m0 = i ? ((b[k] - p[k]) / (b[0] - p[0])) * h : b[k] - a[k], m1 = ((n[k] - a[k]) / (n[0] - a[0])) * h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * m1;
};
/** Точка поверхности: t −1…1, 0 — хребет. */
function skin(s: number, t: number): Vec3 {
  const a = t * Math.PI, c = Math.cos(a), sn = Math.sin(a), head = 1 - smoothstep(0.12, 0.26, s), cheek = Math.exp(-(((s - 0.165) / 0.045) ** 2)) * 0.007 - Math.exp(-(((s - 0.24) / 0.016) ** 2)) * 0.0035;
  const w = at(s, 1) + cheek * Math.abs(sn), ridge = 1 + 0.035 * Math.max(0, 1 - Math.abs(t) * 7) * smoothstep(0.24, 0.36, s);
  return [Math.sign(sn) * Math.pow(Math.abs(sn), 0.92) * w, (c > 0 ? Math.pow(c, lerp(1, 0.78, head)) * at(s, 2) * ridge : -Math.pow(-c, 0.92) * at(s, 3)) - (s < 0.14 ? (0.14 - s) * 0.12 : 0), 0.5 - s];
}

/** Типы вершин: 0 тело, 1 грудной, 2 хвост, 3 спинной и анальный, 4 губы и пасть, 5 брюшной, 6 глаз, 7 ус. */
type Mark = [s: number, type: number, weight: number, side: number, root?: Vec3];
const KEEP = ['position', 'normal', 'uv', 'aK', 'aO'];
/** aK = (s, тип, вес, сторона), aO — корень плавника. */
function mark(g: THREE.BufferGeometry, fn: (x: number, y: number, z: number, i: number) => Mark) {
  const p = g.attributes.position, k = new Float32Array(p.count * 4), o = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const [s, type, w, side, root] = fn(p.getX(i), p.getY(i), p.getZ(i), i); k.set([s, type, w, side], i * 4); if (root) o.set(root, i * 3); }
  g.setAttribute('aK', new THREE.BufferAttribute(k, 4)); g.setAttribute('aO', new THREE.BufferAttribute(o, 3));
  for (const a of Object.keys(g.attributes)) if (!KEEP.includes(a)) g.deleteAttribute(a);
  return g;
}

export function bodyGeometry() {
  const SEG = 30, S = [0, 0.004, 0.012, 0.022, 0.035, 0.05, 0.068, 0.088, 0.11, 0.13, 0.15, 0.17, 0.188, 0.205, 0.22, 0.234, 0.25, 0.275, 0.305, 0.34, 0.38, 0.42, 0.46, 0.5, 0.54, 0.58, 0.62, 0.66, 0.7, 0.74, 0.78, 0.82, 0.86, 0.9, 0.94, 0.97, 1.0, 1.02, 1.035, 1.045];
  const P: number[] = [], U: number[] = [], I: number[] = [], K: Mark[] = [];
  // пасть уходит внутрь, губа — валиком
  for (const [z, k] of [[0.055, 0.35], [0.03, 0.6], [0.006, 0.7], [-0.003, 0.86]]) for (let i = 0; i <= SEG; i++) { const t = (i / SEG) * 2 - 1, p = skin(0, t); P.push(p[0] * k, -0.018 + (p[1] + 0.018) * k, 0.5 - z); U.push(z > 0.005 ? -1 : 0.006, wrapV(t)); K.push([Math.max(0, z), 4, z > 0.02 ? 0.55 : 1, 0]); }
  for (const s of S) for (let i = 0; i <= SEG; i++) { const t = (i / SEG) * 2 - 1; P.push(...skin(s, t)); U.push(Math.max(0.004, Math.min(0.996, s)), wrapV(t)); K.push(s < 0.03 ? [s, 4, 1 - s / 0.036, 0] : [s, 0, 0, 0]); }
  for (let r = 0; r < S.length + 3; r++) for (let i = 0; i < SEG; i++) { const a = r * (SEG + 1) + i, b = a + SEG + 1; I.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  const N = g.attributes.normal; for (let r = 0; r < S.length + 4; r++) { const a = r * (SEG + 1), b = a + SEG, z = (N.getZ(a) + N.getZ(b)) / 2; N.setXYZ(a, 0, -1, z); N.setXYZ(b, 0, -1, z); } // шов на брюхе
  const parts = [mark(g, (_x, _y, _z, i) => K[i])];
  for (const s of [1, -1]) {
    const e = new THREE.SphereGeometry(0.0145, 12, 8), ax = new THREE.Vector3(s * 0.9, 0.42, 0.12).normalize(), n = e.attributes.normal, uv = e.attributes.uv, c = skin(0.088, s * 0.4), v = new THREE.Vector3();
    for (let i = 0; i < uv.count; i++) uv.setXY(i, v.fromBufferAttribute(n, i).dot(ax), 0); e.translate(c[0] - s * 0.0075, c[1] - 0.003, c[2]); parts.push(mark(e, () => [0.088, 6, 0, s]));
    for (const [z0, len, out] of [[0.022, 0.03, 1.0], [0.036, 0.034, 1.3]]) { // две пары усов: плоский крест виден и сверху, и сбоку
      const c0 = skin(z0, s * 0.56), dir = [Math.sin(out) * s, Math.cos(out)]; const bend = (v: number): Vec3 => [c0[0] * 0.96 + dir[0] * len * v, c0[1] - 0.016 * v * v, c0[2] + dir[1] * len * v * (1 - 0.75 * v)];
      for (const flat of [0, 1]) { const b = sheet((u, v) => { const q = bend(v), w = (u - 0.5) * lerp(0.009, 0.0022, v); return flat ? [q[0], q[1] + w, q[2]] : [q[0] - dir[1] * w, q[1], q[2] + dir[0] * w]; }, 1, 5); const buv = b.attributes.uv; parts.push(mark(b, (_x, _y, _z, i) => [z0, 7, buv.getY(i), s])); }
    }
  }
  return mergeGeometries(parts)!;
}

/** Плавники: u — поперёк лучей, v — от корня к краю; col — полоса на листе плавников. */
export function finGeometry() {
  const parts: THREE.BufferGeometry[] = [], uv3 = (g: THREE.BufferGeometry, col: number) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (col + 0.04 + uv.getX(i) * 0.92) / 3, clamp(uv.getY(i), 0.004, 0.996)); return g; };
  for (const s of [1, -1]) {
    const c = skin(0.232, s * 0.62), root: Vec3 = [c[0] - s * 0.012, c[1], c[2]]; // грудной веер: корень узкий, край округлый
    parts.push(mark(uv3(sheet((u, v) => { const a = lerp(0.1, 1.42, u), R = 0.23 * (0.66 + 0.4 * Math.sin(Math.PI * Math.pow(0.12 + 0.72 * u, 0.85))) * v, w = 0.03 * (1 - v) * (0.5 - u); return [root[0] + s * Math.cos(a) * R, root[1] - 0.02 * v * v + 0.004 * Math.sin(u * 11) * v, root[2] - Math.sin(a) * R + w]; }, 14, 7), 0), (x, _y, z) => [0.232, 1, Math.min(1, Math.hypot(x - root[0], z - root[2]) / 0.23), s, root]));
    const d = skin(0.5, s * 0.72), r2: Vec3 = [d[0] - s * 0.01, d[1], d[2]];
    parts.push(mark(uv3(sheet((u, v) => { const a = lerp(0.35, 1.4, u), R = 0.125 * (0.72 + 0.28 * Math.sin(Math.PI * u)) * v, w = 0.016 * (1 - v) * (0.5 - u); return [r2[0] + s * Math.cos(a) * R, r2[1] - 0.02 * v, r2[2] - Math.sin(a) * R + w]; }, 7, 4), 0), (x, _y, z) => [0.5, 5, Math.min(1, Math.hypot(x - r2[0], z - r2[2]) / 0.125), s, r2]));
  }
  // хвост: глубокая вилка; верхняя лопасть клонится в одну сторону, нижняя в другую — сверху видны обе
  parts.push(mark(uv3(sheet((u, v) => { const e = u * 2 - 1, q = Math.abs(e), L = 0.3 * (0.52 + 0.48 * Math.pow(q, 1.4)) * (1 - 0.1 * smoothstep(0.84, 1, q)); const y = e * lerp(0.05, 0.17, Math.pow(v, 0.75)); return [0, y + 0.002, 0.5 - 0.98 - L * v]; }, 22, 9), 1), (_x, y, z) => [0.5 - z, 2, clamp((0.5 - z - 0.985) / 0.3), clamp(y / 0.1, -1, 1)]));
  // спинной: высокий передний луч, длинное основание
  parts.push(mark(uv3(sheet((u, v) => { const s = lerp(0.345, 0.725, u), h = 0.1 * Math.pow(1 - u, 0.6) * smoothstep(0, 0.09, u + 0.035) + 0.024; return [0, at(s, 2) - 0.004 + h * v, 0.5 - s - 0.07 * v]; }, 20, 4), 2), (_x, y, z, i) => { const s = lerp(0.345, 0.725, (i % 21) / 20); return [0.5 - z, 3, y - at(s, 2), 1, [0, at(s, 2) - 0.004, 0.5 - s]]; }));
  parts.push(mark(uv3(sheet((u, v) => { const s = lerp(0.79, 0.87, u); return [0, -at(s, 3) + 0.006 - 0.075 * (1 - 0.5 * u) * v, 0.5 - s - 0.06 * v]; }, 6, 3), 0), (_x, y, z, i) => { const s = lerp(0.79, 0.87, (i % 7) / 6); return [0.5 - z, 3, -y - at(s, 3), -1, [0, -at(s, 3), 0.5 - s]]; }));
  return mergeGeometries(parts)!;
}
