// life/index.ts — вся живность сада: карпы, кот, лягушка, птичка, насекомые. Ищет им настоящие насесты в готовой сцене.
import type { Ctx, PointXYZ } from '../core/types.ts';
import * as THREE from 'three';
import { createCat } from './cat.ts';
import { createKoi } from './koi.ts';
import { createInsects } from './insects.ts';
import { createBird } from './bird.ts';
import { createFrog } from './frog.ts';
import type { BirdPerch } from './bird.ts';
import type { FrogHome } from './frog.ts';

/** Высота верхней поверхности под точкой: луч вниз по готовым частям. */
function prober(ctx: Ctx) {
  const ray = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3(0, -1, 0);
  return (x: number, z: number, from: number, targets: (THREE.Object3D | undefined)[], fallback: number, min = -9) => { ray.set(o.set(x, from, z), d); ray.far = from + 2; const list = targets.filter(Boolean) as THREE.Object3D[]; if (!list.length) return fallback; const h = ray.intersectObjects(list, true)[0]; return h && h.point.y > min ? h.point.y : fallback; };
}

function findSpots(ctx: Ctx) {
  const { layout: L } = ctx, { BRIDGE: B, FENCE: F, POND, pondSDF, heightAt } = L, top = prober(ctx), world = ctx.parts.world?.group, flora = ctx.parts.flora?.group;
  if (world) world.updateMatrixWorld(true); if (flora) flora.updateMatrixWorld(true);
  const by = (x: number) => (ctx.parts.world?.bridgeY?.(x) ?? B.rise * (1 - ((x - (B.x0 + B.x1) / 2) / ((B.x1 - B.x0) / 2)) ** 2)), rail = (x: number, s: number) => ({ x, z: B.z + s * (B.width / 2 - 0.09), y: by(x) + 0.632 });
  const r1 = rail(7.05, 1), r2 = rail(8.9, 1), r3 = rail(8.2, -1);
  const fence = (x: number, z: number, dx: number, dz: number, yaw: number) => ({ x, z, y: top(x, z, 3.2, [world], F.height + heightAt(x, z), 1.2), dx, dz, yaw });
  const bird: BirdPerch[] = [{ ...r1, dx: 1, dz: 0, slope: 0.2, yaw: 0.5 }, fence(F.x1, 1.6, 0, 1, -1.3), fence(4.4, F.z0, 1, 0, 0.3), { ...r2, dx: 1, dz: 0, slope: -0.3, yaw: 0.2 }];
  // кончики осоки и ирисов у воды — для стрекоз
  const perches = [{ ...r3 }, { ...r2, x: 9.35, y: by(9.35) + 0.632 }], plants = flora?.getObjectByName('shore-plants');
  if (plants) { const p = (plants as THREE.Mesh).geometry.attributes.position, best = new Map<string, PointXYZ>(); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (y < 0.2 || y > 0.6 || pondSDF(x, z) > 0.45) continue; const k = Math.round(x) + ',' + Math.round(z), b = best.get(k); if (!b || b.y < y) best.set(k, { x, y, z }); } perches.push(...[...best.values()].sort((a, b) => b.y - a.y).slice(0, 8)); }
  // лягушка: лист кувшинки, если он есть, иначе берег
  let frog: FrogHome | null = null; // yaw, wx, wz — ниже, когда место найдено
  const lilies = flora?.getObjectByName('lilies');
  if (lilies) { let bd = 9; for (let i = 0; i < 400; i++) { const x = 5.9 + (i % 20) * 0.1, z = 2 + Math.floor(i / 20) * 0.1, y = top(x, z, 0.4, [lilies], -5); if (y < -1 || pondSDF(x, z) > -0.1) continue; let ok = 0; for (const [a, b] of [[0.075, 0], [-0.075, 0], [0, 0.075], [0, -0.075]]) if (Math.abs(top(x + a, z + b, 0.4, [lilies], -5) - y) < 0.012) ok++; const d = Math.hypot(x - 6.6, z - 3) - ok * 0.6; if (ok >= 3 && d < bd) { bd = d; frog = { x, y: y + 0.002, z } as FrogHome; } } }
  if (!frog) { let x = 5.85, z = 2.6; for (let k = 0; k < 40 && pondSDF(x, z) > 0.12; k++) x += 0.03; frog = { x, z, y: top(x, z, 1, [world], heightAt(x, z)) } as FrogHome; }
  const h = 0.05, gx = pondSDF(frog.x + h, frog.z) - pondSDF(frog.x - h, frog.z), gz = pondSDF(frog.x, frog.z + h) - pondSDF(frog.x, frog.z - h); frog.yaw = Math.atan2(-gx, -gz); frog.wx = frog.x + Math.sin(frog.yaw) * 0.28; frog.wz = frog.z + Math.cos(frog.yaw) * 0.28;
  // бабочки: верхушки кустов
  const flowers = [[1.4, -4.4], [3.6, -4.9], [4.1, 0.9], [-1.1, -2.9], [-7.6, 4.9]].map(([x, z]) => ({ x, z, y: top(x, z, 1.1, [flora], heightAt(x, z) + 0.35, 0.02) + 0.015 }));
  return { bird, perches, frog, flowers };
}

export function createLife(ctx: Ctx) {
  const group = new THREE.Group(); group.name = 'life';
  const spots = findSpots(ctx), koi = createKoi(ctx), cat = createCat(ctx), insects = createInsects(ctx, spots), bird = createBird(ctx, spots.bird), frog = createFrog(ctx, spots.frog);
  const parts = [koi, cat, insects, bird, frog]; for (const p of parts) group.add(p.group);
  return {
    group, feed: koi.feed, lure: insects.lure, cat, koi, insects, bird, frog, spots,
    tris: { koi: koi.tris, cat: cat.body.tris.body, insects: insects.tris, bird: bird.tris, frog: frog.tris },
    update(dt: number, t: number) { for (let i = 0; i < parts.length; i++) parts[i].update(dt, t); },
  };
}
