// life/cat.ts — кот Микэ: характер, походка с лапами, стоящими на месте, взгляд, дыхание, умывание, мурчание.
import type { Ctx, PointXYZ, Vec2 } from '../core/types.ts';
import * as THREE from 'three';
import { C, CH, OMEGA } from './cat-rig.ts';
import { createCatBody } from './cat-body.ts';
import { POSES, SCENES } from './cat-poses.ts';
import type { PawGoal } from './cat-rig.ts';
import type { PoseName, SceneName, SceneStep } from './cat-poses.ts';
import type { Spring } from './sculpt.ts';
import { clamp, damp, smoothstep } from '../core/kit.ts';
import { noise, spring, wrapPi, rand } from './sculpt.ts';

const N = CH.length, SCALE = 1.18; // чуть крупнее натуры — читается с базовой камеры
const GAIT = [0.25, 0.75, 0, 0.5]; // боковая последовательность: ЗЛ → ПЛ → ЗП → ПП
const STANCE = 0.64, STEP_H = 0.026;

type CatState = 'sleep' | 'scene' | 'sit' | 'turn' | 'walk' | 'settle';
type CatAct = 'wash' | 'loaf' | 'purr';
type Done = () => void;
/** Лапа в походке: wx, wz — где стоит в мире, sx, sz — откуда начала шаг. */
interface Paw extends PawGoal { wx: number; wz: number; sx: number; sz: number; swing: boolean }
/** Взгляд: src — на что смотрит, gx, gy — смещение зрачков. */
interface Look extends PointXYZ { w: number; hold: number; yaw: Spring; pitch: Spring; gx: number; gy: number; src?: PointXYZ | null }

export function createCat(ctx: Ctx) {
  const { HOUSE, PLACES } = ctx.layout, bus = ctx.bus;
  const body = createCatBody(), { rig, U, mesh } = body;
  const group = new THREE.Group(); group.name = 'catRoot'; group.scale.setScalar(SCALE); group.add(mesh); mesh.userData.action = 'cat';
  // область касания: простая сфера вместо скиннинга на CPU
  const _hit = new THREE.Vector3();
  mesh.raycast = (ray, out) => { _hit.set(0, 0.13, 0.02).applyMatrix4(group.matrixWorld); const d2 = ray.ray.distanceSqToPoint(_hit); if (d2 < 0.075) { const p = ray.ray.closestPointToPoint(_hit, new THREE.Vector3()); out.push({ distance: ray.ray.origin.distanceTo(p), point: p, object: mesh }); } };
  body.fur.raycast = () => {};

  const bed = { x: PLACES.catBed.x, z: PLACES.catBed.z }, Y0 = HOUSE.engawa.y, CUSHION = 0.1;
  const groundAt = (x: number, z: number) => Y0 + CUSHION * smoothstep(0.36, 0.27, Math.hypot(x - bed.x, (z - bed.z) * 1.05));
  const FACE = 0.4, LIE = -1.5; // лицом к саду; лёжа — так, чтобы свернуться к зрителю
  const S = { x: bed.x, z: bed.z, yaw: LIE, speed: 0, turn: 0, y: Y0 + CUSHION };
  const cur = Float32Array.from(POSES.sleep), vel = new Float32Array(N), tgt = Float32Array.from(POSES.sleep), out = new Float32Array(N), ex = new Float32Array(OMEGA.length);
  let state: CatState = 'sleep', timer = rand(35, 60), scene: SceneStep[] | null = null, step = 0, stepT = 0, rate = 1, onEnd: Done | null = null, walkW = 0, gait = 0, purr = 0, forced: PoseName | null = null, breathT = 0, act: CatAct | null = null, actT = 0, turnGoal = 0, tapHold = 0;
  const paws = GAIT.map((): Paw => ({ x: 0, y: 0, z: 0, w: 0, lift: 0, toe: 0, wx: 0, wz: 0, sx: 0, sz: 0, swing: false }));
  const look: Look = { x: 0, y: 0, z: 0, w: 0, hold: 0, yaw: { x: 0, v: 0 }, pitch: { x: 0, v: 0 }, gx: 0, gy: 0 };
  const tw: Record<string, number> = { l: 0, r: 0, lt: 3, rt: 5, tail: 4, tipT: 0, blink: 3, blinkT: 1 };
  const setPose = (n: PoseName, k = 1) => { tgt.set(POSES[n]); rate = k; };
  const play = (name: SceneName, done: Done) => { scene = SCENES[name]; step = 0; stepT = 0; onEnd = done; state = 'scene'; setPose(scene[0][0], scene[0][2]); };
  const idle = (t?: number) => { state = 'sit'; act = null; timer = t ?? rand(5, 11); setPose(Math.random() < 0.6 ? 'sit' : 'sitProud', 0.8); };
  const sleepNow = () => { state = 'sleep'; act = null; timer = rand(45, 95); setPose('sleep', 0.5); };
  const turnTo = (goal: number, done: Done) => { if (Math.abs(wrapPi(goal - S.yaw)) < 0.08) return done(); turnGoal = goal; state = 'turn'; onEnd = done; setPose('walk', 1); for (let i = 0; i < 4; i++) seat(i); };
  const sleepy = () => play('getUp', () => turnTo(LIE, () => play('lieDown', sleepNow))); // покрутиться на подушке и лечь мордой к саду
  const wakeUp = (done: Done) => play('wake', () => turnTo(FACE, done));
  const goBed = () => walkPath([[bed.x, bed.z]], sleepy);

  // ---- походка ----
  let path: Vec2[] | null = null, pi = 0;
  function walkPath(pts: Vec2[], done: Done) { play('getUp', () => { path = pts; pi = 0; state = 'walk'; onEnd = done; setPose('walk', 1); gait = 0; for (let i = 0; i < 4; i++) seat(i); }); }
  function seat(i: number) { const L = rig.legs[i], w = paws[i], c = L.c, x = (L.home.x + cur[c]) * SCALE, z = (L.home.z + cur[c + 2]) * SCALE, s = Math.sin(S.yaw), k = Math.cos(S.yaw); w.wx = S.x + x * k + z * s; w.wz = S.z - x * s + z * k; w.swing = false; }
  function locomote(dt: number) {
    const active = state === 'walk' || state === 'turn';
    let want = 0, dyaw = 0;
    if (state === 'walk') {
      const p = path![pi], dx = p[0] - S.x, dz = p[1] - S.z, d = Math.hypot(dx, dz), last = pi === path!.length - 1;
      dyaw = wrapPi(Math.atan2(dx, dz) - S.yaw);
      want = 0.44 * clamp(1.15 - Math.abs(dyaw) * 0.9, 0.05, 1) * (last ? clamp(d / 0.35, 0.18, 1) : 1);
      if (d < (last ? 0.035 : 0.14)) { if (last) { const f = onEnd; onEnd = null; state = 'settle'; f && f(); } else pi++; }
    } else if (state === 'turn') { dyaw = wrapPi(turnGoal - S.yaw); if (Math.abs(dyaw) < 0.05) { const f = onEnd; onEnd = null; f && f(); } }
    S.speed = damp(S.speed, want, 3.2, dt);
    S.turn = damp(S.turn, active ? clamp(dyaw * 2.4, -1.5, 1.5) : 0, 5, dt); S.yaw += S.turn * dt;
    const s = Math.sin(S.yaw), k = Math.cos(S.yaw); S.x += s * S.speed * dt; S.z += k * S.speed * dt;
    walkW = damp(walkW, active ? 1 : 0, active ? 9 : 4.5, dt); if (walkW < 0.002) { walkW = 0; for (const w of paws) w.w = 0; return; }
    const eff = Math.max(S.speed, Math.abs(S.turn) * 0.16), T = clamp(0.95 - eff * 0.55, 0.62, 0.95); // период шага
    if (eff > 0.02) gait = (gait + dt / T) % 1;
    for (let i = 0; i < 4; i++) {
      const w = paws[i], L = rig.legs[i], ph = (gait + GAIT[i]) % 1, sw = (ph - STANCE) / (1 - STANCE);
      const narrow = L.home.x * 0.72; // кошка ставит лапы почти в линию
      if (sw > 0 && eff > 0.02) {
        if (!w.swing) { w.swing = true; w.sx = w.wx; w.sz = w.wz; }
        const lead = S.speed * T * STANCE * 0.5 + S.speed * (1 - sw) * T * (1 - STANCE), yw = S.yaw + S.turn * T * 0.4, ss = Math.sin(yw), kk = Math.cos(yw);
        const lx = narrow * SCALE, lz = (L.home.z + (L.f ? 0.012 : 0.0)) * SCALE + lead, gx = S.x + lx * kk + lz * ss, gz = S.z - lx * ss + lz * kk, u = sw * sw * (3 - 2 * sw);
        w.wx = w.sx + (gx - w.sx) * u; w.wz = w.sz + (gz - w.sz) * u;
        w.lift = (L.f ? 52 : 30) * Math.sin(Math.PI * Math.min(1, sw * 1.15)) * (1 - sw * 0.7); w.toe = w.lift * 0.8 - 10 * smoothstep(0.7, 1, sw) * (1 - sw) * 4;
        w.y = Math.sin(Math.PI * Math.pow(sw, 0.8)) * STEP_H * (0.6 + eff);
      } else { w.swing = false; w.y = damp(w.y, 0, 25, dt); const push = smoothstep(STANCE * 0.72, STANCE, ph) * (eff > 0.02 ? 1 : 0); w.lift = push * (L.f ? 22 : 18); w.toe = 0; }
      const dx = w.wx - S.x, dz = w.wz - S.z; w.x = (dx * k - dz * s) / SCALE; w.z = (dx * s + dz * k) / SCALE; w.w = walkW;
    }
  }

  // ---- взгляд ----
  function gaze(dt: number, t: number, wake: number) {
    look.hold -= dt;
    let on = 0;
    if (wake > 0.5 && state !== 'scene' && act !== 'wash') {
      if (look.src && look.hold > 0) on = 1;
      else if (look.hold <= 0) {
        const f = ctx.parts.life?.lure; look.src = null;
        if (hand.t > 0 && Math.random() < 0.8) { look.src = hand; look.hold = rand(1.2, 3); }
        else if (f && Math.random() < 0.55 && Math.hypot(f.x - S.x, f.z - S.z) < 7) { look.src = f; look.hold = rand(1.5, 4); }
        else { look.hold = rand(1, 3.2); if (Math.random() < 0.6) { rnd.x = S.x + Math.sin(S.yaw + rand(-0.9, 0.9)) * 3; rnd.z = S.z + Math.cos(S.yaw) * 3; rnd.y = 0.5 + rand(-0.4, 0.8); look.src = rnd; } }
      }
    }
    let y = 0, p = 0;
    if (on) {
      const s = Math.sin(S.yaw), k = Math.cos(S.yaw), dx = look.src!.x - S.x, dz = look.src!.z - S.z, lx = dx * k - dz * s, lz = dx * s + dz * k, dy = look.src!.y - (S.y + 0.36);
      y = clamp(Math.atan2(lx, lz) * 57.3, -78, 78); p = clamp(-Math.atan2(dy, Math.hypot(lx, lz)) * 57.3, -35, 40);
      if (Math.abs(Math.atan2(lx, lz)) > 2.3) y = 0;
    }
    const k = 1 + (state === 'walk' ? -0.5 : 0); y *= k; p *= k;
    look.gx = damp(look.gx, clamp((y - look.yaw.x) / 25, -1, 1), 14, dt); look.gy = damp(look.gy, clamp(-(p - look.pitch.x) / 25, -1, 1), 14, dt); // глаза опережают голову
    spring(look.yaw, y, 6.5, dt); spring(look.pitch, p, 6.5, dt);
    U.uGaze.value.set(look.gx, look.gy);
  }
  const hand = { x: 0, y: 0.1, z: 0, t: 0 }, rnd = { x: 0, y: 0, z: 0 };
  bus.on('sand:rake', (e) => { hand.x = e.x; hand.z = e.z; hand.t = 2.5; });

  function pet() {
    if (tapHold > 0) return; tapHold = 0.8; purr = 6; bus.emit('cat:purr', { x: S.x, y: S.y + 0.25, z: S.z });
    if (state === 'sleep') { wakeUp(() => { idle(rand(5, 9)); setPose('purr', 0.8); act = 'purr'; actT = 4.5; }); }
    else if (state === 'sit') { act = 'purr'; actT = 4.5; setPose('purr', 0.9); if (Math.random() < 0.35) bus.emit('cat:meow', { x: S.x, y: S.y + 0.3, z: S.z }); }
  }
  bus.on('pointer:tap', (e) => { if (e.object === mesh || Math.hypot((e.x ?? e.point.x) - S.x, (e.z ?? e.point.z) - S.z, e.point.y - S.y - 0.15) < 0.4) pet(); });

  function brain(dt: number) {
    timer -= dt; hand.t -= dt; tapHold -= dt; purr = Math.max(0, purr - dt);
    if (state === 'sleep') { if (timer <= 0) wakeUp(() => idle()); return; }
    if (state === 'scene') { stepT += dt; if (stepT >= scene![step][1]) { step++; stepT = 0; if (step >= scene!.length) { const f = onEnd; onEnd = null; state = 'settle'; f && f(); } else setPose(scene![step][0], scene![step][2]); } return; }
    if (state !== 'sit') return;
    if (act) {
      actT -= dt;
      if (act === 'wash') { // лижет сериями, затем два-три раза ведёт лапой из-за уха к носу
        const c = 7.2 - actT % 7.2; if (c < 3.1) setPose('lick', 1.1); else { const q = (c - 3.1) % 1.35; setPose(q < 0.62 ? 'wipeHi' : 'wipeLo', 1.35); }
      }
      if (actT <= 0) { act = null; setPose('sit', 0.9); timer = rand(3, 8); }
      return;
    }
    if (timer > 0) return;
    const r = Math.random(); idles++;
    if (r < 0.36 && last !== 'wash') { act = last = 'wash'; actT = 14.4; } else if (r < 0.52 && last !== 'loaf') { act = last = 'loaf'; actT = rand(12, 25); setPose('loaf', 0.6); } else if (away) { away = false; last = 'home'; goBed(); } else if (idles > 1 && last !== 'home' && r < 0.9 - ctx.env.night * 0.25) { // прогулка вдоль веранды и обратно на подушку
      const far = Math.random() < 0.7 ? -7.5 : -2.75, z = -2.53; away = true; last = 'walk';
      walkPath([[bed.x + Math.sign(far - bed.x) * 0.5, z], [far, z]], () => turnTo(rand(-0.3, 0.6), () => idle(rand(8, 16))));
    } else { idles = 0; last = ''; sleepy(); }
  }
  let away = false, last = '', idles = 0, shadowT = 0, furN = -1;

  function overlays(dt: number, t: number) {
    const wake = smoothstep(0.05, 0.3, cur[C.lid]);
    // уши: редкие подёргивания, во сне тоже
    for (const s of ['l', 'r']) { tw[s + 't'] -= dt; if (tw[s + 't'] < 0) { tw[s + 't'] = Math.random() < 0.3 ? 0.16 : rand(2.5, 9); tw[s] = 1; } tw[s] = Math.max(0, tw[s] - dt * 5.5); }
    const fl = Math.sin(tw.l * Math.PI) * 26, fr = Math.sin(tw.r * Math.PI) * 26;
    out[C.elr] += fl; out[C.err] += fr; out[C.elp] += fl * 0.4; out[C.erp] += fr * 0.4;
    if (wake > 0.5) { out[C.elp] += noise(t * 0.5, 3) * 9; out[C.erp] += noise(t * 0.45, 4) * 9; }
    // хвост: ленивые волны, во сне — только кончик
    tw.tail -= dt; if (tw.tail < 0) { tw.tail = rand(3, 9); tw.tipT = 1; } tw.tipT = Math.max(0, tw.tipT - dt * 0.75);
    const tip = Math.sin(tw.tipT * Math.PI * 3) * tw.tipT; rig.tipFlick = tip * (state === 'sleep' ? 26 : 38);
    rig.swish += dt * (1.5 + noise(t * 0.4, 8) * 0.9 + (state === 'walk' ? 1.2 : 0)); rig.swishAmp = damp(rig.swishAmp, state === 'sleep' ? 0.015 : state === 'walk' ? 0.13 : 0.16 + 0.14 * noise(t * 0.23, 5), 2, dt);
    // моргание
    tw.blink -= dt; if (tw.blink < 0) { tw.blink = rand(2.2, 7); tw.blinkT = 0; } tw.blinkT += dt * (purr > 0 ? 1.2 : 5.5);
    const bl = tw.blinkT < 1 ? 1 - Math.sin(tw.blinkT * Math.PI) : 1; U.uLid.value = clamp(out[C.lid] * bl); U.uPupil.value = clamp(ctx.env.night * 0.8 + 0.12 + (look.src === hand ? 0.2 : 0));
    // взгляд: шея и голова делят поворот
    gaze(dt, t, wake); const ly = look.yaw.x, lp = look.pitch.x; out[C.cy] += ly * 0.1; out[C.ny] += ly * 0.35; out[C.hy] += ly * 0.5; out[C.np] += lp * 0.35; out[C.hp] += lp * 0.55; out[C.hr] += ly * -0.06 + noise(t * 0.17, 6) * 3 * wake;
    if (act === 'wash' && actT % 7.2 > 4.1) { const b = noise(t * 0.8, 9) > -0.35 ? 1 : 0, l = Math.sin(t * 13.5) * b; out[C.hp] += l * 4.5; out[C.np] += l * 2; out[C.fRy] += Math.sin(t * 13.5 + 0.8) * b * 0.0025; }
    if (state === 'walk' || walkW > 0.05) { // таз и плечи покачиваются в такт, голова держит горизонт
      const g = gait * Math.PI * 2, k = walkW * clamp(S.speed / 0.4, 0, 1); out[C.py] += Math.sin(g * 2 + 0.6) * 0.0035 * k; out[C.pr] += Math.sin(g + 0.5) * 3.2 * k; out[C.pyaw] += Math.cos(g + 0.4) * 3.5 * k; out[C.s2y] -= Math.cos(g + 0.4) * 5 * k; out[C.cr] -= Math.sin(g + 2.1) * 5.5 * k; out[C.cy] += Math.cos(g + 1.2) * 1.5 * k; out[C.np] += Math.sin(g * 2 + 1.4) * 1.6 * k; out[C.hr] += Math.sin(g + 2.1) * 1.8 * k;
      out[C.s1y] += S.turn * 9 * walkW; out[C.cy] += S.turn * 9 * walkW; out[C.ny] += S.turn * 14 * walkW;
    }
  }

  function apply(dt: number, t: number) {
    for (let i = 0; i < N; i++) ex[i] = OMEGA[i] * rate;
    for (let i = 0; i < N; i++) { const w = ex[i], e = Math.exp(-w * dt), d = cur[i] - tgt[i], j = vel[i] + w * d; cur[i] = tgt[i] + (d + j * dt) * e; vel[i] = (vel[i] - w * j * dt) * e; }
    out.set(cur);
    for (const L of rig.legs) { const v = Math.hypot(vel[L.c], vel[L.c + 2]); out[L.c + 1] += Math.min(0.03, v * 0.11) * (1 - walkW); } // переступая, лапа поднимается
    overlays(dt, t);
    S.y = damp(S.y, groundAt(S.x, S.z), 9, dt);
    rig.solve(out, walkW > 0 ? paws : null);
    breathT += dt * (state === 'sleep' ? 1.45 : purr > 0 ? 2.6 : 2.1); const b = Math.sin(breathT + 0.35 * Math.sin(breathT)); // вдох короче выдоха
    body.sync(b * (state === 'sleep' ? 1.25 : 0.7) + (purr > 0 ? Math.sin(t * 95) * 0.05 : 0));
    group.position.set(S.x, S.y, S.z); group.rotation.y = S.yaw;
  }
  apply(0.016, 0);

  return {
    group, S, body, POSES, makeBody: createCatBody, LID: C.lid,
    update(dt: number, t: number) {
      if (!forced) { brain(dt); locomote(dt); }
      apply(dt, t);
      const d = ctx.camera.position.distanceTo(group.position) * Math.tan(ctx.camera.fov * 0.00873), n = ctx.quality.tier < 1 || ctx.quality.mobile && d > 0.45 ? 0 : d < 0.42 ? (ctx.quality.mobile ? 7 : 14) : d < 0.85 && !ctx.quality.mobile ? 8 : 0; // шерсть только вблизи
      if (n !== furN) { furN = n; body.setFur(n); }
      if (state !== 'sleep') { shadowT -= dt; if (shadowT < 0 && !forced) { shadowT = ctx.quality.mobile ? 0.3 : 0.12; ctx.shadowsDirty = true; } }
    },
    /** Отладка: cat('sit') — застыть в позе; cat('walk') — пройтись; cat(null) — отпустить. */
    debug(name: PoseName | 'go' | 'wake' | 'wash' | null) {
      forced = null; act = null;
      if (name === 'go') { state = 'sit'; path = null; walkPath([[bed.x - 0.5, -2.53], [-7.4, -2.53]], () => idle(8)); return; }
      if (name === 'wake') return wakeUp(() => idle());
      if (name === 'wash') { cur.set(POSES.sit); state = 'sit'; act = 'wash'; actT = 14.4; return; }
      if (!name) return idle(1);
      forced = name; state = name.startsWith('sleep') ? 'sleep' : 'sit'; setPose(name); S.yaw = state === 'sleep' ? LIE : FACE; S.x = bed.x; S.z = bed.z; cur.set(POSES[name]); vel.fill(0);
    },
    get state() { return state + (act ? ':' + act : ''); },
  };
}
