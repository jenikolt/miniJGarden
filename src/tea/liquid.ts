// tea/liquid.ts — чай в чашке: объём сохраняется, поверхность горизонтальна при любом наклоне и обрезана стенкой.
import * as THREE from 'three';
import type { Ctx, Vec2 } from '../core/types.ts';
import { clamp, lerp, tint } from '../core/kit.ts';
import { wet } from './warm.ts';
import type { Cup } from './ware.ts';

const ROWS = 24, COLS = 8, SLICES = 22;

export function makeLiquid(ctx: Ctx, cup: Cup) {
  const P: Vec2[] = cup.inner, y0 = P[0]![0], y1 = P[P.length - 1]![0], step = (y1 - y0) / (P.length - 1);
  const rAt = (y: number) => { const f = clamp((y - y0) / step, 0, P.length - 1.0001), i = Math.floor(f); return lerp(P[i]![1], P[i + 1]![1], f - i); };
  /** Объём под плоскостью ny·y − s·u = c (u — в сторону наклона). */
  const volume = (c: number, s: number, ny: number) => {
    let v = 0; const h = (y1 - y0) / SLICES;
    for (let i = 0; i < SLICES; i++) { const y = y0 + (i + 0.5) * h, r = rAt(y), k = clamp((ny * y - c) / (s * r), -1, 1); v += r * r * (Math.acos(k) - k * Math.sqrt(1 - k * k)); }
    return v * h;
  };
  const VFULL = volume(cup.full, 0.004, 1);
  /** Плоскость нужного объёма, но не выше кромки. */
  const solve = (level: number, s: number, ny: number) => {
    let a = ny * y0 - s * 0.06, b = ny * y1 + s * 0.06; const goal = VFULL * level;
    for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (volume(m, s, ny) < goal) a = m; else b = m; }
    return Math.min((a + b) / 2, ny * (y1 - 0.0012) - s * rAt(y1));
  };
  /** Наклон, при котором чай доходит до кромки, для доли чая 0..1. */
  const REACH = 16, reachT: number[] = [];
  for (let i = 0; i <= REACH; i++) {
    let a = 0.05, b = 1.5; const goal = VFULL * Math.max(i / REACH, 0.012);
    for (let k = 0; k < 14; k++) { const t = (a + b) / 2, s = Math.sin(t), ny = Math.cos(t); if (volume(ny * (y1 - 0.0012) - s * rAt(y1), s, ny) > goal) a = t; else b = t; }
    reachT.push((a + b) / 2);
  }
  const reach = (level: number) => { const f = clamp(level, 0, 0.9999) * REACH, i = Math.floor(f); return lerp(reachT[i]!, reachT[i + 1]!, f - i); };

  const nV = (ROWS + 1) * (COLS + 1), pos = new Float32Array(nV * 3), nor = new Float32Array(nV * 3), info = new Float32Array(nV * 4), index: number[] = [];
  for (let i = 0; i < ROWS; i++) for (let j = 0; j < COLS; j++) { const a = i * (COLS + 1) + j, b = a + COLS + 1; index.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(), aP = new THREE.BufferAttribute(pos, 3), aN = new THREE.BufferAttribute(nor, 3), aI = new THREE.BufferAttribute(info, 4);
  for (const a of [aP, aN, aI]) a.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', aP); g.setAttribute('normal', aN); tint(g, 0xffffff); g.setAttribute('aInfo', aI); g.setIndex(index);
  const uni = { uTime: ctx.env.uniforms.uTime, uAgit: { value: 0 }, uFroth: { value: 0 }, uHit: { value: new THREE.Vector2() }, uTu: { value: new THREE.Vector3(0, 0, 1) }, uTv: { value: new THREE.Vector3(1, 0, 0) } };
  const mat = wet(ctx, 'liquid', 0.07, (s) => {
    Object.assign(s.uniforms, uni);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aInfo; varying vec4 vInfo; uniform vec3 uTu, uTv; varying vec3 vTu, vTv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvInfo = aInfo; vTu = normalMatrix * uTu; vTv = normalMatrix * uTv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vInfo; varying vec3 vTu, vTv; uniform float uAgit, uFroth; uniform vec2 uHit;
vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
// Пузырьки: ячейки со случайным радиусом; x — кольцо, y — блик
vec2 froth(vec2 p, float cell, float amount) { vec2 g = p / cell, id = floor(g), f = fract(g); vec2 r = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 o = vec2(float(i), float(j)), h = h22(id + o); float R = 0.16 + 0.3 * h.y, on = step(h22(id + o + 7.0).x, amount);
    vec2 d = f - o - 0.2 - 0.6 * h; float l = length(d); r.x = max(r.x, on * (smoothstep(R, R * 0.86, l) * smoothstep(R * 0.45, R * 0.95, l))); r.y = max(r.y, on * smoothstep(R * 0.3, 0.0, length(d + R * 0.4))); } return r; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float dep = clamp(vInfo.z / 0.045, 0.0, 1.0); vec2 sp = vInfo.xy; float hit = length(sp - uHit);
diffuseColor.rgb = mix(vec3(0.60, 0.58, 0.25), vec3(0.235, 0.245, 0.052), pow(dep, 0.55));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66, 0.66, 0.36), smoothstep(0.9, 1.0, vInfo.w) * 0.55);
vec2 fr = froth(sp + vec2(0.0004, 0.0003) * sin(uTime * 1.3), 0.0036, uFroth * (0.25 + 0.55 * smoothstep(0.82, 0.97, vInfo.w) + 0.6 * smoothstep(0.016, 0.004, hit)));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.78, 0.55), fr.x * 0.6 + fr.y * 0.7);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec2 d = (sp - uHit) / max(hit, 1e-4); float w = sin(hit * 1500.0 - uTime * 42.0) * uAgit * smoothstep(0.045, 0.004, hit) * 0.42;
  vec2 slow = vec2(sin(sp.y * 190.0 + uTime * 2.3) + sin(sp.x * 130.0 - uTime * 1.7), sin(sp.x * 170.0 + uTime * 2.0) + sin(sp.y * 110.0 + uTime * 1.4)) * (0.006 + 0.03 * uAgit);
  vec2 gr = d * w + slow; normal = normalize(normal + (normalize(vTu) * gr.x + normalize(vTv) * gr.y)); }`);
  }); mat.side = THREE.DoubleSide; mat.envMapIntensity = 0.75;
  const mesh = new THREE.Mesh(g, mat); mesh.name = 'tea-liquid'; mesh.frustumCulled = false; mesh.visible = false; mesh.receiveShadow = true;

  const up = new THREE.Vector3(), q = new THREE.Quaternion();
  let last = -1, lx = 9, lz = 9;
  /** Пересчитать поверхность; возвращает высоту середины над дном чашки в её координатах. */
  function update(level: number, cupQ: THREE.Quaternion): void {
    mesh.visible = level > 0.004; if (!mesh.visible) { last = level; return; }
    up.set(0, 1, 0).applyQuaternion(q.copy(cupQ).invert());
    if (Math.abs(level - last) < 1e-5 && Math.abs(up.x - lx) + Math.abs(up.z - lz) < 1e-5) return;
    last = level; lx = up.x; lz = up.z;
    const flat = Math.hypot(up.x, up.z), s = Math.max(flat, 0.004), ny = Math.sqrt(1 - s * s), mx = flat > 1e-4 ? -up.x / flat : 0, mz = flat > 1e-4 ? -up.z / flat : 1;
    const c = solve(level, s, ny), yOf = (u: number) => (c + s * u) / ny;
    const inside = (u: number) => { const y = yOf(u); if (y < y0) return -1; const r = rAt(y); return r * r - u * u; };
    // отрезок u, лежащий внутри чашки: от точки внутри — к краям делением пополам
    let mid = 0; if (inside(0) <= 0) for (let i = 1; i < 60; i++) { const u = (i / 60) * 0.05; if (inside(u) > 0) { mid = u; break; } }
    const edge = (dir: number) => { let a = mid, b = mid + dir * 0.09; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (inside(m) > 0) a = m; else b = m; } return a; };
    const ua = edge(-1), ub = edge(1);
    uni.uTu.value.set(mx * ny, s, mz * ny); uni.uTv.value.set(mz, 0, -mx);
    for (let i = 0, k = 0; i <= ROWS; i++) {
      const u = lerp(ua, ub, 0.5 - 0.5 * Math.cos((i / ROWS) * Math.PI)), y = yOf(u), half = Math.sqrt(Math.max(inside(u), 0)) + 0.0004;
      for (let j = 0; j <= COLS; j++, k++) {
        const e = (j / COLS) * 2 - 1, v = Math.sin((e * Math.PI) / 2) * half, r = rAt(y);
        pos[k * 3] = mx * u + mz * v; pos[k * 3 + 1] = y; pos[k * 3 + 2] = mz * u - mx * v;
        nor[k * 3] = up.x; nor[k * 3 + 1] = up.y; nor[k * 3 + 2] = up.z;
        info[k * 4] = u / ny; info[k * 4 + 1] = v; info[k * 4 + 2] = y - y0; info[k * 4 + 3] = Math.min(1, Math.hypot(u, v) / r);
      }
    }
    aP.needsUpdate = aN.needsUpdate = aI.needsUpdate = true;
  }
  const heightCache = Array.from({ length: 17 }, (_, i) => solve(i / 16, 0.004, 1));
  return { mesh, uni, update, reach, /** Высота чая в стоящей чашке над её дном. */ heightAt(level: number) { const f = clamp(level, 0, 0.9999) * 16, i = Math.floor(f); return lerp(heightCache[i]!, heightCache[i + 1]!, f - i); } };
}
export type Liquid = ReturnType<typeof makeLiquid>;
