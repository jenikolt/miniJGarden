// decor/props/parts.ts — детали моделей: [{geo, mat, matrix}] из GLB или из простого запасного варианта.
import type { Ctx } from '../../core/types.ts';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tint, cyl, box, mat4, isMesh } from '../../core/kit.ts';

/** Деталь модели: геометрия на своём месте и имя материала. */
export interface ModelPart { geo: THREE.BufferGeometry; mat: string }
export type FallPart = [geo: THREE.BufferGeometry, mat: string, matrix?: THREE.Matrix4, color?: THREE.ColorRepresentation];
export type Fallback = () => FallPart[];

/** Список деталей модели; fallback() — массив [гео, материал, матрица?, цвет?]. */
export function partsOf(ctx: Ctx, name: string, fallback: Fallback): ModelPart[] {
  const obj = ctx.models!.get(name);
  if (!obj) return fallback().map(([geo, mat, matrix, color]) => { const g = geo.clone(); if (color !== undefined || !g.attributes.color) tint(g, color ?? 0xffffff); if (matrix) g.applyMatrix4(matrix); return { geo: g, mat }; });
  obj.updateMatrixWorld(true);
  const list: ModelPart[] = [];
  obj.traverse((o) => { if (isMesh(o)) list.push({ geo: o.geometry.clone().applyMatrix4(o.matrixWorld), mat: o.material.name || 'stone' }); });
  return list;
}

/** Привести к единому набору атрибутов (без индекса), чтобы детали сливались. */
export function plainGeo(geo: THREE.BufferGeometry) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.color) tint(g, 0xffffff);
  const c = g.attributes.color;
  if (c.itemSize === 4 || !(c.array instanceof Float32Array)) {
    const a = new Float32Array(c.count * 3);
    for (let i = 0; i < c.count; i++) { a[i * 3] = c.getX(i); a[i * 3 + 1] = c.getY(i); a[i * 3 + 2] = c.getZ(i); }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  }
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(c.count * 2), 2));
  g.morphAttributes = {};
  return g;
}
export const merge = (list: THREE.BufferGeometry[]) => mergeGeometries(list.map(plainGeo), false);

/** Слить детали по материалу → Map(имя → геометрия). Для подвижных объектов. */
export function byMaterial(parts: ModelPart[]) {
  const map = new Map<string, THREE.BufferGeometry | THREE.BufferGeometry[]>(); // сначала списки, затем слитое
  for (const p of parts) { if (!map.has(p.mat)) map.set(p.mat, []); (map.get(p.mat) as THREE.BufferGeometry[]).push(p.geo); }
  for (const [k, v] of map) map.set(k, merge(v as THREE.BufferGeometry[]));
  return map as Map<string, THREE.BufferGeometry>;
}

/** Невидимая зона нажатия: крупнее самой вещицы, чтобы попадать пальцем. */
const hitMat = new THREE.MeshBasicMaterial({ visible: false });
export function hitBox(w: number, h: number, d: number, x: number, y: number, z: number, action: string, index = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), hitMat);
  m.position.set(x, y, z); m.userData.action = action; m.userData.index = index; m.name = 'hit:' + action;
  m.updateMatrix(); m.matrixAutoUpdate = false;
  return m;
}

/** Мягкая деформация сферы в камень. */
export function pebbleGeo(r: number, detail: number | 'octa' = 1, seed = 1, flat = 0.6, bottom = true) {
  let g: THREE.BufferGeometry = detail === 'octa' ? new THREE.OctahedronGeometry(1, 1) : new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal');
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = 1 + 0.1 * Math.sin(v.x * 2.3 + seed * 1.7) + 0.08 * Math.sin(v.z * 3.1 + seed * 2.9 + v.y * 1.3);
    p.setXYZ(i, v.x * n * r, v.y * r * flat * (0.94 + 0.08 * n), v.z * n * r * (0.74 + 0.1 * Math.sin(seed * 4)));
  }
  if (!bottom) { // нижнюю половину не видно
    const keep = []; for (let i = 0; i < p.count; i += 3) if (Math.max(p.getY(i), p.getY(i + 1), p.getY(i + 2)) > -r * flat * 0.3) for (let k = 0; k < 3; k++) keep.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k));
    g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
  }
  const q = g.attributes.position, nn = new Float32Array(q.count * 3), uv = new Float32Array(q.count * 2);
  for (let i = 0; i < q.count; i++) { // гладкая нормаль эллипсоида
    v.set(q.getX(i), q.getY(i) / (flat * flat), q.getZ(i) / 0.6).normalize(); v.toArray(nn, i * 3);
    uv[i * 2] = q.getX(i) + q.getY(i) * 0.5; uv[i * 2 + 1] = q.getZ(i) + q.getY(i) * 0.5;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return tint(g, 0xffffff);
}

/** Простые запасные модели. */
export const FALL = {
  toro_kasuga: (): FallPart[] => [
    [cyl(0.24, 0.3, 0.14, 6), 'stoneMoss', mat4(0, 0.07)], [cyl(0.095, 0.12, 0.66, 12), 'stone', mat4(0, 0.46)],
    [cyl(0.22, 0.13, 0.12, 6), 'stone', mat4(0, 0.85)], ...[0, 1, 2, 3, 4, 5].map((i): FallPart => [box(0.05, 0.24, 0.05), 'stone', mat4(Math.sin((i * Math.PI) / 3) * 0.15, 1.02, Math.cos((i * Math.PI) / 3) * 0.15, 0, (i * Math.PI) / 3)]),
    [cyl(0.125, 0.125, 0.22, 6), 'paper', mat4(0, 1.02)], [cyl(0.08, 0.34, 0.2, 6), 'stoneMoss', mat4(0, 1.24)], [cyl(0.02, 0.07, 0.17, 10), 'stone', mat4(0, 1.42)],
  ],
  toro_yukimi: (): FallPart[] => [
    ...[0, 1, 2].map((i): FallPart => [box(0.09, 0.3, 0.1, 0.01), 'stone', mat4(Math.sin(i * 2.094) * 0.2, 0.14, Math.cos(i * 2.094) * 0.2, 0.25, i * 2.094)]),
    [cyl(0.26, 0.2, 0.09, 6), 'stone', mat4(0, 0.32)], ...[0, 1, 2, 3, 4, 5].map((i): FallPart => [box(0.045, 0.2, 0.045), 'stone', mat4(Math.sin((i * Math.PI) / 3) * 0.17, 0.46, Math.cos((i * Math.PI) / 3) * 0.17, 0, (i * Math.PI) / 3)]),
    [cyl(0.145, 0.145, 0.18, 6), 'paper', mat4(0, 0.46)], [cyl(0.1, 0.46, 0.17, 6), 'stoneMoss', mat4(0, 0.64)], [cyl(0.02, 0.06, 0.1, 10), 'stone', mat4(0, 0.77)],
  ],
  andon: (): FallPart[] => [
    [box(0.24, 0.03, 0.24, 0.006), 'woodDark', mat4(0, 0.03)], [box(0.19, 0.36, 0.19), 'paper', mat4(0, 0.24)],
    ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]): FallPart => [box(0.018, 0.48, 0.018), 'woodDark', mat4(x * 0.1, 0.24, z * 0.1)]), [box(0.23, 0.015, 0.23), 'woodDark', mat4(0, 0.44)],
  ],
  chochin: (): FallPart[] => {
    const pts = []; for (let i = 0; i <= 18; i++) { const t = i / 18; pts.push(new THREE.Vector2(0.075 + 0.075 * Math.sin(Math.PI * t) ** 0.6 + (i % 2) * 0.004, -0.34 + t * 0.26)); }
    return [[new THREE.LatheGeometry(pts, 20), 'paper'], [cyl(0.078, 0.078, 0.022, 16), 'woodDark', mat4(0, -0.071)], [cyl(0.078, 0.074, 0.022, 16), 'woodDark', mat4(0, -0.349)], [cyl(0.004, 0.004, 0.07, 5), 'woodDark', mat4(0, -0.03)]];
  },
  furin: (): FallPart[] => {
    const pts = [[0.004, 0], [0.012, -0.006], [0.03, -0.014], [0.044, -0.032], [0.049, -0.058], [0.052, -0.078], [0.057, -0.086], [0.051, -0.083], [0.045, -0.058], [0.036, -0.032], [0.008, -0.018]].map((p) => new THREE.Vector2(...p)).reverse();
    return [[new THREE.LatheGeometry(pts, 18), 'metal'], [new THREE.TorusGeometry(0.009, 0.0025, 5, 10), 'metal', mat4(0, 0.006)]];
  },
  tsukubai: (): FallPart[] => {
    const pts = [[0.02, 0], [0.28, 0], [0.35, 0.14], [0.35, 0.34], [0.31, 0.46], [0.27, 0.49], [0.23, 0.47], [0.2, 0.38], [0.12, 0.33], [0.001, 0.32]].map((p) => new THREE.Vector2(...p));
    return [[new THREE.LatheGeometry(pts, 20), 'stoneMoss']];
  },
  teapot: (): FallPart[] => [[new THREE.SphereGeometry(0.075, 16, 10), 'stoneDark', mat4(0, 0.06, 0, 0, 0, 0, [1, 0.8, 1])], [cyl(0.012, 0.018, 0.08, 8), 'stoneDark', mat4(0.085, 0.075, 0, 0, 0, -0.9)], [new THREE.TorusGeometry(0.055, 0.006, 5, 14, Math.PI), 'bamboo', mat4(0, 0.1)], [cyl(0.03, 0.034, 0.012, 12), 'stoneDark', mat4(0, 0.122)]],
  cup: (): FallPart[] => [[new THREE.LatheGeometry([[0.001, 0.004], [0.022, 0.004], [0.031, 0.02], [0.034, 0.055], [0.031, 0.055], [0.027, 0.022], [0.001, 0.016]].map((p) => new THREE.Vector2(...p)), 14), 'ceramic']],
  rake: (): FallPart[] => [[cyl(0.014, 0.016, 1.42, 8), 'bamboo', mat4(0, 0.02, 0, Math.PI / 2)], [box(0.44, 0.03, 0.045, 0.006), 'wood', mat4(0, 0.025, 0.73)], ...[-2, -1, 0, 1, 2].map((i): FallPart => [box(0.02, 0.09, 0.02), 'wood', mat4(i * 0.095, -0.02, 0.73)])],
  step: (seed: number): Fallback => () => { const g = new THREE.CylinderGeometry(0.29, 0.32, 0.1, 18, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.09 * Math.sin(a * 2 + seed) + 0.06 * Math.sin(a * 3 + seed * 2.3); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k * 0.92); } p.needsUpdate = true; g.computeVertexNormals(); return [[g, 'stone', mat4(0, 0.05)]]; },
  rock: (seed: number, flat: number): Fallback => () => [[pebbleGeo(0.42, 2, seed, flat), 'stone', mat4(0, 0.42 * flat * 0.7)]],
};
