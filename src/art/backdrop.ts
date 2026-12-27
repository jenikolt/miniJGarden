// art/backdrop.ts — купол неба, море тумана под садом и острова-холмы в духе укиё-э. Два вызова отрисовки, цвета из палитры.
import type { Ctx } from '../core/types.ts';
import type { Palette } from './palette.ts';
import * as THREE from 'three';
import { PLATE } from '../core/layout.ts';
import { rng, smoothstep } from '../core/kit.ts';

const MIST_Y = -2.5; // уровень тумана: чуть ниже плиты

const DOME_VERT = 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
const DOME_FRAG = `
varying vec3 vW;
uniform sampler2D uNoise; uniform float uTime, uDisc, uStar, uMoon; uniform vec3 uSunDir, uZen, uMid, uHor, uGlow, uMist, uShade, uCloud; uniform vec4 uPlate;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
const float TURN = 0.15915494;
vec4 N(vec2 p){ return textureLod(uNoise, p, 0.0); } // без мипов: нет шва на развороте угла
float billow(vec2 p){ float a = atan(p.y, p.x) * TURN, r = -13.0 / max(length(p), 6.0) * TURN; float tt = uTime * 0.0009;
  return N(vec2(a * 5.0 + tt, r * 5.0 + 0.2)).r * 0.66 + N(vec2(a * 11.0 - tt * 1.6, r * 12.0 + 0.6)).g * 0.28 + N(vec2(a * 17.0 + tt * 2.0, r * 19.0)).g * 0.06; }
vec3 sky(vec3 d, float s){
  float y = max(d.y, 0.0);
  vec3 c = mix(uHor, uMid, smoothstep(0.0, 0.26, y)); c = mix(c, uZen, smoothstep(0.16, 0.8, y));
  float az = clamp(dot(normalize(d.xz + 1e-4), normalize(uSunDir.xz + 1e-4)) * 0.5 + 0.5, 0.0, 1.0);
  c = mix(c, uGlow, (0.42 * pow(az, 5.0) * exp(-y * 4.5) + 0.5 * pow(max(s, 0.0), 24.0)) * (1.0 - 0.6 * uMoon));
  return c;
}
void main(){
  vec3 d = normalize(vW - cameraPosition); float s = dot(d, uSunDir); vec3 c;
  if (d.y > -0.004) {
    c = sky(d, s);
    // звёзды: редкая сетка, мерцают
    if (uStar > 0.01) { vec2 q = vec2(atan(d.z, d.x) * 46.0, d.y * 62.0), id = floor(q), f = fract(q) - 0.5; float r = h21(id); vec2 o = (vec2(h21(id + 3.1), h21(id + 7.7)) - 0.5) * 0.7;
      float st = smoothstep(0.10 * (0.35 + r), 0.0, length((f - o) * vec2(sqrt(max(1.0 - d.y * d.y, 0.05)), 1.0))) * step(0.72, r); c += st * uStar * smoothstep(0.03, 0.35, d.y) * (0.55 + 0.45 * sin(uTime * (0.6 + r * 2.0) + r * 90.0)) * vec3(0.75, 0.85, 1.0); }
    // диск: алое солнце к закату, ночью — луна с ореолом
    float ds = acos(clamp(s, -1.0, 1.0));
    c = mix(c, mix(uGlow, vec3(0.86, 0.17, 0.07), 0.65), uDisc * smoothstep(0.052, 0.049, ds) * 0.85);
    if (uMoon > 0.01) { float m = smoothstep(0.040, 0.0375, ds); float mare = texture2D(uNoise, d.xy * 1.9 + d.z * 0.7).g; c += uMoon * vec3(0.5, 0.62, 0.85) * 0.22 * exp(-ds * 9.0); c = mix(c, vec3(0.93, 0.93, 0.86) * (0.72 + 0.28 * smoothstep(0.25, 0.7, mare)), m * uMoon); }
    // облака-ленты с плоским низом
    float q = atan(d.z, d.x) * TURN; float k = N(vec2(q * 3.0 + uTime * 0.0006, d.y * 3.4)).r * 0.62 + N(vec2(q * 7.0 - uTime * 0.0004, d.y * 7.1 + 0.4)).g * 0.38;
    float cl = smoothstep(0.6, 0.74, k) * smoothstep(0.015, 0.09, d.y) * (1.0 - smoothstep(0.3, 0.62, d.y));
    c = mix(c, uCloud, cl * 0.62);
  } else {
    // море тумана: пересечение луча с плоскостью, рельеф клубов подсвечен со стороны солнца
    float t = (cameraPosition.y - (${MIST_Y.toFixed(1)})) / max(-d.y, 0.004); vec2 p = cameraPosition.xz + d.xz * t;
    // полярная развёртка вокруг сада: вдаль клубы вытянуты по радиусу и под скользящим взглядом остаются округлыми
    vec2 L = normalize(uSunDir.xz + 1e-4); float n = billow(p), n2 = billow(p + L * (1.2 + length(p) * 0.045));
    float body = smoothstep(0.12, 0.88, n), lit = clamp((n - n2) * 1.9, -0.6, 0.6);
    c = mix(uShade, uMist, body * 0.8 + 0.12); c *= 1.0 + lit * 0.26; c = mix(c, uGlow, max(lit, 0.0) * 0.3 * (1.0 - uMoon * 0.6));
    vec2 q = p + L * 1.6 - uPlate.xy; float e = length(max(abs(q) - uPlate.zw, 0.0)); // мягкая тень плиты
    c *= 1.0 - 0.42 * exp(-e * 0.42);
    float far = 1.0 - exp(-max(t - 20.0, 0.0) * 0.011);
    c = mix(c, sky(vec3(d.x, 0.0, d.z), s), far);
  }
  gl_FragColor = vec4(c + (h21(gl_FragCoord.xy) - 0.5) / 160.0, 1.0);
  #include <colorspace_fragment>
}`;

const HILL_VERT = 'attribute vec2 aH; varying vec2 vH; varying vec3 vP; void main(){ vH = aH; vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
const HILL_FRAG = `
varying vec2 vH; varying vec3 vP; uniform sampler2D uNoise; uniform vec3 uHill, uFar, uCloud, uHor, uMist, uGlow, uSunDir; uniform float uTime, uSnow;
void main(){
  float h = vH.x, dep = vH.y > 1.5 ? 0.72 : vH.y; // h: 0 у тумана … 1 на гребне
  float n = textureLod(uNoise, vec2(atan(vP.z, vP.x) * 1.2732395 + uTime * 0.0012, vP.y * mix(0.06, 0.02, dep)), 0.0).r; // 8 плиток на круг
  vec3 c = mix(uHill, uFar, smoothstep(0.0, 0.75, dep)); c = mix(c, uHor, smoothstep(0.7, 1.0, dep) * 0.45);
  float sunny = clamp(dot(normalize(vP.xz), normalize(uSunDir.xz)), 0.0, 1.0); c = mix(c, uGlow, sunny * sunny * 0.22);
  float fade = smoothstep(0.04, 0.95, h + (n - 0.5) * 0.45);
  c = mix(mix(uMist, uHor, dep * 0.6), c, fade); // бокаси: насыщенный гребень тает книзу
  if (vH.y > 1.5) c = mix(c, vec3(1.0, 0.98, 0.95) * mix(uMist, uCloud, 0.7), uSnow * smoothstep(0.70, 0.74, h + (n - 0.5) * 0.2));
  gl_FragColor = vec4(c, smoothstep(0.0, 0.42, h + (n - 0.5) * 0.3) * smoothstep(0.0, 0.1, h));
  #include <colorspace_fragment>
}`;

interface HillBuffers { pos: number[]; h: number[]; idx: number[] }
/** Кольцо гребней. f(угол, i) → высота над туманом. */
function ring(out: HillBuffers, R: number, dep: number, seg: number, f: (a: number, i: number) => number) {
  const base = out.pos.length / 3;
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, r = R, x = Math.cos(a) * r, z = Math.sin(a) * r, h = Math.max(0.02, f(a, i % seg));
    out.pos.push(x, MIST_Y - 0.6, z, x, MIST_Y + h, z);
    out.h.push(0, dep, smoothstep(0, 1.6, h), dep); // низкие края острова растворяются
    if (i < seg) { const q = base + i * 2; out.idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  }
}
/** Гладкий периодический шум по углу: сумма синусов со случайными фазами. */
function waves(seed: number, freqs: number[]) {
  const r = rng(seed), w = freqs.map((f) => [f, r() * 6.283, 0.7 + r() * 0.6]);
  return (a: number) => { let s = 0, n = 0; w.forEach(([f, p, k], i) => { const g = k / (1 + i * 0.7); s += Math.sin(a * f + p) * g; n += g; }); return s / n; };
}

function hillGeometry() {
  const out: HillBuffers = { pos: [], h: [], idx: [] };
  // Фудзи — далеко за домом; h > 1.5 в aH.y помечает снежную вершину
  const fa = -1.95, m = waves(5, [7, 13, 22, 31]);
  ring(out, 172, 0.98, 420, (a) => 14 + 7 * m(a) + 3 * m(a * 3));
  { const b = out.pos.length / 3, W = 0.25, N = 60; for (let i = 0; i <= N; i++) { const u = (i / N) * 2 - 1, a = fa + u * W, h = 34 * Math.pow(1 - Math.min(1, Math.abs(u) * 0.93 + 0.07), 1.55) / Math.pow(0.93, 1.55); const top = Math.min(h, 27.6 + Math.sin(i * 2.4) * 0.35); out.pos.push(Math.cos(a) * 165, MIST_Y, Math.sin(a) * 165, Math.cos(a) * 165, MIST_Y + top, Math.sin(a) * 165); out.h.push(0, 1.9, top / 28, 1.9); if (i < N) { const q = b + i * 2; out.idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } } }
  const w1 = waves(21, [5, 9, 14, 23, 37]), w2 = waves(33, [4, 7, 12, 19, 33]), w3 = waves(48, [3, 5, 8, 13, 21]), w4 = waves(57, [4, 7, 9, 16, 25]);
  ring(out, 118, 0.72, 520, (a) => 7 + 8 * w1(a) + 1.1 * w1(a * 5) + 0.35 * w1(a * 17));
  ring(out, 82, 0.45, 520, (a) => { const h = 9 * (w2(a) - 0.02); return h <= 0 ? 0 : h + smoothstep(0, 2, h) * (0.6 * w2(a * 7) + 0.3 * w2(a * 19)); });
  // Ближние острова с зубчиками сосен по гребню
  const pines = (seed: number, seg: number, w: number) => { // кроны-зонтики разного роста, перекрываются
    const r = rng(seed), v = new Float32Array(seg);
    for (let c = 0; c < seg; c += w * 0.55) { const at = c + r() * w * 0.6, hw = w * (0.45 + r() * 0.5), top = 0.35 + r() * 0.65; for (let i = Math.floor(at - hw); i <= at + hw; i++) { const u = (i - at) / hw; if (u * u < 1) v[(i + seg) % seg] = Math.max(v[(i + seg) % seg], top * (1 - u * u) ** 0.6); } }
    return (i: number) => v[i];
  };
  const p3 = pines(4, 1200, 8), p4 = pines(9, 1200, 7);
  ring(out, 58, 0.2, 1200, (a, i) => { const h = 8.5 * (w3(a) - 0.16); return h <= 0 ? 0 : h ** 0.8 + smoothstep(0.2, 1.4, h) * p3(i) * 1.1; });
  ring(out, 41, 0.0, 1200, (a, i) => { const h = 6.2 * (w4(a) - 0.27); return h <= 0 ? 0 : h ** 0.75 + smoothstep(0.15, 0.9, h) * p4(i) * 0.95; });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3)); g.setAttribute('aH', new THREE.Float32BufferAttribute(out.h, 2)); g.setIndex(out.idx);
  return g;
}

export function createBackdrop(ctx: Ctx, pal: { now: Palette }, noise: THREE.Texture) {
  const p = pal.now, E = ctx.env, v = <T>(c: T) => ({ value: c });
  const shared = { uNoise: v(noise), uTime: E.uniforms.uTime, uSunDir: v(E.sunDir), uHor: v(p.hor), uGlow: v(p.glow), uMist: v(p.mist) };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(185, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false, vertexShader: DOME_VERT, fragmentShader: DOME_FRAG,
    uniforms: { ...shared, uDisc: { value: 0 }, uStar: { value: 0 }, uMoon: { value: 0 }, uZen: v(p.zen), uMid: v(p.mid), uShade: v(p.shade), uCloud: v(p.cloud),
      uPlate: { value: new THREE.Vector4((PLATE.x0 + PLATE.x1) / 2, (PLATE.z0 + PLATE.z1) / 2, (PLATE.x1 - PLATE.x0) / 2, (PLATE.z1 - PLATE.z0) / 2) } },
  }));
  dome.name = 'sky:dome'; dome.frustumCulled = false; dome.renderOrder = 900; // после непрозрачного: закрытые пиксели отсекает глубина
  const hills = new THREE.Mesh(hillGeometry(), new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false, vertexShader: HILL_VERT, fragmentShader: HILL_FRAG,
    uniforms: { ...shared, uHill: v(p.hill), uFar: v(p.far), uCloud: v(p.cloud), uSnow: { value: 0.85 } },
  }));
  hills.name = 'sky:hills'; hills.frustumCulled = false; hills.renderOrder = -900;
  for (const o of [dome, hills]) { o.matrixAutoUpdate = false; o.raycast = () => {}; }
  return {
    dome, hills,
    update() { const u = dome.material.uniforms; u.uDisc.value = p.disc; u.uStar.value = p.star; u.uMoon.value = E.hour > 5.6 && E.hour < 19.2 ? 0 : smoothstep(0.3, 0.9, E.night); },
  };
}
