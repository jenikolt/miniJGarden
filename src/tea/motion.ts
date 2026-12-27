// tea/motion.ts — где чайник и чашка в миг t. Чистые функции времени: кадр можно пересчитать в любом порядке.
import * as THREE from 'three';
import { TEA } from '../core/layout.ts';
import { clamp, lerp, smoothstep } from '../core/kit.ts';
import type { Cup, Pot } from './ware.ts';
import type { Source } from './stream.ts';

/** Плавный ход без рывка в начале и конце (минимум рывка). */
export const ease = (a: number, b: number, t: number) => { const u = clamp((t - a) / (b - a)); return u * u * u * (u * (u * 6 - 15) + 10); };
const bump = (a: number, b: number, t: number) => { const u = clamp((t - a) / (b - a)); return Math.sin(u * Math.PI) ** 2; };

/** Ключевые мгновения, с. */
export const POUR = { lift: 0.55, over: 1.6, on: 1.95, off: 4.0, back: 4.5, set: 5.45, end: 5.9, drops: [4.13, 4.42] };
export const SIP = { lift: 0.5, near: 1.5, drink: 1.95, down: 2.95, set: 3.95, end: 4.35 };

const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);

export function potMotion(pot: Pot, cupRimY: number) {
  const restP = new THREE.Vector3(TEA.pot.x, TEA.table.y, TEA.pot.z), restYaw = Math.PI / 2 - 0.32, pourYaw = Math.PI / 2 + 0.1; // куда смотрит носик: рад от +Z к +X
  const sx = Math.hypot(pot.spout.x, pot.spout.z), sy = pot.spout.y - pot.h * 0.42, lean0 = Math.atan2(sy, sx); // наклон, при котором носик вровень с серединой чайника
  const tiltOn = clamp(lean0 + 0.12, 0.4, 0.95), tiltFull = tiltOn + 0.17;
  const dir = new THREE.Vector3(Math.sin(pourYaw), 0, Math.cos(pourYaw)), qa = new THREE.Quaternion(), axis = new THREE.Vector3(), tip = new THREE.Vector3();
  /** Поток 0..1. */
  const flow = (t: number) => smoothstep(POUR.on - 0.03, POUR.on + 0.35, t) * (1 - smoothstep(POUR.off - 0.4, POUR.off, t));
  function pose(t: number, p: THREE.Vector3, q: THREE.Quaternion): void {
    const go = ease(POUR.lift + 0.1, POUR.over + 0.1, t) * (1 - ease(POUR.back, POUR.set - 0.1, t)), up = ease(POUR.lift, POUR.over - 0.25, t) * (1 - ease(POUR.back + 0.12, POUR.set, t));
    const yaw = lerp(restYaw, pourYaw, go);
    // тяжёлый: сперва отрывается передний край, в пути отстаёт, садится на край и ложится на донце
    const heft = -0.045 * bump(POUR.lift - 0.12, POUR.lift + 0.4, t) - 0.07 * bump(POUR.lift + 0.1, POUR.over, t) + 0.04 * ease(POUR.back + 0.3, POUR.set - 0.05, t) * (1 - ease(POUR.set - 0.02, POUR.set + 0.16, t));
    const tilt = heft + lerp(tiltOn * ease(POUR.over - 0.35, POUR.on + 0.02, t), tiltFull, ease(POUR.on, POUR.off - 0.3, t)) * (1 - ease(POUR.off - 0.28, POUR.off + 0.5, t));
    axis.set(Math.cos(yaw), 0, -Math.sin(yaw)); q.setFromAxisAngle(axis, tilt).multiply(qa.setFromAxisAngle(Y, yaw - pot.aim));
    // над чашкой ведём не ручку, а кончик носика
    tip.copy(pot.spout).applyQuaternion(q);
    const high = 0.042 + 0.034 * bump(POUR.on + 0.1, POUR.off + 0.1, t), offX = lerp(0.043, 0.012, ease(POUR.off - 0.5, POUR.off + 0.08, t)); // под конец носик над самой чашкой: последние капли падают в неё
    p.set(lerp(restP.x, TEA.cup.x - dir.x * offX - tip.x, go), lerp(restP.y, cupRimY + high - tip.y, up), lerp(restP.z, TEA.cup.z - dir.z * offX - tip.z, go));
    p.y += 0.05 * Math.abs(Math.sin(tilt)) * (1 - up) + 0.02 * bump(POUR.lift, POUR.over, t) + 0.03 * bump(POUR.back, POUR.set, t);
  }
  const p2 = new THREE.Vector3(), q2 = new THREE.Quaternion();
  function source(t: number, o: Source): void {
    pose(t, p2, q2); o.p.copy(pot.spout).applyQuaternion(q2).add(p2); o.flow = flow(t);
    o.v.copy(dir).multiplyScalar(0.17 + 0.2 * Math.sqrt(o.flow)); o.v.y = -0.06;
  }
  return { pose, source, rest: (p: THREE.Vector3, q: THREE.Quaternion) => pose(-1, p, q) };
}

/** Взгляд сидящего: откуда, куда (рад) и вертикальный угол зрения (рад). */
export interface Gaze { p: THREE.Vector3; yaw: number; pitch: number; fov: number }

export function cupMotion(cup: Cup) {
  const rest = new THREE.Vector3(TEA.cup.x, TEA.table.y, TEA.cup.z), rel = new THREE.Vector3(), edge = new THREE.Vector3(), qt = new THREE.Quaternion();
  /** Насколько чашка идёт за взглядом: 0 — стол, 1 — лицо. */
  const turnAt = (t: number) => ease(SIP.lift, SIP.near, t) * (1 - ease(SIP.down, SIP.set - 0.12, t));
  /**
   * Чашка идёт к лицу по дуге вокруг глаз: направление и расстояние меняются порознь, поэтому поворот головы не даёт рывка.
   * tilt — наклон глотка; за край чашки держит точка у губ.
   */
  function pose(t: number, g: Gaze, tilt: number, p: THREE.Vector3, q: THREE.Quaternion): void {
    const turn = turnAt(t), close = ease(SIP.lift + 0.12, SIP.near + 0.15, t) * (1 - ease(SIP.down - 0.05, SIP.set - 0.28, t));
    const sip = ease(SIP.near - 0.1, SIP.drink, t) * (1 - ease(SIP.down - 0.35, SIP.down + 0.2, t));
    // покой: кромка у губ в координатах глаз
    rel.copy(cup.rim).applyQuaternion(q.setFromAxisAngle(Y, Math.PI)).add(rest).sub(g.p);
    const d0 = rel.length(), el0 = Math.asin(rel.y / d0), yaw0 = Math.atan2(rel.x, rel.z);
    // у лица: край у нижней кромки кадра, при любом угле зрения; широко — ближе, узко — дальше
    const half = g.fov / 2, el1 = clamp(g.pitch - half * lerp(0.7, 0.86, sip), -1.1, -0.2 - 0.06 * sip), d1 = lerp(0.36, 0.25, clamp((half - 0.23) / 0.42)) - 0.02 * sip;
    const el = lerp(el0, el1, turn), d = lerp(d0, d1, close), yaw = lerp(yaw0, g.yaw, turn);
    const settle = 0.05 * ease(SIP.down + 0.3, SIP.set - 0.1, t) * (1 - ease(SIP.set - 0.03, SIP.set + 0.13, t)), heft = 0.05 * bump(SIP.lift, SIP.near, t);
    const lean = tilt + settle + heft;
    q.setFromAxisAngle(Y, Math.PI + g.yaw * turn).multiply(qt.setFromAxisAngle(X, lean));
    edge.copy(cup.rim).applyQuaternion(q);
    p.set(Math.sin(yaw) * Math.cos(el) * d, Math.sin(el) * d, Math.cos(yaw) * Math.cos(el) * d).add(g.p).sub(edge);
    const held = Math.min(1, Math.max(turn, close) * 40); // на столе донце лежит ровно, край наклона упирается в стол
    p.x = lerp(rest.x, p.x, held); p.z = lerp(rest.z, p.z, held); p.y = Math.max(lerp(rest.y, p.y, held), rest.y + (turn < 0.5 ? 0.021 * Math.sin(lean) : 0));
  }
  return { pose, rest, turn: turnAt };
}
