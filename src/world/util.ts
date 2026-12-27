// world/util.ts — общие помощники архитектуры: брус с волокном вдоль длины, лента, шум, патч материалов.
import * as THREE from 'three';
import { rng, box, boxUV, mat4, type Rng, type Batch } from '../core/kit.ts';
import type { Vec3 } from '../core/types.ts';

const uvR = rng(4711);

type Axis = 'x' | 'y' | 'z';
/** Брус: волокно (V текстуры) идёт вдоль самой длинной стороны, сдвиг UV случаен — доски не повторяются. */
export function bar(w: number, h: number, d: number, bevel = 0) {
  const g = box(w, h, d, bevel), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  const long = w >= h && w >= d ? 'x' : h >= d ? 'y' : 'z', ou = uvR() * 3, ov = uvR() * 3;
  for (let i = 0; i < p.count; i++) {
    const c = { x: p.getX(i), y: p.getY(i), z: p.getZ(i) }, a = { x: Math.abs(n.getX(i)), y: Math.abs(n.getY(i)), z: Math.abs(n.getZ(i)) };
    const face = a.x >= a.y && a.x >= a.z ? 'x' : a.y >= a.z ? 'y' : 'z';
    const rest = (['x', 'y', 'z'] as Axis[]).filter((k) => k !== face);
    const v = rest.includes(long) ? long : rest[1], u = rest.find((k) => k !== v)!;
    uv.setXY(i, c[u] + ou, c[v] + ov);
  }
  return g;
}

// Оттенок в коде — только яркость; тёплую «рыжину» основы гасим до выдержанной древесины и сухого камня.
const AGE: Record<string, Vec3 | undefined> = { wood: [0.74, 0.96, 1.4], woodDark: [0.86, 1.02, 1.28], woodOld: [0.95, 1, 1.05], stone: [1, 1, 0.98], stoneDark: [1, 1, 1], red: [0.8, 1.75, 2.0], soil: [0.86, 1, 1.22], roof: [1.12, 1.1, 1.06] };
const _c = new THREE.Color();
export function aged(mat: string, color: THREE.ColorRepresentation = 0xffffff) {
  const k = AGE[mat]; if (!k) return color;
  _c.set(color); const l = Math.pow(_c.r * 0.3 + _c.g * 0.55 + _c.b * 0.15, 0.55);
  return new THREE.Color(k[0] * l, k[1] * l, k[2] * l);
}

export interface Builder {
  B: Batch;
  add(g: THREE.BufferGeometry, mat: string, m?: THREE.Matrix4 | null, c?: THREE.ColorRepresentation): Builder;
  span(mat: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color?: THREE.ColorRepresentation, bevel?: number): Builder;
  beam(mat: string, a: Vec3, b: Vec3, w: number, h: number, color?: THREE.ColorRepresentation, bevel?: number): Builder;
}
/** Удобная обёртка над Batch: коробки по габаритам и брусья между точками. */
export function builder(B: Batch): Builder {
  const z = new THREE.Vector3(0, 0, 1), up = new THREE.Vector3(0, 1, 0);
  const o: Builder = {
    B,
    add: (g, mat, m, c) => { B.add(g, mat, m, c === undefined && g.attributes.color ? undefined : aged(mat, c)); g.dispose(); return o; },
    /** Коробка по пределам осей. */
    span(mat, x0, x1, y0, y1, z0, z1, color = 0xffffff, bevel = 0) {
      return o.add(bar(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), bevel), mat, mat4((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), color);
    },
    /** Брус сечением w×h от точки a к точке b. */
    beam(mat, a, b, w, h, color = 0xffffff, bevel = 0) {
      const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), L = D.length(); D.normalize();
      const s = Math.abs(D.y) > 0.99 ? z.clone() : new THREE.Vector3().crossVectors(up, D).normalize();
      const m = new THREE.Matrix4().makeBasis(s, new THREE.Vector3().crossVectors(D, s), D).setPosition(A.addScaledVector(D, L / 2));
      return o.add(bar(w, h, L, bevel), mat, m, color);
    },
  };
  return o;
}

/** Изогнутая доска: верхняя и нижняя линии точек [x,y,z], толщина — вектор off. */
export function ribbon(top: Vec3[], bottom: Vec3[], off: Vec3) {
  const pos: number[] = [], uv: number[] = [], add = (p: Vec3): Vec3 => [p[0] + off[0], p[1] + off[1], p[2] + off[2]];
  const quad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, ua: number, ub: number, va: number, vb: number) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); uv.push(ua, va, ub, va, ub, vb, ua, va, ub, vb, ua, vb); };
  let l = 0; const n = top.length;
  for (let i = 0; i < n - 1; i++) {
    const t0 = top[i], t1 = top[i + 1], b0 = bottom[i], b1 = bottom[i + 1], T0 = add(t0), T1 = add(t1), B0 = add(b0), B1 = add(b1);
    const s = Math.hypot(t1[0] - t0[0], t1[1] - t0[1], t1[2] - t0[2]), h = Math.hypot(t0[0] - b0[0], t0[1] - b0[1], t0[2] - b0[2]);
    quad(b0, t0, t1, b1, 0, h, l, l); uv.splice(-12, 12, 0, l, h, l, h, l + s, 0, l, h, l + s, 0, l + s);
    quad(T0, B0, B1, T1, 0, 0, 0, 0); uv.splice(-12, 12, h, l, 0, l, 0, l + s, h, l, 0, l + s, h, l + s);
    quad(t0, T0, T1, t1, 0, 0, 0, 0); uv.splice(-12, 12, 0, l, 0.05, l, 0.05, l + s, 0, l, 0.05, l + s, 0, l + s);
    quad(B0, b0, b1, B1, 0, 0, 0, 0); uv.splice(-12, 12, 0.05, l, 0, l, 0, l + s, 0.05, l, 0, l + s, 0.05, l + s);
    l += s;
  }
  quad(bottom[0], add(bottom[0]), add(top[0]), top[0], 0, 0.05, 0, 0.1);
  quad(add(bottom[n - 1]), bottom[n - 1], top[n - 1], add(top[n - 1]), 0, 0.05, 0, 0.1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  // Ориентация граней: наружу от центральной линии. Если off смотрит «не туда», переворачиваем обход.
  const a = new THREE.Vector3(...bottom[0]), e1 = new THREE.Vector3(...top[0]).sub(a), e2 = new THREE.Vector3(...top[1]).sub(a);
  if (e1.cross(e2).dot(new THREE.Vector3(...off)) > 0) { const P = g.attributes.position.array, U = g.attributes.uv.array; for (let i = 0; i < P.length / 9; i++) { for (let k = 0; k < 3; k++) { const t = P[i * 9 + 3 + k]; P[i * 9 + 3 + k] = P[i * 9 + 6 + k]; P[i * 9 + 6 + k] = t; } for (let k = 0; k < 2; k++) { const t = U[i * 6 + 2 + k]; U[i * 6 + 2 + k] = U[i * 6 + 4 + k]; U[i * 6 + 4 + k] = t; } } }
  g.computeVertexNormals();
  return g;
}

const hash = (x: number, y: number) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Гладкий шум 0…1. */
export function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x: number, y: number) => noise(x, y) * 0.55 + noise(x * 2.1 + 7, y * 2.1 + 3) * 0.29 + noise(x * 4.3 + 1, y * 4.3 + 9) * 0.16;

/** Камень-запаска: икосаэдр со сглаженной деформацией, начало координат — центр низа. */
export function roughStone(r: Rng, sx: number, sy: number, sz: number, detail = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, s = r() * 90;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.74 + 0.5 * noise(x * 1.6 + s, y * 1.6 + z * 1.9 + s);
    p.setXYZ(i, x * k * sx, Math.max(-0.45, y * k) * sy + sy * 0.45, z * k * sz);
  }
  g.computeVertexNormals(); boxUV(g); // UV по граням — до сглаживания, иначе камень «течёт»
  // сгладить нормали по совпадающим точкам
  const n = g.attributes.normal, map = new Map<string, Vec3>(), key = (i: number) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), a: Vec3 = map.get(k) || [0, 0, 0]; a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); map.set(k, a); }
  for (let i = 0; i < p.count; i++) { const a = map.get(key(i))!, l = Math.hypot(...a) || 1; n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
  return g;
}

/** Клон материала с дополнительным патчем поверх патча художника. */
export function patched(mat: THREE.MeshStandardMaterial, key: string, fn: (s: THREE.WebGLProgramParametersWithUniforms) => void) {
  const m = mat.clone(); m.name = mat.name + '+' + key;
  const base = mat.onBeforeCompile, baseKey = mat.customProgramCacheKey?.bind(mat);
  m.onBeforeCompile = (s, r) => { base?.call(mat, s, r); fn(s); };
  m.customProgramCacheKey = () => key + '|' + (baseKey ? baseKey() : '');
  return m;
}
