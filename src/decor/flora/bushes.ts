// decor/flora/bushes.ts — кустики игрока: makeBush(kind, seed). Одна сетка, ≤ 900 треугольников.
import * as THREE from 'three';
import type { GreenKind } from '../../core/types.ts';
import { rng, type Rng } from '../../core/kit.ts';
import { TILE } from './atlas.ts';
import { Soup, type Foliage } from './foliage.ts';
import { V, C, arc, fern, sedge, clipped, facing } from './plants.ts';

const VARIANTS = 4, c = C(0);
const MAKE: Record<GreenKind, (S: Soup, R: Rng) => void> = {
  moss(S, R) { // подушка мха: плотные округлые холмики
    const L = [[0, 0, 0.128, 0.112]]; const n = 3; const a0 = R() * 6.283;
    for (let i = 0; i < n; i++) { const a = a0 + (i / n) * 6.283 + R.range(-0.4, 0.4), r = R.range(0.065, 0.095); L.push([Math.cos(a) * 0.115, Math.sin(a) * 0.115, r, r * R.range(0.6, 0.78)]); }
    L.forEach(([x, z, r, h], i) => S.dome(x, 0.004, z, r, h, r, { detail: 3, cut: 0.02, tile: TILE.mossDense, col: c.set(i % 2 ? 0x9db84c : 0x8aac42), l0: 0.62, l1: 1.3, bump: 0.03, seed: i + R() * 9, uv: 0.42 }));
    for (let i = 0; i < 78; i++) { const [x, z, r, h] = L[i % 5 < 2 ? 0 : 1 + (i % n)], a = R() * 6.283, u = R.range(0, 1), q = Math.sqrt(1 - u * u), nn = V((Math.cos(a) * q) / r, u / h, (Math.sin(a) * q) / r).normalize(), t = R() * 3.14, w = R.range(0.016, 0.026); c.set(0x86a63e).lerp(C(0xa9bd52), R() * 0.8); S.card(V(x + Math.cos(a) * q * r * 0.97, 0.004 + u * h * 0.96, z + Math.sin(a) * q * r * 0.97), V(Math.cos(t) * w, 0, Math.sin(t) * w), nn.clone().add(V(0, 0.15, 0)).multiplyScalar(R.range(0.007, 0.011)), nn, TILE.mossFuzz, c, { l0: 0.7, l1: 1.15 }); }
  },
  azalea(S, R) {
    const deep = C(0x44692c), mid = C(0x658d3b), lit = C(0xa3bd55), pink = R.pick([0xf7c3d2, 0xfff4f4, 0xf3b2c6, 0xf0a0ba]); let fl = 0;
    clipped(S, R, V(0, 0, 0), 0.155, { flat: 1.0, lobes: 3, detail: 1, count: 330, sway: 0.006, put(p, n, h) {
      c.copy(deep).lerp(mid, Math.min(1, h * 1.4)).lerp(lit, Math.max(0, n.y) * R() * 0.8).multiplyScalar(R.range(0.85, 1.15)); facing(S, R, p, n, R.range(0.048, 0.068), TILE.azalea, c, { sway: 0.008, base: 0.008, flut: 0.0015 });
      if (n.y > 0 && fl < 26 && R() < 0.2) { fl++; facing(S, R, p.clone().addScaledVector(n, 0.007), n, R.range(0.031, 0.041), TILE.flowers, c.set(pink), { sway: 0.008, base: 0.008 }, 0.12); }
    } });
  },
  fern(S, R) { fern(S, R, V(0, 0, 0), 0.24, { fronds: 13, seg: 7, sway: 0.09 }); },
  grass(S, R) {
    sedge(S, R, V(0, 0, 0), 0.25, { blades: 46, stripe: R() < 0.5, seg: 5, w: 0.0085, sway: 0.14 });
    for (let i = 0; i < 5; i++) { const a = R() * 6.283, pts = arc(V(0, 0, 0), a, R.range(0.25, 0.3), 1.45, 0.5, 4), e = pts[4], side = V(-Math.sin(a), 0, Math.cos(a)); S.strip(pts, () => 0.0035, side, 0, c.set(0xa8a55a), { solid: true, sway: 0.035, l0: 0.6 }); for (const s of [side, V(Math.cos(a), 0, Math.sin(a))]) S.card(e.clone().add(V(0, -0.03, 0)), s.clone().multiplyScalar(0.017), V(Math.cos(a) * 0.016, 0.066, Math.sin(a) * 0.016), V(0, 1, 0), TILE.fern, c.set(0xd8c08a), { sway: 0.035, base: 0.035 }); }
  },
  pine(S, R) { // крошечный бонсай: изогнутый ствол и четыре облака
    const s = R() < 0.5 ? 1 : -1, pts = [V(0, -0.005, 0), V(0.022 * s, 0.045, 0.006), V(-0.012 * s, 0.1, 0), V(0.028 * s, 0.155, -0.006), V(0.012 * s, 0.205, 0)], curve = new THREE.CatmullRomCurve3(pts), bark = C(0x5c4a3c);
    const pipe = (cv: THREE.Curve<THREE.Vector3>, r0: number, r1: number, seg: number) => { const g = new THREE.TubeGeometry(cv, seg, 1, 6, false), p = g.attributes.position, n = g.attributes.normal, k = S.count; for (let i = 0; i < p.count; i++) { const t = Math.floor(i / 7) / seg, r = (r0 + (r1 - r0) * t) * (1 + 0.15 * Math.sin(i * 2.1)); S.vert(p.getX(i) + n.getX(i) * (r - 1), p.getY(i) + n.getY(i) * (r - 1), p.getZ(i) + n.getZ(i) * (r - 1), n.getX(i), n.getY(i), n.getZ(i), TILE.solid, 0.5, 0.5, bark, 0.75 + 0.35 * Math.abs(Math.sin(i * 1.7))); } for (const i of g.index!.array) S.i.push(k + i); g.dispose(); };
    pipe(curve, 0.019, 0.006, 8);
    const pads = [[0.015 * s, 0.215, 0, 0.068], [0.085 * s, 0.135, 0.02, 0.055], [-0.08 * s, 0.115, 0.012, 0.055], [-0.012 * s, 0.165, -0.055, 0.045]];
    pads.slice(1, 3).forEach(([x, y, z], i) => pipe(new THREE.CatmullRomCurve3([curve.getPoint(i ? 0.45 : 0.6), V(x * 0.6, y - 0.012, z * 0.6), V(x, y - 0.004, z)]), 0.007, 0.004, 3));
    pads.forEach(([x, y, z, r], k) => {
      S.dome(x, y, z, r, r * 0.52, r, { detail: 1, cut: -0.25, tile: TILE.needleDense, col: C(0x44682f), l0: 0.4, l1: 1, bump: 0.08, seed: k + 2, sway: 0.005 });
      for (let i = 0; i < 66 - k * 5; i++) { const a = i * 2.4 + R(), u = R.range(-0.32, 1), q = Math.sqrt(1 - u * u), n = V(Math.cos(a) * q, u * 1.6, Math.sin(a) * q).normalize(), p = V(x + Math.cos(a) * q * r * 0.9, y + u * r * 0.47, z + Math.sin(a) * q * r * 0.9); c.set(0x3f6a2c).lerp(C(0x8fae4e), Math.max(0, n.y) * R.range(0.3, 1)).multiplyScalar(R.range(0.85, 1.15)); const d = n.clone().add(V(R.range(-0.4, 0.4), 0.5, R.range(-0.4, 0.4))).normalize(), t = R() * 6.283, side = V(Math.cos(t), 0, Math.sin(t)).cross(d).normalize(); S.card(p.addScaledVector(d, -0.007), side.multiplyScalar(R.range(0.036, 0.046)), d.multiplyScalar(R.range(0.034, 0.045)), n, TILE.needleFan, c, { l0: 0.6, l1: 1.1, sway: 0.007, base: 0.005 }); }
    });
  },
};
export const BUSH_KINDS = Object.keys(MAKE) as GreenKind[];

export function createBushFactory(F: Foliage) {
  const cache = new Map<string, THREE.BufferGeometry>();
  /** Object3D с началом внизу центра. Геометрия и материал общие — не освобождать. */
  return function makeBush(kind: GreenKind = 'moss', seed = 1) {
    if (!MAKE[kind]) kind = 'moss';
    const v = Math.abs(Math.floor(seed)) % VARIANTS, key = kind + v;
    if (!cache.has(key)) { const S = new Soup(); MAKE[kind](S, rng(700 + v * 31 + kind.length * 7)); const g = S.build(); g.computeBoundingSphere(); g.computeBoundingBox(); cache.set(key, g); }
    const m = new THREE.Mesh(cache.get(key)!, F.mesh); m.castShadow = m.receiveShadow = true; m.customDepthMaterial = F.depth; m.name = 'bush:' + kind; m.userData.bush = kind;
    return m;
  };
}
