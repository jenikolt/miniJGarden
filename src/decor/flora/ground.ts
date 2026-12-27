// decor/flora/ground.ts — трава, клевер, мох, опавшие листья на земле.
import type { Ctx, PointXZ, Vec3 } from '../../core/types.ts';
import * as THREE from 'three';
import { Batch, mat4, rng, smoothstep, tint } from '../../core/kit.ts';
import { rectDist } from '../../core/layout.ts';
import { TILE } from './atlas.ts';
import { Soup, alignY, patchGeo, type Foliage } from './foliage.ts';

const V = (x?: number, y?: number, z?: number) => new THREE.Vector3(x, y, z), C = (h: THREE.ColorRepresentation) => new THREE.Color(h);
const noise = (x: number, z: number) => 0.5 + 0.25 * Math.sin(x * 1.1 + 0.7 * Math.sin(z * 0.9)) * Math.cos(z * 1.3 + 0.5 * Math.sin(x * 0.7)) + 0.25 * Math.sin(x * 2.9 + z * 2.1) * Math.sin(z * 3.7 - x * 1.3);

export interface Circle extends PointXZ { r: number }
/** Место из layout: у рощи бамбука вместо x — отрезок. */
export interface Place { x?: number; z: number }
type MossSpot = [x: number, z: number, r: number, h: number];
/** Пятна мха: [x, z, r, h]. */
function mossSpots(L: Ctx['layout']) {
  const P = L.PLACES, R = rng(5150), out: MossSpot[] = [];
  const ring = (c: PointXZ, n: number, r0: number, r1: number, s0: number, s1: number) => { const a0 = R() * 6.3; for (let i = 0; i < n; i++) { const a = a0 + (i / n) * 6.283 + R.range(-0.3, 0.3), r = R.range(r0, r1); out.push([c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, R.range(s0, s1), R.range(0.035, 0.075)]); } };
  ring(P.pine, 9, 0.3, 0.75, 0.24, 0.46); ring(P.pine, 6, 0.9, 1.25, 0.12, 0.26);
  ring(P.maple, 9, 0.3, 0.7, 0.28, 0.5); ring(P.maple, 11, 0.9, 1.7, 0.16, 0.42);
  for (const k of ['toroPath', 'toroPond', 'toroPine', 'toroMound'] as const) ring(P[k], 6, 0.3, 0.46, 0.11, 0.24);
  ring(P.tsukubai, 7, 0.5, 0.85, 0.13, 0.28); ring(P.shishi, 5, 0.4, 0.7, 0.12, 0.26);
  // Берег пруда — неровной цепочкой
  for (let i = 0; i < 44; i++) { const c = R() < 0.6 ? L.POND.a : L.POND.b, s = shore(L, c, R() * 6.283, R.range(0.2, 0.5)); if (s) out.push([s.x, s.z, R.range(0.13, 0.36), R.range(0.03, 0.065)]); }
  return out.filter(([x, z, r]) => L.pondSDF(x, z) > 0.1 && rectDist(x, z, L.SAND) > L.SAND_BORDER + r * 0.8 && L.PATH.every(([a, b]) => Math.hypot(a - x, b - z) > 0.3 + r * 0.8) && x > L.FENCE.x0 + 0.25 && x < L.FENCE.x1 - 0.25 && z > L.FENCE.z0 + 0.25 && z < L.FENCE.z1 - 0.2 && !nearBridge(L, x, z, 0.1));
}
export function nearBridge(L: Ctx['layout'], x: number, z: number, m = 0) { const b = L.BRIDGE; return Math.abs(z - b.z) < b.width / 2 + 0.2 + m && x > b.x0 - 0.5 && x < b.x1 + 0.5; }
/** Точка у берега: луч из центра чаши под углом a до pondSDF = d. */
export function shore(L: Ctx['layout'], c: Circle, a: number, d: number) {
  const cx = Math.cos(a), cz = Math.sin(a);
  for (let r = c.r * 0.6; r < c.r + 3; r += 0.03) { const x = c.x + cx * r, z = c.z + cz * r; if (L.pondSDF(x, z) >= d) return x > L.FENCE.x0 + 0.3 && x < L.FENCE.x1 - 0.3 && z > L.FENCE.z0 + 0.3 ? V(x, L.heightAt(x, z), z) : null; }
  return null;
}

function buildMoss(ctx: Ctx, F: Foliage, group: THREE.Group, spots: MossSpot[]) {
  const L = ctx.layout, R = rng(8), b = new Batch(ctx.mats), fuzz = new Soup(), g1 = C(0x6f8f34), g2 = C(0x93a843), c = C(0);
  for (const [x, z, r, h] of spots) {
    const rings = r > 0.25 ? 6 : 4, seg = r > 0.25 ? 18 : 12, pos = [], uv = [], idx = [], col = [], s = R() * 50, tone = R.range(0.85, 1.12);
    for (let i = 0; i <= rings; i++) for (let j = 0; j < seg; j++) {
      const a = (j / seg) * 6.283, q = i / rings, e = 1 + 0.16 * Math.sin(a * 3 + s) + 0.1 * Math.sin(a * 5 + s * 2), px = x + Math.cos(a) * r * q * e, pz = z + Math.sin(a) * r * q * e;
      const lump = 1 + 0.28 * Math.sin(px * 17 + s) * Math.cos(pz * 15 + s) + 0.14 * Math.sin(px * 31 + pz * 27);
      pos.push(px, L.heightAt(px, pz) + h * Math.pow(Math.max(0, 1 - q * q), 0.8) * lump - (i === rings ? 0.025 : 0), pz); uv.push(px, pz);
      const l = tone * (0.72 + 0.34 * lump * (1 - q * 0.45)); col.push(l * 1.02, l, l * 0.86);
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const k = (j + 1) % seg, A = i * seg + j, B = i * seg + k; if (i) idx.push(A, B, A + seg); idx.push(B, B + seg, A + seg); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const N = g.attributes.normal; for (let i = 0; i < N.count; i++) { const v = V(N.getX(i) * 0.6, N.getY(i) + 0.35, N.getZ(i) * 0.6).normalize(); N.setXYZ(i, v.x, v.y, v.z); } // мягкий бок без чёрной грани
    b.add(g, 'moss');
    const n = Math.round(r * 120 * ctx.quality.density);
    for (let i = 0; i < n; i++) { // короткий ворс по силуэту
      const a = R() * 6.283, q = Math.sqrt(R()) * 0.96, px = x + Math.cos(a) * r * q, pz = z + Math.sin(a) * r * q, y = L.heightAt(px, pz) + h * Math.pow(1 - q * q, 0.8) * 0.9 - 0.004, t = R() * 3.14, w = R.range(0.03, 0.05);
      fuzz.card(V(px, y, pz), V(Math.cos(t) * w, 0, Math.sin(t) * w), V(Math.cos(a) * 0.012 * q, R.range(0.012, 0.021), Math.sin(a) * 0.012 * q), V(Math.cos(a) * q * 0.5, 1, Math.sin(a) * q * 0.5).normalize(), TILE.mossFuzz, c.copy(g1).lerp(g2, R()).multiplyScalar(tone), { l0: 0.62, l1: 1.05 });
    }
  }
  const m = new THREE.Mesh(fuzz.build(), F.mesh); m.receiveShadow = true; m.name = 'moss:fuzz';
  group.add(b.build({ cast: false, name: 'moss' }), m);
}

function buildGrass(ctx: Ctx, F: Foliage, group: THREE.Group, spots: MossSpot[]) {
  const L = ctx.layout, R = rng(4242), P = (Object.values(L.PLACES) as Place[]).filter((p): p is PointXZ => p.x !== undefined), want = Math.round(40000 * ctx.quality.density), mats = [], cols: THREE.Color[] = [], c = C(0);
  const dark = C(0x6f9c3c), mid = C(0x8cb04a), lit = C(0xb0c45e), dry = C(0xc4bd78), clover: Vec3[] = [], bloom: Vec3[] = [];
  const edge = (x: number, z: number) => Math.min(rectDist(x, z, L.SAND) - L.SAND_BORDER, L.pondSDF(x, z) - 0.3, x - L.FENCE.x0, L.FENCE.x1 - x, z - L.FENCE.z0, L.FENCE.z1 - z, rectDist(x, z, { x0: L.HOUSE.x0, x1: L.HOUSE.x1, z0: L.HOUSE.z0, z1: L.HOUSE.engawa.z1 }), ...P.map((p) => Math.hypot(x - p.x, z - p.z) - 0.3));
  for (let i = 0; i < want * 4 && mats.length < want; i++) {
    const x = R.range(L.FENCE.x0, L.FENCE.x1), z = R.range(L.FENCE.z0, L.FENCE.z1);
    if (!L.isLawn(x, z, -0.03)) continue;
    const e = Math.max(0, edge(x, z)), near = Math.exp(-e / 0.28), nz = noise(x, z);
    if (R() > 0.42 + 0.3 * nz + 0.6 * near) continue;
    if (spots.some(([a, b, r]) => (a - x) ** 2 + (b - z) ** 2 < (r * 0.92) ** 2)) continue;
    const s = (0.78 + 0.35 * nz + 0.75 * near * R()) * R.range(0.8, 1.15), h = L.heightAt(x, z);
    mats.push(mat4(x, h - 0.005, z, R.range(-0.18, 0.18), R() * 6.283, R.range(-0.18, 0.18), [s * 1.15, s, s * 1.15]));
    const k = noise(x * 0.6 + 9, z * 0.6 - 4) + R.range(-0.18, 0.18); c.copy(dark).lerp(mid, smoothstep(0.1, 0.55, k)).lerp(lit, smoothstep(0.5, 1, k) * 0.7); if (R() < 0.03) c.lerp(dry, 0.4);
    cols.push(c.clone().multiplyScalar(R.range(0.88, 1.1)));
    if (nz > 0.72 && R() < 0.05) (R() < 0.72 ? clover : bloom).push([x, h, z]);
  }
  const tuft = new Soup(), W = C(0xffffff);
  for (const [a, o] of [[0.3, 0.014]]) { // одна карточка с наклоном: поворот случаен, крест не нужен
    const s = V(Math.cos(a) * 0.145, 0, Math.sin(a) * 0.145), f = V(-Math.sin(a), 0, Math.cos(a)); tuft.card(f.clone().multiplyScalar(o), s, f.clone().multiplyScalar(o * 1.6).add(V(0, 0.054, 0)), V(0, 1, 0), TILE.grass, W, { l0: 0.8, l1: 1.12, sway: 0.045, flut: 0.002 });
  }
  const mesh = new THREE.InstancedMesh(tuft.build(), F.mesh, mats.length); mats.forEach((m, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, cols[i]); });
  mesh.receiveShadow = true; mesh.name = 'grass'; mesh.computeBoundingSphere(); group.add(mesh);
  // Клевер и редкие белые цветочки
  const s = new Soup(), g = C(0x5d8a3a), w = C(0xfbf6ee);
  for (const [x, h, z] of clover) for (let i = 0; i < 5; i++) { const a = R() * 6.283, r = R() * 0.08, k = R.range(0.035, 0.05); s.card(V(x + Math.cos(a) * r, h + R.range(0.035, 0.05), z + Math.sin(a) * r), V(k, 0, 0), V(0, R.range(-0.006, 0.006), k), V(0, 1, 0), TILE.azalea, g, { sway: 0.03, base: 0.03 }); }
  for (const [x, h, z] of bloom) for (let i = 0; i < 3; i++) { const px = x + R.range(-0.09, 0.09), pz = z + R.range(-0.09, 0.09), k = R.range(0.035, 0.048); s.card(V(px, h + R.range(0.055, 0.07), pz), V(k, 0, 0), V(0, k * 0.72, -k * 0.68), V(0, 1, 0), TILE.flowers, w, { sway: 0.05, base: 0.05 }); }
  const m = new THREE.Mesh(s.build(), F.mesh); m.receiveShadow = true; m.name = 'clover'; group.add(m);
}

/** Опавшая листва под клёном. */
function buildLitter(ctx: Ctx, F: Foliage, group: THREE.Group) {
  const L = ctx.layout, R = rng(66), P = L.PLACES.maple, pal = [C(0xb5301c), C(0xd0562a), C(0xc8421f), C(0xdc8a3c), C(0x8e2a1c)], M = [], K: THREE.Color[] = [], n = Math.round(300 * (0.5 + 0.5 * ctx.quality.density));
  for (let i = 0; i < n * 3 && M.length < n; i++) {
    const a = R() * 6.283, r = Math.pow(R(), 0.75) * 3.3, x = P.x + 0.35 + Math.cos(a) * r, z = P.z + 0.3 + Math.sin(a) * r;
    if (!L.isLawn(x, z, -0.15) || Math.hypot(x - P.x, z - P.z) < 0.25) continue;
    const e = 0.08, nx = L.heightAt(x - e, z) - L.heightAt(x + e, z), nz = L.heightAt(x, z - e) - L.heightAt(x, z + e), s = R.range(0.065, 0.1);
    M.push(alignY(V(x, L.heightAt(x, z) + R.range(0.045, 0.075), z), V(nx + R.range(-0.07, 0.07), 2 * e, nz + R.range(-0.07, 0.07)), R() * 6.283, s)); K.push(R.pick(pal).clone().multiplyScalar(R.range(0.8, 1.1)));
  }
  const m = new THREE.InstancedMesh(patchGeo(TILE.mapleLeaf, 1, 1, 0.12), F.mesh, M.length); M.forEach((q, i) => { m.setMatrixAt(i, q); m.setColorAt(i, K[i]); }); m.receiveShadow = true; m.name = 'litter'; m.computeBoundingSphere(); group.add(m);
}

export function createGround(ctx: Ctx, F: Foliage) {
  const group = new THREE.Group(); group.name = 'ground-flora'; const spots = mossSpots(ctx.layout);
  buildMoss(ctx, F, group, spots); buildGrass(ctx, F, group, spots); buildLitter(ctx, F, group);
  return { group, spots };
}
