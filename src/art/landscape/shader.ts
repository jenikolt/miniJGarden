// art/landscape/shader.ts — один шейдер на всё, что стоит за оградой: картинки, гребни, огни, дым, полосы тумана, птицы.
// Выход с предумноженной альфой: огни складываются с фоном, картинки перекрывают его — в одном вызове отрисовки.

/** Вид детали (aK.x). */
export const KIND = { picture: 0, ridge: 1, glow: 2, smoke: 3, mist: 4, bird: 5, window: 6 } as const;

// aK: вид, даль 0..1, фаза 0..1, ход (м; < 0 — качание кроны). aM: туман у подножия 0..1, растушёвка боков 0..1, отражение 0/1, сила или примесь.
export const LAND_VERT = `
attribute vec2 aOff, aL; attribute vec4 aK, aM; varying vec2 vUv, vL; varying vec4 vK, vM; varying vec3 vP;
uniform float uTime; uniform vec3 uWind;
void main(){
  vec3 p = position; vec2 o = aOff; vK = aK; vM = aM; vUv = uv; vL = aL;
  vec3 T = normalize(vec3(p.z, 0.0, -p.x));
  if (aK.x > 4.5 && aK.x < 5.5) { // птицы летят по дуге и возвращаются с другого края
    float L = 190.0, q = mod(uTime * aK.w + aK.z * 40.0, L * 1.9) - L * 0.95; p += T * q; p.y += sin(uTime * 0.31 + aK.z * 30.0) * 1.2 - q * q * 0.0004; vM.w *= 1.0 - smoothstep(0.72, 0.95, abs(q) / L);
  } else if (aK.w > 0.0) p += T * sin(uTime * 0.021 + aK.z * 6.283) * aK.w;      // лодка, плывущие фонарики
  else if (aK.w < 0.0) o.x -= aK.w * aL.y * aL.y * (sin(uTime * 0.9 + aK.z * 40.0) * 0.4 + 0.8) * uWind.z;
  if (aK.w > 0.0 && aK.x < 2.5) p.y += sin(uTime * 0.8 + aK.z * 50.0) * 0.045;
  vec2 f = cameraPosition.xz - p.xz; f = f / max(length(f), 0.001);                // деталь с aOff повёрнута к камере вокруг вертикали
  p += vec3(f.y, 0.0, -f.x) * o.x + vec3(0.0, o.y, 0.0);
  vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

export const LAND_FRAG = `
varying vec2 vUv, vL; varying vec4 vK, vM; varying vec3 vP;
uniform sampler2D uMap, uNoise; uniform float uTime, uFade, uLantern, uNight, uSat; uniform vec3 uWind, uSunDir, uHor, uGlow, uMist, uShade, uHill, uFar, uCloud, uSun, uTint, uTone;
vec4 N(vec2 p){ return textureLod(uNoise, p, 0.0); }
const vec3 LUM = vec3(0.25, 0.62, 0.13);
void main(){
  float kind = floor(vK.x + 0.5), dep = vK.y, a = 1.0; vec3 c = vec3(0.0);
  vec2 dx = dFdx(vUv), dy = dFdy(vUv);
  vec3 V = normalize(vP - cameraPosition); float az = dot(normalize(V.xz), normalize(uSunDir.xz)), toSun = clamp(az * 0.5 + 0.5, 0.0, 1.0);
  vec3 air = mix(mix(uFar, uHor, 0.35 + 0.5 * dep), uGlow, 0.30 * toSun * toSun * toSun * (1.0 - 0.7 * uNight));
  float ang = atan(vP.z, vP.x) * 0.15915494, warm = clamp(uLantern * 1.7 - vK.z * 0.7, 0.0, 1.0);
  float side = vM.y > 0.0 ? smoothstep(0.0, vM.y, vL.x) * smoothstep(0.0, vM.y, 1.0 - vL.x) : 1.0;
  if (kind == 0.0 || kind == 6.0) {
    vec2 uv = vUv; float refl = vM.z;
    if (refl > 0.5) { // дрожащее отражение: горизонтальные полоски, чем дальше от берега, тем сильнее
      float w = N(vec2(vP.x * 0.011 + vP.z * 0.009, vP.y * 0.55 - uTime * 0.012)).r - 0.5, w2 = N(vec2(vP.x * 0.03 + vP.z * 0.02 + uTime * 0.01, vP.y * 1.7)).g - 0.5;
      uv += vec2(w * 0.010 + w2 * 0.005, w2 * 0.012) * (0.25 + vL.y);
    }
    vec4 t = textureGrad(uMap, uv, dx, dy); float lum = dot(t.rgb, LUM);
    if (kind == 6.0) {
      float paper = smoothstep(0.10, 0.34, lum) * smoothstep(0.0, 0.02, t.r - t.b);
      a = paper * warm * (1.0 - 0.35 * dep) * (0.92 + 0.08 * sin(uTime * (1.5 + vK.z * 3.0) + vK.z * 60.0)); c = vec3(1.0, 0.60, 0.22) * (0.75 + 0.5 * vK.z) * vM.w;
      a *= refl > 0.5 ? 0.6 : 1.0;
    } else {
      vec3 alb = mix(vec3(lum), t.rgb, uSat) * uTone; alb.g += 0.075 * uTint.r * max(alb.r - alb.g, 0.0);
      vec3 lit = uMist * (1.02 + 0.55 * uNight) + uSun * mix(0.42, 0.10, toSun);            // против солнца склон темнее
      c = alb * lit + alb * uSun * smoothstep(0.18, 0.7, lum) * 0.28;
      c = mix(c, c * uGlow * 1.5, 0.14 * (1.0 - uNight)); c = mix(c, uFar * (0.35 + lum), 0.45 * dep * smoothstep(0.45, 0.12, lum)); // тени вдали синеют
      float haze = clamp(dep * (1.0 - 0.28 * uNight) + (1.0 - vL.y) * (1.0 - vL.y) * vM.x * 0.7, 0.0, 0.94);
      c = mix(c, air, haze);
      a = t.a * side;
      if (refl > 0.5) { c = mix(c * (1.0 + 0.4 * dep), uShade, 0.22 * (1.0 - dep)); a *= (0.80 + 0.35 * dep - 0.30 * vL.y) * (0.82 + 0.4 * (N(vec2(ang * 9.0, vP.y * 0.9 + uTime * 0.01)).g - 0.4)); }
      else if (vM.x > 0.0) { float n = N(vec2(ang * 7.0 + uTime * 0.0012, vP.y * 0.02 + 0.3)).r - 0.5; float f = smoothstep(0.0, vM.x, vL.y + n * vM.x * 0.9 * step(0.02, vL.y)); c = mix(mix(uMist, uHor, 0.35 + dep * 0.5), c, 0.25 + 0.75 * f); a *= f; }
    }
  } else if (kind == 1.0) { // гребень: насыщенный верх тает книзу
    float h = vL.y, n = N(vec2(ang * 8.0 + uTime * 0.0012, vP.y * mix(0.06, 0.02, dep))).r;
    c = mix(uHill, uFar, smoothstep(0.0, 0.75, dep)); c = mix(c, uTint * uMist * 1.1, vM.w * (1.0 - dep * 0.6)); c = mix(c, uHor, smoothstep(0.7, 1.0, dep) * 0.45);
    c *= 0.94 + 0.16 * N(vec2(ang * 60.0, vP.y * 0.09)).g; c = mix(c, uGlow, toSun * toSun * 0.2);
    float f = smoothstep(0.04, 0.95, h + (n - 0.5) * 0.45); c = mix(mix(uMist, uHor, dep * 0.6), c, mix(1.0, f, vM.x));
    a = mix(1.0, smoothstep(0.0, 0.42, h + (n - 0.5) * 0.3) * smoothstep(0.0, 0.1, h), vM.x); if (vM.z > 0.5) { c = mix(c, uShade, 0.25); a = 0.62 * (1.0 - 0.75 * h) ; }
  } else if (kind == 2.0) { // огонь с ореолом; отражение — вытянутая дорожка
    vec2 q = vL * 2.0 - 1.0; if (vM.z > 0.5) q.x += (N(vec2(vK.z, vP.y * 0.8 - uTime * 0.03)).r - 0.5) * 0.9 * (1.0 - vL.y);
    float r = length(q), g = exp(-r * r * 5.0) * smoothstep(1.0, 0.6, r); g = vM.z > 0.5 ? g * 0.45 * (0.6 + 0.8 * N(vec2(vK.z * 3.0, vP.y * 1.3 - uTime * 0.05)).g) : g * 0.42 + 1.3 * smoothstep(0.17, 0.07, r) * vM.x;
    g *= vM.w * warm * (0.92 + 0.08 * sin(uTime * 2.3 + vK.z * 70.0));
    c = mix(vec3(0.85, 0.27, 0.055), vec3(1.0, 0.62, 0.24), clamp(g * 1.2 - 0.25, 0.0, 1.0)) * min(g, 1.0); a = clamp(g * 1.5, 0.0, 0.9); // альфа гасит фон под огнём: цвет остаётся тёплым
  } else if (kind == 3.0) { // дым из трубы
    float y = vL.y, x = (vL.x - 0.5) * 2.0 - y * y * 0.45 * uWind.x - (N(vec2(y * 0.35 - uTime * 0.025, vK.z)).r - 0.5) * 2.2 * y; float w = 0.10 + 0.55 * y;
    a = smoothstep(w, 0.0, abs(x)) * smoothstep(0.0, 0.06, y) * pow(1.0 - y, 1.5) * (0.45 + N(vec2(x * 0.18, y * 0.5 - uTime * 0.035 + vK.z)).g) * vM.w; c = mix(uMist, uCloud, 0.5) * mix(1.0, 0.92, dep);
  } else if (kind == 4.0) { // полоса тумана
    float n = N(vec2(ang * 9.0 + uTime * 0.0016 * (0.6 + vK.z) + vK.z, vL.y * 0.22 + vK.z * 3.0)).r * 0.65 + N(vec2(ang * 23.0 - uTime * 0.0012, vL.y * 0.5 + vK.z)).g * 0.35;
    float y = vL.y; a = smoothstep(0.0, 0.32, y) * smoothstep(1.0, 0.45, y) * smoothstep(0.26, 0.72, n + 0.16 * (0.5 - y)) * vM.w * side; c = mix(mix(uShade, uMist, 0.55 + 0.6 * n), uHor, dep * 0.7); c = mix(c, uGlow, 0.25 * toSun * toSun * (1.0 - uNight));
  } else { // птица: два взмаха крыла
    vec2 q = vL * 2.0 - 1.0; float x = abs(q.x), beat = sin(uTime * 5.2 + vK.z * 50.0) * smoothstep(-0.4, 0.5, sin(uTime * 0.6 + vK.z * 9.0));
    float y = q.y - (0.62 * x * beat - 0.55 * x * x + 0.1 * (1.0 - x)); a = smoothstep(0.16 * (1.0 - x) + 0.05, 0.02, abs(y)) * smoothstep(1.0, 0.85, x) * vM.w * (1.0 - uNight * 0.8); c = mix(uHill * 0.5, uFar, 0.15 + dep);
  }
  float d = N(gl_FragCoord.xy * 0.0021).r, k = smoothstep(0.0, 1.0, uFade * 1.7 - d * 0.7); // растворение: клубами, а не ровной плёнкой
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
  if (kind != 2.0) gl_FragColor.rgb *= clamp(a, 0.0, 1.0);
  gl_FragColor *= uFade >= 1.0 ? 1.0 : k;
}`;
