// tea/hands.ts — кисти с рукавами: подходят из-за спины сидящего, берут предмет, отпускают и уходят.
import * as THREE from 'three';
import type { Ctx } from '../core/types.ts';
import { clamp, isMesh, smoothstep } from '../core/kit.ts';
import type { TeaMats } from './warm.ts';

const Z = new THREE.Vector3(0, 0, 1), BEND = 0.24, CUFF = 0.045, TUCK = 0.02; // насколько рукав может отклониться от позы модели, рад; где начинается рукав; насколько надвинут на кисть

/** at — начало кисти в координатах предмета; spin — поворот хвата вокруг его оси; side — +1 правая рука, −1 левая. null, если модели нет. */
export function makeHand(ctx: Ctx, mats: TeaMats, name: string, at: THREE.Vector3, side: 1 | -1, spin = 0) {
  const model = ctx.models?.get(name); if (!model) return null;
  const obj = new THREE.Group(); obj.name = name; mats.dress(model); obj.add(model); obj.visible = false; model.updateMatrixWorld(true);
  const skins: THREE.Mesh[] = []; model.traverse((n) => { if (isMesh(n)) { n.frustumCulled = false; if (n.morphTargetInfluences) skins.push(n); } });
  // рукав разворачиваем вдоль +Z, чтобы вытягивать его к плечу
  let sleeve: THREE.Object3D | null = null; const dir = new THREE.Vector3(), turn = new THREE.Quaternion(); let len = 0.38; const wrist = new THREE.Vector3();
  model.traverse((n) => { if (n.name.startsWith('sleeve')) sleeve = sleeve ?? n; });
  const arm = sleeve as THREE.Object3D | null;
  if (arm) {
    const b = new THREE.Box3().setFromObject(arm).getCenter(new THREE.Vector3()); dir.copy(arm.worldToLocal(b)).normalize(); turn.setFromUnitVectors(dir, Z); arm.quaternion.identity(); wrist.copy(arm.position);
    arm.traverse((n) => { if (isMesh(n)) { n.geometry = n.geometry.clone().applyQuaternion(turn); n.geometry.computeBoundingBox(); len = Math.max(len, n.geometry.boundingBox!.max.z); } });
  }
  // Рукав гнётся к плечу, а предплечье модели — нет: внутри рукава сужаем его к оси и укорачиваем, чтобы кожа не вышла сквозь ткань
  if (arm && isMesh(model)) {
    const g = (model.geometry = model.geometry.clone()), a = g.attributes.position, v = new THREE.Vector3(), axis = new THREE.Vector3();
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i).sub(wrist); const s = v.dot(dir); if (s < 0.03) continue;
      axis.copy(dir).multiplyScalar(s); v.sub(axis).multiplyScalar(1 - 0.62 * smoothstep(0.03, 0.085, s)); axis.copy(dir).multiplyScalar(Math.min(s, 0.1)); v.add(axis).add(wrist); a.setXYZ(i, v.x, v.y, v.z);
    }
    a.needsUpdate = true;
  }
  const twist = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spin);
  const p = new THREE.Vector3(), away = new THREE.Vector3(), want = new THREE.Vector3(), q = new THREE.Quaternion(), qi = new THREE.Quaternion();
  return {
    obj,
    /** hold 0 — рука за спиной, 1 — держит; open 0..1 — разжатие пальцев; eye, yaw — где и куда сидит хозяин. */
    set(hold: number, open: number, ware: THREE.Object3D, eye: THREE.Vector3, yaw: number): void {
      obj.visible = hold > 0.002; if (!obj.visible) return;
      const c = Math.cos(yaw), s = Math.sin(yaw), place = (o: THREE.Vector3, r: number, y: number, f: number) => o.set(eye.x - r * c + f * s, eye.y + y, eye.z + r * s + f * c);
      place(away, side * 0.34, -0.42, -0.24); p.copy(at).applyQuaternion(ware.quaternion).add(ware.position);
      obj.position.lerpVectors(away, p, hold); obj.position.y += 0.16 * Math.sin(Math.PI * clamp(hold)) * (1 - hold); obj.quaternion.copy(ware.quaternion).multiply(twist);
      for (const m of skins) m.morphTargetInfluences![0] = open;
      if (!arm) return;
      obj.updateMatrixWorld(true); place(want, side * 0.27, -0.36, -0.16); arm.parent!.worldToLocal(want).sub(wrist); const reach = want.length(); want.divideScalar(reach || 1);
      const a = dir.angleTo(want); q.setFromUnitVectors(dir, want); if (a > BEND) q.slerp(qi.identity(), 1 - BEND / a);
      arm.quaternion.copy(q).multiply(qi.copy(turn).invert()); const k = clamp(reach / len, 1, 1.9); arm.scale.set(1, 1, k);
      // растягиваем от манжеты, а не от запястья: край рукава остаётся на руке
      arm.position.copy(wrist).addScaledVector(want.copy(dir).applyQuaternion(q), CUFF * (1 - k) - TUCK);
    },
  };
}
export type Hand = NonNullable<ReturnType<typeof makeHand>>;
