// decor/flora/plants.ts — рецепты отдельных растений в Soup (общие для сада и кустиков игрока).
import * as THREE from 'three';
import { TILE } from './atlas.ts';
import type { Rng } from '../../core/kit.ts';
import type { Soup } from './foliage.ts';

export const V = (x?: number, y?: number, z?: number) => new THREE.Vector3(x, y, z);
export const C = (h: THREE.ColorRepresentation) => new THREE.Color(h);
const c1 = C(0), c2 = C(0);

/** Дуга побега из точки o под азимутом a: длина, начальный подъём, провисание. */
export function arc(o: THREE.Vector3, a: number, len: number, rise: number, droop: number, n = 5) {
  const pts = [], ca = Math.cos(a), sa = Math.sin(a); let x = o.x, y = o.y, z = o.z, e = rise;
  pts.push(V(x, y, z)); for (let i = 0; i < n; i++) { const s = len / n; x += ca * Math.cos(e) * s; z += sa * Math.cos(e) * s; y += Math.sin(e) * s; e -= droop / n; pts.push(V(x, y, z)); }
  return pts;
}
export function fern(S: Soup, R: Rng, o: THREE.Vector3, size: number, { fronds = 11, col = 0x5d8f36, seg = 6, sway = 0.06 } = {}) {
  const a0 = R() * 6.283;
  for (let i = 0; i < fronds; i++) {
    const inner = i % 3 === 2, a = a0 + i * 2.4 + R.range(-0.2, 0.2), len = size * (inner ? 0.75 : 1) * R.range(0.85, 1.12), w = len * 0.36;
    c1.set(col).multiplyScalar(R.range(0.82, 1.12)); if (inner) c1.lerp(c2.set(0x9dbb52), 0.45);
    S.strip(arc(o, a, len, inner ? 1.35 : R.range(0.95, 1.2), inner ? 1.0 : R.range(1.35, 1.75), seg), (t) => w * (t < 0.06 ? 0.3 : 1), V(-Math.sin(a), 0, Math.cos(a)), TILE.fern, c1, { l0: 0.5, l1: 1.08, sway: sway * size, flut: 0.003, cup: 0.1 });
  }
}
export function sedge(S: Soup, R: Rng, o: THREE.Vector3, size: number, { blades = 26, col = 0x7d9a44, stripe = false, sway = 0.12, seg = 4, w = 0.013 } = {}) {
  for (let i = 0; i < blades; i++) {
    const a = R() * 6.283, len = size * R.range(0.65, 1.15), p = V(o.x + Math.cos(a) * size * 0.07 * R(), o.y, o.z + Math.sin(a) * size * 0.07 * R());
    c1.set(col).lerp(c2.set(stripe ? 0xd9d592 : 0xb5b765), R() * 0.55).multiplyScalar(R.range(0.85, 1.1));
    S.strip(arc(p, a, len, R.range(1.05, 1.5), R.range(0.9, 2.1), seg), (t) => w * (1 - Math.pow(t, 2.2) * 0.94) * (0.7 + t * 0.6), V(-Math.sin(a), 0, Math.cos(a)), 0, c1, { l0: 0.42, l1: 1.05, sway: sway * size, flut: 0.002, solid: true });
  }
}
export function hosta(S: Soup, R: Rng, o: THREE.Vector3, size: number, { leaves = 15, col = 0x6d9a58 } = {}) {
  for (let i = 0; i < leaves; i++) {
    const t = i / leaves, a = i * 2.4 + R.range(-0.2, 0.2), len = size * (1.05 - t * 0.45) * R.range(0.9, 1.1), rise = 0.5 + t * 0.75;
    const stem = arc(o, a, len * 0.45, rise + 0.35, 0.35, 2), side = V(-Math.sin(a), 0, Math.cos(a)); c1.set(col).multiplyScalar(R.range(0.8, 1.12));
    S.strip(stem, () => 0.014, side, 0, c1, { l0: 0.5, l1: 0.8, solid: true, sway: 0.01 });
    S.strip(arc(stem[2], a, len * 0.75, rise * 0.75, 1.25, 4), () => len * 0.52, side, TILE.hosta, c1, { l0: 0.72, l1: 1.08, sway: 0.03 * size, flut: 0.003, cup: 0.13 });
  }
}
export function iris(S: Soup, R: Rng, o: THREE.Vector3, size: number, bloom: boolean) {
  for (let i = 0; i < 11; i++) { const a = R() * 6.283, p = V(o.x + R.range(-0.06, 0.06), o.y, o.z + R.range(-0.06, 0.06)); c1.set(0x5c8b45).lerp(c2.set(0x93ad5a), R() * 0.5); S.strip(arc(p, a, size * R.range(0.7, 1.1), R.range(1.32, 1.54), R.range(0.05, 0.55), 4), (t) => 0.026 * (1 - t * t * 0.95), V(-Math.sin(a), 0, Math.cos(a)), 0, c1, { l0: 0.4, l1: 1, sway: 0.1 * size, solid: true }); }
  if (!bloom) return;
  const h = size * 1.12, top = V(o.x, o.y + h, o.z), a0 = R() * 6; c1.set(0x6f9048); S.strip([V(o.x, o.y, o.z), V(o.x, o.y + h * 0.5, o.z), top], () => 0.01, V(1, 0, 0), 0, c1, { solid: true, sway: 0.11 * size });
  for (let i = 0; i < 6; i++) { // три опущенных и три стоячих лепестка
    const a = a0 + (i / 6) * 6.283, up = i % 2; c1.set(up ? 0x7c62b8 : 0x5a3f9e);
    const k = S.count; S.strip(arc(top, a, up ? 0.07 : 0.1, up ? 1.35 : 0.65, up ? 0.5 : 2.1, 4), (t) => (up ? 0.036 : 0.058) * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.86)), V(-Math.sin(a), 0, Math.cos(a)), 0, c1, { l0: up ? 0.9 : 1.6, l1: 1.05, solid: true });
    for (let q = k; q < S.count; q++) S.w[q * 2] = 0.11 * size;
  }
}
interface ClippedOptions { put: (p: THREE.Vector3, n: THREE.Vector3, h: number) => void; flat?: number; lobes?: number; detail?: number; col?: number; bump?: number; sway?: number; count?: number; spread?: number }
/** Подстриженный куст: лопасти-купола + карточки листьев. put(p, n, size, top) — куда класть лист. */
export function clipped(S: Soup, R: Rng, o: THREE.Vector3, r: number, { flat = 0.78, lobes = 4, detail = 3, col = 0x5d8638, bump = 0.05, sway = 0.01, put, count = 100, spread = 0.42 }: ClippedOptions = {} as ClippedOptions) {
  const L = [{ x: o.x, y: o.y + r * flat * 0.28, z: o.z, r: r * 0.86, h: r * flat * 0.78 }];
  for (let i = 0; i < lobes; i++) { const a = (i / lobes) * 6.283 + R.range(-0.4, 0.4), k = R.range(0.5, 0.64) * r; L.push({ x: o.x + Math.cos(a) * r * spread, y: o.y + r * flat * R.range(0.12, 0.26), z: o.z + Math.sin(a) * r * spread, r: k, h: k * flat * 1.02 }); }
  L.forEach((b, i) => S.dome(b.x, b.y, b.z, b.r * 0.95, b.h * 0.95, b.r * 0.95, { detail: i ? Math.max(1, detail - 1) : detail, cut: -0.45, tile: TILE.leafDense, col: C(col), l0: 0.42, l1: 1.1, bump, seed: i * 3 + r * 100, sway }));
  const sum = L.reduce((a, b) => a + b.r * b.r, 0);
  for (let i = 0; i < count; i++) {
    let w = R() * sum, j = 0; while ((w -= L[j].r ** 2) > 0 && j < L.length - 1) j++;
    const b = L[j], a = R() * 6.283, u = R.range(-0.4, 1), q = Math.sqrt(1 - u * u), n = V(Math.cos(a) * q, u, Math.sin(a) * q), p = V(b.x + n.x * b.r * 0.98, b.y + u * b.h * 0.98, b.z + n.z * b.r * 0.98);
    if (p.y < o.y || L.some((m, k) => k !== j && ((p.x - m.x) / m.r) ** 2 + ((p.y - m.y) / m.h) ** 2 + ((p.z - m.z) / m.r) ** 2 < 0.86)) continue;
    n.set(n.x / b.r, n.y / b.h, n.z / b.r).normalize(); put(p, n, Math.min(1, Math.max(0, (p.y - o.y) / (r * flat))));
  }
}
/** Повёрнутая к нормали карточка в Soup. */
export function facing(S: Soup, R: Rng, p: THREE.Vector3, n: THREE.Vector3, size: number, tile: number, col: THREE.Color, opt: { sway: number; base: number; flut?: number; }, j = 0.5) {
  const d = n.clone().add(V(R.range(-j, j), R.range(-0.2, 0.6) * j * 2, R.range(-j, j))).normalize(), a = R() * 6.283, x = V(-d.z, 0, d.x); if (x.lengthSq() < 1e-4) x.set(1, 0, 0); x.normalize();
  const y = d.clone().cross(x), s = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a)).multiplyScalar(size), u = y.multiplyScalar(Math.cos(a)).addScaledVector(x, -Math.sin(a)).multiplyScalar(size);
  S.card(p.clone().addScaledVector(u, -0.5), s, u, n, tile, col, opt);
}
