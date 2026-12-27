// tea/ware.ts — чайник, чашка и украшения стола: модели или простые запасные формы.
import * as THREE from 'three';
import type { Ctx, Vec2 } from '../core/types.ts';
import { TEA } from '../core/layout.ts';
import { Batch, cyl, isMesh, mat4, tint, tube } from '../core/kit.ts';
import type { TeaMats } from './warm.ts';

const lathe = (pts: Vec2[], seg = 40) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(...p)), seg);
const mark = (name: string, x: number, y: number, z: number, s = 1) => { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); o.scale.setScalar(s); return o; };
function find(o: THREE.Object3D, name: string): THREE.Object3D | null {
  let r: THREE.Object3D | null = null; o.traverse((n) => { if (!r && n.name.replace(/[._]?\d{3}$/, '') === name) r = n; }); return r;
}
/** Точка модели в её собственных координатах. */
const local = (root: THREE.Object3D, name: string, x: number, y: number, z: number) => { root.updateMatrixWorld(true); const n = find(root, name); return n ? root.worldToLocal(n.getWorldPosition(new THREE.Vector3())) : new THREE.Vector3(x, y, z); };

function sparePot() {
  const B = new Batch({ get: (n) => spareMat(n) }), dark = 0x5c5148;
  B.add(lathe([[0.001, 0.004], [0.044, 0.004], [0.047, 0], [0.052, 0.004], [0.07, 0.028], [0.075, 0.05], [0.066, 0.075], [0.043, 0.089], [0.04, 0.087]]), 'ceramic', null, dark);
  B.add(lathe([[0.046, 0.088], [0.044, 0.093], [0.02, 0.1], [0.007, 0.102], [0.008, 0.108], [0.013, 0.114], [0.009, 0.12], [0.001, 0.121]]), 'ceramic', null, dark);
  B.add(tube([[0, 0.043, 0.062], [0, 0.052, 0.088], [0, 0.07, 0.102], [0, 0.084, 0.116]], 0.0085, 14, 12), 'ceramic', null, dark);
  B.add(tube([[-0.066, 0.055, 0], [-0.1, 0.062, 0], [-0.14, 0.074, 0]], 0.0115, 10, 12), 'ceramic', null, dark);
  return B.build({ name: 'pot' }).add(mark('spout', 0, 0.085, 0.118), mark('grip', -0.11, 0.065, 0));
}
function spareCup() {
  const B = new Batch({ get: (n) => spareMat(n) });
  B.add(lathe([[0.001, 0.004], [0.02, 0.004], [0.022, 0], [0.025, 0.001], [0.032, 0.012], [0.036, 0.035], [0.0375, 0.07], [0.0368, 0.0742], [0.0352, 0.0748], [0.0338, 0.073], [0.0332, 0.06], [0.0318, 0.032], [0.028, 0.013], [0.02, 0.0075], [0.001, 0.006]], 48), 'ceramic', null, 0xa9b8ac);
  return B.build({ name: 'cup' }).add(mark('rim', 0, 0.0748, 0.0358), mark('liquid', 0, 0.06, 0, 0.033), mark('liquid_low', 0, 0.012, 0, 0.027));
}
const spares = new Map<string, THREE.MeshStandardMaterial>();
const spareMat = (n: string) => { let m = spares.get(n); if (!m) { m = new THREE.MeshStandardMaterial(); m.name = n; spares.set(n, m); } return m; };

export interface Pot { obj: THREE.Group; spout: THREE.Vector3; grip: THREE.Vector3; /** Начало кисти. */ hold: THREE.Vector3; /** Куда смотрит носик в покое модели, рад. */ aim: number; h: number }
export interface Cup { obj: THREE.Group; rim: THREE.Vector3; /** Внутренний радиус по высоте: пары [y, r] снизу вверх. */ inner: Vec2[]; full: number }

/** Невидимая оболочка для пальца: лучу попасть легче, чем в тонкую ручку. */
function pad(r: number, y: number, h: number) { const m = new THREE.Mesh(cyl(r, r, h, 10), spareMat('pad')); m.position.y = y; m.visible = false; m.name = 'pad'; return m; }

export function makePot(ctx: Ctx, mats: TeaMats): Pot {
  const obj = new THREE.Group(), m = ctx.models?.get('tea_pot') ?? sparePot(); obj.name = 'tea-pot';
  const spout = local(m, 'spout', 0, 0.085, 0.118), grip = local(m, 'grip', -0.11, 0.065, 0), b = new THREE.Box3().setFromObject(m);
  obj.add(mats.dress(new Batch(mats).addObject(m).build({ name: 'pot', cast: false })), pad(0.1, 0.07, 0.17)); return { obj, spout, grip, hold: grip.clone(), aim: Math.atan2(spout.x, spout.z), h: b.max.y };
}

export function makeCup(ctx: Ctx, mats: TeaMats): Cup {
  const obj = new THREE.Group(), m = ctx.models?.get('tea_cup') ?? spareCup(); obj.name = 'tea-cup'; mats.dress(m);
  const rim = local(m, 'rim', 0, 0.0748, 0.0358), full = local(m, 'liquid', 0, 0.06, 0).y, low = local(m, 'liquid_low', 0, 0.012, 0).y;
  const rFull = find(m, 'liquid')?.scale.x ?? 0.033, rLow = find(m, 'liquid_low')?.scale.x ?? 0.027;
  // Настоящий профиль стенки: лучи от оси наружу и вниз
  const ray = new THREE.Raycaster(), o = new THREE.Vector3(), out = new THREE.Vector3(0, 0, -1), down = new THREE.Vector3(0, -1, 0), inner: Vec2[] = [];
  m.updateMatrixWorld(true);
  ray.set(o.set(0.0007, full, 0.0004), down); const floor = full - (ray.intersectObject(m, true)[0]?.distance ?? full - low + 0.004);
  const n = 16, top = rim.y - 0.0015;
  for (let i = 0; i <= n; i++) {
    const y = floor + 0.0008 + (top - floor - 0.0008) * (i / n); ray.set(o.set(0.0003, y, 0), out); const hit = ray.intersectObject(m, true)[0]?.distance;
    const guess = rLow + (rFull - rLow) * ((y - low) / (full - low)); inner.push([y, hit && hit > 0.004 && hit < 0.08 ? hit : guess]);
  }
  obj.add(m, pad(0.052, 0.045, 0.11)); return { obj, rim, inner, full };
}

/** Что стоит на столе: от середины столешницы, поворот и полуразмеры пятна тени. */
export const DECOR = [
  { name: 'tea_tray', x: 0.29, z: 0.02, ry: 0.06, w: 0.172, d: 0.125 }, { name: 'tea_caddy', x: -0.03, z: 0.215, ry: 0.3, w: 0.044, d: 0.044 },
  { name: 'tea_whisk', x: 0.06, z: 0.23, ry: -0.5, w: 0.03, d: 0.03 }, { name: 'tea_cloth', x: -0.36, z: -0.17, ry: 0.12, w: 0.078, d: 0.058 },
];
/** Поднос, сладости, венчик, чайница, салфетка: статика одним слиянием по материалам. x, z — от середины стола. */
export function makeTable(ctx: Ctx, mats: TeaMats): THREE.Group {
  const { x, y, z } = TEA.table, B = new Batch(mats);
  // мелочь идёт в соседний материал с поправкой цвета: золото на чайнице, нить венчика — без лишних вызовов
  const JOIN: Record<string, [string, number]> = { gold: ['ceramic', 0xffd070], rope: ['bamboo', 0xe8d0a0] }, w = new THREE.Matrix4();
  const place = (o: THREE.Object3D, at: THREE.Matrix4) => { o.updateMatrixWorld(true); o.traverse((n) => { if (!isMesh(n)) return; const j = JOIN[n.material.name]; B.add(n.geometry, j?.[0] ?? n.material.name, w.multiplyMatrices(at, n.matrixWorld), j?.[1]); }); };
  for (const d of DECOR) { const m = ctx.models?.get(d.name); if (m) place(m, mat4(x + d.x, y, z + d.z, 0, d.ry)); }
  const sweets = ctx.models?.get('tea_sweets'); if (sweets) place(sweets, mat4(x + 0.29, y + 0.012, z, 0, 0.5));
  if (!B.map.size) { // пока моделей нет — блюдце с двумя сладостями
    B.add(lathe([[0.001, 0.003], [0.035, 0.003], [0.055, 0.012], [0.053, 0.014], [0.034, 0.006], [0.001, 0.006]]), 'ceramic', mat4(x + 0.29, y, z), 0x7f8f98);
    for (const [dx, c] of [[-0.018, 0xe8b7ae], [0.02, 0xc9d3a0]]) B.add(new THREE.SphereGeometry(0.017, 16, 10), 'plain', mat4(x + 0.29 + dx, y + 0.017, z + dx * 0.4, 0, 0, 0, [1, 0.72, 1]), c);
  }
  const g = B.build({ name: 'tea-table', cast: false }); g.traverse((n) => { if (isMesh(n) && !n.geometry.attributes.color) tint(n.geometry, 0xffffff); }); return g;
}
