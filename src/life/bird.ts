// life/bird.ts — мэдзиро (белоглазка): прилетает, вертит головой, чистится, поёт; улетает от касания.
import type { Ctx, PointXYZ } from '../core/types.ts';
import * as THREE from 'three';
import { polygonize, ellipsoid, capsule, smin, ticks, sheet, loft, paint, rigidSkin, spring, noise, wrapPi, rand } from './sculpt.ts';
import type { SkinPart } from './sculpt.ts';
import { damp, clamp, smoothstep, lerp } from '../core/kit.ts';

const OLIVE = new THREE.Color(0x7d8438), DARK = new THREE.Color(0x4f5a26), PALE = new THREE.Color(0xe9e2cc), YEL = new THREE.Color(0xd6b848), BUFF = new THREE.Color(0xc9ab8c), SLATE = new THREE.Color(0x3b3d38), q1 = new THREE.Color();

/** Насест: dx, dz — направление перекладины, slope — её наклон, u — где на ней сидит птица. */
export interface BirdPerch extends PointXYZ { dx: number; dz: number; yaw: number; slope?: number; u?: number }
type BirdAct = 'look' | 'hop' | 'preen' | 'sing';
/** a, b, c — начало, конец и средняя точка дуги полёта. */
interface BirdState {
  state: 'away' | 'arrive' | 'sit' | 'leave'; t: number; x: number; y: number; z: number; yaw: number; fly: number; ph: number; perch: BirdPerch | null; act: BirdAct; actT: number; hop: number; k: number; dur: number;
  ax: number; ay: number; az: number; bx: number; by: number; bz: number; cx: number; cy: number; cz: number; sing: number; note: number; pitch: number; roll: number; hopYaw: number; bob: number;
}

function build() {
  const parts: SkinPart[] = [], add = (geo: THREE.BufferGeometry, bone: string) => parts.push({ geo, bone }), t = (a: number, d: number, b: number) => ticks([a, d], [b]);
  // тело и голова — одна сетка; шея тянется между костями body и headB (headB = голова в координатах тела)
  const H = [0, 0.0285, 0.018], body = polygonize((x: number, y: number, z: number) => {
    let d = ellipsoid(x, y, z, 0, -0.001, 0.003, 0.0262, 0.0255, 0.032); d = smin(d, capsule([0, 0.004, -0.018, 0.0175, 0, 0.004, -0.045, 0.0075], x, y, z), 0.012); d = smin(d, ellipsoid(x, y, z, 0, 0.014, 0.0155, 0.0185, 0.018, 0.0175), 0.014);
    const ax = Math.abs(x); d = smin(d, smin(ellipsoid(ax, y - z * 0.12, z, 0.0205, 0.005, -0.002, 0.0085, 0.0145, 0.025), capsule([0.021, 0.001, -0.012, 0.0062, 0.0105, 0.0015, -0.056, 0.0026], ax, y, z), 0.008), 0.0025); // сложенные крылья
    return smin(d, ellipsoid(x, y - H[1], z - H[2], 0, 0.006, 0.002, 0.0172, 0.0162, 0.0175), 0.013);
  }, t(-0.034, 0.004, 0.034), t(-0.03, 0.004, 0.056), t(-0.062, 0.0044, 0.044), { mirror: true, relax: 2 });
  paint(body, (x, y, z, nx, ny, nz, c) => {
    const back = smoothstep(-0.3, 0.3, y < 0.022 ? ny + 0.35 * (0.006 - z) * 60 * 0.3 : 0.9), front = smoothstep(-0.002, 0.016, z - Math.abs(x) * 0.5), throat = smoothstep(0.004, 0.018, y) * smoothstep(0.036, 0.026, y) * front;
    c.copy(PALE).lerp(BUFF, smoothstep(0.012, 0.024, Math.abs(x)) * 0.55); c.lerp(OLIVE, Math.max(back * (1 - front * smoothstep(0.03, 0.022, y)), smoothstep(0.026, 0.035, y))); c.lerp(YEL, throat);
    const ax = Math.abs(x), wy = y - z * 0.12 - 0.004, wing = smoothstep(0.0135, 0.0105, Math.abs(wy)) * smoothstep(0.025, 0.019, z) * smoothstep(0.011, 0.016, ax + Math.max(0, -z - 0.02) * 0.4); // маховые темнее, с жёлтой каймой
    if (wing > 0) { const t = smoothstep(0.006, -0.012, z - wy * 0.6), edge = smoothstep(0.35, 0.9, Math.sin(wy * 1250)); q1.copy(OLIVE).lerp(SLATE, t * 0.85).lerp(YEL, t * edge * 0.18); c.lerp(q1, wing); }
    if (z > 0.031 && Math.abs(y - 0.0345) < 0.0022) c.lerp(DARK, 0.45); c.multiplyScalar(0.94 + 0.08 * noise(x * 900 + z * 700 + y * 400, 3));
  });
  parts.push({ geo: body, bone: 'body', bone2: 'headB', weight: (x, y, z) => smoothstep(0.013, 0.031, y + Math.max(0, z) * 0.12) });
  for (const s of [1, -1]) { // глаз с белым ободком и бликом
    const turn = (g: THREE.TorusGeometry | THREE.SphereGeometry) => g.rotateY(s * 1.02).translate(s * 0.0143, 0.0088, 0.0098);
    add(paint(turn(new THREE.TorusGeometry(0.0038, 0.0011, 7, 18)), 0xf7f4ea), 'head');
    const e = new THREE.SphereGeometry(0.0041, 12, 9); e.scale(1, 1, 0.75); add(paint(turn(e), 0x140d0a), 'head');
    add(paint(new THREE.SphereGeometry(0.0008, 6, 5).translate(s * 0.0153, 0.0106, 0.0128), 0xffffff), 'head');
  }
  add(paint(loft([[0.0345, 0, 0.0028, 0.0002, 0.0002], [0.028, 0, 0.0042, 0.0013, 0.0012], [0.019, 0, 0.0055, 0.0029, 0.0026], [0.014, 0, 0.0055, 0.0034, 0.0034]], 6), 0x34342f), 'head');
  add(paint(loft([[0.012, 0, -0.0012, 0.0002, 0.0002], [0.007, 0, -0.0006, 0.0011, 0.0008], [-0.003, 0, 0, 0.0025, 0.0015]], 6), 0x4a4640), 'jaw');
  // крыло для полёта: веер маховых; в покое убрано — сложенные крылья вылеплены на теле
  for (const s of [1, -1]) {
    const w = sheet((u: number, v: number) => { const span = 0.062 * v, ch = 0.034 * (1 - 0.35 * v) * (0.9 + 0.1 * Math.cos(v * 26)) * Math.pow(Math.sin(Math.PI * clamp(0.5 + v * 0.46)), 0.35); return [s * span, 0.004 * Math.sin(u * Math.PI) * (1 - v * 0.6), 0.008 - u * ch - v * v * 0.01]; }, 4, 14);
    add(paint(w, (x, y, z, a, b, c, o) => { const v = Math.abs(x) / 0.062, q = (0.008 - z) / 0.034; o.copy(OLIVE).lerp(SLATE, smoothstep(0.3, 0.6, q + v * 0.35)); if (Math.abs(Math.sin(v * 24)) > 0.86 && q > 0.3) o.lerp(YEL, 0.45); }), s > 0 ? 'wL' : 'wR');
  }
  add(paint(sheet((u: number, v: number) => { const x = (u - 0.5) * lerp(0.011, 0.02, v); return [x, 0.0022 - Math.abs(x) * 0.18, -v * 0.042 + 0.005 * Math.pow(Math.abs(u - 0.5) * 2, 2) * -v + 0.004 * v * Math.cos(u * 6.28)]; }, 8, 4), (x, y, z, a, b, c, o) => o.copy(DARK).lerp(SLATE, 0.5 + 0.3 * Math.sin(x * 1600))), 'tail');
  for (const s of [1, -1]) { // лапки: цевка и пальцы
    const L = s > 0 ? 'lL' : 'lR'; add(paint(loft([[0.001, 0, 0, 0.0013, 0.0013], [-0.02, 0, 0, 0.0011, 0.0011]], 5).rotateX(-Math.PI / 2), 0x5d6670), L);
    for (const a of [-0.5, 0, 0.5, Math.PI]) add(paint(loft([[0, 0, 0, 0.0011, 0.0011], [0.007, 0, 0.0009, 0.0009, 0.0009], [0.0115, 0, -0.001, 0.0003, 0.0003]], 5).rotateY(a).translate(0, -0.0195, 0), 0x5d6670), L);
  }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  return rigidSkin(parts, { body: { pos: [0, 0, 0] }, head: { parent: 'body', pos: [0, 0.0285, 0.018] }, headB: { parent: 'head', pos: [0, -0.0285, -0.018] }, jaw: { parent: 'head', pos: [0, 0.0035, 0.015] }, wL: { parent: 'body', pos: [0.0195, 0.0115, 0.017] }, wR: { parent: 'body', pos: [-0.0195, 0.0115, 0.017] }, tail: { parent: 'body', pos: [0, 0.007, -0.046] }, lL: { pos: [0.0095, -0.018, 0.002] }, lR: { pos: [-0.0095, -0.018, 0.002] } }, mat);
}

export function createBird(ctx: Ctx, perches: BirdPerch[]) {
  const { mesh, bones: B } = build(), group = new THREE.Group(), bus = ctx.bus, SC = 1.55; group.name = 'bird'; group.add(mesh); group.scale.setScalar(SC); mesh.name = 'mejiro'; mesh.castShadow = false; mesh.userData.action = 'bird';
  const hit = new THREE.Vector3(); mesh.raycast = (r, out) => { if (!group.visible) return; hit.copy(group.position); if (r.ray.distanceSqToPoint(hit) < 0.03) { const p = r.ray.closestPointToPoint(hit, new THREE.Vector3()); out.push({ distance: r.ray.origin.distanceTo(p), point: p, object: mesh }); } };
  const S: BirdState = { state: 'away', t: rand(5, 14), x: 0, y: 0, z: 0, yaw: 0, fly: 0, ph: 0, perch: null, act: 'look', actT: 1, hop: 1, k: 0, dur: 1, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, cx: 0, cy: 0, cz: 0, sing: 0, note: 0, pitch: 0, roll: 0, hopYaw: 0, bob: 0 };
  const hy = { x: 0, v: 0 }, hp = { x: 0, v: 0 }, hr = { x: 0, v: 0 }, bp = { x: 0, v: 0 }, T = { hy: 0, hp: 0, hr: 0, bp: -0.35 }; let last = -1;
  const flyTo = (tx: number, ty: number, tz: number, arrive: boolean) => { S.state = arrive ? 'arrive' : 'leave'; S.k = 0; S.ax = S.x; S.ay = S.y; S.az = S.z; S.bx = tx; S.by = ty; S.bz = tz; const d = Math.hypot(tx - S.x, tz - S.z); S.dur = clamp(d / 3.6, 1.1, 5); S.cx = (S.x + tx) / 2 + rand(-1, 1); S.cz = (S.z + tz) / 2 + rand(-1, 1); S.cy = Math.max(S.y, ty) + 0.5 + d * 0.05; };
  const come = (n?: number) => { let i = n ?? Math.floor(Math.random() * perches.length); if (i === last && perches.length > 1) i = (i + 1) % perches.length; last = i; S.perch = perches[i]; const a = rand(-0.6, 0.6); S.x = S.perch.x + 6 * Math.sin(a) + 2; S.y = S.perch.y + 3.5; S.z = S.perch.z - 7; group.visible = true; flyTo(S.perch.x, S.perch.y, S.perch.z, true); };
  const leave = () => { flyTo(S.x + rand(-4, 5), S.y + rand(3.5, 5), S.z - rand(8, 11), false); };
  bus.on('pointer:tap', (e) => { if (S.state !== 'sit') return; const x = e.x ?? e.point?.x, z = e.z ?? e.point?.z; if (e.object === mesh || Math.hypot(x - S.x, z - S.z) < 1.3) leave(); });
  group.visible = false; const WINGS: [THREE.Bone, number][] = [[B.wL, 1], [B.wR, -1]];

  function sit(dt: number, t: number) {
    S.actT -= dt; S.t -= dt; S.k = damp(S.k, 0, 6, dt);
    if (S.actT < 0) {
      const r = Math.random();
      if (S.t < 0 || ctx.env.night > 0.55) { leave(); return; }
      if (r < 0.5) { S.act = 'look'; S.actT = rand(0.35, 1.5); T.hy = rand(-1.3, 1.3); T.hp = rand(-0.35, 0.35); T.hr = Math.random() < 0.3 ? rand(-0.5, 0.5) : 0; T.bp = rand(-0.5, -0.2); } else if (r < 0.66) { S.act = 'hop'; S.actT = 0.42; S.hop = 0; const p = S.perch!, dir = Math.random() < 0.5 ? 1 : -1, q = clamp((p.u || 0) + dir * rand(0.06, 0.16), -0.5, 0.5); S.ax = S.x; S.ay = S.y; S.az = S.z; S.bx = p.x + p.dx * q; S.by = p.y + (p.slope || 0) * q; S.bz = p.z + p.dz * q; p.u = q; S.hopYaw = S.yaw + (Math.random() < 0.4 ? rand(-1.4, 1.4) : rand(-0.3, 0.3)); } else if (r < 0.82) { S.act = 'preen'; S.actT = rand(2, 4); const s = Math.random() < 0.5 ? 1 : -1; T.hy = s * 1.7; T.hp = 0.75; T.hr = s * 0.4; T.bp = -0.15; } else { S.act = 'sing'; S.actT = rand(2, 3.4); T.hy = rand(-0.5, 0.5); T.hp = -0.45; T.hr = 0; T.bp = -0.6; S.note = 0.35; }
    }
    if (S.hop < 1) { S.hop = Math.min(1, S.hop + dt / 0.2); const h = S.hop; S.x = lerp(S.ax, S.bx, h); S.z = lerp(S.az, S.bz, h); S.y = lerp(S.ay, S.by, h) + Math.sin(h * Math.PI) * 0.035; S.yaw = lerp(S.yaw, S.hopYaw, h * 0.5); if (h >= 1) S.bob = 1; }
    S.bob = Math.max(0, S.bob - dt * 3.5);
    let jaw = 0, nib = 0;
    if (S.act === 'sing') { S.note -= dt; if (S.note < 0) { S.note = rand(1.0, 1.7); S.sing = 0.75; bus.emit('bird:sing', { x: S.x, y: S.y, z: S.z }); } S.sing = Math.max(0, S.sing - dt); if (S.sing > 0) jaw = 0.25 + 0.3 * Math.abs(Math.sin(t * 23) * Math.sin(t * 9.1)); }
    if (S.act === 'preen') nib = Math.sin(t * 21) * smoothstep(-0.2, 0.3, noise(t * 1.6, 5));
    spring(hy, T.hy, 26, dt); spring(hp, T.hp + nib * 0.12, 24, dt); spring(hr, T.hr, 18, dt); spring(bp, T.bp - Math.sin(S.bob * Math.PI) * 0.12, 12, dt); // голова — короткими рывками
    B.jaw.rotation.x = damp(B.jaw.rotation.x, jaw, 30, dt); B.body.rotation.set(bp.x + (S.sing > 0 ? Math.sin(t * 41) * 0.015 : 0), 0, S.act === 'preen' ? hy.x * 0.06 : 0);
    B.head.rotation.set(hp.x - bp.x * 0.85, hy.x, hr.x); B.tail.rotation.x = 0.12 + Math.sin(S.bob * Math.PI * 2) * 0.35 + (S.sing > 0 ? Math.sin(t * 23) * 0.05 : 0);
    const br = 1 + 0.018 * Math.sin(t * 7); B.body.scale.set(br, br, 1);
  }
  return {
    group, S, come, leave, tris: mesh.geometry.attributes.position.count / 3,
    /** Отладка: посадить сразу. act: look|preen|sing */
    debug(n = 0, act: BirdAct = 'look') { S.perch = perches[n]; last = n; S.x = S.perch.x; S.y = S.perch.y; S.z = S.perch.z; S.yaw = S.perch.yaw; group.visible = true; S.state = 'sit'; S.act = act; S.actT = 5; S.t = 60; S.fly = 0; if (act === 'preen') { T.hy = 1.7; T.hp = 0.75; T.hr = 0.4; } },
    update(dt: number, t: number) {
      if (S.state === 'away') { S.t -= dt; if (S.t < 0) { if (ctx.env.night < 0.25) come(); else S.t = 10; } return; }
      if (S.state === 'sit') { S.fly = damp(S.fly, 0, 14, dt); sit(dt, t); } else {
        S.k = Math.min(1, S.k + dt / S.dur); const arr = S.state === 'arrive', k = arr ? 1 - (1 - S.k) ** 1.9 : S.k ** 1.6, a = (1 - k) * (1 - k), b = 2 * k * (1 - k), c = k * k, ox = S.x, oy = S.y, oz = S.z;
        S.x = a * S.ax + b * S.cx + c * S.bx; S.y = a * S.ay + b * S.cy + c * S.by; S.z = a * S.az + b * S.cz + c * S.bz;
        const flap = noise(t * 1.3, 9) > -0.35 || S.k > 0.7 || S.k < 0.2 ? 1 : 0; S.y += (flap ? 0.02 : -0.03) * Math.sin(t * 9) * (1 - S.k) * S.k * 4; S.fly = damp(S.fly, flap ? 1 : 0.35, 12, dt); S.ph += dt * 85;
        const vx = S.x - ox, vz = S.z - oz, vy = S.y - oy, h = Math.hypot(vx, vz), er = h > 1e-5 ? wrapPi((arr && S.k > 0.93 ? S.perch!.yaw : Math.atan2(vx, vz)) - S.yaw) : 0; S.yaw += er * Math.min(1, dt * 8);
        const flare = arr ? smoothstep(0.75, 0.96, S.k) : smoothstep(0.12, 0, S.k); bp.x = damp(bp.x, -0.1 - Math.atan2(vy, h + 1e-5) * 0.5 - flare * 0.7, 9, dt); B.body.rotation.set(bp.x, 0, clamp(-er, -0.6, 0.6)); B.head.rotation.set(-bp.x * 0.8, 0, 0); B.tail.rotation.x = 0.05 + flare * 0.5; B.jaw.rotation.x = 0; hy.x = 0;
        if (S.k >= 1) { if (arr) { S.state = 'sit'; S.t = rand(16, 40); S.actT = 0.6; S.act = 'look'; S.bob = 1; S.perch!.u = 0; T.hy = 0; T.hp = 0; T.hr = 0; T.bp = -0.3; } else { S.state = 'away'; S.t = rand(18, 50); group.visible = false; return; } }
      }
      const f = S.fly, w = Math.sin(S.ph) * 1.0 * f;
      const wv = smoothstep(0.04, 0.35, f); for (const [w1, g] of WINGS) { w1.rotation.set(0, g * lerp(1.3, 0.12, wv), g * (0.15 + w), 'YXZ'); w1.scale.setScalar(Math.max(0.001, wv)); }
      const tuck = smoothstep(0.4, 0.9, f) * (S.state === 'arrive' && S.k > 0.8 ? 0 : 1); B.lL.rotation.x = B.lR.rotation.x = tuck * 1.3; const crouch = Math.sin(S.bob * Math.PI) * 0.004; B.body.position.y = -crouch;
      group.position.set(S.x, S.y + 0.0385 * SC, S.z); group.rotation.y = S.yaw;
    },
  };
}
