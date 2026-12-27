// life/koi-skin.ts — шкура карпов: видеокарта один раз печёт окрасы (слой на рыбу), общий рельеф чешуи и головы и лист плавников.
import * as THREE from 'three';
import type { Ctx } from '../core/types.ts';

/** Породы по слоям: у каждой рыбы стаи своя. */
export const KINDS = ['kohaku', 'showa', 'platinum', 'asagi', 'tancho', 'sanke', 'inazuma', 'chagoi', 'yamabuki'] as const;
export type Kind = typeof KINDS[number];
/** Пятно: место вдоль тела (0 нос … 1 корень хвоста), сторона (0 хребет, ±0.5 боковая линия, ±1 брюхо), полуоси. */
type Spot = [s: number, t: number, rs: number, rt: number];

interface Coat { id: number; hi?: Spot[]; sumi?: Spot[]; metal?: number; fin: number; root: number; /** докуда окрашен корень плавника; полосы туши */ rootTo?: number; stripes?: number; alpha?: number }
// Хи (красное) идёт ступенями и не спускается ниже боковой линии; нос и корень хвоста у кохаку белые; у санкэ нет туши на голове, у сёва она обвивает тело.
export const COATS: Record<Kind, Coat> = {
  kohaku: { id: 0, fin: 0xf4ece0, root: 0xf6e6da, hi: [[0.135, 0.0, 0.058, 0.25], [0.33, 0.05, 0.125, 0.4], [0.4, -0.2, 0.07, 0.28], [0.63, -0.06, 0.095, 0.42], [0.67, 0.2, 0.05, 0.25], [0.865, 0.03, 0.045, 0.45]] },
  showa: { id: 1, fin: 0xe9e2d8, root: 0x141215, rootTo: 0.5, hi: [[0.13, -0.08, 0.075, 0.26], [0.4, 0.1, 0.12, 0.42], [0.58, -0.12, 0.08, 0.4], [0.83, 0.05, 0.07, 0.42]], sumi: [[0.035, 0.16, 0.05, 0.3], [0.15, 0.3, 0.06, 0.22], [0.26, -0.3, 0.05, 0.42], [0.31, -0.04, 0.035, 0.2], [0.34, 0.5, 0.05, 0.28], [0.49, -0.12, 0.045, 0.3], [0.52, 0.32, 0.06, 0.3], [0.68, -0.38, 0.07, 0.4], [0.71, 0.02, 0.04, 0.24], [0.93, 0.12, 0.05, 0.6]] },
  platinum: { id: 2, metal: 0.62, fin: 0xf2f1ea, root: 0xf6f4ea, alpha: 1.15 },
  asagi: { id: 3, fin: 0xe6ddd2, root: 0xc4502a, rootTo: 0.42 },
  tancho: { id: 4, fin: 0xf6f0e8, root: 0xf6efe6, hi: [[0.122, 0.0, 0.058, 0.25]] },
  sanke: { id: 5, fin: 0xf2eadf, root: 0xf2e6da, stripes: 0.9, hi: [[0.13, 0.03, 0.062, 0.24], [0.31, -0.08, 0.1, 0.4], [0.47, 0.1, 0.1, 0.42], [0.76, -0.05, 0.085, 0.4]], sumi: [[0.265, 0.2, 0.026, 0.13], [0.385, -0.24, 0.032, 0.17], [0.44, 0.02, 0.018, 0.09], [0.565, 0.24, 0.03, 0.17], [0.62, -0.12, 0.034, 0.17], [0.735, 0.2, 0.024, 0.13], [0.86, -0.05, 0.028, 0.18]] },
  inazuma: { id: 6, fin: 0xf6e8d8, root: 0xf0b48a, rootTo: 0.25, hi: [[0.14, 0.02, 0.06, 0.26], [0.24, 0.16, 0.07, 0.28], [0.34, -0.02, 0.07, 0.3], [0.43, -0.2, 0.075, 0.28], [0.53, -0.04, 0.07, 0.28], [0.62, 0.17, 0.075, 0.28], [0.73, 0.02, 0.07, 0.32], [0.83, -0.12, 0.055, 0.34]] },
  chagoi: { id: 7, metal: 0.12, fin: 0xb58a55, root: 0x8a6034, rootTo: 0.6, alpha: 1.15 },
  yamabuki: { id: 8, metal: 0.36, fin: 0xf6d678, root: 0xeab33c, rootTo: 0.6, alpha: 1.15 },
};

const VERT = 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** Развёртка: u — вдоль тела, v — вокруг; спине отдано больше места, чем брюху. t: 0 хребет, ±1 брюхо. */
export const wrapV = (t: number) => { const a = Math.abs(t); return 0.5 + 0.5 * Math.sign(t) * a * (1.4 - 0.4 * a); };
const COMMON = /* glsl */ `precision highp float; varying vec2 vU;
float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n1(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ return n1(p)*.55 + n1(p*2.1+7.)*.28 + n1(p*4.3+3.)*.17; }
vec2 coord(vec2 u){ float a = abs(u.y - .5) * 2., t = (1.4 - sqrt(max(1.96 - 1.6 * a, 0.))) / .8; return vec2(u.x, sign(u.y - .5) * t); }
const float DS = .0212, DT = 1. / 13.;
float operc(float t){ float a = abs(t); return .172 + .062 * sin(clamp((a - .1) / .75, 0., 1.) * 3.1416) + .012 * a; } // задний край жаберной крышки
float preop(float t){ float a = abs(t); return .128 + .034 * sin(clamp((a - .22) / .6, 0., 1.) * 3.1416); }
float scaled(vec2 p){ return smoothstep(.0, .028, p.x - operc(p.y)) * smoothstep(1.03, .97, p.x); }
/** Черепица чешуи: возвращает расстояние до свободного края (1 — край), c — центр чешуи, d — её продольная координата. */
float scales(vec2 p, out vec2 c, out float d){
  vec2 g = vec2((p.x - .15) / DS, p.y / DT); float i0 = floor(g.x);
  for (int k = -2; k <= 1; k++) { float i = i0 + float(k), o = mod(i, 2.) * .5, j = floor(g.y - o + .5) + o; vec2 q = vec2(g.x - i, g.y - j); float r = length(q / vec2(1.72, .66));
    if (r < 1.) { c = vec2(.15 + i * DS, j * DT); d = q.x / 1.72; return r; } }
  c = p; d = 0.; return 0.; }`;
const plane = (p: string) => `vec2 p = coord(vU); vec2 iso = vec2(p.x, p.y * .3); ${p}`;

const SKIN = COMMON + /* glsl */ `
uniform int uKind; uniform vec4 uHi[12]; uniform vec4 uSu[12];
float un(float m, float v){ float h = max(.35 - abs(m - v), 0.) / .35; return max(m, v) + h * h * .0875; }
/** Поля пятен: x — красное, y — тушь; больше нуля — внутри. Рваность двух масштабов. */
vec2 blobs(vec2 p){ vec2 q = vec2(p.x, p.y * .3), a = q * 15., b = q * 60.; p += (vec2(fbm(a + 3.), fbm(a + 34.)) - .5) * vec2(.05, .17) + (vec2(n1(b + 3.), n1(b - 3.)) - .5) * vec2(.009, .03);
  vec2 m = vec2(-1.); for (int i = 0; i < 12; i++) { vec4 h = uHi[i], k = uSu[i]; if (h.z > 0.) m.x = un(m.x, 1. - length((p - h.xy) / h.zw)); if (k.z > 0.) m.y = un(m.y, 1. - length((p - k.xy) / k.zw)); } return m; }
void main(){ ${plane('')}
  vec2 c; float d, r = scales(p, c, d), sc = scaled(p), a = abs(p.y), rnd = h1(c * 91.7);
  float dorsal = smoothstep(.62, .0, a), belly = smoothstep(.55, .95, a), head = 1. - smoothstep(-.03, .02, p.x - operc(p.y));
  float edge = smoothstep(.74, .98, r) * sc, core = smoothstep(.75, .2, r) * sc, cloud = fbm(iso * 26.);
  vec3 shiro = mix(vec3(.93, .87, .78), vec3(.97, .94, .89), cloud); shiro = mix(shiro, vec3(.90, .72, .62), head * .28 * smoothstep(.2, .9, cloud)); // белое — живое, а не бумага: на голове просвечивает розовое
  vec3 beni = vec3(.55, .040, .010), col = shiro; float net = .16, hi = 0., su = 0.;
  // край пятна: сзади ровный, по чешуйкам (кива), спереди размыт сквозь чешую (саси)
  vec2 at = mix(p, c, sc);
  vec2 bp = blobs(p), bc = blobs(at); float hp = bp.x, hc = bc.x, front = smoothstep(-.1, .1, dFdx(hp) / max(dFdx(p.x), 1e-5) * .1);
  hi = smoothstep(-mix(.03, .22, front * sc), mix(.03, .2, front * sc), mix(hp, hc, .82 * sc));
  su = smoothstep(-.06, .07, mix(bp.y, bc.y, .6 * sc));
  if (uKind == 6) beni = vec3(.72, .125, .010); if (uKind == 4) beni = vec3(.60, .03, .014); if (uKind == 1) beni = vec3(.50, .036, .010);
  beni *= .86 + .3 * cloud; beni = mix(beni, beni * vec3(1.18, 1.6, 1.5), core * .25); // середина чешуйки светлее
  if (uKind == 2) { col = mix(vec3(.74, .75, .73), vec3(.93, .93, .89), .35 + .65 * core); col = mix(col, vec3(.95, .95, .92), head); net = .42; }
  if (uKind == 8) { col = mix(vec3(.86, .42, .03), vec3(1., .66, .13), .3 + .7 * core); col = mix(col, vec3(1., .66, .16), head); col = mix(col, vec3(1., .86, .52), belly * .7); net = .5; }
  if (uKind == 7) { col = mix(vec3(.20, .105, .034), vec3(.40, .235, .085), .25 + .75 * core); col = mix(col, vec3(.36, .20, .072), head); col = mix(col, vec3(.60, .42, .20), belly); col *= .9 + .25 * cloud; net = .62; }
  if (uKind == 3) { // асаги: сизая сетка по спине, чистая светлая голова, хи на щеках, боках и брюхе
    vec3 ao = mix(vec3(.055, .105, .165), vec3(.32, .43, .50), smoothstep(.95, .3, r + (rnd - .5) * .12)); ao = mix(ao, vec3(.55, .62, .64), smoothstep(.8, 1., 1. - r) * .35);
    col = mix(ao, mix(vec3(.66, .69, .68), vec3(.82, .81, .77), cloud), head);
    float side = a + (n1(iso * 40.) - .5) * .14 - .06 * smoothstep(.6, .95, p.x), hs = smoothstep(.50, .60, mix(side, abs(at.y) + (rnd - .5) * .05, .5 * sc)) ; hs = mix(hs, smoothstep(.44, .54, side), head) * smoothstep(.03, .09, p.x);
    col = mix(col, vec3(.62, .14, .035) * (.85 + .35 * cloud), hs * .95); col = mix(col, shiro, smoothstep(.8, .92, a)); net = .12; }
  col = mix(col, beni, hi);
  if (uKind == 1) { float w = su; col = mix(col, vec3(.012, .011, .014), w); net = .14; }
  if (uKind == 5) { col = mix(col, vec3(.011, .011, .015), su * step(a, .6) * sc); net = .13; }
  col *= 1. - net * edge * vec3(.75, .95, 1.); col *= 1. + .10 * core * (1. - su);
  col *= 1. - .10 * sc * rnd * (1. - hi);
  // спинной гребень, сосуды, поры боковой линии
  col *= 1. - .16 * smoothstep(.05, .0, a) * smoothstep(.2, .3, p.x);
  float pore = smoothstep(.016, .004, abs(a - .5)) * smoothstep(.35, .1, abs(d - .35)) * sc; col *= 1. - .35 * pore * (1. - su);
  // анатомия головы: щели крышек, ноздри, глазницы, губы
  float go = p.x - operc(p.y), gp = p.x - preop(p.y);
  col *= 1. - .62 * smoothstep(.011, .001, abs(go - .003)) * smoothstep(.12, .24, a) * vec3(.7, .95, 1.);
  col *= 1. - .22 * smoothstep(.007, .0, abs(gp)) * smoothstep(.24, .34, a) * smoothstep(.86, .7, a);
  col = mix(col, col * vec3(.9, .45, .38), .5 * smoothstep(.03, .0, abs(go - .012)) * step(0., go) * smoothstep(.15, .3, a) * (1. - su));
  float no = length((vec2(p.x, a) - vec2(.046, .24)) * vec2(1., .19)); col *= 1. - .8 * smoothstep(.0075, .0035, no);
  float ey = length((vec2(p.x, a) - vec2(.088, .40)) * vec2(1., .22)); col = mix(col, col * vec3(.55, .42, .36), smoothstep(.026, .016, ey) * .8);
  col = mix(col, vec3(.62, .30, .22), smoothstep(.016, .004, p.x) * .55 * (1. - su)); 
  col = mix(col, shiro * vec3(1., .95, .9), belly * .35 * (1. - su) * float(uKind != 7 && uKind != 8 && uKind != 3));
  gl_FragColor = vec4(sqrt(clamp(col, 0., 1.)), hi * (1. - su)); }`;

// Рельеф: rg — наклон, b — тёмная кромка чешуи, a — своё число чешуйки (искры перламутра)
const RELIEF = COMMON + /* glsl */ `
float H(vec2 u){ vec2 p = coord(u), c; float d, r = scales(p, c, d), sc = scaled(p), a = abs(p.y);
  float h = sc * (.55 * (d + .5) * smoothstep(1., .86, r) + .35 * smoothstep(1., .55, r)); h += .2 * sc * (h1(c * 37.) - .5);
  float go = p.x - operc(p.y), gm = smoothstep(.1, .26, a), gp = p.x - preop(p.y);
  h += gm * 2.6 * (smoothstep(-.06, -.006, go) * smoothstep(.007, -.004, go));
  h += .8 * smoothstep(.22, .34, a) * smoothstep(-.03, -.002, gp) * smoothstep(.006, -.002, gp);
  float no = length((vec2(p.x, a) - vec2(.046, .24)) * vec2(1., .19)); h += smoothstep(.013, .008, no) * .5 - smoothstep(.008, .003, no) * 1.4;
  float ey = length((vec2(p.x, a) - vec2(.088, .40)) * vec2(1., .22)); h += 1.2 * smoothstep(.034, .022, ey) - 1.4 * smoothstep(.022, .012, ey);
  h += .5 * (1. - smoothstep(-.03, 0., go)) * fbm(vec2(p.x, p.y * .3) * 34.); // кожа головы чуть бугристая
  h += .8 * smoothstep(.07, .0, a) * smoothstep(.17, .3, p.x);
  h -= .7 * sc * smoothstep(.014, .004, abs(a - .5)) * smoothstep(.3, .1, abs(d - .35)); return h; }
void main(){ vec2 e = vec2(1. / 1024., 1. / 384.); float o = H(vU), x = (H(vU + vec2(e.x, 0.)) - o) * 2., y = (H(vU + vec2(0., e.y)) - o) * 2.;
  vec2 p = coord(vU), c; float d, r = scales(p, c, d); gl_FragColor = vec4(.5 - vec2(x, y) * .42, smoothstep(.72, 1., r) * scaled(p), h1(c * 53.1) * scaled(p)); }`;

// Плавники: три полосы — грудной, хвост, спинной. r — луч, g — плотность, b — наклон поперёк лучей, a — пятнистость
const FINS = COMMON + /* glsl */ `
float rays(float u, float n, float v){ float x = u * n; float a = pow(abs(cos(x * 3.1416)), 5.), b = pow(abs(cos(x * 6.2832)), 4.); return mix(a, max(a * .8, b * .75), smoothstep(.35, .6, v)); }
void main(){ float k = floor(vU.x * 3.), u = (fract(vU.x * 3.) - .04) / .92, v = vU.y; float n = k < .5 ? 15. : k < 1.5 ? 20. : 17.;
  float w = u + sin(v * 4. + u * 6.) * .006, r = rays(w, n, v), dr = rays(w + .008, n, v) - rays(w - .008, n, v);
  float tatter = n1(vec2(u * n * 2., k * 9.)) * .05 + n1(vec2(u * 7., k)) * .03, edge = smoothstep(1.0, .86, v + tatter - r * .03);
  float side = k > .5 && k < 1.5 ? smoothstep(-.01, .03, u) * smoothstep(1.01, .97, u) : 1.;
  float seg = .85 + .15 * step(.35, fract(v * 26. + h1(vec2(floor(u * n), k)))); // лучи членистые
  float den = (.42 + .55 * r * seg) * mix(1., .75, v) + .55 * smoothstep(.36, .0, v);
  gl_FragColor = vec4(r * seg, clamp(den, 0., 1.) * edge * side, .5 + dr * .5, fbm(vec2(u * 9., v * 7.) + k * 13.)); }`;

export interface Skin { coat: THREE.Texture; relief: THREE.Texture; fins: THREE.Texture; bytes: number }
/** Печёт все карты за девять мелких проходов; после потери контекста печёт заново. */
export function bakeSkin(ctx: Ctx): Skin {
  const k = ctx.quality.mobile ? 0.625 : 1, W = 1024 * k, H = 384 * k, F = ctx.quality.mobile ? 384 : 512, R = ctx.renderer;
  const opt = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false } as const;
  const coat = new THREE.WebGLArrayRenderTarget(W, H, KINDS.length, opt), relief = new THREE.WebGLRenderTarget(W, H, opt), fins = new THREE.WebGLRenderTarget(F, F, opt);
  for (const t of [coat, relief, fins]) t.texture.anisotropy = 8;
  const spots = () => ({ value: Array.from({ length: 12 }, () => new THREE.Vector4()) }), u = { uKind: { value: 0 }, uHi: spots(), uSu: spots() };
  const bake = () => {
    const mk = (fragmentShader: string) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false });
    const mats = [mk(SKIN), mk(RELIEF), mk(FINS)], geo = new THREE.PlaneGeometry(2, 2), scene = new THREE.Scene(), cam = new THREE.Camera(), quads = mats.map((m) => { const q = new THREE.Mesh(geo, m); q.frustumCulled = false; scene.add(q); return q; }), show = (i: number) => quads.forEach((q, j) => { q.visible = i === j; });
    const old = R.getRenderTarget(), shadow = R.shadowMap.needsUpdate; R.shadowMap.needsUpdate = false;
    R.setRenderTarget(coat, 0); R.compile(scene, cam); show(0); // шейдеры собираются разом
    KINDS.forEach((name, i) => {
      const c = COATS[name]; u.uKind.value = c.id;
      ([[u.uHi, c.hi], [u.uSu, c.sumi]] as const).forEach(([q, list]) => q.value.forEach((v, j) => { const s = list?.[j]; if (s) v.set(...s); else v.set(0, 0, 0, 0); }));
      R.setRenderTarget(coat, i); R.render(scene, cam);
    });
    show(1); R.setRenderTarget(relief); R.render(scene, cam); show(2); R.setRenderTarget(fins); R.render(scene, cam);
    R.setRenderTarget(old); R.shadowMap.needsUpdate = shadow; geo.dispose(); mats.forEach((m) => m.dispose());
  };
  bake(); ctx.canvas.addEventListener('webglcontextrestored', () => bake());
  return { coat: coat.texture, relief: relief.texture, fins: fins.texture, bytes: Math.round((W * H * (KINDS.length + 1) + F * F) * 4 * 4 / 3) };
}
