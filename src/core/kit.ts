// core/kit.ts — геометрия-кит: детерминированный rng, UV в метрах, слияние по материалу.
import * as THREE from 'three';
import type { Mats, Vec3 } from './types.ts';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/** Повторяемый генератор случайных чисел. */
export interface Rng { (): number; range(a: number, b: number): number; pick<T>(arr: readonly T[]): T }
export function rng(seed = 1): Rng {
  let s = seed >>> 0 || 1;
  const f = (): number => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return Object.assign(f, { range: (a: number, b: number) => a + (b - a) * f(), pick: <T>(arr: readonly T[]): T => arr[Math.floor(f() * arr.length)]! });
}
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Экспоненциальное сглаживание, не зависящее от FPS. */
export const damp = (a: number, b: number, k: number, dt: number) => lerp(a, b, 1 - Math.exp(-k * dt));

/** Коробка с UV в метрах; bevel > 0 — фаска. Центр в начале координат. */
export function box(w: number, h: number, d: number, bevel = 0): THREE.BufferGeometry {
  let g: THREE.BufferGeometry;
  if (bevel > 0) {
    const b = Math.min(bevel, w / 2.01, h / 2.01, d / 2.01);
    const s = new THREE.Shape(), x = w / 2 - b, y = h / 2 - b;
    s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
    g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSegments: 1, bevelSize: b, bevelThickness: b, steps: 1 });
    g.translate(0, 0, -(d - 2 * b) / 2);
  } else g = new THREE.BoxGeometry(w, h, d);
  return boxUV(g);
}
/** Цилиндр: UV u = дуга в метрах, v = высота в метрах. */
export function cyl(rTop: number, rBottom: number, h: number, seg = 12, open = false) {
  const g = new THREE.CylinderGeometry(rTop, rBottom, h, seg, 1, open);
  const uv = g.attributes.uv, n = g.attributes.normal, r = Math.max(rTop, rBottom);
  for (let i = 0; i < uv.count; i++) if (Math.abs(n.getY(i)) < 0.9) uv.setXY(i, uv.getX(i) * Math.PI * 2 * r, uv.getY(i) * h);
  return g;
}
/** Труба по точкам [[x,y,z],…]. */
export function tube(points: (THREE.Vector3 | Vec3)[], radius: number, seg = 24, radial = 7) {
  const c = new THREE.CatmullRomCurve3(points.map((p) => (p instanceof THREE.Vector3 ? p : new THREE.Vector3(...p))));
  const g = new THREE.TubeGeometry(c, seg, radius, radial, false), L = c.getLength(), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * Math.PI * 2 * radius, uv.getX(i) * L);
  return g;
}
/** Кубическая проекция UV в метрах по нормалям (грани должны быть разделены или плоские). */
export function boxUV<G extends THREE.BufferGeometry>(g: G): G {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (ay >= ax && ay >= az) { uv[i * 2] = x; uv[i * 2 + 1] = z; } else if (ax >= az) { uv[i * 2] = z; uv[i * 2 + 1] = y; } else { uv[i * 2] = x; uv[i * 2 + 1] = y; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
/** Окраска вершин целиком: умножается на цвет материала (у материалов из mats vertexColors включены). */
export function tint<G extends THREE.BufferGeometry>(g: G, color: THREE.ColorRepresentation): G {
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
/** Матрица из позиции, поворота XYZ и масштаба. */
export function mat4(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s: number | Vec3 = 1): THREE.Matrix4 {
  if (typeof s === 'number') _s.set(s, s, s); else _s.set(...s);
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s);
}

/** Сетка с одним материалом — других в саду нет. */
export const isMesh = (o: THREE.Object3D): o is THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> => (o as THREE.Mesh).isMesh === true;

/** Накопитель статичной геометрии: одна сетка (draw call) на материал. */
export class Batch {
  readonly map = new Map<string, THREE.BufferGeometry[]>();
  readonly mats: Pick<Mats, 'get'>;
  constructor(mats: Pick<Mats, 'get'>) { this.mats = mats; }
  /** opts: {color, uv:false — ничего не менять} */
  add(geo: THREE.BufferGeometry, matName: string, matrix?: THREE.Matrix4 | null, color?: THREE.ColorRepresentation): this {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) boxUV(g);
    if (color !== undefined || !g.attributes.color) tint(g, color ?? 0xffffff);
    if (g.attributes.color.itemSize === 4) { const c = g.attributes.color, a = new Float32Array(c.count * 3); for (let i = 0; i < c.count; i++) { a[i * 3] = c.getX(i); a[i * 3 + 1] = c.getY(i); a[i * 3 + 2] = c.getZ(i); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
    g.morphAttributes = {};
    if (matrix) g.applyMatrix4(matrix);
    const list = this.map.get(matName); if (list) list.push(g); else this.map.set(matName, [g]);
    return this;
  }
  /** Добавить Object3D (например, модель из ctx.models) — его меши уходят в слияние. */
  addObject(obj: THREE.Object3D, matrix?: THREE.Matrix4 | null): this {
    obj.updateMatrixWorld(true);
    obj.traverse((o) => { if (isMesh(o)) this.add(o.geometry, o.material.name || 'stone', matrix ? _m.clone().multiplyMatrices(matrix, o.matrixWorld) : o.matrixWorld); });
    return this;
  }
  build({ cast = true, receive = true, name = 'batch' } = {}) {
    const group = new THREE.Group(); group.name = name;
    for (const [matName, list] of this.map) {
      const g = mergeVertices(mergeGeometries(list, false), 1e-4);
      const mesh = new THREE.Mesh(g, this.mats.get(matName));
      mesh.name = name + ':' + matName; mesh.castShadow = cast; mesh.receiveShadow = receive;
      mesh.matrixAutoUpdate = false; group.add(mesh);
      list.forEach((x) => x.dispose());
    }
    this.map.clear();
    return group;
  }
}

/** InstancedMesh из списка матриц и (необязательно) цветов. */
export function instanced(geo: THREE.BufferGeometry, material: THREE.Material, matrices: THREE.Matrix4[], colors?: THREE.Color[] | null, { cast = false, receive = true } = {}) {
  const m = new THREE.InstancedMesh(geo, material, matrices.length);
  matrices.forEach((x, i) => { m.setMatrixAt(i, x); if (colors) m.setColorAt(i, colors[i % colors.length]!); });
  m.castShadow = cast; m.receiveShadow = receive; m.computeBoundingSphere();
  return m;
}
