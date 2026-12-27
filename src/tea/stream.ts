// tea/stream.ts — струя из носика и последние капли. Каждая частица летит по своей параболе от места, где был носик.
import * as THREE from 'three';
import type { Ctx } from '../core/types.ts';
import { clamp, smoothstep, tint } from '../core/kit.ts';
import { wet } from './warm.ts';

export const G = 9.81;
const RINGS = 26, RAD = 10, DROPS = 3;
/** Откуда и как течёт в миг t: носик, скорость, доля потока 0..1. */
export interface Source { p: THREE.Vector3; v: THREE.Vector3; flow: number }

export function makeStream(ctx: Ctx, source: (t: number, out: Source) => void) {
  const mat = wet(ctx, 'stream', 0.06); Object.assign(mat, { transparent: true, opacity: 0.86, envMapIntensity: 1.1 }); mat.color.set(0xb9b257);
  const n = (RINGS + 1) * RAD, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), index: number[] = [];
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < RAD; j++) { const a = i * RAD + j, b = i * RAD + ((j + 1) % RAD); index.push(a, b, a + RAD, b, b + RAD, a + RAD); }
  const g = new THREE.BufferGeometry(), aP = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), aN = new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', aP); g.setAttribute('normal', aN); tint(g, 0xffffff); g.setIndex(index);
  const mesh = new THREE.Mesh(g, mat); mesh.name = 'tea-stream'; mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 2;
  const drops = new THREE.InstancedMesh(tint(new THREE.SphereGeometry(1, 10, 8), 0xffffff), mat, DROPS); drops.name = 'tea-drops'; drops.frustumCulled = false; drops.visible = false; drops.renderOrder = 2;
  const s: Source = { p: new THREE.Vector3(), v: new THREE.Vector3(), flow: 0 }, c = new THREE.Vector3(), d = new THREE.Vector3(), side = new THREE.Vector3(), nrm = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4(), I = new THREE.Quaternion(), S = new THREE.Vector3();

  /** Возраст частицы, долетевшей до высоты y. */
  function fall(t: number, y: number): number { source(t, s); const h = s.p.y - y; return h <= 0 ? 0 : (s.v.y + Math.sqrt(s.v.y * s.v.y + 2 * G * h)) / G; }
  /** Место удара о чай: x, z; false — не льётся. */
  const hit = new THREE.Vector3();
  function update(t: number, t0: number, t1: number, y: number, dropAt: readonly number[]): boolean {
    let land = fall(t, y); for (let i = 0; i < 3; i++) land = fall(t - land, y); // носик был там, откуда частица вылетела
    const head = Math.min(land, t - t0), tail = Math.max(0, t - t1), on = head > tail + 1e-3; mesh.visible = on;
    if (on) for (let i = 0; i <= RINGS; i++) {
      const a = tail + (head - tail) * (i / RINGS); source(t - a, s);
      c.copy(s.p).addScaledVector(s.v, a); c.y -= 0.5 * G * a * a; d.copy(s.v); d.y -= G * a; const speed = d.length(); d.divideScalar(speed || 1);
      // поток сохраняется: быстрее — тоньше; к концам стягивается в каплю
      const tip = Math.min(1, (head - a) / 0.012 + (head >= land - 1e-4 ? 1 : 0)), end = tail > 0 ? Math.min(1, (a - tail) / 0.02) : 1;
      const r = 0.0044 * Math.sqrt(Math.max(s.flow, 0) * 0.42 / Math.max(speed, 0.25)) * Math.sqrt(Math.max(tip, 0.02) * Math.max(end, 0.02)) * (1 + 0.1 * Math.sin(a * 190 - t * 60) * smoothstep(0.03, 0.12, a));
      side.crossVectors(d, up).normalize(); nrm.crossVectors(side, d);
      for (let j = 0; j < RAD; j++) { const f = (j / RAD) * Math.PI * 2, x = Math.cos(f), w = Math.sin(f), k = (i * RAD + j) * 3;
        for (let q = 0; q < 3; q++) { const e = side.getComponent(q) * x + nrm.getComponent(q) * w; nor[k + q] = e; pos[k + q] = c.getComponent(q) + e * r; } }
    }
    if (on) { aP.needsUpdate = aN.needsUpdate = true; }
    const pouring = on && head >= land - 1e-4; if (pouring) hit.copy(c);
    // Последние капли: набухают на кончике, срываются и падают
    let any = false;
    for (let i = 0; i < DROPS; i++) {
      const t2 = dropAt[i], swell = 0.26; let r = 0;
      if (t2 !== undefined && t > t2 - swell) { const a = Math.max(0, t - t2), h = fall(t2, y); if (a < h) { source(Math.min(t, t2), s); c.copy(s.p); c.y -= 0.5 * G * a * a + 0.0022; r = 0.0021 * (1 - i * 0.18) * Math.cbrt(clamp((t - t2 + swell) / swell, 0.001, 1)); } }
      if (r > 0) any = true; const st = clamp((t - (t2 ?? 0)) * 6, 0, 0.35); drops.setMatrixAt(i, M.compose(c, I, S.set(r * (1 - st * 0.4), r * (1 + st), r * (1 - st * 0.4))));
    }
    drops.visible = any; if (any) drops.instanceMatrix.needsUpdate = true;
    return pouring;
  }
  return { mesh, drops, hit, fall, update, hide() { mesh.visible = drops.visible = false; } };
}
