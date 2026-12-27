// app/camera.ts — камера-орбита с инерцией, ракурсы, подгонка под портрет.
import type { ViewName } from './types.ts';
import type { Ctx, Place } from '../core/types.ts';
import * as THREE from 'three';
import { SAND, HOUSE, PLACES, TEA, BRIDGE_EYE } from '../core/layout.ts';
import { clamp, damp, smoothstep, lerp } from '../core/kit.ts';

const D = Math.PI / 180;
/** Куда смотрит камера; lift — сдвиг картинки вверх, px. */
interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; dist: number; fov: number; lift: number }
/** Взгляд от первого лица: yaw 0 — на +Z, влево растёт. */
interface Look { yaw: number; pitch: number; fov: number }
const VEIL = 0.38; // с: занавес перед сменой места
const SEATS = {
  tea: { look: (tall: boolean): Look => ({ yaw: -0.03, pitch: tall ? -0.16 : -0.26, fov: tall ? 74 : 58 }), pitch: [-1.05, 0.75], fov: [26, 82], near: 0.05 },
  bridge: { look: (tall: boolean): Look => ({ yaw: 0.06, pitch: -0.62, fov: tall ? 70 : 56 }), pitch: [-1.35, 0.7], fov: [22, 80], near: 0.12 },
} as const;
export type Rig = ReturnType<typeof createCameraRig>;
export function createCameraRig(ctx: Ctx) {
  const cam = ctx.camera, cur: Pose = { x: -0.4, y: 0.4, z: 0.4, yaw: 25 * D, pitch: 26 * D, dist: 23, fov: 32, lift: 0 }, goal: Pose = { ...cur };
  let portrait = false, view: ViewName | 'free' = 'overview', drift = 0, driftT = 0, speed = 3.2;
  let place: Place = 'garden', veil = 0, next: ViewName = 'overview'; const eye: Look = { yaw: 0, pitch: 0, fov: 50 }, aim: Look = { ...eye };
  const seated = (v: ViewName | 'free'): v is 'tea' | 'bridge' => v === 'tea' || v === 'bridge';
  const pos = new THREE.Vector3(), look = new THREE.Vector3();

  /** Экранные px, занятые панелями на телефоне, и сдвиг картинки вверх, чтобы песок попал между ними. */
  const BARS = { top: 132, bottom: 172 }, SAND_LIFT = 50;
  /** Расстояние, при котором прямоугольник w×h (в плоскости взгляда) влезает в кадр. */
  function fit(w: number, h: number, fov: number) { const t = Math.tan((fov * D) / 2), a = innerWidth / innerHeight; return Math.max(h / 2 / t, w / 2 / (t * a)); }
  /** Сесть, встать на мостик или вернуться в сад: в темноте занавеса, без пролёта сквозь стены. */
  function enter(name: ViewName) {
    const was = place; place = seated(name) ? name : 'garden';
    if (seated(name)) { Object.assign(aim, SEATS[name].look(portrait)); Object.assign(eye, aim); if (cam.view?.enabled) cam.clearViewOffset(); } else { Object.assign(goal, { lift: 0 }, preset(name)); Object.assign(cur, goal); }
    cam.near = seated(name) ? SEATS[name].near : 0.4; cam.updateProjectionMatrix(); ctx.shadowsDirty = true;
    if (was !== place) ctx.bus.emit('view:change', { view: place });
  }
  function turn(dx: number, dy: number) {
    if (place === 'garden') return; const s = SEATS[place], k = ((aim.fov * D) / Math.min(innerHeight, innerWidth)) * 1.15;
    aim.yaw += dx * k; aim.pitch = clamp(aim.pitch + dy * k, s.pitch[0], s.pitch[1]);
  }
  function seatedPose(dt: number) {
    const k = 14; eye.yaw = damp(eye.yaw, aim.yaw, k, dt); eye.pitch = damp(eye.pitch, aim.pitch, k, dt); eye.fov = damp(eye.fov, aim.fov, 9, dt);
    const breath = ctx.QA ? 0 : Math.sin(performance.now() / 2100) * 0.0035, cp = Math.cos(eye.pitch), sy = Math.sin(eye.yaw), cy = Math.cos(eye.yaw);
    if (place === 'tea') pos.set(TEA.eye.x, TEA.eye.y + breath, TEA.eye.z); else pos.set(BRIDGE_EYE.x + sy * 0.12, BRIDGE_EYE.y + breath, BRIDGE_EYE.z + cy * BRIDGE_EYE.lean);
    cam.position.copy(pos); cam.lookAt(look.set(pos.x + sy * cp, pos.y + Math.sin(eye.pitch), pos.z + cy * cp));
    if (Math.abs(cam.fov - eye.fov) > 0.01) { cam.fov = eye.fov; cam.updateProjectionMatrix(); }
  }
  function preset(name: ViewName): Omit<Pose, 'lift'> & Partial<Pose> {
    const f = portrait ? 42 : 32;
    switch (name) {
      case 'sand': return portrait
        ? { x: SAND.cx, y: 0, z: SAND.cz, yaw: 90 * D, pitch: 66 * D, dist: fit(SAND.d + 0.9, (SAND.w + 0.3) / clamp((innerHeight - BARS.top - BARS.bottom) / innerHeight, 0.4, 1), f), fov: f, lift: SAND_LIFT }
        : { x: SAND.cx, y: 0, z: SAND.cz + 0.15, yaw: 6 * D, pitch: 47 * D, dist: fit(SAND.w + 1.6, SAND.d + 2.6, f), fov: f };
      case 'veranda': return { x: SAND.cx + 0.4, y: 0.1, z: SAND.cz + 0.6, yaw: 180 * D, pitch: 9.5 * D, dist: portrait ? 7.6 : 7.2, fov: portrait ? 58 : 46 };
      case 'pond': return { x: 7.4, y: -0.1, z: -0.6, yaw: 38 * D, pitch: 34 * D, dist: portrait ? 15 : 11.5, fov: f };
      case 'house': return { x: -5, y: 1.35, z: -2.4, yaw: 17 * D, pitch: 9 * D, dist: portrait ? 11 : 9, fov: f };
      case 'chimes': return { x: PLACES.catBed.x + 0.6, y: 1.7, z: HOUSE.eave.z, yaw: 24 * D, pitch: 3 * D, dist: portrait ? 6 : 5, fov: f };
      default: return portrait ? { x: -0.6, y: 0.3, z: 0.6, yaw: 32 * D, pitch: 38 * D, dist: fit(19.5, 14, f), fov: f } : { x: -0.4, y: 0.4, z: 0.2, yaw: 25 * D, pitch: 26 * D, dist: Math.max(22, fit(22, 12.5, f)), fov: f };
    }
  }
  const wrapYaw = () => { goal.yaw = cur.yaw + (((goal.yaw - cur.yaw + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; };
  function limits() { goal.pitch = clamp(goal.pitch, 3 * D, 86 * D); goal.dist = clamp(goal.dist, 1.6, portrait ? 52 : 36); goal.x = clamp(goal.x, -11, 11); goal.z = clamp(goal.z, -8, 8); goal.y = clamp(goal.y, -0.2, 3); }
  const rig = {
    get view() { return view; }, get distance() { return place === 'garden' ? cur.dist : 1; }, get place() { return place; }, get portrait() { return portrait; },
    go(name: ViewName, instant = false) {
      view = name;
      if (seated(name) || place !== 'garden' || veil > 0) { next = name; if (instant || ctx.QA) { veil = 0; enter(name); } else { veil = VEIL; document.body.classList.add('veiled'); } return; }
      Object.assign(goal, { lift: 0 }, preset(name)); wrapYaw(); speed = 2.4; if (instant) Object.assign(cur, goal);
    },
    /** Наезд на точку сада, сохраняя направление взгляда. */
    focus(x: number, y: number, z: number, dist: number) { view = 'free'; Object.assign(goal, { x, y, z, dist }); speed = 2.6; },
    orbit(dx: number, dy: number) { if (place !== 'garden') { turn(dx, dy); return; } view = 'free'; speed = 11; goal.yaw -= dx * 0.0052; goal.pitch += dy * 0.0042; limits(); },
    pan(dx: number, dy: number) { if (place !== 'garden') { turn(dx, dy); return; } view = 'free'; speed = 11; const k = (2 * goal.dist * Math.tan((goal.fov * D) / 2)) / innerHeight, c = Math.cos(goal.yaw), s = Math.sin(goal.yaw), f = 1 / Math.max(0.45, Math.sin(goal.pitch)); goal.x -= (dx * c + dy * s * f) * k; goal.z -= (-dx * s + dy * c * f) * k; limits(); },
    zoom(k: number) { if (place !== 'garden') { const s = SEATS[place]; aim.fov = clamp(aim.fov * k, s.fov[0], s.fov[1]); return; } speed = 9; goal.dist *= k; limits(); },
    /** Повернуть голову сидящего (для проверок и подсказок), рад и градусы угла зрения. */
    face(yaw: number, pitch: number, fov = aim.fov) { Object.assign(aim, { yaw, pitch, fov }); Object.assign(eye, aim); },
    twist(a: number) { if (place !== 'garden') return; goal.yaw += a; },
    setDrift(on: boolean) { drift = on ? 1 : 0; driftT = 0; if (on) rig.go('overview'); },
    resize(w: number, h: number) { const p = w / h < 0.8; if (p !== portrait) { portrait = p; if (place !== 'garden') { aim.fov = SEATS[place].look(p).fov; return; } if (view !== 'free') rig.go(view, true); else goal.fov = p ? 42 : 32; } else if (view !== 'free' && place === 'garden') Object.assign(goal, { lift: 0 }, preset(view)), wrapYaw(); },
    update(dt: number) {
      if (veil > 0 && (veil -= dt) <= 0) { enter(next); document.body.classList.remove('veiled'); }
      if (ctx.freeCamera) return;
      if (place !== 'garden') { seatedPose(dt); return; }
      if (drift) { driftT += dt; goal.yaw += Math.sin(driftT * 0.05) * 0.011 * dt * 4; goal.pitch = lerp(goal.pitch, (19 + 9 * Math.sin(driftT * 0.041)) * D, dt * 0.2); goal.dist = lerp(goal.dist, (portrait ? 26 : 16) + 5 * Math.sin(driftT * 0.033), dt * 0.15); }
      for (const k of Object.keys(goal) as (keyof Pose)[]) cur[k] = damp(cur[k], goal[k], speed, dt);
      const cp = Math.cos(cur.pitch), breathe = Math.sin(performance.now() / 3800) * 0.0022 * cur.dist * (ctx.QA ? 0 : 1);
      pos.set(cur.x + Math.sin(cur.yaw) * cp * cur.dist, cur.y + Math.sin(cur.pitch) * cur.dist + breathe, cur.z + Math.cos(cur.yaw) * cp * cur.dist);
      pos.y = Math.max(pos.y, 0.28);
      // Не заходить внутрь дома
      if (pos.x > HOUSE.x0 - 0.6 && pos.x < HOUSE.x1 + 0.6 && pos.z < HOUSE.eave.z + 0.1 && pos.z > HOUSE.z0 - 1 && pos.y < HOUSE.ridgeY + 0.6 && view !== 'veranda') { if (pos.y > HOUSE.eave.y + 0.4) pos.y = HOUSE.ridgeY + 0.6; else pos.z = HOUSE.eave.z + 0.1; }
      if (view === 'veranda') { pos.y = Math.min(pos.y, HOUSE.eave.y - 0.55); }
      cam.position.copy(pos); cam.lookAt(look.set(cur.x, cur.y, cur.z));
      if (Math.abs(cam.fov - cur.fov) > 0.01) { cam.fov = cur.fov; cam.updateProjectionMatrix(); }
      const lift = cur.lift < 0.5 ? 0 : cur.lift, v = cam.view;
      if (!lift) { if (v?.enabled) cam.clearViewOffset(); } else if (!v?.enabled || v.fullWidth !== innerWidth || v.fullHeight !== innerHeight || Math.abs(v.offsetY - lift) > 0.1) cam.setViewOffset(innerWidth, innerHeight, 0, lift, innerWidth, innerHeight);
    },
    isMoving: () => veil > 0 || (place !== 'garden' && Math.abs(eye.yaw - aim.yaw) + Math.abs(eye.pitch - aim.pitch) + Math.abs(eye.fov - aim.fov) > 0.002) || Math.abs(cur.dist - goal.dist) + Math.abs(cur.yaw - goal.yaw) * 5 + Math.abs(cur.x - goal.x) > 0.03,
    near: () => smoothstep(14, 5, cur.dist),
  };
  return rig;
}
