// world/shore.ts — береговые камни: группы «главный — спутник — гость», с паузами у мостика и воды сиси-одоси.
import type { Ctx, Vec2, Vec3 } from '../core/types.ts';
import * as THREE from 'three';
import { rng, instanced, isMesh, mat4, tint, type Rng } from '../core/kit.ts';
import { POND, BRIDGE, PLACES, heightAt, pondSDF } from '../core/layout.ts';
import { noise, roughStone } from './util.ts';

const grad = (x: number, z: number): Vec2 => { const e = 0.05, gx = pondSDF(x + e, z) - pondSDF(x - e, z), gz = pondSDF(x, z + e) - pondSDF(x, z - e), l = Math.hypot(gx, gz) || 1; return [gx / l, gz / l]; };
const project = (x: number, z: number, iso: number): Vec2 => { for (let i = 0; i < 5; i++) { const d = pondSDF(x, z) - iso, [gx, gz] = grad(x, z); x -= gx * d; z -= gz * d; } return [x, z]; };

export function buildShore(ctx: Ctx, group: THREE.Group) {
  const r = rng(2024), kinds = [0, 1, 2].map((i) => source(ctx, i, r)), lists = kinds.map((): { m: THREE.Matrix4[]; c: THREE.Color[] } => ({ m: [], c: [] })), placed: Vec3[] = [];
  const blocked = (x: number, z: number, s: number) => (Math.abs(z - BRIDGE.z) < BRIDGE.width / 2 + 0.16 + s * 0.4 && (x < BRIDGE.x0 + 1.2 || x > BRIDGE.x1 - 1.2)) || Math.hypot(x - PLACES.shishi.x - 0.55, z - PLACES.shishi.z) < 0.62 + s * 0.4 || Math.hypot(x - PLACES.toroPond.x, z - PLACES.toroPond.z) < 0.42 + s * 0.4;
  const put = (x: number, z: number, s: number, iso: number) => {
    [x, z] = project(x, z, iso);
    if (blocked(x, z, s)) return false;
    for (const [px, pz, ps] of placed) if (Math.hypot(x - px, z - pz) < (ps + s) * 0.4) return false;
    placed.push([x, z, s]);
    const k = Math.floor(r() * 3), q = s / kinds[k].size, t = r.range(0.72, 1.08), [gx, gz] = grad(x, z), mossy = r();
    lists[k].m.push(mat4(x, Math.max(heightAt(x, z), POND.waterY - 0.16) - s * r.range(0.1, 0.17), z, r.range(-0.12, 0.12), Math.atan2(-gz, gx) + Math.PI / 2 + r.range(-0.5, 0.5), r.range(-0.12, 0.12), [q * r.range(0.95, 1.25), q * r.range(0.75, 1.05), q * r.range(0.8, 1.0)]));
    lists[k].c.push(mossy < 0.3 ? new THREE.Color(t * 0.86, t * 0.95, t * 0.76) : new THREE.Color(t, t * 0.985, t * 0.95));
    return true;
  };
  const { a, b } = POND, N = 240;
  for (let i = 0; i < N; i++) { // затравки равномерно по берегу обоих кругов, плотность режет шум
    const c = i % 5 < 3 ? a : b, an = (i * 2.39996) % 6.2832, x = c.x + Math.cos(an) * (c.r + 0.2), z = c.z + Math.sin(an) * (c.r + 0.2);
    if (noise(x * 0.75 + 5, z * 0.75) < 0.38) continue;
    const big = r() < 0.42 ? r.range(0.55, 0.82) : r.range(0.34, 0.5);
    if (!put(x, z, big, r.range(-0.34, -0.1))) continue;
    const [gx, gz] = grad(x, z), buddies = big > 0.5 ? 2 + Math.floor(r() * 2) : Math.floor(r() * 2);
    for (let k = 0; k < buddies; k++) { const s = big * r.range(0.3, 0.62), e = (r() < 0.5 ? -1 : 1) * (big + s) * r.range(0.42, 0.62); put(x - gz * e, z + gx * e, s, r.range(-0.45, 0.02)); }
  }
  kinds.forEach((k, i) => k.meshes.forEach(([g, mat]) => { if (!lists[i].m.length) return; const m = instanced(g, mat, lists[i].m, lists[i].c, { cast: true }); m.name = 'shore_' + (i + 1); group.add(m); }));
  return placed.map(([x, z, s]) => ({ x, z, r: s / 2 }));
}

/** Модель из Blender или простая запаска; size — наибольший размер в плане. */
function source(ctx: Ctx, i: number, r: Rng) {
  const o = ctx.models?.get('shore_' + (i + 1)), meshes: [THREE.BufferGeometry, THREE.Material][] = [];
  if (o) { o.updateMatrixWorld(true); o.traverse((q) => { if (isMesh(q)) { const g = q.geometry.clone().applyMatrix4(q.matrixWorld); if (!g.attributes.color) tint(g, 0xffffff); meshes.push([g, i === 1 ? ctx.mats.get('stone') : q.material]); } }); }
  if (!meshes.length) { const g = roughStone(r, 0.28, 0.24, 0.22, 2); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); const p = g.attributes.position, uv = g.attributes.uv; for (let k = 0; k < p.count; k++) uv.setXY(k, p.getX(k) + p.getY(k) * 0.5, p.getZ(k) + p.getY(k) * 0.5); meshes.push([tint(g, 0xffffff), ctx.mats.get(i === 1 ? 'stoneDark' : 'stone')]); }
  const bb = new THREE.Box3(); for (const [g] of meshes) { g.computeBoundingBox(); bb.union(g.boundingBox!); }
  return { meshes, size: Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) };
}
