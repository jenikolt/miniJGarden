// tea/index.ts — чаепитие: состояния, события и покадровая сборка. Движение — motion.ts, чай — liquid.ts, струя — stream.ts.
import * as THREE from 'three';
import type { Ctx, TeaPart, TeaPhase } from '../core/types.ts';
import { TEA } from '../core/layout.ts';
import { clamp, damp, lerp, smoothstep } from '../core/kit.ts';
import { teaMats } from './warm.ts';
import { DECOR, makeCup, makePot, makeTable } from './ware.ts';
import { makeLiquid } from './liquid.ts';
import { makeHand } from './hands.ts';
import { makeStream } from './stream.ts';
import { makeBlobs, makeSteam } from './steam.ts';
import { cupMotion, ease, potMotion, POUR, SIP, type Gaze } from './motion.ts';

const SIP_TILT_MAX = 1.12;

export function createTea(ctx: Ctx): TeaPart {
  const group = new THREE.Group(), mats = teaMats(ctx); group.name = 'tea';
  const pot = makePot(ctx, mats), cup = makeCup(ctx, mats), tea = makeLiquid(ctx, cup), potM = potMotion(pot, TEA.table.y + cup.rim.y), cupM = cupMotion(cup);
  const stream = makeStream(ctx, potM.source), steam = makeSteam(ctx), blobs = makeBlobs(TEA.table.y, 2 + DECOR.length);
  cup.obj.add(tea.mesh); group.add(pot.obj, cup.obj, makeTable(ctx, mats), stream.mesh, stream.drops, steam.mesh, blobs.mesh);

  const O = new THREE.Vector3(), handPot = makeHand(ctx, mats, 'hand_r_pot', pot.hold, 1), handCup = makeHand(ctx, mats, 'hand_r_cup', new THREE.Vector3(), 1, 0.5), handLow = makeHand(ctx, mats, 'hand_l_cup', O, -1);
  for (const h of [handPot, handCup, handLow]) if (h) group.add(h.obj);

  let phase: TeaPhase = 'empty', level = 0, from = 0, to = 0, t = 0, active = false, heat = 0, flowing = false, calm = false, potHeat = 1;
  const gaze: Gaze = { p: new THREE.Vector3(TEA.eye.x, TEA.eye.y, TEA.eye.z), yaw: -0.03, pitch: -0.13, fov: 0.94 };
  const v = new THREE.Vector3(), q = new THREE.Quaternion();

  const say = (p: TeaPhase) => { phase = p; ctx.bus.emit('tea:state', { phase, level }); };
  const at = (o: THREE.Object3D) => ({ x: o.position.x, y: o.position.y + 0.04, z: o.position.z });
  const ware = (what: 'pot' | 'cup', move: 'lift' | 'set') => ctx.bus.emit('tea:ware', { ...at(what === 'pot' ? pot.obj : cup.obj), what, move });
  const flow = (on: boolean) => { if (flowing === on) return; flowing = on; ctx.bus.emit('tea:pour', { ...at(cup.obj), on }); };
  /** Доля чая без накопленной погрешности: треть, две трети, полная, пустая. */
  const third = (l: number) => Math.round(l / TEA.sip) * TEA.sip;

  function begin(p: 'pouring' | 'sipping'): boolean {
    if (!active || phase === 'pouring' || phase === 'sipping') return false;
    t = 0; from = level; to = p === 'pouring' ? 1 : Math.max(0, third(level - TEA.sip)); if (to < 0.02) to = 0;
    calm = false; say(p); return true;
  }
  const next = () => begin(phase === 'empty' ? 'pouring' : 'sipping');
  ctx.bus.on('pointer:tap', (e) => {
    const a = e.object?.userData.action;
    if (a === 'cup') next(); else if (a === 'teapot' && level < 0.99) begin('pouring'); // из чайника можно и долить
  });

  function readGaze(): void {
    if (ctx.freeCamera) return; const c = ctx.camera; c.getWorldDirection(v); gaze.p.copy(c.position); gaze.fov = (c.fov * Math.PI) / 180; gaze.pitch = Math.asin(clamp(v.y, -1, 1));
    const y = Math.atan2(v.x, v.z), was = phase === 'sipping' ? gaze.yaw : 0; gaze.yaw = was + Math.atan2(Math.sin(y - was), Math.cos(y - was)); // без скачка при обороте
    if (phase === 'sipping' && cupM.turn(t) > 0.9999) gaze.yaw = Math.atan2(Math.sin(gaze.yaw), Math.cos(gaze.yaw)); // у лица полные обороты не копим: иначе чашка разматывала бы их по пути к столу
  }
  function pose(): void {
    let tilt = 0;
    if (phase === 'sipping') tilt = Math.min(SIP_TILT_MAX, tea.reach(level) * 0.96) * ease(SIP.near - 0.15, SIP.drink + 0.05, t) * (1 - ease(SIP.down - 0.4, SIP.down + 0.3, t));
    potM.pose(phase === 'pouring' ? t : -1, pot.obj.position, pot.obj.quaternion); cupM.pose(phase === 'sipping' ? t : -1, gaze, tilt, cup.obj.position, cup.obj.quaternion);
    tea.update(level, cup.obj.quaternion);
    const P = phase === 'pouring', S = phase === 'sipping', turn = S ? gaze.yaw * cupM.turn(t) : 0;
    handPot?.set(P ? ease(0, POUR.lift - 0.06, t) * (1 - ease(POUR.set + 0.08, POUR.end, t)) : 0, 1 - ease(POUR.lift - 0.22, POUR.lift, t) * (1 - ease(POUR.set, POUR.set + 0.18, t)), pot.obj, gaze.p, 0);
    handCup?.set(S ? ease(0, SIP.lift - 0.05, t) * (1 - ease(SIP.set + 0.08, SIP.end, t)) : 0, 1 - ease(SIP.lift - 0.22, SIP.lift, t) * (1 - ease(SIP.set, SIP.set + 0.16, t)), cup.obj, gaze.p, turn);
    handLow?.set(S ? ease(SIP.lift + 0.1, SIP.near - 0.2, t) * (1 - ease(SIP.down - 0.1, SIP.set - 0.35, t)) : 0, 1 - ease(SIP.near - 0.5, SIP.near - 0.2, t) * (1 - ease(SIP.down - 0.1, SIP.down + 0.1, t)), cup.obj, gaze.p, turn);
    blobs.set(0, pot.obj.position.x, pot.obj.position.z, 0.085, pot.obj.position.y - TEA.table.y); blobs.set(1, cup.obj.position.x, cup.obj.position.z, 0.043, Math.abs(cup.obj.position.y - TEA.table.y) + Math.abs(cup.obj.position.z - TEA.cup.z));
  }

  function pouring(was: number): void {
    const hitT = was < POUR.lift && t >= POUR.lift, u = clamp((t - POUR.on - 0.16) / (POUR.off - POUR.on - 0.05));
    if (hitT) ware('pot', 'lift');
    level = lerp(from, to, u * 0.6 + u * u * (3 - 2 * u) * 0.4); if (u > 0) heat = Math.max(heat, u);
    const lands = stream.update(t, POUR.on, POUR.off, TEA.table.y + tea.heightAt(level), POUR.drops);
    if (lands) { v.copy(stream.hit).sub(cup.obj.position).applyQuaternion(q.copy(cup.obj.quaternion).invert()); tea.uni.uHit.value.set(v.z, v.x); }
    if (lands && t < POUR.off) flow(true); if (!lands && t > POUR.off) flow(false);
    if (was < POUR.set && t >= POUR.set) ware('pot', 'set');
    if (t >= POUR.end) { level = 1; stream.hide(); flow(false); say('full'); }
  }
  function sipping(was: number): void {
    if (was < SIP.lift && t >= SIP.lift) ware('cup', 'lift');
    level = lerp(from, to, smoothstep(SIP.drink, SIP.down - 0.3, t));
    if (was < SIP.drink && t >= SIP.drink) ctx.bus.emit('tea:sip', { ...at(cup.obj), left: to });
    if (was < SIP.set && t >= SIP.set) ware('cup', 'set');
    if (t >= SIP.end) { level = to; say(level > 0 ? 'full' : 'empty'); }
  }
  /** Встал из-за стола: всё на местах, начатое засчитано, если чай уже льётся или выпит. */
  function finish(): void {
    if (phase !== 'pouring' && phase !== 'sipping') return;
    if (phase === 'pouring') { level = t > POUR.on + 0.5 ? 1 : from; flow(false); } else level = t >= SIP.drink ? to : from;
    stream.hide(); say(level > 0 ? 'full' : 'empty'); tea.uni.uAgit.value = 0;
  }

  const actions = (on: boolean) => { pot.obj.userData.action = on ? 'teapot' : undefined; cup.obj.userData.action = on ? 'cup' : undefined; };
  for (const o of [pot.obj, cup.obj]) o.userData.dynamic = true;
  DECOR.forEach((d, i) => blobs.set(2 + i, TEA.table.x + d.x, TEA.table.z + d.z, d.w, 0, d.d, d.ry));
  pose(); steam.set(0, cup.obj.position, 0); steam.set(1, cup.obj.position, 0);

  return {
    group, next, get phase() { return phase; }, get level() { return level; },
    setActive(on) { if (!on) finish(); active = on; actions(on); calm = false; if (!on) pose(); },
    update(dt) {
      group.visible = active || ctx.camera.position.distanceToSquared(cupM.rest) < 90; if (!group.visible) return;
      const was = t, busy = phase === 'pouring' || phase === 'sipping';
      if (busy) { t += dt; readGaze(); if (phase === 'pouring') pouring(was); else sipping(was); }
      if (busy || !calm) { pose(); calm = !busy; }
      const s = phase === 'pouring' ? stream.mesh.visible && t > POUR.on + 0.14 && t < POUR.off + 0.12 ? 1 : 0 : 0;
      tea.uni.uAgit.value = damp(tea.uni.uAgit.value, s, s ? 9 : 2.6, dt); tea.uni.uFroth.value = damp(tea.uni.uFroth.value, s, s ? 3 : 0.45, dt);
      heat = damp(heat, level > 0 ? 0.35 : 0, level > 0 ? 0.012 : 0.5, dt); potHeat = damp(potHeat, phase === 'pouring' && t > POUR.over && t < POUR.back ? 0.25 : 1, 1.4, dt);
      v.set(0, tea.heightAt(level) + 0.004, 0).applyQuaternion(cup.obj.quaternion).add(cup.obj.position); steam.set(0, v, heat * smoothstep(0, 0.4, level) * 0.62);
      v.copy(pot.spout).applyQuaternion(pot.obj.quaternion).add(pot.obj.position); steam.set(1, v, 0.34 * potHeat); steam.light();
      if (busy) ctx.poke?.();
    },
  };
}
