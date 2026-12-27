// world/water.ts — вода без второго прохода: рябь, круги, аналитические отражения, дорожки фонарей; каустика дна.
import type { Ctx, Part, PointXYZ } from '../core/types.ts';
import * as THREE from 'three';
import { clamp, lerp } from '../core/kit.ts';
import { POND, FENCE, BRIDGE, PLACES, heightAt, pondSDF } from '../core/layout.ts';
import { patched } from './util.ts';

const RINGS = 16, LAMPS = 6;

/** Солнечная сетка: переливы света, собранного рябью. Одна функция для дна и для спин карпов; нужен uniform uTime. */
export const CAUSTIC = /* glsl */ `
float cH(vec2 p){ uvec2 q = uvec2(ivec2(p) + 4096); uint h = q.x * 1597334677u ^ q.y * 3812015801u; h = (h ^ (h >> 15u)) * 2246822519u; return float(h >> 8u) / 16777216.0; } // целочисленный: дробный рвал сетку на стыках клеток
float cN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cH(i), cH(i + vec2(1, 0)), f.x), mix(cH(i + vec2(0, 1)), cH(i + vec2(1, 1)), f.x), f.y); }
vec2 cV(vec2 p, float t){ vec2 i = floor(p), f = fract(p), m = vec2(9.0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), h = vec2(cH(i + g), cH(i + g + 37.0)); vec2 d = g + 0.5 + 0.3 * sin(t + 6.283 * h) - f; float l = dot(d, d); if (l < m.x) m = vec2(l, m.x); else if (l < m.y) m.y = l; } return sqrt(m); }
/** Ячеистая сетка с узкими яркими нитями и узлами; нити плывут и рвутся. */
float caustic(vec2 w){ float t = uTime * 0.55; vec2 q = w + 0.16 * vec2(cN(w * 2.3 + t * 0.35), cN(w * 2.3 - t * 0.3 + 9.0)); vec2 a = cV(q * 3.4 + vec2(t * 0.10, 0.0), t * 1.3), b = cV(q * 5.3 - vec2(0.0, t * 0.12) + 4.7, t * 1.7);
  float A = 1.0 - smoothstep(0.0, 0.30, a.y - a.x), B = 1.0 - smoothstep(0.0, 0.26, b.y - b.x); return (A * A * 0.62 + B * B * 0.34 + A * B * 0.9) * (0.35 + 0.9 * cN(w * 0.8 - t * 0.12)); }`;

/** Дно: каустика и поглощение прямо в материале, поэтому тени на дне остаются настоящими. */
export function bedMaterial(ctx: Ctx, day: { value: number; }) {
  const m = patched(ctx.mats.get('pondBed'), 'pond', (s) => {
    s.uniforms.uTime = ctx.env.uniforms.uTime; s.uniforms.uDay = day;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBed;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBed = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vBed; uniform float uTime; uniform float uDay;
      ${CAUSTIC}`)
      .replace('#include <color_fragment>', `diffuseColor.rgb = mix(diffuse * 0.4, diffuseColor.rgb, 0.45); // приглушить песчаную волну фактуры
        #include <color_fragment>
        { float dep = clamp((${POND.waterY.toFixed(3)} - vBed.y) / 0.8, 0.0, 1.0);
          float c = caustic(vBed.xz) * smoothstep(0.02, 0.3, dep) * (1.0 - 0.35 * dep);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.74, 0.92, 0.84), dep) * (1.6 + 2.1 * c * uDay); }`);
  });
  m.normalScale?.multiplyScalar(0.45); return m;
}

function waterGeometry() {
  const S = 0.2, p: number[] = [], a: number[] = [], idx = [], ids = new Map<number, number>(), { a: A, b: B } = POND;
  const X0 = Math.min(A.x - A.r, B.x - B.r) - 0.6, X1 = Math.max(A.x + A.r, B.x + B.r) + 0.6, Z0 = A.z - A.r - 0.6, Z1 = B.z + B.r + 0.6;
  const id = (i: number, j: number) => { const k = i * 1000 + j; if (!ids.has(k)) { const x = X0 + i * S, z = Z0 + j * S; ids.set(k, a.length); p.push(x, POND.waterY, z); a.push(POND.waterY - heightAt(x, z)); } return ids.get(k)!; };
  for (let i = 0; X0 + i * S < X1; i++) for (let j = 0; Z0 + j * S < Z1; j++) {
    if (pondSDF(X0 + (i + 0.5) * S, Z0 + (j + 0.5) * S) > 0.1) continue; // дальше берег уже выше воды
    const q = id(i, j), w = id(i, j + 1), e = id(i + 1, j + 1), r = id(i + 1, j); idx.push(q, w, e, q, e, r);
  }
  const g = new THREE.BufferGeometry(); g.setIndex(idx);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aDepth', new THREE.Float32BufferAttribute(a, 1)); g.computeBoundingSphere();
  return g;
}

const VERT = `attribute float aDepth; varying vec3 vP; varying float vD;
void main(){ vP = position; vD = aDepth; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const f = (v: number) => v.toFixed(3);
const FRAG = `precision highp float;
varying vec3 vP; varying float vD;
uniform float uTime, uLantern, uDay; uniform vec3 uWind, uTop, uHor, uBody, uSunDir, uSunCol, uGreen, uFence;
uniform vec4 uRings[${RINGS}]; uniform vec4 uLamps[${LAMPS}];
float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 nd(vec2 p){ // шум и его градиент
  vec2 i = floor(p), f = fract(p), u = f*f*(3.0-2.0*f), du = 6.0*f*(1.0-f);
  float a = h2(i), b = h2(i+vec2(1,0)), c = h2(i+vec2(0,1)), d = h2(i+vec2(1,1));
  return vec3(a+(b-a)*u.x+(c-a)*u.y+(a-b-c+d)*u.x*u.y, du*(vec2(b-a,c-a)+(a-b-c+d)*u.yx)); }
void main(){
  vec2 p = vP.xz; vec2 w = normalize(uWind.xy + 1e-4), q = vec2(-w.y, w.x); float st = uWind.z;
  // рябь: три масштаба, вытянута поперёк ветра; порыв бежит пятнами
  vec2 g = vec2(0.0);
  vec2 r1 = vec2(dot(p, w), dot(p, q));
  float patchy = 0.35 + 0.95 * nd(p * 0.55 - w * uTime * 0.35).x;
  vec3 n1 = nd(r1 * vec2(2.1, 1.1) - vec2(uTime * 0.42, 0.0)); g += (w * n1.y * 2.1 + q * n1.z * 1.1) * 0.0095;
  vec3 n2 = nd(r1 * vec2(5.6, 3.0) - vec2(uTime * 0.95, uTime * 0.12)); g += (w * n2.y * 5.6 + q * n2.z * 3.0) * 0.0052 * (0.4 + 1.6 * st) * patchy;
  vec3 n3 = nd(r1 * vec2(14.0, 8.0) - vec2(uTime * 2.1, -uTime * 0.2)); g += (w * n3.y * 14.0 + q * n3.z * 8.0) * 0.0011 * (0.2 + 2.6 * st) * patchy;
  float glow = 0.0;
  for (int i = 0; i < ${RINGS}; i++) { vec4 R = uRings[i]; float t = uTime - R.z; if (R.w <= 0.0 || t > 4.5) continue;
    vec2 d = p - R.xy; float l = length(d) + 1e-4, front = t * 0.62, x = l - front; if (abs(x) > 0.55) continue;
    float env = exp(-x * x * 26.0) * exp(-t * 0.95) * R.w * smoothstep(0.0, 0.1, t) / (0.6 + l * 0.7);
    float s = cos(x * 34.0); g += d / l * s * env * 0.5; glow += max(0.0, s) * env; }
  // струя сиси-одоси: частые кольца и пена
  vec2 fd = p - vec2(${f(PLACES.shishi.x + 0.75)}, ${f(PLACES.shishi.z)}); float fl = length(fd) + 1e-4, fe = exp(-fl * 2.6);
  g += fd / fl * sin(fl * 42.0 - uTime * 11.0) * fe * 0.2;
  float bub = nd(p * 22.0 + vec2(uTime * 1.7, -uTime * 1.1)).x * nd(p * 13.0 - uTime * 0.9).x;
  float foam = smoothstep(0.34, 0.08, fl + (nd(p * 9.0 + uTime * 0.6).x - 0.5) * 0.2) * smoothstep(0.16, 0.45, bub);
  // тонкая мокрая кромка
  float lap = vD - 0.012 * sin(uTime * 0.9 + p.x * 2.0 + p.y * 3.0);
  float rim = smoothstep(0.055, 0.02, lap) * smoothstep(-0.02, 0.012, lap);

  vec3 N = normalize(vec3(-g.x, 1.0, -g.y)), V = normalize(cameraPosition - vP), R = reflect(-V, N); R.y = abs(R.y) + 0.002;
  float cosv = max(dot(N, V), 0.0), F = 0.025 + 0.975 * pow(1.0 - cosv, 5.0); F = clamp(F * 1.35 + 0.035, 0.0, 0.92);
  // небо
  vec3 sky = mix(uHor, uTop, pow(clamp(R.y, 0.0, 1.0), 0.55));
  float cl = nd(R.xz / (R.y + 0.25) * 2.2 + uTime * 0.01).x; sky += (uHor - uTop) * 0.35 * (cl - 0.5);
  // ограда и листва за ней — пересечение отражённого луча с плоскостями
  float tx = R.x > 0.0 ? (${f(FENCE.x1)} - vP.x) / R.x : (${f(FENCE.x0)} - vP.x) / min(R.x, -1e-4), tz = R.z < 0.0 ? (${f(FENCE.z0)} - vP.z) / min(R.z, -1e-4) : 1e4;
  float tw = min(tx, tz), hy = vP.y + R.y * tw, hs = tx < tz ? vP.z + R.z * tw : vP.x + R.x * tw;
  float leaf = nd(vec2(hs * 1.1, hy * 0.9)).x * 0.7 + nd(vec2(hs * 3.7, hy * 2.6)).x * 0.4;
  float grove = tz < tx ? smoothstep(2.0, 4.0, hs) : 0.25;
  vec3 refl = mix(sky, uGreen * (0.6 + 0.8 * leaf), smoothstep(5.2, 2.0, hy + leaf * 2.2 - 1.2 + (1.0 - grove) * 3.0) * 0.85);
  refl = mix(refl, uFence * (0.7 + 0.3 * leaf), smoothstep(2.05, 1.75, hy) * 0.5);
  // мостик: луч против арки
  float tb = (${f(BRIDGE.z)} + (vP.z > ${f(BRIDGE.z)} ? 0.45 : -0.45) - vP.z) / (abs(R.z) < 1e-3 ? 1e-3 : R.z);
  if (tb > 0.0) { float bx = (vP.x + R.x * tb - ${f((BRIDGE.x0 + BRIDGE.x1) / 2)}) / ${f((BRIDGE.x1 - BRIDGE.x0) / 2)}, by = vP.y + R.y * tb, a = 0.06 + ${f(BRIDGE.rise)} * (1.0 - bx * bx), in1 = smoothstep(1.02, 0.9, abs(bx));
    float deck = smoothstep(0.16, 0.1, abs(by - a + 0.07)), rail = smoothstep(0.06, 0.025, abs(by - a - 0.6)) + 0.6 * smoothstep(0.045, 0.015, abs(by - a - 0.35));
    refl = mix(refl, uFence * vec3(0.75, 0.3, 0.22), clamp(deck + rail, 0.0, 1.0) * in1 * 0.6); }
  // солнце или луна
  // блик рассыпан мелкой рябью на искры: сплошное пятно прятало бы рыбу
  vec2 kp = p + 0.05 * vec2(nd(p * 6.0 + uTime * 0.4).x, nd(p * 6.0 - uTime * 0.35 + 5.0).x), ks = vec2(0.0); float ka = 0.7, kf = 38.0;
  for (int i = 0; i < 6; i++) { vec2 kd = vec2(cos(ka), sin(ka)); ks += kd * cos(dot(kp, kd) * kf + uTime * sqrt(kf) * 0.75); ka += 2.4; kf *= 1.23; }
  vec3 Rs = reflect(-V, normalize(N + vec3(ks.x, 0.0, ks.y) * 0.030));
  float sd = max(dot(R, uSunDir), 0.0), ss = max(dot(Rs, uSunDir), 0.0), low = 1.0 - smoothstep(0.45, 0.85, cosv); vec3 spec = uSunCol * (pow(ss, 2600.0) * 5.0 * (1.0 - low) + pow(sd, 900.0) * 7.0 * low + pow(sd, 60.0) * mix(0.03, 0.12, low));
  // фонари: вытянутые к зрителю дорожки
  vec3 lamps = vec3(0.0);
  for (int i = 0; i < ${LAMPS}; i++) { vec4 L = uLamps[i]; if (L.w <= 0.0) continue; vec3 to = L.xyz - vP; float dist = length(to); vec3 D = to / dist;
    vec3 side = normalize(vec3(-D.z, 0.0, D.x)); vec3 e = R - D; float a = dot(e, side), b = e.y;
    lamps += vec3(1.0, 0.47, 0.13) * L.w * (exp(-(a * a / 0.0011 + b * b / 0.018)) * 1.15 + exp(-(a * a / 0.012 + b * b / 0.12)) * 0.34) / (1.0 + dist * 0.12); }
  lamps *= uLantern;
  float dep = clamp(vD, 0.0, 1.0), aw = 0.34 * (1.0 - exp(-dep * 2.4)) * mix(1.0, 0.34, smoothstep(0.42, 0.82, cosv)), edge = smoothstep(-0.005, 0.03, vD);
  vec3 body = uBody * (1.0 + 1.2 * glow);
  float A = F + (1.0 - F) * aw; vec3 C = refl * F + body * (1.0 - F) * aw + spec * (0.35 + F) + lamps * (0.35 + 0.65 * F);
  A = clamp(A + max(max(lamps.r, spec.r) * 0.5, glow * 0.08), 0.0, 1.0);
  C /= max(A, 0.02);
  float white = max(foam * 0.8, rim * 0.16 * smoothstep(0.35, 0.75, patchy)); vec3 fo = uHor * 0.85 + uSunCol * 0.06; C = mix(C, fo, white); A = max(A, white);
  gl_FragColor = vec4(C, A * edge);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Отражаемый фонарь: место и яркость w (по умолчанию 1). */
interface Lamp extends PointXYZ { w?: number }
export interface Water {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; day: { value: number };
  setLamps(list: Lamp[]): void; ripple(x: number, z: number, power?: number): void; update(dt: number, t: number): void;
}
export function buildWater(ctx: Ctx): Water {
  const { env } = ctx, V3 = (h: THREE.ColorRepresentation) => ({ value: new THREE.Color(h) }), day = { value: 1 };
  const rings = Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -99, 0)), lamps = Array.from({ length: LAMPS }, () => new THREE.Vector4());
  const u = { uTime: env.uniforms.uTime, uWind: env.uniforms.uWind, uLantern: env.uniforms.uLantern, uDay: day, uTop: V3(0), uHor: V3(0), uBody: V3(0), uSunCol: V3(0), uGreen: V3(0), uFence: V3(0), uSunDir: { value: env.sunDir }, uRings: { value: rings }, uLamps: { value: lamps } };
  const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(waterGeometry(), mat); mesh.name = 'water'; mesh.renderOrder = 2; mesh.matrixAutoUpdate = false;
  const setLamps = (list: Lamp[]) => lamps.forEach((v, i) => { const s = list[i]; if (s) v.set(s.x, s.y, s.z, s.w ?? 1); else v.w = 0; });
  setLamps([{ ...PLACES.toroPond, y: 0.55 }, { ...PLACES.toroPath, y: 1.15, w: 0.9 }, { ...PLACES.toroMound, y: 1.25, w: 0.7 }, { x: -3.2, y: 1.5, z: -3.5, w: 0.5 }]);

  // Палитра по часу: день, закат, ночь
  const K = { uTop: [0x8fb4cf, 0x5a6a98, 0x0c1630], uHor: [0xe6ebe2, 0xf2b184, 0x25365a], uBody: [0x2f5148, 0x2c3f42, 0x07121a], uSunCol: [0xfff0d0, 0xff9a50, 0x8fa8d8], uGreen: [0x5c7344, 0x333830, 0x0b1412], uFence: [0x9a8a66, 0x5c463c, 0x12141b] };
  const pal = (Object.entries(K) as [keyof typeof K, number[]][]).map(([k, v]): [THREE.Color, THREE.Color[]] => [u[k].value, v.map((h) => new THREE.Color(h))]);
  let head = 0, lastHour = -1;
  return {
    mesh, day, setLamps,
    ripple(x: number, z: number, power = 0.5) {
      const now = u.uTime.value;
      for (const r of rings) if (now - r.z < 0.12 && Math.hypot(r.x - x, r.y - z) < 0.3) { r.w = Math.max(r.w, clamp(power, 0.05, 1.5)); return; }
      rings[head].set(x, z, now, clamp(power, 0.05, 1.5)); head = (head + 1) % RINGS;
    },
    update() {
      if (Math.abs(env.hour - lastHour) < 0.004) return; lastHour = env.hour;
      const d = env.dusk * (1 - env.night * 0.75), n = env.night;
      for (const [c, [a, b, e]] of pal) { c.copy(a).lerp(b, d * 0.8).lerp(e, n); }
      const sky = ctx.parts.sky?.palette; // настоящее небо художника важнее запасной палитры
      if (sky) { u.uTop.value.copy(sky.zen).lerp(sky.mid, 0.25); u.uHor.value.copy(sky.hor); u.uSunCol.value.copy(sky.sun); }
      u.uSunCol.value.multiplyScalar(lerp(1, 0.35, n)); day.value = (1 - n) * clamp(env.sunDir.y * 1.6);
    },
  };
}
