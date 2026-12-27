// decor/flora/shrubs.ts — стриженые азалии, папоротники, осока, хоста, ирисы, кувшинки.
import type { Ctx } from '../../core/types.ts';
import * as THREE from 'three';
import { rng } from '../../core/kit.ts';
import { TILE } from './atlas.ts';
import { Soup, Cards, alignY, patchGeo, type Foliage } from './foliage.ts';
import { V, C, arc, fern, sedge, hosta, iris, clipped } from './plants.ts';
import { shore, nearBridge, type Circle, type Place } from './ground.ts';

// x, z, радиус, цветёт ли (0 | цвет)
const AZALEA = [
  [-0.85, -5.1, 0.5, 0], [-0.6, -6.3, 0.66, 0], [0.35, -7.5, 0.72, 0], [-0.25, -4.15, 0.34, 0xf6c6d2],
  [0.95, -6.35, 0.42, 0], [1.45, -7.85, 0.5, 0], [4.35, -5.35, 0.42, 0xf3dfe4], [2.15, -4.75, 0.34, 0], [4.75, -7.6, 0.48, 0],
  [4.85, -1.85, 0.42, 0xf6c6d2], [4.75, 1.15, 0.4, 0], [10.85, -1.75, 0.46, 0], [10.7, 0.75, 0.52, 0xf3dfe4], [11.0, 3.3, 0.36, 0],
  [-10.75, 1.3, 0.48, 0], [-10.55, 5.5, 0.52, 0], [-10.75, 6.5, 0.36, 0xf6c6d2], [-7.2, 4.2, 0.27, 0], [-10.8, 2.25, 0.34, 0],
];

function buildAzaleas(ctx: Ctx, F: Foliage, group: THREE.Group) {
  const L = ctx.layout, R = rng(1212), core = new Soup(), cards = new Cards(), blooms = new Cards(), d = 0.45 + 0.55 * ctx.quality.density, deep = C(0x44692c), mid = C(0x658d3b), lit = C(0x9cb552), c = C(0);
  for (const [x, z, r, flower] of AZALEA) {
    if (L.pondSDF(x, z) < r * 0.8) continue;
    const tone = R.range(0.9, 1.1);
    clipped(core, R, V(x, L.heightAt(x, z) - 0.02, z), r, { count: Math.round(3300 * r * r * d + 60), detail: 2, sway: 0.012, put(p, n, h) {
      c.copy(deep).lerp(mid, Math.min(1, h * 1.5)).lerp(lit, Math.max(0, n.y - 0.35) * 0.75 * R()).multiplyScalar(tone * R.range(0.84, 1.14));
      const dir = n.clone().add(V(R.range(-0.55, 0.55), R.range(-0.2, 0.5), R.range(-0.55, 0.55))).normalize();
      cards.add(alignY(p, dir, R() * 6.283, R.range(0.085, 0.125)), c, n);
      if (flower && n.y > -0.05 && R() < 0.13) blooms.add(alignY(p.clone().addScaledVector(n, 0.014), dir.lerp(n, 0.8), R() * 6.283, R.range(0.055, 0.075)), c.set(flower).multiplyScalar(R.range(0.9, 1.1)), n);
    } });
  }
  const m = new THREE.Mesh(core.build(), F.mesh); m.castShadow = m.receiveShadow = true; m.customDepthMaterial = F.depth; m.name = 'azalea:core';
  group.add(m, cards.build(patchGeo(TILE.azalea, 1, 1, 0.16, 0.06, 0.02), F.leaf, F.depth, { name: 'azalea:leaves' }), blooms.build(patchGeo(TILE.flowers, 1, 1, 0.1, 0.06, 0.02), F.leaf, F.depth, { name: 'azalea:blooms' }));
}

function buildShorePlants(ctx: Ctx, F: Foliage, group: THREE.Group) {
  const L = ctx.layout, R = rng(2024), S = new Soup(), { a, b } = L.POND, taken: number[][] = [];
  const rocks = ctx.parts.world?.shoreStones ?? [];
  const ok = (x: number, z: number, r: number) => { if (rocks.some((k) => Math.hypot(k.x - x, k.z - z) < k.r + r * 0.45) || nearBridge(L, x, z, 0.25 + r) || (Object.values(L.PLACES) as Place[]).some((p) => p.x !== undefined && Math.hypot(p.x - x, p.z - z) < 0.45 + r) || taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < (t[2] + r) * 0.8)) return false; if (AZALEA.some((t) => Math.hypot(t[0] - x, t[1] - z) < t[2] + r * 0.7)) return false; taken.push([x, z, r]); return true; };
  const deg = Math.PI / 180, at = (c: Circle, ang: number, d: number, r: number, fn: (p: THREE.Vector3) => void) => { const p = shore(L, c, ang * deg, d); if (p && (p.z < 6.4) && ok(p.x, p.z, r)) fn(p.add(V(0, -0.015, 0))); };
  // Ирисы — двумя куртинами у кромки
  for (const [c, a0, n] of [[a, 196, 4], [a, 262, 4], [b, 30, 5], [b, 330, 2]] as [Circle, number, number][]) for (let i = 0; i < n; i++) at(c, a0 + i * 6 + R.range(-2, 2), 0.04 + 0.13 * (i % 2), 0.1, (p) => iris(S, R, p, R.range(0.42, 0.56), i % 3 === 1));
  for (const [c, ang, s] of [[a, 212, 0.5], [a, 236, 0.46], [a, 284, 0.52], [a, 330, 0.5], [a, 352, 0.44], [b, 8, 0.46], [b, 200, 0.4], [b, 76, 0.38], [a, 168, 0.44]] as [Circle, number, number][]) at(c, ang, 0.34, s * 0.55, (p) => fern(S, R, p, s, { seg: 5 }));
  for (const [c, ang, s] of [[b, 215, 0.34], [b, 100, 0.3], [b, 58, 0.34], [a, 182, 0.34], [a, 20, 0.34]] as [Circle, number, number][]) at(c, ang, 0.36, s * 0.7, (p) => hosta(S, R, p, s));
  const N = Math.round(34 * (0.5 + 0.5 * ctx.quality.density));
  for (let i = 0; i < N; i++) at(i % 5 < 3 ? a : b, R() * 360, R.range(0.08, 0.3), 0.13, (p) => sedge(S, R, p, R.range(0.22, 0.4), { blades: 28, stripe: i % 4 === 0, seg: 3 }));
  // У дома, чаши, фонарей и в тени рощи
  const put = (x: number, z: number, r: number, fn: (p: THREE.Vector3) => void) => { if (L.isLawn(x, z, 0) && !AZALEA.some((t) => Math.hypot(t[0] - x, t[1] - z) < t[2] + r * 0.5)) fn(V(x, L.heightAt(x, z) - 0.015, z)); };
  for (const [x, z, s] of [[-1.15, -3.0, 0.44], [0.2, -2.35, 0.36], [1.75, -5.7, 0.4], [4.0, -7.9, 0.46], [2.3, -8.05, 0.42], [-11.0, 3.6, 0.44], [-9.9, 4.4, 0.4], [6.3, -7.7, 0.4], [8.6, -7.75, 0.42], [10.6, -7.3, 0.46], [10.8, -6.2, 0.42]]) put(x, z, s * 0.5, (p) => fern(S, R, p, s, { seg: 5 }));
  for (const [x, z, s] of [[-1.05, -3.75, 0.3], [0.55, -5.6, 0.34], [3.35, -4.6, 0.34], [-8.2, 2.7, 0.3], [-11.0, 4.6, 0.36], [11.0, -3.6, 0.32], [11.0, 1.7, 0.3], [-10.4, 7.5, 0.28]]) put(x, z, s * 0.6, (p) => hosta(S, R, p, s));
  for (const [x, z, s] of [[-7.15, 5.75, 0.24], [-8.05, 5.55, 0.26], [4.1, 0.75, 0.24], [3.95, -2.15, 0.28], [0.95, -4.75, 0.26], [-9.7, 2.6, 0.3], [-8.6, 7.3, 0.24], [6.4, 6.6, 0.26], [9.3, 6.4, 0.26], [10.9, 5.3, 0.34], [2.2, 7.3, 0.2], [-2.6, 7.6, 0.2], [5.6, 5.2, 0.24]]) put(x, z, 0.15, (p) => sedge(S, R, p, s, { blades: 30, stripe: z > 5 }));
  const m = new THREE.Mesh(S.build(), F.mesh); m.castShadow = m.receiveShadow = true; m.customDepthMaterial = F.depth; m.name = 'shore-plants'; group.add(m);
}

function buildLilies(ctx: Ctx, F: Foliage, group: THREE.Group) {
  const L = ctx.layout, R = rng(313), S = new Soup(), y = L.POND.waterY + 0.012, c = C(0), used: number[][] = [], pads = [], rocks = ctx.parts.world?.shoreStones ?? [];
  const spots = [[6.0, -5.5, 6, 0.75], [8.9, -5.7, 7, 0.85], [9.3, 2.7, 5, 0.6], [6.7, 2.9, 3, 0.4]];
  for (const [cx, cz, n, sp] of spots) for (let i = 0, k = 0; k < n && i < 60; i++) {
    const a = R() * 6.283, q = Math.sqrt(R()) * sp, r = R.range(0.1, 0.23), x = cx + Math.cos(a) * q, z = cz + Math.sin(a) * q;
    if (L.pondSDF(x, z) > -r - 0.08 || used.some((u) => Math.hypot(u[0] - x, u[1] - z) < (u[2] + r) * 0.9) || rocks.some((k) => Math.hypot(k.x - x, k.z - z) < k.r * 1.15 + r)) continue; used.push([x, z, r]); k++; pads.push([x, z, r]);
    const rot = R() * 6.283, cr = Math.cos(rot), sr = Math.sin(rot), G = 4, o = S.count; c.set(0x4f8040).lerp(C(0x8aa24a), R() * 0.7);
    for (let j = 0; j <= G; j++) for (let h = 0; h <= G; h++) { const u = h / G, v = j / G, px = (u - 0.5) * 2 * r, pz = (v - 0.5) * 2 * r, e = Math.hypot(u - 0.5, v - 0.5) * 2; S.vert(x + px * cr - pz * sr, y + used.length * 0.0004 + Math.pow(Math.min(1, e), 5) * 0.016 * (r / 0.2), z + px * sr + pz * cr, 0, 1, 0, TILE.lily, u, v, c); }
    for (let j = 0; j < G; j++) for (let h = 0; h < G; h++) { const k0 = o + j * (G + 1) + h; S.i.push(k0, k0 + 1, k0 + G + 2, k0, k0 + G + 2, k0 + G + 1); }
  }
  for (const [i, col] of [[1, 0xf2b9c6], [9, 0xfbf3ee], [14, 0xf2b9c6]]) { // нимфеи
    if (!pads[i]) continue; const [x, z, r] = pads[i], o = V(x + r * 0.8, y + 0.012, z + r * 0.4);
    for (const [n, len, rise, l] of [[9, 0.105, 0.3, 0.95], [8, 0.092, 0.75, 1.02], [6, 0.07, 1.15, 1.1]]) for (let k = 0; k < n; k++) { const a = (k / n) * 6.283 + rise * 2; c.set(col).multiplyScalar(l * 0.95); S.strip(arc(o, a, len, rise, -0.7, 4), (t) => 0.042 * Math.sin(Math.PI * Math.min(1, 0.14 + t * 0.86)), V(-Math.sin(a), 0, Math.cos(a)), 0, c, { l0: 0.78, l1: 1.08, solid: true, cup: 0.16 }); }
    c.set(0xe8b83c); S.dome(o.x, o.y + 0.015, o.z, 0.016, 0.022, 0.016, { detail: 1, cut: -0.2, tile: TILE.mossDense, col: c, l0: 0.9, l1: 1.4, uv: 0.2 });
  }
  const m = new THREE.Mesh(S.build(), F.float); m.receiveShadow = true; m.name = 'lilies'; group.add(m);
}

export function createShrubs(ctx: Ctx, F: Foliage) {
  const group = new THREE.Group(); group.name = 'shrubs';
  buildAzaleas(ctx, F, group); buildShorePlants(ctx, F, group); buildLilies(ctx, F, group);
  return { group };
}
