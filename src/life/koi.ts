// life/koi.ts — стая карпов: блуждание с инерцией, рывок-скольжение, проход под мостом, корм, испуг, брызги.
import type { Ctx, PointXYZ } from '../core/types.ts';
import * as THREE from 'three';
import { createKoiMesh, KINDS } from './koi-body.ts';
import { noise, wrapPi, rand } from './sculpt.ts';
import { clamp, damp, smoothstep } from '../core/kit.ts';

const N = 9, LEN = [0.62, 0.7, 0.66, 0.6, 0.54, 0.58, 0.46, 0.64, 0.5], CRUMBS = 22, DROPS = 40;

/** om — скорость поворота, wp — точка перешейка на пути, crumb — выбранная крошка, lead — за кем плывёт (−1 — сам), fx, fz — чего испугался. */
interface Fish extends PointXYZ {
  i: number; L: number; yaw: number; om: number; sp: number; thrust: number; amp: number; ph: number; bend: number; bendV: number; mouth: number; mouthT?: number; fold: number; fin: number; mode: 'swim' | 'rest' | 'feed'; modeT: number;
  beat: number; beatOn: boolean; tx: number; tz: number; wp: number; goalT: number; deep: number; scare: number; react: number; crumb: number; lead: number; pitch: number; roll: number; bite: number; gulp: number; fx?: number; fz?: number;
}

export function createKoi(ctx: Ctx) {
  const { pondSDF, heightAt, POND } = ctx.layout, bus = ctx.bus, W = POND.waterY, A = POND.a, B = POND.b;
  const { mesh, A: aA, B: aB, tris } = createKoiMesh(N), group = new THREE.Group(); group.name = 'koi'; group.add(mesh); mesh.raycast = () => {};
  const NECK = [[7.65, -1.75], [7.85, 0.45]]; // вход и выход перешейка под мостом
  const inA = (z: number) => z < -0.7;
  const pick = (f: Fish, basin: boolean) => { const c = basin ? A : B; for (let i = 0; i < 14; i++) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * (c.r - 0.75); f.tx = c.x + Math.cos(a) * r; f.tz = c.z + Math.sin(a) * r; if (pondSDF(f.tx, f.tz) < -0.62) return; } f.tx = c.x; f.tz = c.z; };
  const F = LEN.map((L, i): Fish => {
    const b = i % 3 !== 2, c = b ? A : B, a = i * 2.4, r = 0.5 + (i % 4) * 0.42;
    return { i, L, x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r, y: W - 0.24, yaw: a + 1.8, om: 0, sp: 0.15, thrust: 0.5, amp: 0.1, ph: i * 1.7, bend: 0, bendV: 0, mouth: 0, fold: 0.3, fin: i, mode: 'swim', modeT: rand(0, 4), beat: rand(0, 2), beatOn: true, tx: c.x, tz: c.z, wp: -1, goalT: 0, deep: rand(0.16, 0.3), scare: 0, react: 0, crumb: -1, lead: i % 3 === 2 ? -1 : i > 2 && i !== 6 ? i % 2 : -1, pitch: 0, roll: 0, bite: 0, gulp: rand(20, 70) };
  });
  F.forEach((f, i) => { pick(f, i % 3 !== 2); aA.array[i * 4 + 3] = i % KINDS.length; });

  // ---- крошки, брызги ----
  const bitGeo = new THREE.IcosahedronGeometry(1, 0), bits = new THREE.InstancedMesh(bitGeo, new THREE.MeshStandardMaterial({ roughness: 0.45 }), CRUMBS + DROPS);
  bits.frustumCulled = false; bits.name = 'koi:food'; bits.renderOrder = 3; bits.raycast = () => {}; group.add(bits); bits.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const col = new THREE.Color(); for (let i = 0; i < CRUMBS + DROPS; i++) bits.setColorAt(i, i < CRUMBS ? col.set(0xa8703a).multiplyScalar(0.8 + 0.4 * Math.random()) : col.set(0xcfe2e0));
  const Q = Array.from({ length: CRUMBS + DROPS }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, s: 1, wet: false })); let nd = 0, bitsLive = true;
  const splash = (x: number, z: number, p: number) => { for (let k = 0; k < 3 + p * 9; k++) { const q = Q[CRUMBS + (nd = (nd + 1) % DROPS)], a = Math.random() * 6.283, v = rand(0.15, 0.55) * (0.6 + p); q.on = true; q.x = x; q.y = W + 0.01; q.z = z; q.vx = Math.cos(a) * v; q.vz = Math.sin(a) * v; q.vy = rand(0.6, 1.5) * (0.5 + p); q.t = 0; q.s = rand(0.003, 0.0075); } bitsLive = true; };
  const emitSplash = (x: number, z: number, power: number) => { splash(x, z, power); bus.emit('koi:splash', { x, y: W, z, power }); };

  // тени карпов на дне — мягкие овалы (настоящая карта теней обновляется слишком редко для движения)
  const sg = new THREE.PlaneGeometry(1, 1); sg.rotateX(-Math.PI / 2);
  const shadow = new THREE.InstancedMesh(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { uNight: ctx.env.uniforms.uNight },
    vertexShader: 'varying vec2 vU; void main(){ vU=uv*2.-1.; gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 vU; uniform float uNight; void main(){ float d=length(vU); float a=smoothstep(1.,.15,d); gl_FragColor=vec4(.02,.035,.03,a*a*mix(.5,.25,uNight)); }' }), N);
  shadow.frustumCulled = false; shadow.renderOrder = -6; shadow.name = 'koi:shadow'; shadow.raycast = () => {}; group.add(shadow);

  function feed(x: number, z: number) {
    if (pondSDF(x, z) > -0.12) { const c = inA(z) ? A : B; for (let k = 0; k < 12 && pondSDF(x, z) > -0.3; k++) { x += (c.x - x) * 0.12; z += (c.z - z) * 0.12; } }
    let n = 7;
    for (let i = 0; i < CRUMBS && n; i++) { const q = Q[i]; if (q.on) continue; const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 0.42; q.on = true; q.wet = false; q.t = 0; q.x = x + Math.cos(a) * r * 0.25; q.z = z + Math.sin(a) * r * 0.25; q.y = W + rand(0.55, 0.95); q.vx = Math.cos(a) * r * 1.6; q.vz = Math.sin(a) * r * 1.6; q.vy = rand(-0.2, 0.5); q.s = rand(0.011, 0.017); n--; }
    bitsLive = true;
    for (const f of F) { const d = Math.hypot(f.x - x, f.z - z); if (d < 0.75) { f.scare = rand(0.45, 0.8); f.fx = x; f.fz = z; } f.react = Math.max(f.react, 0) || rand(0.25, 0.7) + d * 0.22; f.crumb = -1; }
  }
  bus.on('pointer:tap', (e) => { const x = e.x ?? e.point?.x, z = e.z ?? e.point?.z; if (x === undefined || pondSDF(x, z) > -0.05 || (e.point && e.point.y > 0.12)) return; feed(x, z); });

  function chooseCrumb(f: Fish) { let b = -1, bd = 9; for (let i = 0; i < CRUMBS; i++) { const q = Q[i]; if (!q.on || !q.wet) continue; let d = Math.hypot(q.x - f.x, q.z - f.z); for (const o of F) if (o !== f && o.crumb === i) d += 0.5; if (inA(q.z) !== inA(f.z)) d += 1.5; if (d < bd) { bd = d; b = i; } } return b; }

  function think(f: Fish, dt: number, t: number) {
    f.modeT -= dt; f.goalT -= dt; f.scare -= dt; f.gulp -= dt;
    let gx = f.tx, gz = f.tz, want = 0.17 + 0.05 * noise(t * 0.2, f.i), depth = f.deep, turnK = 1.5;
    let any = false; if (f.react > 0) { f.react -= dt; if (f.react <= 0) f.react = -14; } else if (f.react < 0) { f.react = Math.min(0, f.react + dt); any = true; }
    if (any && f.crumb < 0) f.crumb = chooseCrumb(f); if (f.crumb >= 0 && !Q[f.crumb].on) f.crumb = -1;
    if (f.crumb >= 0) { // корм: голова идёт к крошке, у самой воды разевает рот
      const q = Q[f.crumb]; gx = q.x; gz = q.z; f.wp = -1; f.mode = 'feed';
      const hx = f.x + Math.sin(f.yaw) * f.L * 0.47, hz = f.z + Math.cos(f.yaw) * f.L * 0.47, d = Math.hypot(gx - hx, gz - hz); want = clamp(0.1 + d * 0.75, 0.1, 0.62); turnK = 3; depth = d < 0.55 ? 0.055 : 0.13;
      f.mouthT = d < 0.2 ? 1 : 0;
      if (d < 0.07 && f.y > W - 0.13) { q.on = false; f.bite = 0.5; f.crumb = -1; bitsLive = true; emitSplash(hx, hz, rand(0.18, 0.55)); if (Math.random() < 0.25) f.react = 0; }
    } else {
      if (f.mode === 'feed') { f.mode = 'swim'; f.modeT = rand(3, 7); f.mouthT = 0; f.goalT = 0; f.deep = rand(0.16, 0.32); }
      if (f.gulp < 0 && f.mode === 'swim') { depth = 0.06; f.mouthT = f.gulp < -1.6 ? 1 : 0; if (f.gulp < -2.6) { f.gulp = rand(35, 110); f.mouthT = 0; if (Math.random() < 0.6) emitSplash(f.x + Math.sin(f.yaw) * f.L * 0.45, f.z + Math.cos(f.yaw) * f.L * 0.45, 0.15); } } // изредка глотнуть воздух
      if (f.modeT <= 0) { if (f.mode === 'swim' && Math.random() < 0.38) { f.mode = 'rest'; f.modeT = rand(2.5, 7); } else { f.mode = 'swim'; f.modeT = rand(6, 16); f.deep = rand(0.15, 0.33); } }
      if (f.mode === 'rest') want = 0.012;
      const L = f.lead >= 0 ? F[f.lead] : null;
      if (L && L.mode !== 'rest' && f.mode === 'swim' && noise(t * 0.06, f.i + 20) > -0.35) { const s = (f.i % 2 ? 1 : -1) * 0.42; gx = L.x - Math.sin(L.yaw) * (0.45 + 0.1 * f.i) + Math.cos(L.yaw) * s; gz = L.z - Math.cos(L.yaw) * (0.45 + 0.1 * f.i) - Math.sin(L.yaw) * s; const d = Math.hypot(gx - f.x, gz - f.z); want = clamp(L.sp + (d - 0.25) * 0.22, 0.06, 0.42); } else if (Math.hypot(gx - f.x, gz - f.z) < 0.5 || f.goalT < 0) { pick(f, Math.random() < 0.2 ? !inA(f.z) : inA(f.z)); f.goalT = rand(9, 18); }
    }
    if (f.scare > 0) { gx = f.x * 2 - f.fx!; gz = f.z * 2 - f.fz!; want = 0.95; turnK = 5; depth = 0.33; }
    // другой берег — только через перешеек
    if (inA(gz) !== inA(f.z)) { const n = inA(f.z) ? 0 : 1; if (f.wp < 0) f.wp = Math.hypot(f.x - NECK[n][0], f.z - NECK[n][1]) < 0.5 ? 1 - n : n; if (Math.hypot(f.x - NECK[f.wp][0], f.z - NECK[f.wp][1]) < 0.45) f.wp = 1 - n; gx = NECK[f.wp][0]; gz = NECK[f.wp][1]; if (f.mode === 'rest') f.mode = 'swim'; want = Math.max(want, 0.2); } else f.wp = -1;
    // направление: цель + сородичи + берег
    let dx = gx - f.x, dz = gz - f.z, d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    for (const o of F) { if (o === f) continue; const ex = f.x - o.x, ez = f.z - o.z, e2 = ex * ex + ez * ez, R = f.crumb >= 0 ? 0.4 : 0.55; if (e2 < R * R && e2 > 1e-5) { const e = Math.sqrt(e2), k = (1 - e / R) * (f.crumb >= 0 ? 1.5 : 1.7); dx += (ex / e) * k; dz += (ez / e) * k; if (e < 0.32) { const h = (0.32 - e) * Math.min(1, dt * 2.2); f.x += (ex / e) * h; f.z += (ez / e) * h; } } }
    const sx = Math.sin(f.yaw), sz = Math.cos(f.yaw), la = 0.35 + f.sp * 0.9, px = f.x + sx * la, pz = f.z + sz * la, s = pondSDF(px, pz);
    if (s > -0.5) { const h = 0.08, nx = pondSDF(px + h, pz) - s, nz = pondSDF(px, pz + h) - s, nl = Math.hypot(nx, nz) || 1, k = smoothstep(-0.5, -0.3, s) * 2.6; dx -= (nx / nl) * k; dz -= (nz / nl) * k; want *= 1 - 0.45 * smoothstep(-0.45, -0.25, s); turnK += k * 0.7; }
    const er = wrapPi(Math.atan2(dx, dz) - f.yaw + 0.22 * noise(t * 0.35, f.i + 40)), rest = f.mode === 'rest' && f.scare <= 0;
    const om = clamp(er * turnK, -2.4, 2.4) * (rest ? 0.15 : clamp(0.35 + f.sp * 2.4, 0.35, 1.3)); // без хода рыба почти не поворачивает
    f.om = damp(f.om, om, f.scare > 0 ? 9 : 2.6, dt); f.yaw += f.om * dt;
    // рывок — скольжение
    f.beat -= dt; if (f.beat < 0) { f.beatOn = !f.beatOn; f.beat = f.beatOn ? rand(0.7, 1.9) : rand(0.5, 2.2) * (want > 0.3 ? 0.3 : 1); }
    const push = f.beatOn || f.sp < want * 0.55 || want > 0.4 ? 1 : 0.12; f.thrust = damp(f.thrust, push * want, f.scare > 0 ? 12 : 3, dt);
    f.sp = damp(f.sp, f.thrust * 1.12, f.thrust > f.sp ? 2.6 : 0.75, dt);
    f.x += sx * f.sp * dt; f.z += sz * f.sp * dt;
    const s2 = pondSDF(f.x, f.z); if (s2 > -0.3) { const h = 0.05, nx = pondSDF(f.x + h, f.z) - s2, nz = pondSDF(f.x, f.z + h) - s2, nl = Math.hypot(nx, nz) || 1, k = (s2 + 0.3) * Math.min(1, dt * 4); f.x -= (nx / nl) * k; f.z -= (nz / nl) * k; } // страховка: не выползать на берег
    // глубина: и над дном, и под водой
    const bed = heightAt(f.x, f.z) + 0.1 * f.L / 0.6 + 0.03, ty = Math.min(W - 0.075 * f.L / 0.6, Math.max(bed, W - depth - 0.04 * noise(t * 0.15, f.i + 60))), vy = (ty - f.y) * (f.crumb >= 0 ? 2.4 : 0.8); f.y += vy * dt;
    f.pitch = damp(f.pitch, clamp(-vy * 1.1, -0.3, 0.3) - (f.mouthT && f.y > W - 0.14 ? 0.2 : 0), 4, dt); f.roll = damp(f.roll, -f.om * 0.1, 4, dt);
    // тело
    const drive = clamp(f.thrust / 0.5), amp = 0.045 + 0.13 * drive + Math.min(0.05, Math.abs(f.om) * 0.03); f.amp = damp(f.amp, rest ? 0.022 : amp, 4, dt);
    f.ph += dt * (rest ? 1.6 : 2.6 + 9.5 * drive + (f.scare > 0 ? 8 : 0)) * (0.62 / f.L);
    f.bendV += ((-f.om * 0.42 - f.bend) * 38 - f.bendV * 9) * dt; f.bend = clamp(f.bend + f.bendV * dt, -0.75, 0.75); // хвост догоняет поворот
    f.fold = damp(f.fold, f.scare > 0 ? 1 : clamp(0.15 + f.sp * 1.7 - (rest ? 0.25 : 0), -0.1, 0.95), 3, dt); f.fin += dt * (rest ? 2.7 : 1.6 + 2 * f.sp) * (1 + 0.3 * noise(t * 0.4, f.i + 80));
    f.bite -= dt; f.mouth = damp(f.mouth, f.bite > 0 ? (f.bite > 0.3 ? 0 : 0.7) : f.mouthT ? 0.55 + 0.45 * Math.sin(t * 9 + f.i) : 0.05 + 0.09 * Math.max(0, Math.sin(t * 2.3 + f.i * 2)), 16, dt);
  }

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), s = new THREE.Vector3();
  function write() {
    const sd = ctx.env.sunDir;
    for (const f of F) {
      m.compose(p.set(f.x, f.y, f.z), q.setFromEuler(e.set(f.pitch, f.yaw, f.roll)), s.setScalar(f.L)); mesh.setMatrixAt(f.i, m);
      const i = f.i * 4; aA.array[i] = f.ph; aA.array[i + 1] = f.amp; aA.array[i + 2] = f.bend; aB.array[i] = f.mouth; aB.array[i + 1] = f.fold; aB.array[i + 2] = f.fin; aB.array[i + 3] = f.roll;
      const h = heightAt(f.x, f.z), k = (f.y - h) / Math.max(0.5, sd.y), x = f.x - sd.x * k * 0.75, z = f.z - sd.z * k * 0.75;
      m.compose(p.set(x, Math.max(h, heightAt(x, z)) + 0.025, z), q.setFromEuler(e.set(0, f.yaw, 0)), s.set(f.L * (0.34 + k * 0.12), 1, f.L * 1.15)); shadow.setMatrixAt(f.i, m);
    }
    mesh.instanceMatrix.needsUpdate = shadow.instanceMatrix.needsUpdate = aA.needsUpdate = aB.needsUpdate = true;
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
  return { group, feed, fish: F, tris: tris * N + N * 2 + (CRUMBS + DROPS) * 20, update(dt: number, t: number) { for (const f of F) think(f, dt, t); write(); stepBits(dt, t); } };
}
