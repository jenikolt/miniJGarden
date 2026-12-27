// decor/flora/foliage.ts — материалы листвы (ветер волной, просвет на солнце) и накопитель геометрии Soup.
import type { Ctx, Env } from '../../core/types.ts';
import * as THREE from 'three';
import { tileUV, TILE } from './atlas.ts';

// sway — вес в метрах при силе ветра 1; flut — мелкая дрожь листа в метрах.
const WIND = /* glsl */`
uniform float uTime; uniform vec3 uWind;
vec3 floraWind(vec3 p, float sway, float flut){
  float s = uWind.z, a = p.x * .93 + p.z * .36;
  float w = .5 + .5 * sin(a * .62 - uTime * 1.55 + sin(p.z * .55 + uTime * .21) * 1.1); // фронт порыва идёт по саду
  float g = s * (.3 + 1.05 * w * w);
  float o = (sin(uTime * 1.9 + a * 1.3) * .6 + sin(uTime * 3.1 + p.z * 2.1 - p.x * .7) * .4) * (.12 + .38 * s);
  vec3 d = vec3(uWind.x, 0., uWind.y) * (g + o) * sway;
  d.z += o * .35 * sway; d.y -= abs(g) * .22 * sway;
  vec3 k = vec3(uTime * 6.3 + p.x * 21. + p.z * 13., uTime * 7.7 + p.z * 24. + p.y * 11., uTime * 5.6 + p.y * 19. + p.x * 9.);
  return d + sin(k) * flut * (.18 + 1.1 * s * w);
}`;
const PROJECT = /* glsl */`
vec4 floraW = vec4(transformed, 1.0); float floraS = 1.0;
#ifdef USE_INSTANCING
  floraW = instanceMatrix * floraW; floraS = length(instanceMatrix[1].xyz);
#endif
floraW = modelMatrix * floraW;
#ifdef FLORA_FLOAT
  floraW.y += sin(uTime * .9 + floraW.x * 1.7 + floraW.z * 1.1) * .006 * (.6 + uWind.z); // лист на воде
#endif
#ifdef FLORA_ISWAY
  floraW.xyz += floraWind(floraW.xyz, aSway, aWind.y);
#else
  floraW.xyz += floraWind(floraW.xyz, aWind.x * floraS, aWind.y);
#endif
vec4 mvPosition = viewMatrix * floraW;
gl_Position = projectionMatrix * mvPosition;`;

/** crown — вес нормали кроны, sss — сила просвета, inst — вес ветра у каждого инстанса, prev — материал, чей патч сохранить. */
interface WindOptions { crown?: number; sss?: number; atlas?: boolean; float?: boolean; inst?: boolean; key?: string; prev?: THREE.Material | null }
/** Впрыснуть ветер в любой материал (нужен атрибут aWind vec2). */
export function windify<M extends THREE.Material>(mat: M, env: Env, { crown = 0, sss = 0, atlas = false, float = false, inst = false, key = '', prev = null }: WindOptions = {}): M {
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev.onBeforeCompile(sh, r); // фактура художника сохраняется
    sh.uniforms.uTime = env.uniforms.uTime; sh.uniforms.uWind = env.uniforms.uWind;
    sh.vertexShader = (float ? '#define FLORA_FLOAT\n' : '') + (inst ? '#define FLORA_ISWAY\n' : '') + sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aWind;' + (inst ? '\nattribute float aSway;' : '') + (crown ? '\nattribute vec3 aCrown;' : '') + WIND)
      .replace('#include <project_vertex>', PROJECT)
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = floraW;');
    // Нормаль карточки тянем к сфере кроны — свет ложится объёмом
    if (crown) sh.vertexShader = sh.vertexShader.replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
      transformedNormal = normalize(mix(normalize(transformedNormal), normalize(normalMatrix * aCrown), ${crown.toFixed(2)}));`);
    if (atlas) {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          { vec2 q = vMapUv * vec2(textureSize(map, 0)); vec2 dx = dFdx(q), dy = dFdy(q);
            diffuseColor.a *= 1. + .22 * max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy)) + 1e-6)); }`)
        // нормаль не переворачиваем на изнанке: она принадлежит кроне, а не карточке
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    }
    if (sss) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      { float back = pow(saturate(dot(geometryViewDir, -directLight.direction) * .5 + .5), 3.);
        float wrap = saturate(.45 - dot(geometryNormal, directLight.direction) * .55);
        reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(1.12, 1., .62) * (back * .55 + wrap * .16) * ${sss.toFixed(2)}; }
      #endif`);
  };
  mat.customProgramCacheKey = () => 'flora:' + [crown, sss, atlas, float, inst, key].join() + (prev ? prev.customProgramCacheKey() : '');
  return mat;
}

// alphaToCoverage пишет alpha < 1 в холст, и сквозь края листьев видна страница: альфу холста только складываем.
const KEEP_ALPHA = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor };
export function createFoliage(ctx: Ctx, atlas: THREE.DataTexture) {
  const env = ctx.env;
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ map: atlas, vertexColors: true, roughness: 0.82, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.42, alphaToCoverage: true, envMapIntensity: 0.5, ...KEEP_ALPHA, ...o });
  const depth = windify(new THREE.MeshDepthMaterial({ map: atlas, alphaTest: 0.5, side: THREE.DoubleSide }), env, { key: 'd' });
  const mats = {
    leaf: windify(std({}), env, { crown: 0.8, sss: 1, atlas: true }),          // карточки кроны (инстансы + aCrown)
    thin: windify(std({}), env, { crown: 0.72, sss: 1.7, atlas: true }),       // клён, бамбук: сильный просвет
    mesh: windify(std({}), env, { sss: 0.7, atlas: true }),                    // слитая геометрия
    float: windify(std({ roughness: 0.45 }), env, { sss: 0.4, atlas: true, float: true }),
    thinSway: windify(std({}), env, { crown: 0.72, sss: 1.7, atlas: true, inst: true }),
    depthSway: windify(new THREE.MeshDepthMaterial({ map: atlas, alphaTest: 0.5, side: THREE.DoubleSide }), env, { inst: true, key: 'd' }),
    depth,
  };
  mats.leaf.name = 'floraLeaf'; mats.thin.name = 'floraThin'; mats.mesh.name = 'floraMesh'; mats.float.name = 'floraFloat'; mats.thinSway.name = 'floraThinSway';
  return mats;
}

export type Foliage = ReturnType<typeof createFoliage>;

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
interface DomeOptions { col: THREE.Color; detail?: number; cut?: number; tile?: number; l0?: number; l1?: number; bump?: number; seed?: number; uv?: number; sway?: number }
/** Накопитель треугольников с UV атласа, цветом и весами ветра. */
export class Soup {
  /** Место, нормаль, UV, цвет, веса ветра, индексы. */
  declare p: number[]; declare n: number[]; declare t: number[]; declare c: number[]; declare w: number[]; declare i: number[];
  constructor() { this.p = []; this.n = []; this.t = []; this.c = []; this.w = []; this.i = []; }
  get count() { return this.p.length / 3; }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, tile: number, u: number, v: number, col: THREE.Color, l = 1, sway = 0, flut = 0) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.t.push(...tileUV(tile, u, v)); this.c.push(col.r * l, col.g * l, col.b * l); this.w.push(sway, flut);
    return this.count - 1;
  }
  /** Карточка: основание o, ось вверх up и вбок side (Vector3 с длиной), нормаль n; bend — прогиб вперёд. */
  card(o: THREE.Vector3, side: THREE.Vector3, up: THREE.Vector3, n: THREE.Vector3, tile: number, col: THREE.Color, { l0 = 1, l1 = 1, sway = 0, flut = 0, base = 0 } = {}) {
    const k = this.count;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) this.vert(o.x + side.x * (u - 0.5) + up.x * v, o.y + side.y * (u - 0.5) + up.y * v, o.z + side.z * (u - 0.5) + up.z * v, n.x, n.y, n.z, tile, u, v, col, v ? l1 : l0, v ? sway : base, v ? flut : 0);
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); return this;
  }
  /** Лента вдоль точек: width(t), прогиб жёлоба cup, цвет от l0 к l1. */
  strip(pts: THREE.Vector3[], width: (t: number) => number, side: THREE.Vector3, tile: number, col: THREE.Color, { l0 = 0.6, l1 = 1, sway = 0, flut = 0, cup = 0, solid = false } = {}) {
    const n = pts.length - 1, k = this.count, cols = cup ? 3 : 2;
    for (let j = 0; j <= n; j++) {
      const t = j / n, w = width(t), p = pts[j];
      _a.subVectors(pts[Math.min(n, j + 1)], pts[Math.max(0, j - 1)]).normalize(); _b.crossVectors(side, _a).normalize(); if (_b.y < 0) _b.negate();
      for (let q = 0; q < cols; q++) {
        const u = q / (cols - 1), s = (u - 0.5) * w, d = cup && q === 1 ? -cup * w : 0, e = cup ? (u - 0.5) * 0.9 : 0;
        _c.copy(_b).addScaledVector(side, -e).normalize();
        this.vert(p.x + side.x * s + _b.x * d, p.y + side.y * s + _b.y * d, p.z + side.z * s + _b.z * d, _c.x, _c.y, _c.z, solid ? TILE.solid : tile, solid ? 0.5 : u, solid ? 0.5 : t, col, l0 + (l1 - l0) * t, sway * t * t, flut * t);
      }
    }
    for (let j = 0; j < n; j++) for (let q = 0; q < cols - 1; q++) { const a = k + j * cols + q; this.i.push(a, a + 1, a + cols + 1, a, a + cols + 1, a + cols); }
    return this;
  }
  /** Бугристый купол с «плотным» тайлом: ядро куста, подушки мха, облака хвои. */
  dome(x: number, y: number, z: number, rx: number, ry: number, rz: number, { detail = 2, cut = -0.3, tile = TILE.leafDense, col, l0 = 0.45, l1 = 1, bump = 0.06, seed = 1, uv = 0.8, sway = 0 }: DomeOptions = {} as DomeOptions) {
    const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position; let h = seed * 7919.13;
    const rnd = () => { h = (h * 16807 + 11) % 2147483647; return h / 2147483647; };
    for (let f = 0; f < p.count; f += 3) {
      if (p.getY(f) < cut && p.getY(f + 1) < cut && p.getY(f + 2) < cut) continue;
      const k = this.count, r = rnd() * 6.283, cu = 0.5 + (rnd() - 0.5) * (1 - uv), cv = 0.5 + (rnd() - 0.5) * (1 - uv);
      for (let q = 0; q < 3; q++) {
        const a = p.getX(f + q), b = Math.max(cut, p.getY(f + q)), c = p.getZ(f + q);
        const m = 1 + bump * (Math.sin(a * 5.1 + seed * 1.7) * Math.cos(c * 4.7 + seed) + 0.6 * Math.sin(b * 8.3 + a * 6 + seed * 2.3) + 0.5 * Math.sin(c * 10.1 - a * 7.7 + seed));
        _a.set(a / rx, b / ry, c / rz).normalize();
        const t = Math.min(1, Math.max(0, (b - cut) / (1 - cut)));
        this.vert(x + a * rx * m, y + b * ry * m, z + c * rz * m, _a.x, _a.y, _a.z, tile, cu + Math.cos(r + q * 2.094) * uv * 0.5, cv + Math.sin(r + q * 2.094) * uv * 0.5, col, (l0 + (l1 - l0) * t) * (1 + (m - 1) * 3), sway, 0);
      }
      this.i.push(k, k + 1, k + 2);
    }
    g.dispose(); return this;
  }
  build() {
    const g = new THREE.BufferGeometry(), f = (a: number[], n: number) => new THREE.BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.t, 2)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('aWind', f(this.w, 2)); g.setIndex(this.i);
    return g;
  }
}

const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
/** Матрица: ось Y вдоль dir, поворот roll вокруг неё. */
export function alignY(pos: THREE.Vector3, dir: THREE.Vector3Like, roll: number, s: number, out = new THREE.Matrix4()) {
  _y.copy(dir).normalize(); _x.crossVectors(Math.abs(_y.y) > 0.95 ? _z.set(1, 0, 0) : UP, _y).normalize(); _z.crossVectors(_x, _y);
  const c = Math.cos(roll), q = Math.sin(roll); const x2 = _a.copy(_x).multiplyScalar(c).addScaledVector(_z, q), z2 = _b.copy(_z).multiplyScalar(c).addScaledVector(_x, -q);
  return out.makeBasis(x2.multiplyScalar(s), _y.multiplyScalar(s), z2.multiplyScalar(s)).setPosition(pos);
}

/** Список инстансов листвы: матрица, цвет, нормаль кроны. */
export class Cards {
  /** w — вес ветра на инстанс, нужен только бамбуку. */
  declare m: THREE.Matrix4[]; declare c: number[]; declare n: number[]; declare w?: number[];
  constructor() { this.m = []; this.c = []; this.n = []; }
  add(m: THREE.Matrix4, col: THREE.Color, n: THREE.Vector3) { this.m.push(m); this.c.push(col.r, col.g, col.b); this.n.push(n.x, n.y, n.z); }
  build(geo: THREE.BufferGeometry, mat: THREE.Material, depth: THREE.Material, { cast = false, receive = true, name = 'cards' } = {}) {
    const mesh = new THREE.InstancedMesh(geo.clone(), mat, this.m.length);
    this.m.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.c), 3);
    mesh.geometry.setAttribute('aCrown', new THREE.InstancedBufferAttribute(new Float32Array(this.n), 3));
    mesh.castShadow = cast; mesh.receiveShadow = receive; if (cast) mesh.customDepthMaterial = depth;
    mesh.computeBoundingSphere(); mesh.name = name; mesh.matrixAutoUpdate = false; this.m = []; return mesh;
  }
}
/** Плоский тайл с центром в начале (лицом по +Y) и складкой. */
export function patchGeo(tile: number, w = 1, h = 1, fold = 0, sway = 0, flut = 0, { root = 0.5 } = {}) {
  const s = new Soup(), W = new THREE.Color(1, 1, 1);
  for (const [u, v] of [[0, 0], [0.5, 0], [1, 0], [0, 1], [0.5, 1], [1, 1]]) { const e = Math.abs(u - 0.5) * 2; s.vert((u - 0.5) * w, -e * fold - v * v * fold * 0.8, (root - v) * h, 0, 1, 0, tile, u, v, W, 1, sway, flut); }
  s.i.push(0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4); return s.build();
}
