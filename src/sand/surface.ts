// sand/surface.ts — вид песка: нормали и самозатенение борозд считаются в шейдере из карты высот.
import type { SandField } from './field.ts';
import type { Ctx } from '../core/types.ts';
import * as THREE from 'three';
import { SAND } from '../core/layout.ts';

export function createSurface(ctx: Ctx, field: SandField) {
  const geo = new THREE.PlaneGeometry(SAND.w, SAND.d, 1, 1).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0 });
  mat.name = 'sand';
  const u = {
    tH: { value: field.texture }, uSize: { value: new THREE.Vector2(SAND.w, SAND.d) }, uCell: { value: new THREE.Vector2(1 / field.w, 1 / field.h) },
    uMeter: { value: field.cell }, uSun: { value: ctx.env.sunDir }, uNight: ctx.env.uniforms.uNight,
  };
  const steps = ctx.quality.mobile ? 5 : 9;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSand; varying vec3 vSandW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSand = vec2(uv.x, 1.0 - uv.y); vSandW = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vSand; varying vec3 vSandW;
uniform sampler2D tH; uniform vec2 uSize, uCell; uniform float uMeter, uNight; uniform vec3 uSun;
float sh(vec2 p){ return texture2D(tH, p).r; }
float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hash21(i), hash21(i+vec2(1,0)), f.x), mix(hash21(i+vec2(0,1)), hash21(i+vec2(1,1)), f.x), f.y); }
float sandShadow(vec2 p, float h0){
  vec2 dir = uSun.xz / max(uSun.y, 0.22) ; // смещение по земле на 1 м высоты
  float occ = 0.0, top = 0.045;
  float j = hash21(gl_FragCoord.xy);
  for (int i = 0; i < ${steps}; i++) { float t = (float(i) + 0.35 + 0.65 * j) / float(${steps}); t *= t; float y = t * top; vec2 q = p + dir * y / uSize; occ = max(occ, (sh(q) - h0 - y) * 260.0); }
  return 1.0 - clamp(occ, 0.0, 1.0);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec2 c1 = uCell * 1.0; float h0 = sh(vSand);
float hx = sh(vSand + vec2(c1.x, 0.0)) - sh(vSand - vec2(c1.x, 0.0)), hz = sh(vSand + vec2(0.0, c1.y)) - sh(vSand - vec2(0.0, c1.y));
vec2 c4 = uCell * 5.0; float around = 0.25 * (sh(vSand + vec2(c4.x,0.0)) + sh(vSand - vec2(c4.x,0.0)) + sh(vSand + vec2(0.0,c4.y)) + sh(vSand - vec2(0.0,c4.y)));
vec2 wp = vSandW.xz; float px = length(fwidth(wp));
float fine = 1.0 - smoothstep(0.002, 0.012, px);
float g1 = hash21(floor(wp * 420.0)), g2 = hash21(floor(wp * 260.0) + 17.0);
float macro = vnoise(wp * 0.9) * 0.6 + vnoise(wp * 3.1) * 0.4;
vec3 sandCol = mix(vec3(0.63, 0.575, 0.485), vec3(0.72, 0.675, 0.59), macro);
sandCol *= 1.0 + fine * (g1 - 0.5) * 0.24; sandCol = mix(sandCol, vec3(0.30, 0.27, 0.24), fine * step(0.94, g2) * 0.55); sandCol = mix(sandCol, vec3(0.9, 0.87, 0.8), fine * step(g2, 0.05) * 0.5);
float ao = clamp(1.0 + (h0 - around) * 17.0, 0.6, 1.1); float damp = smoothstep(-0.008, -0.034, h0);
sandCol *= ao * mix(1.0, 0.8, damp);
sandCol *= mix(vec3(1.0), vec3(0.74, 0.70, 0.62), uNight); // ночью песок не спорит с фонарями
diffuseColor.rgb = sandCol;`)
      .replace('#include <normal_fragment_maps>', `
vec3 nW = normalize(vec3(-hx / (2.0 * uMeter) * 1.15 + fine * (g1 - 0.5) * 0.28, 1.0, -hz / (2.0 * uMeter) * 1.15 + fine * (g2 - 0.5) * 0.28));
normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
float relief = sandShadow(vSand, h0); reflectedLight.directDiffuse *= mix(1.0, relief, 0.72 - 0.35 * uNight);`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= clamp(ao, 0.55, 1.0);');
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(SAND.cx, SAND.y, SAND.cz); mesh.receiveShadow = true; mesh.name = 'sand';
  return mesh;
}

/** Пылинки: общий пул Points для ударов и грабель. */
export type Dust = ReturnType<typeof createDust>;
export function createDust(ctx: Ctx, max = 160) {
  const pos = new Float32Array(max * 3).fill(-99), life = new Float32Array(max), vel = new Float32Array(max * 3), size = new Float32Array(max);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aLife', new THREE.BufferAttribute(life, 1)); g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uScale: { value: 800 }, uNight: ctx.env.uniforms.uNight },
    vertexShader: 'attribute float aLife, aSize; varying float vL; uniform float uScale; void main(){ vL = aLife; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aLife > 0.0 ? aSize * (1.6 - aLife) * uScale / -mv.z : 0.0; }',
    fragmentShader: 'varying float vL; uniform float uNight; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.1, d) * vL * 0.34; gl_FragColor = vec4(mix(vec3(0.72,0.65,0.54), vec3(0.16,0.18,0.24), uNight), a);\n#include <colorspace_fragment>\n}',
  });
  const points = new THREE.Points(g, mat); points.frustumCulled = false; points.visible = false;
  let head = 0, alive = 0;
  return {
    points,
    puff(x: number, z: number, n: number, power: number, radius = 0.1) {
      for (let q = 0; q < n; q++) {
        const i = (head = (head + 1) % max), a = Math.random() * 6.283, r = radius * (0.8 + Math.random() * 0.4), s = power * (0.3 + Math.random() * 0.7);
        pos[i * 3] = x + Math.cos(a) * r; pos[i * 3 + 1] = SAND.y + 0.02; pos[i * 3 + 2] = z + Math.sin(a) * r;
        vel[i * 3] = Math.cos(a) * s; vel[i * 3 + 1] = s * (0.35 + Math.random() * 0.5); vel[i * 3 + 2] = Math.sin(a) * s; life[i] = 0.7 + Math.random() * 0.3; size[i] = 0.05 + 0.13 * Math.random() * power;
      }
      alive = 1.6; points.visible = true;
    },
    update(dt: number) {
      if (alive <= 0) return; alive -= dt; const w = ctx.env.wind, k = Math.exp(-3.2 * dt);
      mat.uniforms.uScale.value = ctx.renderer.domElement.height / (2 * Math.tan((ctx.camera.fov * Math.PI) / 360));
      for (let i = 0; i < max; i++) { if (life[i] <= 0) continue; life[i] = Math.max(0, life[i] - dt * 0.75); for (let a = 0; a < 3; a++) { vel[i * 3 + a] *= k; pos[i * 3 + a] += vel[i * 3 + a] * dt; } pos[i * 3] += w.x * w.strength * dt * 0.5; pos[i * 3 + 2] += w.z * w.strength * dt * 0.5; }
      g.attributes.position.needsUpdate = g.attributes.aLife.needsUpdate = g.attributes.aSize.needsUpdate = true;
      if (alive <= 0) points.visible = false;
    },
  };
}
