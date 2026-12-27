// life/frog.ts — лягушка у воды: раздувает горло, моргает, прыгает в пруд, плывёт и вылезает обратно.
import type { Ctx, PointXYZ, Vec3 } from '../core/types.ts';
import * as THREE from 'three';
import { polygonize, ellipsoid, capsule, smin, ticks, paint, rigidSkin, noise, wrapPi, rand } from './sculpt.ts';
import type { BoneDef, PaintFn, SkinPart } from './sculpt.ts';
import { damp, clamp, smoothstep, lerp } from '../core/kit.ts';

/** Место лягушки; wx, wz — точка на воде перед ним. */
export interface FrogHome extends PointXYZ { yaw: number; wx: number; wz: number }
/** a, b — начало и конец прыжка, next — что после приземления, aim — курс прыжка. */
interface FrogState extends PointXYZ {
  state: 'sit' | 'crouch' | 'air' | 'swim' | 'float'; next?: 'swim' | 'sit'; aim?: number; t: number; yaw: number; ext: number; pitch: number; k: number; throat: number; puff: number; puffT: number; blink: number; bt: number;
  ax: number; ay: number; az: number; bx: number; by: number; bz: number; h: number; dur: number; ph: number; sp: number; swimT: number; fid: number; fidT: number; dive: boolean;
}

function build() {
  const parts: SkinPart[] = [], add = (geo: THREE.BufferGeometry, bone: string) => parts.push({ geo, bone }), G = new THREE.Color(0x6f9438), D = new THREE.Color(0x35501f), W = new THREE.Color(0xe6e0bc), t = (a: number, d: number, b: number) => ticks([a, d], [b]);
  const skin: PaintFn = (x, y, z, nx, ny, nz, c) => { const ax = Math.abs(x), lip = 0.0212 + z * 0.03, top = z > 0.006 ? smoothstep(lip - 0.0016, lip + 0.0004, y) : smoothstep(-0.25, 0.35, ny); c.copy(W).lerp(G, top); if (top > 0.5) c.lerp(D, 0.6 * Math.max(smoothstep(0.004, 0.0015, Math.abs(ax - 0.0125)) * smoothstep(0.014, 0.004, z), smoothstep(0.35, 0.75, ny) * smoothstep(0.55, 0.9, noise(x * 170 + 40, 3) + noise(z * 150 + 9, 6)))); if (z > 0.008 && Math.abs(y - lip) < 0.0014) c.lerp(D, 0.75); };
  const body = polygonize((x: number, y: number, z: number) => {
    let d = ellipsoid(x, y, z, 0, 0.018, -0.006, 0.0225, 0.0165, 0.03); d = smin(d, ellipsoid(x, y, z, 0, 0.0235, 0.024, 0.0195, 0.0115, 0.019), 0.012); d = smin(d, ellipsoid(x, y, z, 0, 0.012, -0.026, 0.013, 0.009, 0.012), 0.01);
    d = smin(d, ellipsoid(Math.abs(x), y, z, 0.0125, 0.0325, 0.0225, 0.0066, 0.0062, 0.0072), 0.005); return d;
  }, t(-0.026, 0.0036, 0.026), t(-0.002, 0.0034, 0.042), t(-0.042, 0.0038, 0.046), { mirror: true, relax: 1 });
  add(paint(body, skin), 'body');
  for (const s of [1, -1]) {
    const e = new THREE.SphereGeometry(0.0054, 12, 9); e.translate(s * 0.0142, 0.0335, 0.0238); add(paint(e, (x, y, z, nx, ny, nz, o) => { const lx = nx * s; o.set(lx > 0.25 ? (Math.abs(ny - 0.1) < 0.22 && Math.abs(nz - 0.2) < 0.62 ? 0x0c0a08 : 0xc9962c) : 0x6f9438); }), 'body');
    const cap = (list: number[][], bone: string, sm = 0.005) => { const xs = list.flatMap((c) => [c[0], c[4]]), ys = list.flatMap((c) => [c[1], c[5]]), zs = list.flatMap((c) => [c[2], c[6]]), m = 0.012, d = 0.0036; add(paint(polygonize((x: number, y: number, z: number) => { let r = 1; for (const c of list) r = smin(r, capsule(c, x, y, z), sm); return r; }, t(Math.min(...xs) - m, d, Math.max(...xs) + m), t(Math.min(...ys) - m, d, Math.max(...ys) + m), t(Math.min(...zs) - m, d, Math.max(...zs) + m), { relax: 1 }), (x, y, z, a, b, c, o) => { o.copy(W).lerp(G, smoothstep(-0.4, 0.2, b)); o.lerp(D, 0.45 * smoothstep(0.3, 1, Math.sin((x + z * 1.3) * 420)) * smoothstep(0, 0.4, b)); }), bone); };
    const S = s > 0 ? 'L' : 'R';
    cap([[0, 0, 0, 0.0088, s * 0.016, 0.002, 0.024, 0.0062]], 'th' + S);          // бедро
    cap([[0, 0, 0, 0.0058, s * -0.004, 0, -0.027, 0.0036]], 'sh' + S);            // голень
    const toes: number[][] = []; for (const a of [-0.45, -0.12, 0.2, 0.5]) toes.push([0, 0, 0.012, 0.0018, Math.sin(a) * 0.019, 0, 0.012 + Math.cos(a) * 0.017, 0.0016]); cap([[0, 0.0005, 0, 0.0032, 0, 0, 0.012, 0.0026], ...toes], 'ft' + S, 0.003);
    cap([[0, 0, 0, 0.0052, s * 0.006, -0.0125, 0.002, 0.0034], [s * 0.006, -0.0125, 0.002, 0.0034, s * 0.004, -0.0215, 0.009, 0.0022], ...[-0.7, 0, 0.7].map((a) => [s * 0.004, -0.0215, 0.009, 0.0018, s * 0.004 + Math.sin(a) * 0.008, -0.0222, 0.009 + Math.cos(a) * 0.008, 0.0017])], 'ar' + S, 0.003);
  }
  const th = new THREE.SphereGeometry(1, 14, 10); th.scale(0.0135, 0.0082, 0.0125); add(paint(th, 0xe9e2bd), 'throat');
  const B: Record<string, BoneDef> = { body: { pos: [0, 0, 0] }, throat: { parent: 'body', pos: [0, 0.0162, 0.0255] } };
  for (const s of [1, -1]) { const S = s > 0 ? 'L' : 'R'; B['th' + S] = { parent: 'body', pos: [s * 0.0125, 0.0125, -0.02] }; B['sh' + S] = { parent: 'th' + S, pos: [s * 0.016, 0.002, 0.024] }; B['ft' + S] = { parent: 'sh' + S, pos: [s * -0.004, 0, -0.027] }; B['ar' + S] = { parent: 'body', pos: [s * 0.0165, 0.0225, 0.0125] }; }
  return rigidSkin(parts, B, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 }));
}

export function createFrog(ctx: Ctx, home: FrogHome) {
  const { mesh, bones: B } = build(), group = new THREE.Group(), { bus } = ctx, L = ctx.layout, W = L.POND.waterY, SC = 1.75; group.name = 'frog'; group.add(mesh); group.scale.setScalar(SC); mesh.name = 'kaeru'; mesh.userData.action = 'frog'; mesh.castShadow = true;
  const hv = new THREE.Vector3(); mesh.raycast = (r, out) => { hv.copy(group.position); if (r.ray.distanceSqToPoint(hv) < 0.02) { const p = r.ray.closestPointToPoint(hv, new THREE.Vector3()); out.push({ distance: r.ray.origin.distanceTo(p), point: p, object: mesh }); } };
  const S: FrogState = { state: 'sit', t: rand(18, 45), x: home.x, y: home.y, z: home.z, yaw: home.yaw, ext: 0, pitch: -0.32, k: 0, throat: 0, puff: 0, puffT: 2, blink: 1, bt: 3, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, h: 0.3, dur: 0.5, ph: 0, sp: 0, swimT: 0, fid: 0, fidT: 4, dive: false };
  const jump = (x: number, y: number, z: number, h: number, next: 'swim' | 'sit') => { S.state = 'crouch'; S.t = 0.28; S.bx = x; S.by = y; S.bz = z; S.h = h; S.next = next; S.aim = Math.atan2(x - S.x, z - S.z); };
  const intoPond = () => { let a = home.yaw, d = 0; for (let k = 0; k < 12; k++) { a = home.yaw + rand(-0.7, 0.7); d = rand(0.55, 0.85); if (L.pondSDF(S.x + Math.sin(a) * d, S.z + Math.cos(a) * d) < -0.25) break; } jump(S.x + Math.sin(a) * d, W - 0.02, S.z + Math.cos(a) * d, 0.26, 'swim'); };
  bus.on('pointer:tap', (e) => { const x = e.x ?? e.point?.x, z = e.z ?? e.point?.z; if (S.state === 'sit' && (e.object === mesh || Math.hypot(x - S.x, z - S.z) < 0.7)) intoPond(); });
  const legs = (ext: number, sweep: number) => { // ext 0 — сложены, 1 — вытянуты назад
    for (const s of [1, -1]) { const k = s > 0 ? 'L' : 'R'; B['th' + k].rotation.set(0.1 * (1 - ext), s * lerp(0.35, 2.45, ext), 0); B['sh' + k].rotation.set(0, s * lerp(-0.05, -2.35, ext), 0); B['ft' + k].rotation.set(lerp(0.12, 0.3, ext), s * lerp(0.3, 3.0, ext), 0); B['ar' + k].rotation.set(sweep * 1.5, 0, s * sweep * 0.3); }
  };
  return {
    group, S, intoPond, tris: mesh.geometry.attributes.position.count / 3,
    update(dt: number, t: number) {
      S.t -= dt; let ext = 0, sweep = 0, pitch = -0.32, dy = 0;
      if (S.state === 'sit') {
        S.puffT -= dt; if (S.puffT < 0) { S.puffT = ctx.env.night > 0.3 ? rand(3, 8) : rand(6, 18); S.puff = rand(1.4, 3.2); } S.puff = Math.max(0, S.puff - dt);
        S.throat = damp(S.throat, S.puff > 0 ? 0.75 + 0.35 * Math.sin(t * 8.5) : 0.1 + 0.12 * Math.max(0, noise(t * 5, 1)), S.puff > 0 ? 9 : 14, dt);
        S.fidT -= dt; if (S.fidT < 0) { S.fidT = rand(3, 11); S.fid = rand(-0.4, 0.4); } S.yaw += clamp(wrapPi(home.yaw + S.fid - S.yaw) * 5, -1.6, 1.6) * dt; if (S.t < 0) intoPond();
      } else if (S.state === 'crouch') { const er = wrapPi(S.aim! - S.yaw); S.yaw += er * Math.min(1, dt * 14); dy = -0.007 * smoothstep(0.28, 0.05, S.t); pitch = -0.45; S.throat = damp(S.throat, 0, 10, dt); if (S.t < 0) { S.state = 'air'; S.k = 0; S.ax = S.x; S.ay = S.y; S.az = S.z; S.dur = 0.34 + S.h * 0.75; } } else if (S.state === 'air') {
        S.k = Math.min(1, S.k + dt / S.dur); const k = S.k; S.x = lerp(S.ax, S.bx, k); S.z = lerp(S.az, S.bz, k); S.y = lerp(S.ay, S.by, k) + 4 * S.h * k * (1 - k);
        const diving = S.next === 'swim'; ext = smoothstep(0, 0.12, k) * (1 - smoothstep(diving ? 1.2 : 0.5, diving ? 1.4 : 0.95, k)); sweep = diving ? ext : ext * (1 - k); pitch = lerp(-0.7, diving ? 0.95 : 0.25, k);
        if (k >= 1) { S.state = S.next!; if (diving) { bus.emit('frog:plop', { x: S.x, y: W, z: S.z, power: 0.85 }); S.sp = 0.7; S.swimT = rand(7, 14); S.dive = true; S.ph = 0; } else { S.t = rand(30, 75); S.x = home.x; S.y = home.y; S.z = home.z; } }
      } else if (S.state === 'swim') { // толчок — скольжение под водой, потом всплыть у берега
        S.swimT -= dt; const back = S.swimT < 0, gx = back ? home.wx : home.wx + Math.sin(home.yaw) * 1.1 + noise(t * 0.2, 2), gz = back ? home.wz : home.wz + Math.cos(home.yaw) * 1.1 + noise(t * 0.2, 3), dx = gx - S.x, dz = gz - S.z, d = Math.hypot(dx, dz);
        S.ph += dt * 0.95; const c = S.ph % 1, kick = smoothstep(0, 0.16, c) * (1 - smoothstep(0.5, 0.95, c)); ext = kick; sweep = 0.3 + 0.7 * kick; S.sp = damp(S.sp, c < 0.2 ? 0.62 : 0.1, c < 0.2 ? 9 : 1.5, dt);
        S.yaw += clamp(wrapPi(Math.atan2(dx, dz) - S.yaw) * 2.5, -2.2, 2.2) * dt; S.x += Math.sin(S.yaw) * S.sp * dt; S.z += Math.cos(S.yaw) * S.sp * dt; S.y = damp(S.y, W - (back ? 0.036 : 0.17), 1.6, dt); pitch = back ? -0.28 : 0.02; S.throat = 0;
        if (back && d < 0.12) { S.state = 'float'; S.t = rand(1.5, 4); ctx.parts.world?.ripple?.(S.x, S.z, 0.25); }
      } else if (S.state === 'float') { ext = 0.35 + 0.08 * Math.sin(t * 1.3); sweep = 0.35; pitch = -0.3; S.y = damp(S.y, W - 0.034 + 0.003 * Math.sin(t * 1.7), 3, dt); S.yaw += clamp(wrapPi(home.yaw + Math.PI - S.yaw) * 2, -1.5, 1.5) * dt; if (S.t < 0) { jump(home.x, home.y, home.z, 0.16, 'sit'); ctx.parts.world?.ripple?.(S.x, S.z, 0.3); } }
      S.ext = damp(S.ext, ext, 26, dt); S.pitch = damp(S.pitch, pitch, S.state === 'air' ? 14 : 8, dt); legs(S.ext, sweep);
      const q = 0.55 + S.throat * 1.05; B.throat.scale.set(q, q * (0.8 + S.throat * 0.5), q); B.throat.position.y = 0.0162 - S.throat * 0.004;
      B.body.rotation.x = S.pitch; B.body.position.y = 0.0045 + Math.max(0, -S.pitch) * 0.012 + dy; const br = 1 + 0.012 * Math.sin(t * 5.2); B.body.scale.set(br, 1, 1); for (const k of ['thL', 'thR']) B[k].rotation.x -= S.pitch * (1 - S.ext); for (const k of ['arL', 'arR']) B[k].rotation.x -= S.pitch * (1 - S.ext);
      group.position.set(S.x, S.y, S.z); group.rotation.y = S.yaw;
    },
  };
}
