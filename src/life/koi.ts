// life/koi.ts — стая карпов: блуждание с инерцией, рывок и скольжение, взаимный обход, проход под мостом, корм, испуг, брызги.
import type { Ctx, PointXYZ } from '../core/types.ts';
import * as THREE from 'three';
import { createKoiMesh } from './koi-body.ts';
import { KINDS } from './koi-skin.ts';
import { noise, wrapPi, rand } from './sculpt.ts';
import { clamp, damp, lerp, smoothstep } from '../core/kit.ts';

// длина тела без хвоста; порядок пород — KINDS: сёва и чагой крупные, инадзума и асаги мельче
const N = 9, LEN = [0.6, 0.66, 0.63, 0.57, 0.53, 0.58, 0.47, 0.68, 0.51], CRUMBS = 22, DROPS = 40;
/** Опорные круги тела для расхождения: сдвиг вдоль оси и радиус в длинах рыбы. */
const HULL = [[0.4, 0.075], [0.18, 0.115], [-0.06, 0.115], [-0.3, 0.075], [-0.56, 0.05]];

/** om — скорость поворота, lane — уступка по глубине, wp — точка перешейка на пути, crumb — выбранная крошка, lead — за кем плывёт (−1 — сам), fx, fz — чего испугалась. */
interface Fish extends PointXYZ {
  i: number; L: number; yaw: number; om: number; sp: number; thrust: number; amp: number; ph: number; bend: number; bendV: number; mouth: number; mouthT: number; fold: number; fin: number; turn: number; mode: 'swim' | 'rest' | 'feed'; modeT: number;
  beat: number; beatOn: boolean; tx: number; tz: number; wp: number; goalT: number; deep: number; lane: number; near: number; scare: number; react: number; crumb: number; lead: number; pitch: number; roll: number; bite: number; gulp: number; fx: number; fz: number;
}

export function createKoi(ctx: Ctx) {
  const { pondSDF, heightAt, POND, BRIDGE } = ctx.layout, bus = ctx.bus, W = POND.waterY, A = POND.a, B = POND.b;
  const { body, fins, shade, A: aA, B: aB, day, sky, tris, bytes } = createKoiMesh(ctx, N), group = new THREE.Group(); group.name = 'koi'; group.add(shade, body, fins);
  const NECK = [[7.65, -1.75], [7.85, 0.45]]; // вход и выход перешейка под мостом
  const PILES = [-0.95, 0.95].flatMap((dx) => [-0.435, 0.435].map((dz) => [(BRIDGE.x0 + BRIDGE.x1) / 2 + dx, BRIDGE.z + dz]));
  const inA = (z: number) => z < -0.7, watched = () => ctx.app?.rig?.place === 'bridge';
  /** Новая цель; когда на мостике человек — ближе к мостику, на виду. */
  const pick = (f: Fish, basin: boolean) => {
    const c = basin ? A : B, close = watched() && Math.random() < 0.8;
    for (let i = 0; i < 16; i++) {
      if (close) { f.tx = rand(6.9, 8.7); f.tz = basin ? rand(-3.5, -1.5) : rand(0.35, 2.4); } else { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * (c.r - 0.75); f.tx = c.x + Math.cos(a) * r; f.tz = c.z + Math.sin(a) * r; }
      if (pondSDF(f.tx, f.tz) < -0.6) return;
    }
    f.tx = c.x; f.tz = c.z;
  };
  const F = LEN.map((L, i): Fish => {
    const b = i % 3 !== 2, c = b ? A : B, a = i * 2.4, r = 0.5 + (i % 4) * 0.42;
    return { i, L, x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r, y: W - 0.24, yaw: a + 1.8, om: 0, sp: 0.15, thrust: 0.2, amp: 0.3, ph: i * 1.7, bend: 0, bendV: 0, mouth: 0, mouthT: 0, fold: 0.3, fin: i, turn: 0, mode: 'swim', modeT: rand(0, 4), beat: rand(0, 2), beatOn: true, tx: c.x, tz: c.z, wp: -1, goalT: 0, deep: rand(0.18, 0.32), lane: 0, near: 9, scare: 0, react: 0, crumb: -1, lead: i % 3 === 2 ? -1 : i > 2 && i !== 6 ? i % 2 : -1, pitch: 0, roll: 0, bite: 0, gulp: rand(20, 70), fx: 0, fz: 0 };
  });
  F.forEach((f, i) => { pick(f, i % 3 !== 2); aA.array[i * 4 + 3] = i % KINDS.length; });
  /** Человек вышел на мостик (кадр ещё под занавесом): часть стаи уже здесь. */
  const STAGE = [[7.35, 0.75, 0.5], [7.5, -1.75, 2.9], [8.35, -2.9, -2.4], [8.35, 1.2, 2.7], [7.1, 1.75, 1.2], [7.95, 2.0, -0.5], [8.75, 2.2, -2.7], [6.9, -2.75, 0.6], [7.9, -3.8, 1.5]];
  bus.on('view:change', (e) => {
    if (e.view !== 'bridge') return;
    F.forEach((f, i) => { const [x, z, yaw] = STAGE[i]; Object.assign(f, { x, z, yaw: yaw + rand(-0.25, 0.25), y: W - f.deep, om: 0, bend: 0, bendV: 0, wp: -1, crumb: -1, scare: 0, react: 0, mode: 'swim', modeT: rand(5, 14), goalT: rand(4, 10), sp: rand(0.1, 0.2) }); pick(f, inA(z)); });
  });

  // ---- крошки, брызги ----
  const bitGeo = new THREE.IcosahedronGeometry(1, 0), bits = new THREE.InstancedMesh(bitGeo, new THREE.MeshStandardMaterial({ roughness: 0.45 }), CRUMBS + DROPS);
  bits.frustumCulled = false; bits.name = 'koi:food'; bits.renderOrder = 3; bits.raycast = () => {}; group.add(bits); bits.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const col = new THREE.Color(); for (let i = 0; i < CRUMBS + DROPS; i++) bits.setColorAt(i, i < CRUMBS ? col.set(0xa8703a).multiplyScalar(0.8 + 0.4 * Math.random()) : col.set(0xcfe2e0));
  const Q = Array.from({ length: CRUMBS + DROPS }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, s: 1, wet: false })); let nd = 0, bitsLive = true;
  const splash = (x: number, z: number, p: number) => { for (let k = 0; k < 3 + p * 9; k++) { const q = Q[CRUMBS + (nd = (nd + 1) % DROPS)], a = Math.random() * 6.283, v = rand(0.15, 0.55) * (0.6 + p); q.on = true; q.x = x; q.y = W + 0.01; q.z = z; q.vx = Math.cos(a) * v; q.vz = Math.sin(a) * v; q.vy = rand(0.6, 1.5) * (0.5 + p); q.t = 0; q.s = rand(0.003, 0.0075); } bitsLive = true; };
  const emitSplash = (x: number, z: number, power: number) => { splash(x, z, power); bus.emit('koi:splash', { x, y: W, z, power }); };

  function feed(x: number, z: number) {
    if (pondSDF(x, z) > -0.12) { const c = inA(z) ? A : B; for (let k = 0; k < 12 && pondSDF(x, z) > -0.3; k++) { x += (c.x - x) * 0.12; z += (c.z - z) * 0.12; } }
    let n = 7;
    for (let i = 0; i < CRUMBS && n; i++) { const q = Q[i]; if (q.on) continue; const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 0.42; q.on = true; q.wet = false; q.t = 0; q.x = x + Math.cos(a) * r * 0.25; q.z = z + Math.sin(a) * r * 0.25; q.y = W + rand(0.55, 0.95); q.vx = Math.cos(a) * r * 1.6; q.vz = Math.sin(a) * r * 1.6; q.vy = rand(-0.2, 0.5); q.s = rand(0.011, 0.017); n--; }
    bitsLive = true;
    for (const f of F) { const d = Math.hypot(f.x - x, f.z - z); if (d < 0.6) { f.scare = rand(0.35, 0.6); f.fx = x; f.fz = z; } f.react = Math.max(f.react, 0) || rand(0.25, 0.7) + d * 0.22; f.crumb = -1; }
  }
  bus.on('pointer:tap', (e) => { const x = e.x ?? e.point?.x, z = e.z ?? e.point?.z; if (x === undefined || pondSDF(x, z) > -0.05 || (e.point && e.point.y > 0.12)) return; feed(x, z); });

  function chooseCrumb(f: Fish) { let b = -1, bd = 9; for (let i = 0; i < CRUMBS; i++) { const q = Q[i]; if (!q.on || !q.wet) continue; const ex = q.x - f.x - Math.sin(f.yaw) * f.L * 0.45, ez = q.z - f.z - Math.cos(f.yaw) * f.L * 0.45; let d = Math.hypot(ex, ez); d += 0.35 * (1 - (ex * Math.sin(f.yaw) + ez * Math.cos(f.yaw)) / (d + 0.05)); for (const o of F) if (o !== f && o.crumb === i) d += 2.5; if (inA(q.z) !== inA(f.z)) d += 1.5; if (d < bd) { bd = d; b = i; } } return b; }

  function think(f: Fish, dt: number, t: number) {
    f.modeT -= dt; f.goalT -= dt; f.scare -= dt; f.gulp -= dt;
    let gx = f.tx, gz = f.tz, want = 0.17 + 0.06 * noise(t * 0.2, f.i), depth = f.deep, turnK = 1.5, nose = 0;
    const show = watched(), sx = Math.sin(f.yaw), sz = Math.cos(f.yaw);
    let any = false; if (f.react > 0) { f.react -= dt; if (f.react <= 0) f.react = -14; } else if (f.react < 0) { f.react = Math.min(0, f.react + dt); any = true; }
    if (any && f.crumb < 0) f.crumb = chooseCrumb(f); if (f.crumb >= 0 && !Q[f.crumb].on) f.crumb = -1;
    if (f.crumb >= 0) { // корм: нос идёт к крошке; у самой воды рыба встаёт торчком и втягивает её разинутым ртом
      const q = Q[f.crumb]; gx = q.x; gz = q.z; f.wp = -1; f.mode = 'feed';
      const hx = f.x + sx * f.L * 0.47, hz = f.z + sz * f.L * 0.47, d = Math.hypot(gx - hx, gz - hz), ahead = d < 0.1 ? 1 : ((gx - f.x) * sx + (gz - f.z) * sz) / (Math.hypot(gx - f.x, gz - f.z) || 1), rise = smoothstep(0.6, 0.12, d); want = clamp(0.05 + d * 0.8, 0.07, 0.62) * clamp(0.25 + ahead, 0.22, 1); turnK = 3.2; // промахнулась — тормозит и разворачивается на месте
      nose = 0.36 * rise; depth = lerp(0.2, 0.047 + Math.sin(nose) * f.L * 0.46, rise); f.mouthT = d < 0.26 ? 1 : 0;
      if (d < 0.17) { q.x += (hx - q.x) * Math.min(1, dt * 2.6); q.z += (hz - q.z) * Math.min(1, dt * 2.6); } // всасывает вместе с водой
      if (d < 0.07 && f.y + f.pitch * -f.L * 0.46 > W - 0.09) { q.on = false; f.bite = 0.5; f.crumb = -1; bitsLive = true; emitSplash(hx, hz, rand(0.18, 0.5)); if (Math.random() < 0.25) f.react = 0; }
    } else {
      if (f.mode === 'feed') { f.mode = 'swim'; f.modeT = rand(3, 7); f.mouthT = 0; f.goalT = 0; f.deep = rand(0.18, 0.34); }
      if (f.gulp < 0 && f.mode === 'swim') { nose = 0.24; depth = 0.055 + 0.1 * f.L; want *= 0.5; f.mouthT = f.gulp < -1.6 ? 1 : 0; if (f.gulp < -2.8) { f.gulp = rand(30, 90); f.mouthT = 0; if (Math.random() < 0.6) emitSplash(f.x + sx * f.L * 0.45, f.z + sz * f.L * 0.45, 0.12); } } // изредка глотнуть воздух
      if (f.modeT <= 0) { if (f.mode === 'swim' && Math.random() < 0.36) { f.mode = 'rest'; f.modeT = rand(2.5, 6); } else { f.mode = 'swim'; f.modeT = rand(6, 16); f.deep = rand(0.17, 0.34); } }
      if (f.mode === 'rest') want = 0.012;
      const L = f.lead >= 0 ? F[f.lead] : null;
      if (L && L.mode === 'swim' && f.mode === 'swim' && L.wp < 0 && inA(L.z) === inA(f.z) && noise(t * 0.06, f.i + 20) > -0.2) { const s = (f.i % 2 ? 1 : -1) * 0.44; gx = L.x - Math.sin(L.yaw) * (0.4 + 0.09 * f.i) + Math.cos(L.yaw) * s; gz = L.z - Math.cos(L.yaw) * (0.4 + 0.09 * f.i) - Math.sin(L.yaw) * s; const d = Math.hypot(gx - f.x, gz - f.z); want = clamp(L.sp + (d - 0.25) * 0.22, 0.06, 0.4); } else if (Math.hypot(gx - f.x, gz - f.z) < 0.5 || f.goalT < 0) { pick(f, Math.random() < (show ? 0.36 : 0.2) ? !inA(f.z) : inA(f.z)); f.goalT = rand(8, 17); }
    }
    if (f.scare > 0) { gx = f.x * 2 - f.fx; gz = f.z * 2 - f.fz; want = 0.95; turnK = 5; depth = 0.36; nose = 0; }
    // другой берег — только через перешеек
    if (inA(gz) !== inA(f.z)) { const n = inA(f.z) ? 0 : 1; if (f.wp < 0) f.wp = Math.hypot(f.x - NECK[n][0], f.z - NECK[n][1]) < 0.5 ? 1 - n : n; if (Math.hypot(f.x - NECK[f.wp][0], f.z - NECK[f.wp][1]) < 0.45) f.wp = 1 - n; gx = NECK[f.wp][0]; gz = NECK[f.wp][1]; if (f.mode === 'rest') f.mode = 'swim'; want = Math.max(want, 0.2); } else f.wp = -1;
    // направление: цель, встречные впереди, сваи, берег
    let dx = gx - f.x, dz = gz - f.z, d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    const eats = f.crumb >= 0;
    for (const o of F) {
      if (o === f) continue; const la = 0.32 + f.sp, ex = f.x + sx * la - o.x - Math.sin(o.yaw) * o.sp * 0.8, ez = f.z + sz * la - o.z - Math.cos(o.yaw) * o.sp * 0.8, e = Math.hypot(ex, ez) || 1e-3, R = eats && o.crumb >= 0 ? 0.42 : 0.66;
      if (e < R && Math.abs(f.y - o.y) < 0.2) { const k = (1 - e / R) * (eats ? 1.0 : 1.9), side = ex * sz - ez * sx >= 0 ? 1 : -1; dx += (ex / e) * k * 0.5 + sz * side * k; dz += (ez / e) * k * 0.5 - sx * side * k; want *= 1 - 0.35 * (1 - e / R); }
    }
    for (const [px, pz] of PILES) { const ex = f.x + sx * f.L * 0.4 - px, ez = f.z + sz * f.L * 0.4 - pz, e = Math.hypot(ex, ez) || 1e-3; if (e < 0.4) { const k = (1 - e / 0.4) * 2.2; dx += (ex / e) * k; dz += (ez / e) * k; } if (e < 0.16) { f.x += (ex / e) * (0.16 - e); f.z += (ez / e) * (0.16 - e); } }
    const la = 0.35 + f.sp * 0.9, px = f.x + sx * la, pz = f.z + sz * la, s = pondSDF(px, pz);
    if (s > -0.5) { const h = 0.08, nx = pondSDF(px + h, pz) - s, nz = pondSDF(px, pz + h) - s, nl = Math.hypot(nx, nz) || 1, k = smoothstep(-0.5, -0.3, s) * 2.6; dx -= (nx / nl) * k; dz -= (nz / nl) * k; want *= 1 - 0.45 * smoothstep(-0.45, -0.25, s); turnK += k * 0.7; }
    const er = wrapPi(Math.atan2(dx, dz) - f.yaw + 0.22 * noise(t * 0.35, f.i + 40)), rest = f.mode === 'rest' && f.scare <= 0;
    const lim = f.scare > 0 ? 3.2 : eats ? 2.2 : 1.15, om = clamp(er * turnK, -lim, lim) * (rest ? 0.12 : clamp((eats ? 0.75 : 0.35) + f.sp * 2.4, 0.35, 1.3)); // без хода рыба почти не поворачивает
    f.om = damp(f.om, om, f.scare > 0 ? 9 : 2.8, dt); f.yaw += f.om * dt;
    // рывок — скольжение
    f.beat -= dt; if (f.beat < 0) { f.beatOn = !f.beatOn; f.beat = f.beatOn ? rand(0.9, 2.1) : rand(0.8, 2.4) * (want > 0.3 ? 0.3 : 1); }
    const push = f.beatOn || f.sp < want * 0.5 || want > 0.4 ? 1.12 : 0.06; f.thrust = damp(f.thrust, push * want, f.scare > 0 ? 12 : 3, dt);
    f.sp = damp(f.sp, f.thrust * 1.12, f.thrust > f.sp ? 2.6 : 0.6, dt);
    f.x += sx * f.sp * dt; f.z += sz * f.sp * dt;
    const s2 = pondSDF(f.x, f.z); if (s2 > -0.32) { const h = 0.05, nx = pondSDF(f.x + h, f.z) - s2, nz = pondSDF(f.x, f.z + h) - s2, nl = Math.hypot(nx, nz) || 1, k = (s2 + 0.32) * Math.min(1, dt * 4); f.x -= (nx / nl) * k; f.z -= (nz / nl) * k; } // страховка: не выползать на берег
    // глубина: и над дном, и под водой
    const bed = heightAt(f.x, f.z) + 0.15 * f.L + 0.03, ty = Math.min(W - 0.118 * f.L - 0.012, Math.max(bed, W - depth - f.lane - 0.04 * noise(t * 0.15, f.i + 60))), vy = (ty - f.y) * (eats ? 3 : 0.9); f.y += vy * dt; f.lane = damp(f.lane, 0, 0.35, dt);
    f.pitch = damp(f.pitch, clamp(-vy * 1.1, -0.3, 0.3) * (nose ? 0.3 : 1) - nose, 4, dt); f.roll = damp(f.roll, -f.om * 0.14, 4, dt);
    // тело: частота и размах следуют за тягой, на скольжении волна гаснет; в повороте рыба гнётся дугой, по которой идёт
    const drive = clamp(f.thrust / 0.55); f.amp = damp(f.amp, rest ? 0.055 : 0.07 + 0.62 * Math.sqrt(drive) * smoothstep(0.0, 0.12, drive) + Math.min(0.12, Math.abs(f.om) * 0.08), 3.2, dt);
    f.ph += dt * (rest ? 1.7 : 2.5 + 8.5 * drive + (f.scare > 0 ? 8 : 0)) * (0.6 / f.L);
    const arc = clamp((f.om * f.L * 0.62) / Math.max(0.22, f.sp), -1.35, 1.35); f.bendV += ((arc - f.bend) * 34 - f.bendV * 9.5) * dt; f.bend = clamp(f.bend + f.bendV * dt, -1.5, 1.5);
    f.turn = damp(f.turn, clamp(f.om * 0.9, -1, 1), 5, dt); f.fold = damp(f.fold, f.scare > 0 ? 1 : clamp(0.1 + f.sp * 1.1 + drive * 0.9 - (rest ? 0.25 : 0), -0.1, 0.95), 3, dt); f.fin += dt * (rest ? 2.6 : 1.7 + 2 * f.sp) * (1 + 0.3 * noise(t * 0.4, f.i + 80));
    f.bite -= dt; f.mouth = damp(f.mouth, f.bite > 0 ? (f.bite > 0.3 ? 0 : 0.7) : f.mouthT ? 0.6 + 0.4 * Math.sin(t * 8 + f.i) : 0.04 + 0.1 * Math.max(0, Math.sin(t * 2.6 + f.i * 2.1)), 14, dt);
  }

  /** Расхождение тел: круги вдоль осей не должны пересекаться; кто глубже — уходит ниже, выше — всплывает. */
  function separate(dt: number) {
    const k = Math.min(1, dt * 13);
    for (const f of F) f.near = 9;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      const a = F[i], b = F[j]; if (Math.abs(a.x - b.x) + Math.abs(a.z - b.z) > 1.6) continue;
      const ax = Math.sin(a.yaw), az = Math.cos(a.yaw), bx = Math.sin(b.yaw), bz = Math.cos(b.yaw); let gap = 9, nx = 0, nz = 0, oa = 0, ob = 0;
      for (const [u, r] of HULL) for (const [v, q] of HULL) { const ex = a.x + ax * u * a.L - b.x - bx * v * b.L, ez = a.z + az * u * a.L - b.z - bz * v * b.L, e = Math.hypot(ex, ez) || 1e-3, g = e - r * a.L - q * b.L; if (g < gap) { gap = g; nx = ex / e; nz = ez / e; oa = u; ob = v; } }
      const dy = Math.abs(a.y - b.y), room = 0.115 * (a.L + b.L); if (dy < room) { a.near = Math.min(a.near, gap); b.near = Math.min(b.near, gap); }
      if (gap > 0.12) continue; const s = a.y <= b.y ? 1 : -1, lane = (0.12 - gap) * dt * 1.6; a.lane = clamp(a.lane + s * lane, -0.12, 0.2); b.lane = clamp(b.lane - s * lane, -0.12, 0.2);
      if (gap > 0.045 || dy > room) continue; const p = (0.045 - gap) * k * 0.5; a.x += nx * p; a.z += nz * p; b.x -= nx * p; b.z -= nz * p; // касание разворачивает
      a.yaw += (nx * az - nz * ax) * Math.sign(oa) * p * 1.6; b.yaw -= (nx * bz - nz * bx) * Math.sign(ob) * p * 1.6;
    }
  }

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q2 = new THREE.Quaternion();
  function write() {
    const sd = ctx.env.sunDir; day.value = (1 - ctx.env.night) * clamp(sd.y * 1.6); const pal = ctx.parts.sky?.palette; if (pal) sky.value.copy(pal.zen).lerp(pal.hor, 0.45);
    for (const f of F) {
      m.compose(p.set(f.x, f.y, f.z), q.setFromEuler(e.set(f.pitch, f.yaw, f.roll)), s.setScalar(f.L)); body.setMatrixAt(f.i, m);
      const i = f.i * 4; aA.array[i] = f.ph; aA.array[i + 1] = f.amp; aA.array[i + 2] = f.bend; aB.array[i] = f.mouth; aB.array[i + 1] = f.fold; aB.array[i + 2] = f.fin; aB.array[i + 3] = f.turn;
      const h = heightAt(f.x, f.z), k = (f.y - h) / Math.max(0.5, sd.y), x = f.x - sd.x * k * 0.75, z = f.z - sd.z * k * 0.75, w = 0.28;
      const hx = (heightAt(x + w, z) - heightAt(x - w, z)) / (2 * w), hz = (heightAt(x, z + w) - heightAt(x, z - w)) / (2 * w); // тень лежит по склону дна
      q.setFromUnitVectors(up, p.set(-hx, 1, -hz).normalize()).multiply(q2.setFromAxisAngle(up, f.yaw)); m.compose(p.set(x, heightAt(x, z) + 0.055, z), q, s.set(f.L, 1, f.L)); shade.setMatrixAt(f.i, m);
    }
    body.instanceMatrix.needsUpdate = shade.instanceMatrix.needsUpdate = aA.needsUpdate = aB.needsUpdate = true;
  }
  function stepBits(dt: number, t: number) {
    if (!bitsLive) return; bitsLive = false; q.identity();
    for (let i = 0; i < Q.length; i++) {
      const b = Q[i];
      if (b.on) {
        bitsLive = true; b.t += dt;
        if (i < CRUMBS && b.wet) { b.x += b.vx * dt; b.z += b.vz * dt; b.vx *= 1 - dt * 2; b.vz *= 1 - dt * 2; b.y = W + 0.002 + 0.002 * Math.sin(t * 2 + i); if (b.t > 24) { b.y = W - (b.t - 24) * 0.05; if (b.t > 32) b.on = false; } } else {
          b.vy -= 5.2 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
          if (b.y < W) { if (i < CRUMBS) { if (pondSDF(b.x, b.z) > -0.08) b.on = false; else { b.wet = true; b.t = 0; b.vx *= 0.15; b.vz *= 0.15; ctx.parts.world?.ripple?.(b.x, b.z, 0.12); } } else b.on = false; }
        }
      }
      const k = b.on ? b.s : 0; m.makeScale(k, k * (i < CRUMBS ? 0.75 : 1), k); m.setPosition(b.x, b.y, b.z); bits.setMatrixAt(i, m);
    }
    bits.instanceMatrix.needsUpdate = true;
  }
  write(); stepBits(0, 0);
  return { group, feed, fish: F, bytes, tris: tris + (CRUMBS + DROPS) * 20, update(dt: number, t: number) { for (const f of F) think(f, dt, t); separate(dt); write(); stepBits(dt, t); } };
}
