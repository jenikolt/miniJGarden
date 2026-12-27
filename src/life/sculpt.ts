// life/sculpt.ts — лепка живых форм: неявные поверхности → сетка (surface nets), лофты, жёсткий скиннинг, пружины.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Vec3 } from '../core/types.ts';

/** Поле расстояний: отрицательное внутри формы. */
export type Field = (x: number, y: number, z: number) => number;
/** Пишет цвет вершины в c. */
export type PaintFn = (x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color) => void;
/** Сечение лофта: [z, cx, cy, rx, ry]. */
export type Ring = [number, number, number, number, number];
export interface SkinPart { geo: THREE.BufferGeometry; bone: string; bone2?: string; weight?: Field }
export interface BoneDef { parent?: string; pos: Vec3 }
export interface Spring { x: number; v: number }

// ---------- поля расстояний ----------
/** Капсула с переменным радиусом. c = [ax,ay,az,ra, bx,by,bz,rb] */
export function capsule(c: number[], x: number, y: number, z: number) {
  const bx = c[4] - c[0], by = c[5] - c[1], bz = c[6] - c[2];
  const px = x - c[0], py = y - c[1], pz = z - c[2];
  let h = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-9);
  h = h < 0 ? 0 : h > 1 ? 1 : h;
  const dx = px - bx * h, dy = py - by * h, dz = pz - bz * h;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (c[3] + (c[7] - c[3]) * h);
}
/** Эллипсоид (приближение iq). */
export function ellipsoid(x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) {
  const px = x - cx, py = y - cy, pz = z - cz;
  const a = px / rx, b = py / ry, c = pz / rz, k0 = Math.sqrt(a * a + b * b + c * c);
  const d = a / rx, e = b / ry, f = c / rz, k1 = Math.sqrt(d * d + e * e + f * f);
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}
export const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

/** Неравномерные узлы: [[от, шаг], …, [до]] */
export function ticks(...spans: [from: number, step?: number][]) {
  const out: number[] = [];
  for (let i = 0; i < spans.length - 1; i++) {
    const a = spans[i][0], b = spans[i + 1][0], n = Math.max(1, Math.round((b - a) / spans[i][1]!));
    for (let k = 0; k < n; k++) out.push(a + ((b - a) * k) / n);
  }
  out.push(spans[spans.length - 1][0]);
  return out;
}

/** Surface nets на неравномерной решётке + релаксация + проекция на поле. mirror: поле симметрично по X, xs симметричны. */
export function polygonize(field: Field, xs: number[], ys: number[], zs: number[], { mirror = false, relax = 2 } = {}) {
  const nx = xs.length, ny = ys.length, nz = zs.length, V = new Float32Array(nx * ny * nz);
  const id = (i: number, j: number, k: number) => i + nx * (j + ny * k), half = mirror ? (nx + 1) >> 1 : nx;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
    for (let i = 0; i < half; i++) V[id(i, j, k)] = field(xs[i], ys[j], zs[k]);
    if (mirror) for (let i = half; i < nx; i++) V[id(i, j, k)] = V[id(nx - 1 - i, j, k)];
  }
  const cell = new Int32Array(nx * ny * nz).fill(-1), P: number[] = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0;
    for (let c = 0; c < 8; c++) { cv[c] = V[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; if (cv[c] < 0) m |= 1 << c; }
    if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of E) {
      if (((m >> a) & 1) === ((m >> b) & 1)) continue;
      const t = cv[a] / (cv[a] - cv[b]);
      x += (a & 1) + ((b & 1) - (a & 1)) * t; y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++;
    }
    cell[id(i, j, k)] = P.length / 3;
    P.push(xs[i] + (xs[i + 1] - xs[i]) * (x / n), ys[j] + (ys[j + 1] - ys[j]) * (y / n), zs[k] + (zs[k + 1] - zs[k]) * (z / n));
  }
  const I: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) I.push(a, c, b, a, d, c); else I.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = V[id(i, j, k)] < 0;
    if (s !== V[id(i + 1, j, k)] < 0) quad(cell[id(i, j - 1, k - 1)], cell[id(i, j, k - 1)], cell[id(i, j, k)], cell[id(i, j - 1, k)], !s);
    if (s !== V[id(i, j + 1, k)] < 0) quad(cell[id(i - 1, j, k - 1)], cell[id(i - 1, j, k)], cell[id(i, j, k)], cell[id(i, j, k - 1)], !s);
    if (s !== V[id(i, j, k + 1)] < 0) quad(cell[id(i - 1, j - 1, k)], cell[id(i, j - 1, k)], cell[id(i, j, k)], cell[id(i - 1, j, k)], !s);
  }
  const pos = new Float32Array(P), nor = new Float32Array(P.length), nv = P.length / 3, h = 0.0008;
  const grad = (v: number, step: boolean) => { // тетраэдрический градиент; step — шаг Ньютона
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    const a = field(x + h, y - h, z - h), b = field(x - h, y - h, z + h), c = field(x - h, y + h, z - h), d = field(x + h, y + h, z + h);
    const gx = (a - b - c + d) / (4 * h), gy = (-a - b + c + d) / (4 * h), gz = (-a + b - c + d) / (4 * h), l2 = gx * gx + gy * gy + gz * gz + 1e-9;
    if (step) { const f = Math.max(-0.01, Math.min(0.01, (a + b + c + d) / 4 / l2)); pos[v * 3] -= gx * f; pos[v * 3 + 1] -= gy * f; pos[v * 3 + 2] -= gz * f; }
    const l = 1 / Math.sqrt(l2); nor[v * 3] = gx * l; nor[v * 3 + 1] = gy * l; nor[v * 3 + 2] = gz * l;
  };
  for (let v = 0; v < nv; v++) grad(v, true);
  const acc = new Float32Array(P.length), cnt = new Uint16Array(nv);
  for (let r = 0; r < relax; r++) {
    acc.fill(0); cnt.fill(0);
    for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + ((e + 1) % 3)]; for (let c = 0; c < 3; c++) { acc[a * 3 + c] += pos[b * 3 + c]; acc[b * 3 + c] += pos[a * 3 + c]; } cnt[a]++; cnt[b]++; }
    for (let v = 0; v < nv; v++) if (cnt[v]) for (let c = 0; c < 3; c++) pos[v * 3 + c] += (acc[v * 3 + c] / cnt[v] - pos[v * 3 + c]) * 0.6;
    for (let v = 0; v < nv; v++) grad(v, true);
  }
  for (let v = 0; v < nv; v++) grad(v, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(I);
  return g;
}

// ---------- лофт ----------
/** Тело вращения вдоль +Z с произвольными сечениями: rings = [[z, cx, cy, rx, ry], …]. */
export function loft(rings: Ring[], seg = 10) {
  const P: number[] = [], I: number[] = [], n = rings.length;
  for (const [z, cx, cy, rx, ry] of rings) for (let s = 0; s <= seg; s++) { const a = (s / seg) * Math.PI * 2; P.push(cx + Math.sin(a) * rx, cy + Math.cos(a) * ry, z); }
  for (let r = 0; r < n - 1; r++) for (let s = 0; s < seg; s++) { const a = r * (seg + 1) + s, b = a + seg + 1; I.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  if (rings[n - 1][0] > rings[0][0]) { const ix = g.index!.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } }
  g.computeVertexNormals();
  const N = g.attributes.normal; // шов лофта
  for (let r = 0; r < n; r++) { const a = r * (seg + 1), b = a + seg, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l); }
  return g;
}
/** Плоский лист по сетке: fn(u,v) → [x,y,z]. */
export function sheet(fn: (u: number, v: number) => Vec3, nu: number, nv: number) {
  const P: number[] = [], U: number[] = [], I: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { P.push(...fn(i / nu, j / nv)); U.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; I.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  return g;
}
/** Цвет вершины функцией fn(x,y,z,nx,ny,nz,out:Color). */
export function paint<G extends THREE.BufferGeometry>(g: G, fn: PaintFn | THREE.ColorRepresentation): G {
  const p = g.attributes.position, n = g.attributes.normal, a = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { if (typeof fn === 'function') fn(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), c); else c.set(fn); a.set([c.r, c.g, c.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/** Много жёстких деталей → один SkinnedMesh (один draw call). parts: [{geo, bone:'имя', bone2?, weight?(x,y,z) — доля второй кости}], bones: {имя:{parent,pos}} */
export function rigidSkin(parts: SkinPart[], bones: Record<string, BoneDef>, material: THREE.Material) {
  const names = Object.keys(bones), B: Record<string, THREE.Bone> = {}, list: THREE.Bone[] = [];
  for (const n of names) { const b = new THREE.Bone(); b.name = n; b.position.set(...bones[n].pos); B[n] = b; list.push(b); }
  for (const n of names) if (bones[n].parent) B[bones[n].parent!].add(B[n]);
  const geos = parts.map(({ geo, bone, bone2, weight }) => { // геометрия задана в системе своей кости
    const g = geo.index ? geo.toNonIndexed() : geo, k = names.indexOf(bone), c = g.attributes.position.count;
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(a)) g.deleteAttribute(a);
    const si = new Uint16Array(c * 4), sw = new Float32Array(c * 4); const P = g.attributes.position, k2 = names.indexOf(bone2!); for (let i = 0; i < c; i++) { const w = weight ? weight(P.getX(i), P.getY(i), P.getZ(i)) : 0; si[i * 4] = k; sw[i * 4] = 1 - w; if (w) { si[i * 4 + 1] = k2; sw[i * 4 + 1] = w; } }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    return g;
  });
  const mesh = new THREE.SkinnedMesh(mergeGeometries(geos), material);
  for (const b of list) if (!b.parent) mesh.add(b);
  mesh.bind(new THREE.Skeleton(list, list.map(() => new THREE.Matrix4())), new THREE.Matrix4());
  mesh.frustumCulled = false;
  return { mesh, bones: B };
}

// ---------- движение ----------
/** Критически затухающая пружина: s = {x, v}. Устойчива при любом dt. */
export function spring(s: Spring, target: number, omega: number, dt: number) {
  const e = Math.exp(-omega * dt), d = s.x - target, j = s.v + omega * d;
  s.x = target + (d + j * dt) * e; s.v = (s.v - omega * j * dt) * e;
  return s.x;
}
/** Гладкий шум 1D −1…1 — вместо механических синусов. */
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
export function noise(t: number, seed = 0) { const i = Math.floor(t), f = t - i, u = f * f * f * (f * (f * 6 - 15) + 10); return hash(i + seed * 57.3) * (1 - u) + hash(i + 1 + seed * 57.3) * u; }
export const wrapPi = (a: number) => { a = (a + Math.PI) % (Math.PI * 2); return (a < 0 ? a + Math.PI * 2 : a) - Math.PI; };
export const rand = (a: number, b: number) => a + (b - a) * Math.random();
