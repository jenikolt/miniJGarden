// decor/flora/falling.ts — кружащие листья клёна: полёт, трава, вода, редкий гость на песке.
import type { Ctx } from '../../core/types.ts';
import * as THREE from 'three';
import { rng, damp } from '../../core/kit.ts';
import { rectDist } from '../../core/layout.ts';
import { TILE } from './atlas.ts';
import { patchGeo, type Foliage } from './foliage.ts';
import type { Maple } from './trees.ts';

const HIDDEN = 0, FLY = 1, REST = 2, WATER = 3, SAND = 4;

/** st — состояние, ph — фаза кружения, k — доля размера (появление и исчезание), dx и dz — снос. */
interface Leaf { st: number; x: number; y: number; z: number; vx: number; vz: number; rx: number; ry: number; rz: number; ph: number; size: number; life: number; dz: number; dx: number; k: number }

export function createFalling(ctx: Ctx, F: Foliage, maple: Maple) {
  const L = ctx.layout, R = rng(8080), N = ctx.quality.mobile ? 11 : 16, pal = [0xc93a1e, 0xd9581f, 0xb52c1c, 0xe07f2c].map((h) => new THREE.Color(h));
  const mesh = new THREE.InstancedMesh(patchGeo(TILE.mapleLeaf, 1, 1, 0.16), F.mesh, N); mesh.name = 'falling'; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const leaves: Leaf[] = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  for (let i = 0; i < N; i++) { leaves.push({ st: HIDDEN, x: 0, y: 0, z: 0, vx: 0, vz: 0, rx: 0, ry: 0, rz: 0, ph: R() * 9, size: R.range(0.085, 0.115), life: 0, dz: 0, dx: 0, k: 0 }); mesh.setColorAt(i, pal[i % 4]); }
  const inHouse = (x: number, z: number) => x < L.HOUSE.eave.x1 && z < L.HOUSE.eave.z;
  const spawn = (l: Leaf) => {
    const t = maple.tips[Math.floor(R() * maple.tips.length)]; l.st = FLY; l.x = t.p.x + R.range(-0.5, 0.5) * t.r; l.y = t.p.y - 0.1; l.z = t.p.z + R.range(-0.2, 0.7) * t.r; l.vx = l.vz = 0; l.k = 0;
    const far = R() < 0.16; l.dz = far ? R.range(1.5, 1.9) : R.range(-0.05, 0.5); l.dx = far ? R.range(-1.1, -0.7) : R.range(-0.15, 0.25); // изредка — к песку
  };
  const land = (l: Leaf) => {
    l.life = 0; const w = L.pondSDF(l.x, l.z);
    if (w < 0) { l.st = WATER; l.y = L.POND.waterY + 0.02; ctx.parts.world?.ripple?.(l.x, l.z, 0.15); } else l.st = rectDist(l.x, l.z, L.SAND) < 0.1 ? SAND : REST;
    l.rx *= 0.12; l.rz *= 0.12;
  };
  const floorAt = (x: number, z: number) => (L.pondSDF(x, z) < 0 ? L.POND.waterY + 0.02 : rectDist(x, z, L.SAND) < L.SAND_BORDER ? 0.055 : L.heightAt(x, z) + 0.05);
  // Начальная сцена: часть листьев уже в воздухе и на воде
  leaves.forEach((l, i) => { if (i < 4) { spawn(l); l.y -= R() * 1.4; l.k = 1; } else if (i < 9) { spawn(l); l.x = L.POND.a.x + R.range(-1.9, 1.6); l.z = L.POND.a.z + R.range(-1.6, 1.8); l.k = 1; l.life = -R() * 12; l.st = L.pondSDF(l.x, l.z) < -0.2 ? WATER : HIDDEN; l.y = L.POND.waterY + 0.02; } });
  let next = 2;

  function update(dt: number, t: number) {
    const W = ctx.env.wind; next -= dt * (1 + W.gust * 9);
    if (next <= 0) { next = 2.2 + R() * 4.2; const l = leaves.find((a) => a.st === HIDDEN); if (l) spawn(l); }
    for (let i = 0; i < N; i++) {
      const l = leaves[i];
      if (l.st === HIDDEN) { m.makeScale(0, 0, 0); mesh.setMatrixAt(i, m); continue; }
      l.life += dt;
      if (l.st === FLY) {
        l.k = Math.min(1, l.k + dt * 2);
        const spin = t * 1.9 + l.ph, sw = Math.sin(spin);
        l.vx = damp(l.vx, W.x * W.strength * 1.5 + l.dx * 0.55 + sw * 0.42, 2.2, dt); l.vz = damp(l.vz, W.z * W.strength * 1.5 + l.dz * 0.55 + Math.cos(spin * 0.83) * 0.36, 2.2, dt);
        l.x += l.vx * dt; l.z += l.vz * dt; l.y -= (0.34 + 0.2 * Math.abs(Math.cos(spin)) - W.gust * 0.22) * dt;
        l.rx = sw * 0.75; l.rz = Math.cos(spin * 0.83) * 0.7; l.ry += dt * (1.3 + 1.2 * Math.sin(l.ph));
        if (l.x > L.FENCE.x1 - 0.2) { l.x = L.FENCE.x1 - 0.2; l.vx = -0.1; }
        if (inHouse(l.x, l.z) && l.y < 3.2) { l.st = HIDDEN; } // за крышей не видно
        else if (l.y <= floorAt(l.x, l.z)) land(l);
      } else if (l.st === WATER) {
        const vx = W.x * W.strength * 0.13 + Math.sin(t * 0.3 + l.ph) * 0.02, vz = W.z * W.strength * 0.13 + Math.cos(t * 0.23 + l.ph) * 0.03;
        if (L.pondSDF(l.x + vx * dt, l.z + vz * dt) < -0.14) { l.x += vx * dt; l.z += vz * dt; } else if (L.pondSDF(l.x, l.z + vz * dt) < -0.14) l.z += vz * dt;
        l.ry += dt * 0.12 * Math.sin(l.ph * 3 + t * 0.1); l.y = L.POND.waterY + 0.018 + Math.sin(t * 1.1 + l.ph) * 0.004; l.rx = Math.sin(t * 0.9 + l.ph) * 0.05;
        if (l.life > 38) l.k -= dt * 0.5;
      } else { // лежит; с песка исчезает раньше, порыв может сдуть
        if (l.life > (l.st === SAND ? 7 : 26)) l.k -= dt * 0.7;
        if (W.gust > 0.55 && l.life > 2) { l.x += W.x * W.gust * dt * 0.35; l.z += W.z * W.gust * dt * 0.35; l.ry += dt * 2; l.y = floorAt(l.x, l.z); if (L.pondSDF(l.x, l.z) < 0) land(l); }
      }
      if (l.k <= 0 && l.st !== FLY) l.st = HIDDEN;
      const z = l.size * Math.max(0, l.k); m.compose(p.set(l.x, l.y, l.z), q.setFromEuler(e.set(l.rx, l.ry, l.rz)), s.set(z, z, z)); mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  return { mesh, update };
}
