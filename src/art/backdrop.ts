// art/backdrop.ts — купол: небо, светила, облака и то, над чем висит плита сада, — море тумана, озеро или осенний лес. Цвета из палитры.
import type { Ctx } from '../core/types.ts';
import type { Palette } from './palette.ts';
import * as THREE from 'three';
import { PLATE } from '../core/layout.ts';
import { smoothstep } from '../core/kit.ts';
import { LAKE } from './landscape/builder.ts';

const MIST_Y = -2.5; // уровень тумана: чуть ниже плиты
const WOOD_Y = -4.2; // верх осенних крон
const f1 = (v: number) => v.toFixed(4);

const DOME_VERT = 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
const DOME_FRAG = `
varying vec3 vW;
uniform sampler2D uNoise; uniform float uTime, uDisc, uStar, uMoon; uniform vec3 uSunDir, uZen, uMid, uHor, uGlow, uMist, uShade, uCloud, uHill, uFar, uSun, uLand; uniform vec4 uPlate;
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
float plateShade(vec2 p, float w){ vec2 q = p + normalize(uSunDir.xz + 1e-4) * 1.6 - uPlate.xy; return exp(-length(max(abs(q) - uPlate.zw, 0.0)) * w); }
vec3 mistSea(vec3 d, float s){ // пересечение луча с плоскостью, рельеф клубов подсвечен со стороны солнца
  float t = (cameraPosition.y - (${MIST_Y.toFixed(1)})) / max(-d.y, 0.004); vec2 p = cameraPosition.xz + d.xz * t;
  // полярная развёртка вокруг сада: вдаль клубы вытянуты по радиусу и под скользящим взглядом остаются округлыми
  vec2 L = normalize(uSunDir.xz + 1e-4); float n = billow(p), n2 = billow(p + L * (1.2 + length(p) * 0.045));
  float body = smoothstep(0.12, 0.88, n), lit = clamp((n - n2) * 1.9, -0.6, 0.6);
  vec3 c = mix(uShade, uMist, body * 0.8 + 0.12); c *= 1.0 + lit * 0.26; c = mix(c, uGlow, max(lit, 0.0) * 0.3 * (1.0 - uMoon * 0.6));
  c *= 1.0 - 0.42 * plateShade(p, 0.42);
  return mix(c, sky(vec3(d.x, 0.0, d.z), s), 1.0 - exp(-max(t - 20.0, 0.0) * 0.011));
}
vec4 lake(vec3 d, float s){ // чаша: у сада вода плоская, дальше чуть поднимается к берегам
  float hl = length(d.xz), b = dot(cameraPosition.xz, d.xz) / hl, t = (cameraPosition.y - (${f1(LAKE.y)})) / max(-d.y, 1e-4);
  if (d.y >= 0.0 || b + hl * t > ${f1(LAKE.flat)}) t = (cameraPosition.y - (${f1(LAKE.y)}) - ${f1(LAKE.slope)} * (b - ${f1(LAKE.flat)})) / max(${f1(LAKE.slope)} * hl - d.y, 1e-4);
  vec2 p = cameraPosition.xz + d.xz * t; float r = length(p);
  // рябь: два слоя волн, вдаль гаснут; широкие пятна ветра
  float k = 1.0 / (1.0 + t * 0.035); vec2 w1 = N(p * 0.055 + uTime * vec2(0.006, 0.0025)).rg - 0.5, w2 = N(p.yx * 0.19 - uTime * vec2(0.008, 0.005)).gr - 0.5;
  float gust = smoothstep(0.35, 0.7, N(p * 0.0085 + uTime * 0.0012).r); vec3 n = normalize(vec3((w1 * 0.20 + w2 * 0.16) * (0.35 + 0.75 * gust) * (0.25 + k), 1.0).xzy);
  vec3 R = reflect(d, n); R.y = abs(R.y) + 0.16; float cosv = max(dot(-d, n), 0.0), fr = 0.05 + 0.95 * pow(1.0 - cosv, 4.0);
  vec3 deep = mix(uShade, uHill, 0.62) * mix(0.52, 0.8, uMoon), up = sky(R, dot(R, uSunDir));
  vec3 c = mix(deep, up * mix(vec3(0.70, 0.80, 0.86), vec3(1.0), uMoon), clamp(fr * 0.86 + 0.10, 0.0, 0.84));
  c = mix(c, uHor, 0.10 * gust * smoothstep(10.0, 60.0, t)); // матовые полосы ветра
  // дорожка солнца или луны: блики на гребнях
  float az = max(dot(normalize(d.xz), normalize(uSunDir.xz)), 0.0), gl = 0.5 * pow(max(dot(R, uSunDir), 0.0), 90.0) * smoothstep(14.0, 45.0, t) + 0.55 * pow(az, 260.0) * smoothstep(0.52, 0.72, N(vec2(atan(d.z, d.x) * 14.0, d.y * 24.0 + uTime * 0.01)).g + 0.12 * uMoon) * smoothstep(20.0, 50.0, t);
  c += mix(uGlow, vec3(0.7, 0.8, 1.0), uMoon) * gl * (0.55 + 0.5 * uMoon);
  vec2 q = abs(p - uPlate.xy) - uPlate.zw; float e = length(max(q, 0.0)); c *= 1.0 - 0.5 * plateShade(p, 0.55);
  c += uMist * 0.16 * smoothstep(0.55, 0.95, sin(e * 5.2 - uTime * 0.7 + w1.x * 5.0)) * exp(-e * 0.7); // круги у основания сада
  c = mix(c, uHor, 1.0 - exp(-max(t - 30.0, 0.0) * 0.0035));
  float edge = smoothstep(${f1(LAKE.shore + 1.5)}, ${f1(LAKE.shore - 0.5)}, r); return vec4(mix(mix(uFar, uHor, 0.5), c, edge), smoothstep(${f1(LAKE.shore + 40)}, ${f1(LAKE.shore + 2)}, r) * smoothstep(0.075, 0.068, d.y));
}
vec3 crown(vec2 p, out float h){ // круглые кроны сверху: ближайший центр ячейки, рваный край, тёмный подлесок между ними
  p += (N(p * 0.23).rg - 0.5) * 0.55 + (N(p * 0.71).gr - 0.5) * 0.28;
  vec2 id = floor(p), f = p - id; float best = 9.0; vec2 bo = vec2(0.0), bi = id;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)), c = id + g, o = g + 0.5 + (vec2(h21(c), h21(c + 5.3)) - 0.5) * 0.7 - f; float q = dot(o, o) * (0.8 + 0.7 * h21(c + 9.1)); if (q < best) { best = q; bo = o; bi = c; } }
  float k = h21(bi + 2.7), leaf = N(p * 0.62).g * 0.7 + N(p * 1.7).r * 0.6; h = clamp(1.0 - best * 2.3 + (leaf - 0.6) * 0.5, 0.0, 1.0);
  vec3 a = k < 0.28 ? vec3(0.30, 0.055, 0.035) : k < 0.55 ? vec3(0.40, 0.15, 0.045) : k < 0.72 ? vec3(0.42, 0.26, 0.07) : vec3(0.06, 0.11, 0.055);
  a *= 0.45 + 0.65 * smoothstep(0.35, 0.95, leaf) + 0.55 * dot(-bo, normalize(uSunDir.xz)); return mix(vec3(0.028, 0.034, 0.026), a, smoothstep(0.02, 0.35, h));
}
vec3 wood(vec3 d, float s){ // осенний лес под садом, в низинах — туман
  float t = (cameraPosition.y - (${f1(WOOD_Y)})) / max(-d.y, 0.004); vec2 p = cameraPosition.xz + d.xz * t; float h; vec3 a = crown(p * 0.46, h);
  vec3 c = a * (uMist * 1.2 + uSun * 0.9); float n = billow(p * 0.8), // полюс развёртки спрятан под плитой
     fog = smoothstep(0.47, 0.80, n + 0.10 * (1.0 - h));
  // дальше кроны сливаются в сжатые поля, чтобы за оградой не белела пустота
  vec3 field = vec3(0.36, 0.23, 0.095) * (0.72 + 0.5 * N(vec2(p.x * 0.012, length(p) * 0.16)).r) * (uMist * 1.1 + uSun * 0.35);
  c = mix(c, field, smoothstep(110.0, 330.0, t / max(-d.y, 0.004))); // по наклону взгляда: сверху кроны видны и издалека
  c = mix(c, mix(uShade, uMist, 0.3 + 0.6 * smoothstep(0.2, 0.8, n)), fog * 0.72); c *= 1.0 - 0.42 * plateShade(p, 0.35);
  return mix(c, sky(vec3(d.x, 0.0, d.z), s), 0.8 - 0.8 * exp(-max(t - 40.0, 0.0) * 0.007));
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
  } else c = uHor;
  // то, что под садом; при смене пейзажа виды смешиваются по весам uLand
  if (d.y < 0.075) {
    vec3 g = vec3(0.0); float on = d.y > -0.004 ? 0.0 : 1.0;
    if (uLand.x > 0.001 && on > 0.5) g += uLand.x * mistSea(d, s);
    if (uLand.z > 0.001 && on > 0.5) g += uLand.z * wood(d, s);
    if (uLand.y > 0.001) { vec4 w = lake(d, s); g += uLand.y * mix(c, w.rgb, w.a); if (on < 0.5) g += (uLand.x + uLand.z) * c; }
    c = on > 0.5 || uLand.y > 0.001 ? g : c;
  }
  gl_FragColor = vec4(c + (h21(gl_FragCoord.xy) - 0.5) / 160.0, 1.0);
  #include <colorspace_fragment>
}`;

export function createBackdrop(ctx: Ctx, pal: { now: Palette }, noise: THREE.Texture, weights: THREE.Vector3) {
  const p = pal.now, E = ctx.env, v = <T>(c: T) => ({ value: c });
  const shared = { uNoise: v(noise), uTime: E.uniforms.uTime, uSunDir: v(E.sunDir), uHor: v(p.hor), uGlow: v(p.glow), uMist: v(p.mist) };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(185, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false, vertexShader: DOME_VERT, fragmentShader: DOME_FRAG,
    uniforms: { ...shared, uDisc: { value: 0 }, uStar: { value: 0 }, uMoon: { value: 0 }, uZen: v(p.zen), uMid: v(p.mid), uShade: v(p.shade), uCloud: v(p.cloud), uHill: v(p.hill), uFar: v(p.far), uSun: v(new THREE.Color()), uLand: v(weights),
      uPlate: { value: new THREE.Vector4((PLATE.x0 + PLATE.x1) / 2, (PLATE.z0 + PLATE.z1) / 2, (PLATE.x1 - PLATE.x0) / 2, (PLATE.z1 - PLATE.z0) / 2) } },
  }));
  dome.name = 'sky:dome'; dome.frustumCulled = false; dome.renderOrder = 900; // после непрозрачного: закрытые пиксели отсекает глубина
  dome.matrixAutoUpdate = false; dome.raycast = () => {};
  return {
    dome,
    update() { const u = dome.material.uniforms; u.uDisc.value = p.disc; u.uStar.value = p.star; (u.uSun.value as THREE.Color).copy(p.sun).multiplyScalar(Math.min(0.62, p.si * 0.155)); u.uMoon.value = E.hour > 5.6 && E.hour < 19.2 ? 0 : smoothstep(0.3, 0.9, E.night); },
  };
}
