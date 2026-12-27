// sand/stones.ts — камни: модели, вес, падение, столкновения, скольжение по песку, зелень на камнях.
import type { Ctx, Green, GreenData, GreenKind, Stone, StoneData, StoneKind, Vec3 } from '../core/types.ts';
import * as THREE from 'three';
import { SAND } from '../core/layout.ts';
import type { Dust } from './surface.ts';
import type { SandField } from './field.ts';
import { clamp, damp, rng, tint, boxUV, isMesh } from '../core/kit.ts';
import { KIND_SIZE } from '../core/stone-kinds.ts';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const MODELS: Record<StoneKind, string[]> = { tall: ['rock_tall_1', 'rock_tall_2'], low: ['rock_low_1', 'rock_low_2', 'rock_low_3'], flat: ['rock_flat_1', 'rock_flat_2'], arch: ['rock_arch_1'], pebble: ['pebble_1', 'pebble_2', 'pebble_3', 'pebble_4'] };
const SHAPE: Record<StoneKind, Vec3> = { tall: [0.62, 1, 0.55], low: [1, 0.45, 0.7], flat: [0.9, 0.24, 0.75], arch: [0.8, 0.7, 0.55], pebble: [0.22, 0.13, 0.18] };
const MAX_STONES = 40, MAX_BUSH = 4;

function fallbackRock(kind: StoneKind, seed: number, mat: THREE.Material) {
  const r = rng(seed * 977 + 13), [w, h, d] = SHAPE[kind];
  const g = mergeVertices(new THREE.IcosahedronGeometry(0.5, 2).deleteAttribute('normal').deleteAttribute('uv')), p = g.attributes.position, cuts = Array.from({ length: 9 }, (): [THREE.Vector3, number] => [new THREE.Vector3(r() - 0.5, r() - 0.35, r() - 0.5).normalize(), 0.3 + r() * 0.15]), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); for (const [n, c] of cuts) { const q = v.dot(n) - c; if (q > 0) v.addScaledVector(n, -q); } p.setXYZ(i, v.x * w * 1.15, Math.max(0, v.y + 0.38) * h * 1.2, v.z * d * 1.15); }
  g.computeVertexNormals(); boxUV(g); tint(g, 0xffffff);
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
}

/** Образец модели: общий объект и контур у земли. */
interface Template { obj: THREE.Object3D; rx: number; rz: number; h: number }
export type Stones = ReturnType<typeof createStones>;

export function createStones(ctx: Ctx, field: SandField, dust: Dust) {
  const group = new THREE.Group(); group.name = 'stones';
  const list: Stone[] = [], cache = new Map<string, Template>(); let nextId = 1;
  const box = new THREE.Box3(), v = new THREE.Vector3();

  function template(kind: StoneKind, variant: number): Template & { key: string; variant: number } {
    const names = MODELS[kind], n = ((variant % names.length) + names.length) % names.length, key = names[n]!;
    let made = cache.get(key);
    if (!made) {
      const obj = ctx.models?.get(key) || fallbackRock(kind, n + kind.length, ctx.mats.get(n % 2 ? 'stoneMoss' : 'stone'));
      obj.updateMatrixWorld(true); box.setFromObject(obj);
      // Контур у земли: только вершины нижней трети
      let mx = 0.02, mz = 0.02; const lim = box.min.y + (box.max.y - box.min.y) * 0.35;
      obj.traverse((o) => { if (isMesh(o)) { const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (v.y < lim) { mx = Math.max(mx, Math.abs(v.x)); mz = Math.max(mz, Math.abs(v.z)); } } } });
      cache.set(key, (made = { obj, rx: mx * 0.96, rz: mz * 0.96, h: box.max.y }));
    }
    return { key, variant: n, ...made };
  }
  function resize(st: Stone) {
    const t = template(st.kind, st.variant);
    st.rx = t.rx * st.scale; st.rz = t.rz * st.scale; st.r = (st.rx + st.rz) / 2; st.h = t.h * st.scale;
    st.size = clamp(KIND_SIZE[st.kind] * st.scale); st.mass = st.rx * st.rz * st.h * 60 + 0.02;
    st.body.scale.setScalar(st.scale);
  }
  function add({ kind = 'low', variant = 0, x = SAND.cx, z = SAND.cz, rot = 0, scale = 1, bushes = [], id }: StoneData, held = false): Stone | null {
    if (list.length >= MAX_STONES) return null;
    const t = template(kind, variant), obj = new THREE.Group(), body = new THREE.Group();
    const model = t.obj.clone(true); body.add(model); obj.add(body); group.add(obj);
    const st: Stone = { id: id ?? nextId, kind, variant: t.variant, model: t.key, x, z, rot, scale, bushes: [], obj, body, state: held ? 'held' : 'rest', y: held ? 0.5 : 0, vy: 0, vx: 0, vz: 0, tx: x, tz: z, tiltX: 0, tiltZ: 0, wX: 0, wZ: 0, trail: 0,
      rx: 0, rz: 0, r: 0, h: 0, size: 0, mass: 0, bounced: false, bumpT: 0, ringN: 0 };
    nextId = Math.max(nextId, st.id) + 1;
    obj.userData.stone = st; resize(st); list.push(st);
    for (const b of bushes) addBush(st, b.kind, b);
    pose(st); ctx.shadowsDirty = true; field.statsDirty = true;
    return st;
  }
  function pose(st: Stone) {
    st.obj.position.set(st.x, SAND.y - 0.035 * Math.min(1, st.h * 2) + st.y, st.z);
    st.obj.rotation.set(st.tiltX, st.rot, st.tiltZ, 'YXZ');
  }
  function remove(st: Stone) {
    const i = list.indexOf(st); if (i < 0) return;
    list.splice(i, 1); group.remove(st.obj); field.statsDirty = true; ctx.shadowsDirty = true;
  }
  function addBush(st: Stone, kind: GreenKind, data: Partial<GreenData> & { fresh?: boolean } = {}): Green | null {
    if (st.bushes.length >= MAX_BUSH) return null;
    const seed = data.seed ?? 1 + Math.floor(Math.random() * 9999), make = ctx.parts.flora?.makeBush;
    let o = make?.(kind, seed);
    if (!o) { o = new THREE.Mesh(tint(new THREE.IcosahedronGeometry(0.1, 1), 0xffffff), ctx.mats.get('moss')); o.castShadow = true; }
    const angle = data.angle ?? Math.random() * 6.283, s = data.s ?? 0.85 + Math.random() * 0.35;
    const b = { kind, seed, angle, s, y: data.y ?? 0, k: data.k ?? 1.02, obj: o, grow: data.fresh ? 0 : 1 };
    st.bushes.push(b); st.obj.add(o); poseBush(st, b); ctx.shadowsDirty = true; return b;
  }
  function poseBush(st: Stone, b: Green) {
    const e = b.grow, s = b.s * (1 - Math.exp(-4 * e) * Math.cos(e * 9)) * (0.75 + 0.25 * Math.min(1.3, st.scale));
    b.obj.position.set(Math.cos(b.angle) * st.rx * b.k, b.y + 0.02, Math.sin(b.angle) * st.rz * b.k);
    b.obj.rotation.y = b.seed; b.obj.scale.setScalar(Math.max(0.001, e >= 1 ? b.s * (0.75 + 0.25 * Math.min(1.3, st.scale)) : s));
  }
  const limit = (st: Stone) => {
    const m = 0.06, x0 = SAND.x0 + st.r + m, x1 = SAND.x1 - st.r - m, z0 = SAND.z0 + st.r + m, z1 = SAND.z1 - st.r - m;
    let hit = 0;
    if (st.x < x0) { st.x = x0; hit = Math.abs(st.vx); st.vx = Math.abs(st.vx) * 0.25; } else if (st.x > x1) { st.x = x1; hit = Math.abs(st.vx); st.vx = -Math.abs(st.vx) * 0.25; }
    if (st.z < z0) { st.z = z0; hit = Math.max(hit, Math.abs(st.vz)); st.vz = Math.abs(st.vz) * 0.25; } else if (st.z > z1) { st.z = z1; hit = Math.max(hit, Math.abs(st.vz)); st.vz = -Math.abs(st.vz) * 0.25; }
    return hit;
  };
  function lift(st: Stone) {
    if (st.state === 'held') return;
    st.state = 'held'; st.tx = st.x; st.tz = st.z; st.vy = 0;
    ctx.bus.emit('stone:lift', { size: st.size, x: st.x, z: st.z, id: st.id }); field.statsDirty = true;
  }
  function drop(st: Stone) { if (st.state === 'held') { st.state = 'fall'; const m = st.kind === 'pebble' ? 2.2 : 0.7, l = Math.hypot(st.vx, st.vz); if (l > m) { st.vx *= m / l; st.vz *= m / l; } } }

  function update(dt: number) {
    let moving = false;
    for (const st of list) {
      const heavy = clamp(st.mass / 6, 0.05, 1);
      if (st.state === 'held') {
        moving = true;
        const k = 90 - 45 * heavy, c = 2 * Math.sqrt(k) * 0.92; // чем тяжелее, тем ленивее тянется
        const ax = (st.tx - st.x) * k - st.vx * c, az = (st.tz - st.z) * k - st.vz * c;
        st.vx += ax * dt; st.vz += az * dt; st.x += st.vx * dt; st.z += st.vz * dt; limit(st);
        st.y = damp(st.y, 0.42 - 0.12 * heavy, 9 - 4 * heavy, dt);
        st.tiltZ = damp(st.tiltZ, clamp(-st.vx * 0.09, -0.3, 0.3), 8, dt); st.tiltX = damp(st.tiltX, clamp(st.vz * 0.09, -0.3, 0.3), 8, dt);
        pose(st); continue;
      }
      if (st.state === 'fall') {
        moving = true;
        st.vy -= 9.8 * dt; st.y += st.vy * dt; st.x += st.vx * dt; st.z += st.vz * dt; limit(st);
        if (st.y <= 0) {
          const hit = clamp(-st.vy / 3.2); st.y = 0;
          if (-st.vy > 1.4 && !st.bounced) { st.vy *= -0.12; st.bounced = true; } else { st.vy = 0; st.state = 'rest'; st.bounced = false; }
          if (hit > 0.25) {
            field.imprint(st, clamp(hit * (0.4 + heavy))); dust.puff(st.x, st.z, Math.round(6 + 26 * heavy), 0.35 + 0.6 * heavy, st.r);
            st.wX += (Math.random() - 0.5) * 1.6 * hit; st.wZ += (Math.random() - 0.5) * 1.6 * hit;
            ctx.bus.emit('stone:place', { size: st.size, x: st.x, z: st.z, id: st.id });
          }
        }
      }
      const speed = Math.hypot(st.vx, st.vz);
      if (st.state === 'rest' && speed > 0) { // скольжение: трение песка, след
        moving = true; const mu = (st.kind === 'pebble' ? 2.6 : 5.5) * dt, f = Math.max(0, speed - mu) / speed;
        st.vx *= f; st.vz *= f; st.x += st.vx * dt; st.z += st.vz * dt; st.trail += speed * dt;
        const hit = limit(st); if (hit > 0.35) ctx.bus.emit('stone:bump', { power: clamp(hit / 2), x: st.x, z: st.z });
        if (st.kind === 'pebble') st.rot += speed * dt * 3;
        if (st.trail > 0.05) { st.trail = 0; field.imprint(st, 0.12); }
        if (f === 0) { st.vx = st.vz = 0; field.imprint(st, 0.25); }
      }
      if (st.tiltX || st.tiltZ || st.wX || st.wZ) { // затухающее покачивание при посадке
        st.wX += (-st.tiltX * 160 - st.wX * 13) * dt; st.wZ += (-st.tiltZ * 160 - st.wZ * 13) * dt; st.tiltX += st.wX * dt; st.tiltZ += st.wZ * dt; moving = true;
        if (Math.abs(st.tiltX) + Math.abs(st.tiltZ) < 0.0015 && Math.abs(st.wX) + Math.abs(st.wZ) < 0.02) st.tiltX = st.tiltZ = st.wX = st.wZ = 0;
      }
      for (const b of st.bushes) if (b.grow < 1) { b.grow = Math.min(1, b.grow + dt * 1.1); poseBush(st, b); moving = true; }
      pose(st);
    }
    // Столкновения лежащих камней: раздвигаются по массе и толкают друг друга
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j]; if (a.state === 'held' || b.state === 'held' || a.y > 0.12 || b.y > 0.12) continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), need = (a.r + b.r) * 0.93; if (d >= need) continue;
      // Центры совпали: направление берём запасное, а глубину пересечения считаем по настоящему расстоянию
      const same = d < 1e-3, nx = same ? 1 : dx / d, nz = same ? 0 : dz / d, pen = need - d, wa = b.mass / (a.mass + b.mass), push = Math.min(pen, 1.6 * dt), kick = Math.min(1.1, pen * 7);
      a.x -= nx * push * wa; a.z -= nz * push * wa; b.x += nx * push * (1 - wa); b.z += nz * push * (1 - wa); limit(a); limit(b);
      const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
      if (rel < kick * 0.6) { const imp = kick - rel; a.vx -= nx * imp * wa; a.vz -= nz * imp * wa; b.vx += nx * imp * (1 - wa); b.vz += nz * imp * (1 - wa); }
      if (!a.bumpT || performance.now() - a.bumpT > 260) { a.bumpT = performance.now(); ctx.bus.emit('stone:bump', { power: clamp(0.25 + pen * 3), x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }); }
      moving = true;
    }
    if (moving) { ctx.shadowsDirty = true; field.statsDirty = true; }
    return moving;
  }
  return {
    group, list, add, remove, lift, drop, addBush, resize, pose, update, template,
    get full() { return list.length >= MAX_STONES; },
    clear() { while (list.length) remove(list[0]!); },
    setBushes: (st: Stone) => st.bushes.forEach((b) => poseBush(st, b)),
    clearBushes(st: Stone) { st.bushes.forEach((b) => st.obj.remove(b.obj)); st.bushes.length = 0; ctx.shadowsDirty = true; },
    /** Ближайший камень к точке земли (с запасом pad). */
    near(x: number, z: number, pad = 0.12): Stone | null { let best: Stone | null = null, bd = pad; for (const s of list) { const d = Math.hypot(s.x - x, s.z - z) - s.r; if (d < bd) { bd = d; best = s; } } return best; },
    save: (): StoneData[] => list.map((s) => ({ id: s.id, kind: s.kind, variant: s.variant, x: +s.x.toFixed(3), z: +s.z.toFixed(3), rot: +s.rot.toFixed(3), scale: +s.scale.toFixed(3), bushes: s.bushes.map(({ kind, seed, angle, s: sc, y, k }) => ({ kind, seed, angle, s: sc, y, k })) })),
  };
}
