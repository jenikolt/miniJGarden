// decor/props/lanterns.ts — каменные, бумажные и напольные фонари: поочерёдное зажигание, живое пламя, ореолы, три источника света.
import type { Ctx, PointXZ } from '../../core/types.ts';
import * as THREE from 'three';
import { rng, damp, clamp, mat4, cyl, type Batch } from '../../core/kit.ts';
import { PLACES, HOUSE, heightAt } from '../../core/layout.ts';
import { partsOf, byMaterial, merge, plainGeo, hitBox, FALL } from './parts.ts';
import { windForce } from './physics.ts';

const N = 11;
const EAVE = HOUSE.eave, HANG_Z = EAVE.z - 0.13, HANG_Y = EAVE.y - 0.02, CH_SCALE = 1.18;
/** Центр пламени и радиус ореола. */
interface Lamp { cx: number; cy: number; cz: number; halo: number }
/** Пятно света на земле; без y ложится на рельеф. */
interface Pool { lamp: number; x: number; z: number; r: number; y?: number }
/** Подвесной тётин — маятник по двум осям. */
interface Swing { x: number; ax: number; az: number; vx: number; vz: number; yaw: number; ph: number }
type LitUniform = THREE.IUniform<Float32Array>;
export const CHOCHIN_X = [-10.1, -8.1, -6.1, -4.1, -2.1];

/** Бумага с собственной яркостью каждого фонаря: aLamp — номер, aGlow — высота внутри бумаги 0…1. */
function litPaper(ctx: Ctx, uLit: LitUniform) {
  const p = ctx.mats.get('paper');
  const m = new THREE.MeshStandardMaterial({ color: p.color ? p.color.clone() : 0xf6ecd6, map: p.map || null, roughness: 0.85, vertexColors: true, side: THREE.DoubleSide });
  m.name = 'paperLit';
  m.onBeforeCompile = (s) => {
    s.uniforms.uLit = uLit;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float aLamp, aGlow; uniform float uLit[${N}]; varying float vLit, vGlow;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = uLit[int(aLamp + 0.5)]; vGlow = aGlow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLit, vGlow;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float fk = (vGlow - 0.4) / 0.36, core = exp(-fk * fk);
        float facing = mix(0.45, 1.0, abs(dot(normalize(vViewPosition), normal)));
        totalEmissiveRadiance += diffuseColor.rgb * mix(vec3(1.0, 0.24, 0.04), vec3(1.0, 0.52, 0.16), core) * vLit * (0.3 + 0.95 * core) * facing;`);
  };
  return m;
}

function glowAttrs(geo: THREE.BufferGeometry, lamp: number) {
  const g = plainGeo(geo); g.computeBoundingBox();
  const { min, max } = g.boundingBox!, n = g.attributes.position.count, a = new Float32Array(n), h = new Float32Array(n);
  for (let i = 0; i < n; i++) { a[i] = lamp; h[i] = (g.attributes.position.getY(i) - min.y) / Math.max(0.001, max.y - min.y); }
  g.setAttribute('aGlow', new THREE.BufferAttribute(h, 1));
  if (lamp >= 0) g.setAttribute('aLamp', new THREE.BufferAttribute(a, 1));
  return g;
}

/** Ореолы: одна инстансная сетка плоскостей, всегда лицом к камере и чуть ближе к ней, чем сам фонарь. */
function makeHalos(lamps: Lamp[], uLit: LitUniform) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2);
  g.index = q.index; g.attributes.position = q.attributes.position;
  const c = new Float32Array(N * 4), id = new Float32Array(N);
  lamps.forEach((l, i) => { c.set([l.cx, l.cy, l.cz, l.halo], i * 4); id[i] = i; });
  g.setAttribute('aC', new THREE.InstancedBufferAttribute(c, 4)); g.setAttribute('aLamp', new THREE.InstancedBufferAttribute(id, 1));
  g.instanceCount = N;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uLit },
    vertexShader: `attribute vec4 aC; attribute float aLamp; uniform float uLit[${N}]; varying vec2 vP; varying float vL;
      void main(){ vP = position.xy; vL = uLit[int(aLamp + 0.5)]; vec4 v = viewMatrix * vec4(aC.xyz, 1.0); v.xyz -= normalize(v.xyz) * (aLamp > 6.5 ? 0.8 : 0.3); /* каменные: перед кромкой крыши, иначе ореол режет её пополам */ v.xy += position.xy * aC.w * (0.92 + 0.08 * vL);
      gl_Position = vL > 0.004 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: `varying vec2 vP; varying float vL;
      void main(){ float r = length(vP); if (r > 1.0) discard; float a = pow(1.0 - r, 2.6) * 0.42 + exp(-r * r * 38.0) * 0.16; gl_FragColor = vec4(vec3(1.0, 0.56, 0.22) * a * vL, 1.0); }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.name = 'lantern:halo';
  return mesh;
}

/** Тёплые пятна на земле (там, где нет настоящего источника) — сетка повторяет рельеф. */
function makePools(list: Pool[], uLit: LitUniform) {
  const geos = list.map(({ lamp, x, z, r, y }) => {
    const g = new THREE.PlaneGeometry(2, 2, 14, 14), p = g.attributes.position, id = new Float32Array(p.count).fill(lamp);
    for (let i = 0; i < p.count; i++) { const px = x + p.getX(i) * r, pz = z - p.getY(i) * r; p.setXYZ(i, px, y ?? heightAt(px, pz) + 0.035, pz); }
    g.setAttribute('aLamp', new THREE.BufferAttribute(id, 1));
    return g;
  });
  const g = mergePools(geos);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { uLit },
    vertexShader: `attribute float aLamp; uniform float uLit[${N}]; varying vec2 vP; varying float vL; void main(){ vP = uv * 2.0 - 1.0; vL = uLit[int(aLamp + 0.5)]; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vP; varying float vL; void main(){ float r = length(vP); if (r > 1.0) discard; float a = pow(1.0 - r, 1.9); gl_FragColor = vec4(vec3(0.62, 0.3, 0.09) * a * vL * 0.55, 1.0); }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 3; mesh.name = 'lantern:pool'; mesh.matrixAutoUpdate = false;
  return mesh;
}
function mergePools(geos: THREE.BufferGeometry[]) {
  const n = geos.reduce((s, g) => s + g.attributes.position.count, 0), out = new THREE.BufferGeometry(), idx = [];
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), id = new Float32Array(n); let o = 0;
  for (const g of geos) { pos.set(g.attributes.position.array, o * 3); uv.set(g.attributes.uv.array, o * 2); id.set(g.attributes.aLamp.array, o); for (const i of g.index!.array) idx.push(i + o); o += g.attributes.position.count; }
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); out.setAttribute('aLamp', new THREE.BufferAttribute(id, 1)); out.setIndex(idx);
  return out;
}

export function createLanterns(ctx: Ctx, batch: Batch) {
  const group = new THREE.Group(); group.name = 'lanterns';
  const uLit = { value: new Float32Array(N) }, R = rng(71), paper = litPaper(ctx, uLit);
  const lamps: Lamp[] = [], still: THREE.BufferGeometry[] = [];

  // --- неподвижные: андоны и каменные ---
  const place = (id: number, model: 'andon' | 'toro_kasuga' | 'toro_yukimi', x: number, z: number, y: number, ry: number, halo: number, scale = 1) => {
    const m = mat4(x, y, z, 0, ry, 0, scale); let box: THREE.Box3 | null = null;
    for (const p of partsOf(ctx, model, FALL[model])) {
      if (p.mat !== 'paper') { batch.add(p.geo, p.mat, m); continue; }
      const g = glowAttrs(p.geo, id).applyMatrix4(m); g.computeBoundingBox(); box = box ? box.union(g.boundingBox!) : g.boundingBox!.clone(); still.push(g);
    }
    const c = box ? box.getCenter(new THREE.Vector3()) : new THREE.Vector3(x, y + 0.5, z);
    lamps[id] = { cx: c.x, cy: c.y, cz: c.z, halo };
    const h = model === 'toro_kasuga' ? 1.6 : model === 'toro_yukimi' ? 0.95 : 0.6, w = model === 'andon' ? 0.4 : 0.75;
    group.add(hitBox(w, h * scale, w, x, y + (h * scale) / 2, z, 'lantern', id));
  };
  const Y = HOUSE.engawa.y, ground = (p: PointXZ) => heightAt(p.x, p.z) - 0.03;
  place(0, 'andon', -8.35, -3.2, Y, 0.12, 0.85);
  place(6, 'andon', -2.35, -3.22, Y, -0.2, 0.85);
  place(7, 'toro_kasuga', PLACES.toroPath.x, PLACES.toroPath.z, ground(PLACES.toroPath), 0.3, 1.25);
  place(8, 'toro_yukimi', PLACES.toroPond.x, PLACES.toroPond.z, ground(PLACES.toroPond), 0.5, 1.05);
  place(9, 'toro_kasuga', PLACES.toroMound.x, PLACES.toroMound.z, ground(PLACES.toroMound), -0.2, 1.1, 0.88);
  place(10, 'toro_yukimi', PLACES.toroPine.x, PLACES.toroPine.z, ground(PLACES.toroPine), -0.4, 1.05, 0.95);
  const stillMesh = new THREE.Mesh(mergeLit(still), paper); stillMesh.name = 'lantern:paper'; stillMesh.matrixAutoUpdate = false; group.add(stillMesh);

  // --- подвесные тётин ---
  const parts = partsOf(ctx, 'chochin', FALL.chochin), swing: Swing[] = [], meshes: THREE.InstancedMesh[] = [];
  CHOCHIN_X.forEach((x, i) => {
    swing.push({ x, ax: 0, az: 0, vx: 0, vz: 0, yaw: R.range(-3, 3), ph: R.range(0, 9) });
    lamps[1 + i] = { cx: x, cy: HANG_Y - 0.21 * CH_SCALE, cz: HANG_Z, halo: 0.8 };
    batch.add(cyl(0.006, 0.006, 0.16, 5), 'metal', mat4(x, HANG_Y + 0.075, HANG_Z));
    group.add(hitBox(0.42, 0.55, 0.42, x, HANG_Y - 0.24, HANG_Z, 'lantern', 1 + i));
  });
  for (const [mat, geo] of byMaterial(parts)) {
    let g = geo;
    if (mat === 'paper') { g = glowAttrs(geo, -1); g.setAttribute('aLamp', new THREE.InstancedBufferAttribute(new Float32Array([1, 2, 3, 4, 5]), 1)); }
    const mesh = new THREE.InstancedMesh(g, mat === 'paper' ? paper : ctx.mats.get(mat), swing.length);
    mesh.frustumCulled = false; mesh.receiveShadow = false; mesh.name = 'chochin:' + mat; meshes.push(mesh); group.add(mesh);
  }

  group.add(makeHalos(lamps, uLit));
  const T = PLACES;
  group.add(makePools([
    { lamp: 0, x: -8.35, z: -3.0, r: 0.62, y: Y + 0.014 }, { lamp: 6, x: -2.35, z: -3.0, r: 0.62, y: Y + 0.014 },
    { lamp: 9, x: T.toroMound.x, z: T.toroMound.z, r: 1.7 }, { lamp: 10, x: T.toroPine.x, z: T.toroPine.z, r: 1.6 },
  ], uLit));

  // --- три настоящих источника ---
  const light = (x: number, y: number, z: number, power: number, dist: number, color = 0xffa04e) => { const l = new THREE.PointLight(color, 0, dist, 1.7); l.position.set(x, y, z); l.userData.power = power; group.add(l); return l; };
  const lHouse = light(-6.1, 1.7, -0.95, 10, 9);
  const lSand = light(lamps[7].cx - 0.34, lamps[7].cy - 0.12, lamps[7].cz + 0.36, 11, 10);
  const lPond = light(lamps[8].cx, lamps[8].cy - 0.1, lamps[8].cz, 5, 6.5);

  // --- состояние пламени ---
  const flame = lamps.map((l, i) => ({ on: ctx.env.lantern > 0.3, wait: -1, next: false, age: 9, level: 0, ph: R.range(0, 50), gain: i >= 1 && i <= 5 ? 1 : i === 0 || i === 6 ? 0.85 : 1.15 }));
  flame.forEach((f) => { f.level = f.on ? 1 : 0; });
  const ORDER = [0, 6, 1, 2, 3, 4, 5, 7, 9, 8, 10];
  const queue = (on: boolean) => { let t = 0.25; for (const i of ORDER) { const f = flame[i]; if (f.on !== on) { f.wait = t; f.next = on; t += on ? R.range(0.4, 0.9) : R.range(0.2, 0.5); } else f.wait = -1; } };
  const set = (i: number, on: boolean) => { const f = flame[i], l = lamps[i]; f.on = on; f.age = 0; f.wait = -1; if (on) ctx.bus.emit('lantern:lit', { x: l.cx, y: l.cy, z: l.cz, index: i }); };
  ctx.bus.on('lanterns:on', () => queue(true)); ctx.bus.on('lanterns:off', () => queue(false));

  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'XZY'), _p = new THREE.Vector3(), _s = new THREE.Vector3(CH_SCALE, CH_SCALE, CH_SCALE);
  function update(dt: number, t: number) {
    const w = ctx.env.wind, lit = uLit.value;
    for (let i = 0; i < N; i++) {
      const f = flame[i];
      if (f.wait >= 0 && (f.wait -= dt) < 0) set(i, f.next);
      f.age += dt;
      // спичка: вспышка, провал, медленное разгорание
      const target = !f.on ? 0 : f.age < 0.22 ? 0.55 : f.age < 0.6 ? 0.22 : clamp(0.3 + (f.age - 0.6) * 0.42);
      f.level = damp(f.level, target, f.age < 0.22 ? 16 : f.on ? 5 : 3.5, dt);
      const breeze = 0.35 + w.strength, fl = 0.05 * Math.sin(t * 7.3 + f.ph) * Math.sin(t * 2.1 + f.ph * 2) + 0.035 * Math.sin(t * 13.7 + f.ph * 3) + 0.05 * Math.sin(t * 1.13 + f.ph);
      lit[i] = f.level < 0.002 ? 0 : f.level * f.gain * (1 + fl * breeze * 1.4);
    }
    lHouse.intensity = lHouse.userData.power * (lit[1] + lit[2] + lit[3] + lit[4] + lit[5]) * 0.2;
    lSand.intensity = lSand.userData.power * lit[7]; lPond.intensity = lPond.userData.power * lit[8];

    const h = Math.min(dt, 0.05);
    for (let i = 0; i < swing.length; i++) {
      const s = swing[i], f = windForce(w.strength, t, s.ph), g = windForce(w.strength, t * 0.9, s.ph + 3);
      s.vx += (-26 * s.ax - 1.1 * s.vx + f * w.x * 3.4) * h; s.vz += (-26 * s.az - 1.1 * s.vz + (f * w.z + (g - f) * 0.25) * 3.4) * h;
      s.ax += s.vx * h; s.az += s.vz * h;
      _e.set(-s.az, s.yaw + 0.12 * Math.sin(t * 0.7 + s.ph), s.ax);
      _m.compose(_p.set(s.x, HANG_Y, HANG_Z), _q.setFromEuler(_e), _s);
      for (const m of meshes) m.setMatrixAt(i, _m);
    }
    for (const m of meshes) m.instanceMatrix.needsUpdate = true;
  }
  return {
    group, update, lamps,
    tap(i: number) { const f = flame[i]; if (!f) return; set(i, !(f.wait >= 0 ? f.next : f.on)); const s = swing[i - 1]; if (s) { s.vx += 0.9; s.vz -= 0.7; } },
    isLit: (i: number) => flame[i].on,
  };
}

/** Слияние светящихся деталей с атрибутами aLamp/aGlow. */
function mergeLit(list: THREE.BufferGeometry[]) {
  const g = merge(list), a = [], h = [];
  for (const x of list) { a.push(...x.attributes.aLamp.array); h.push(...x.attributes.aGlow.array); }
  g.setAttribute('aLamp', new THREE.Float32BufferAttribute(a, 1)); g.setAttribute('aGlow', new THREE.Float32BufferAttribute(h, 1));
  return g;
}
