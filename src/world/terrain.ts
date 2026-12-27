// world/terrain.ts — плита-диорама: рельеф, срез земли со слоями, рама-основание.
import type { Ctx, PointXZ, Vec2, Vec3 } from '../core/types.ts';
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, mat4, smoothstep, lerp, type Batch } from '../core/kit.ts';
import { PLATE, SAND, SAND_BORDER, HOUSE, FENCE, PLACES, PATH, heightAt, pondSDF, rectDist } from '../core/layout.ts';
import { fbm, noise, roughStone, type Builder } from './util.ts';

const HOUSE_R = { x0: HOUSE.x0, x1: HOUSE.x1, z0: HOUSE.z0, z1: HOUSE.engawa.z1 };
const inSand = (x: number, z: number) => x > SAND.x0 + 0.01 && x < SAND.x1 - 0.01 && z > SAND.z0 + 0.01 && z < SAND.z1 - 0.01;

// Цвета — множители к материалу grass (его средний цвет зелёный), поэтому «земля» — сдвиг к красному.
const LAWN: Vec3 = [0.98, 0.82, 1.12], DRY: Vec3 = [1.32, 0.97, 1.3], DEEP: Vec3 = [0.7, 0.68, 0.86], MOSS: Vec3 = [0.62, 0.68, 0.6], EARTH: Vec3 = [0.7, 0.45, 1.05], WET: Vec3 = [0.4, 0.27, 0.62];
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function lawnColor(x: number, z: number, d: number): Vec3 {
  const big = fbm(x * 0.35 + 3, z * 0.35), mid = fbm(x * 1.4, z * 1.4 + 11), fine = noise(x * 6, z * 6);
  let c = mix(LAWN, DRY, smoothstep(0.52, 0.78, big) * 0.7);
  c = mix(c, DEEP, smoothstep(0.5, 0.75, mid) * 0.6);
  const wob = (mid - 0.5) * 0.9;
  // мох: у воды, у стволов, на теневой стороне дома
  let moss = smoothstep(1.5, 0.35, d + wob);
  for (const [p, r] of [[PLACES.pine, 1.7], [PLACES.maple, 2.1], [PLACES.tsukubai, 1.1]] as [PointXZ, number][]) moss = Math.max(moss, smoothstep(r, r * 0.35, Math.hypot(x - p.x, z - p.z) + wob));
  c = mix(c, MOSS, moss * 0.9);
  // почва: вдоль ограды, под свесом, вокруг дорожки
  const fenceD = Math.min(x - FENCE.x0, FENCE.x1 - x, z - FENCE.z0), front = FENCE.z1 - z;
  let earth = smoothstep(0.75, 0.1, fenceD + wob * 0.7) * 0.9;
  earth = Math.max(earth, smoothstep(0.3, 0, Math.abs(front) + wob * 0.3) * 0.7, smoothstep(0.65, 0.1, rectDist(x, z, HOUSE_R) + wob * 0.4));
  let pd = 9; for (const [px, pz] of PATH) pd = Math.min(pd, Math.hypot(x - px, z - pz));
  earth = Math.max(earth, smoothstep(0.52, 0.3, pd + wob * 0.25) * 0.75);
  c = mix(c, EARTH, earth);
  c = mix(c, WET, smoothstep(0.16, -0.1, d) * 0.85);
  // мягкое «запечённое» затенение
  const ao = 0.5 + 0.5 * smoothstep(-0.2, 0.55, rectDist(x, z, HOUSE_R));
  const ao2 = 0.72 + 0.28 * smoothstep(0, 0.45, Math.min(Math.abs(x - FENCE.x0), Math.abs(FENCE.x1 - x), Math.abs(z - FENCE.z0)));
  const ao3 = 0.75 + 0.25 * smoothstep(0, SAND_BORDER, rectDist(x, z, SAND));
  const k = ao * ao2 * ao3 * (0.93 + 0.14 * fine);
  return [c[0] * k, c[1] * k, c[2] * k];
}
function bedColor(x: number, z: number, d: number): Vec3 {
  const deep = smoothstep(-0.1, -1.5, d), n = fbm(x * 2.2, z * 2.2), k = lerp(0.95, 0.4, deep) * (0.75 + 0.5 * n);
  return [k * lerp(1.05, 0.7, deep), k * lerp(1.02, 0.95, deep), k * lerp(0.9, 0.95, deep)];
}

function lines(a: number, b: number, step: number, cuts: number[]) {
  const out = []; const n = Math.round((b - a) / step);
  for (let i = 0; i <= n; i++) { const v = a + ((b - a) * i) / n; if (!cuts.some((c) => Math.abs(c - v) < step * 0.4)) out.push(v); }
  return [...out, ...cuts].sort((p, q) => p - q);
}

/** p, n, c — место, нормаль и цвет: у вершины по три числа, у накопителя сплошным рядом. */
interface Vert { p: Vec3; n: Vec3; c: Vec3 }
interface VertList { p: number[]; n: number[]; c: number[] }
/** Узел сетки: s — под песком, d — до берега; L и B — готовые вершины дёрна и дна. */
interface GridNode extends PointXZ { s: boolean; d: number; L?: Vert; B?: Vert }
function groundGeometries() {
  const S = 0.2, e = 0.025;
  const xs = lines(PLATE.x0, PLATE.x1, S, [PLATE.x0, PLATE.x1, SAND.x0, SAND.x0 + e, SAND.x1 - e, SAND.x1]);
  const zs = lines(PLATE.z0, PLATE.z1, S, [PLATE.z0, PLATE.z1, SAND.z0, SAND.z0 + e, SAND.z1 - e, SAND.z1]);
  const V = xs.map((x) => zs.map((z): GridNode => ({ x, z, s: inSand(x, z), d: pondSDF(x, z) })));
  const lawn: VertList = { p: [], n: [], c: [] }, bed: VertList = { p: [], n: [], c: [] };
  const h = (v: GridNode) => (v.s ? -0.12 : heightAt(v.x, v.z));
  const prep = (v: GridNode, isBed: boolean): Vert => {
    const k = isBed ? 'B' : 'L'; if (v[k]) return v[k];
    const q = 0.07; let nx = 0, nz = 0;
    if (!v.s) { nx = heightAt(v.x - q, v.z) - heightAt(v.x + q, v.z); nz = heightAt(v.x, v.z - q) - heightAt(v.x, v.z + q); }
    const l = Math.hypot(nx, 2 * q, nz);
    const c: Vec3 = v.s ? [0.6, 0.34, 0.45] : isBed ? bedColor(v.x, v.z, v.d) : lawnColor(v.x, v.z, v.d);
    return (v[k] = { p: [v.x, h(v), v.z], n: [nx / l, (2 * q) / l, nz / l], c });
  };
  const push = (tri: GridNode[], isBed: boolean) => { const o = isBed ? bed : lawn; for (const v of tri) { const a = prep(v, isBed); o.p.push(...a.p); o.n.push(...a.n); o.c.push(...a.c); } };
  const ISO = -0.1; // граница дёрн/дно проходит точно по изолинии берега
  const cut = (a: GridNode, b: GridNode): GridNode => { const t = (ISO - a.d) / (b.d - a.d), x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t); return { x, z, s: false, d: ISO }; };
  const tri = (a: GridNode, b: GridNode, c: GridNode) => {
    const w = [a, b, c].map((v) => v.d < ISO), k = w.filter(Boolean).length;
    if (k === 0 || k === 3) return push([a, b, c], k === 3);
    const lone = k === 1, i = w.indexOf(lone), A = [a, b, c][i], Bv = [a, b, c][(i + 1) % 3], C = [a, b, c][(i + 2) % 3], ab = cut(A, Bv), ac = cut(A, C);
    push([A, ab, ac], lone); push([ab, Bv, C], !lone); push([ab, C, ac], !lone);
  };
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
    const a = V[i][j], b = V[i][j + 1], c = V[i + 1][j + 1], d = V[i + 1][j];
    if ((i + j) % 2) { tri(a, b, c); tri(a, c, d); } else { tri(a, b, d); tri(b, c, d); }
  }
  return [lawn, bed].map((o) => {
    const g = new THREE.BufferGeometry(), n = o.p.length / 3, uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { uv[i * 2] = o.p[i * 3]; uv[i * 2 + 1] = o.p[i * 3 + 2]; }
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3));
    return mergeVertices(g, 1e-4);
  });
}

/** Срез земли: слои с неровными границами; каждый слой — своя полоса с жёстким краем цвета. */
function cutGeometry(batch: Batch) {
  const r = rng(77), bot = -PLATE.thickness;
  const edges: { o: Vec2; d: Vec2; L: number; n: Vec2 }[] = [ // начало, направление, длина, нормаль наружу; обход даёт внешнюю сторону
    { o: [PLATE.x0, PLATE.z1], d: [1, 0], L: PLATE.x1 - PLATE.x0, n: [0, 1] }, { o: [PLATE.x1, PLATE.z1], d: [0, -1], L: PLATE.z1 - PLATE.z0, n: [1, 0] },
    { o: [PLATE.x1, PLATE.z0], d: [-1, 0], L: PLATE.x1 - PLATE.x0, n: [0, -1] }, { o: [PLATE.x0, PLATE.z0], d: [0, 1], L: PLATE.z1 - PLATE.z0, n: [-1, 0] },
  ];
  // y-границы слоёв: [средняя высота, размах, частота]; null — рельеф
  const B: (Vec3 | null)[] = [null, [-0.09, 0.05, 2.3], [-0.38, 0.13, 0.55], [-0.74, 0.2, 0.33], [-1.12, 0.16, 0.42], [bot, 0, 1]];
  const L: [mat: string, top: Vec3, bottom: Vec3, outTop: number, outBottom: number][] = [ // материал, цвет верха, цвет низа, вынос наружу верх/низ
    ['grass', [0.95, 0.95, 0.9], [0.55, 0.5, 0.5], 0, 0.028], ['soil', [0.5, 0.47, 0.45], [0.72, 0.68, 0.62], -0.02, -0.035],
    ['soil', [1.2, 1.15, 1.1], [1.5, 1.42, 1.3], -0.03, -0.012], ['soil', [2.9, 2.7, 2.5], [2.3, 2.15, 2.0], -0.02, -0.04], ['soil', [1.5, 1.55, 1.75], [0.95, 1.0, 1.1], -0.03, -0.01],
  ];
  edges.forEach((E, ei) => {
    const n = Math.round(E.L / 0.2);
    const at = (i: number, bi: number) => {
      const s = (E.L * i) / n, x = E.o[0] + E.d[0] * s, z = E.o[1] + E.d[1] * s, h = heightAt(x, z), q = B[bi];
      const u = x * 1.0 + z * 1.0 + ei * 0; // шум непрерывен через угол
      return { s, x, z, y: q ? q[0] + (fbm(u * q[2] + bi * 17, bi * 5.3) - 0.5) * 2 * q[1] + (bi < 3 ? h : h * 0.3 * (bi < 5 ? 1 : 0)) : h };
    };
    L.forEach(([mat, c0, c1, o0, o1], li) => {
      const p = [], uv = [], c = [], idx = [];
      for (let i = 0; i <= n; i++) {
        const corner = i === 0 || i === n;
        for (const [k, row, off, col] of [[0, li, o0, c0], [1, li + 1, o1, c1]] as [number, number, number, Vec3][]) {
          const v = at(i, row), j = corner ? 0 : off + (li ? (noise(v.s * 2.7 + li * 9 + ei * 31, k * 3.1 + li) - 0.5) * 0.035 : 0), t = 0.86 + 0.28 * noise(v.s * 3.1 + ei * 13, li * 4 + k);
          const y = v.y; p.push(v.x + E.n[0] * j, y, v.z + E.n[1] * j); uv.push(v.s, v.y); c.push(col[0] * t * (li ? 0.86 : 1), col[1] * t, col[2] * t * (li ? 1.2 : 1.3));
        }
        if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
      }
      const g = new THREE.BufferGeometry(); g.setIndex(idx);
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      g.computeVertexNormals(); batch.add(g, mat);
    });
    // камни в толще: галечный слой гуще, выше — одиночки
    const count = ei < 2 ? Math.round(E.L * 2.1) : Math.round(E.L * 0.9);
    for (let i = 0; i < count; i++) {
      const s = r.range(0.3, E.L - 0.3), deep = r() < 0.72, sz = deep ? r.range(0.045, 0.15) : r.range(0.03, 0.08), y = deep ? r.range(-1.3, -0.72) : r.range(-0.65, -0.25);
      const g = roughStone(r, sz * r.range(1, 1.7), sz * r.range(0.7, 1), sz, sz > 0.1 ? 1 : 0), t = r.range(0.75, 1.15), rot = Math.atan2(E.n[0], E.n[1]);
      batch.add(g, r() < 0.3 ? 'stoneDark' : 'stone', mat4(E.o[0] + E.d[0] * s - E.n[0] * 0.03, y, E.o[1] + E.d[1] * s - E.n[1] * 0.03, r.range(-0.2, 0.2), rot, r.range(-0.4, 0.4)), new THREE.Color(t, t * 0.97, t * 0.92));
      g.dispose();
    }
  });
}

function baseFrame(b: Builder) {
  const { x0, x1, z0, z1, thickness } = PLATE, y0 = -thickness - 0.1, y1 = -thickness + 0.2, o = 0.13, w = 0.2, c = 0x8a7a70;
  // верхний тонкий профиль + основной брус + уходящий внутрь цоколь
  for (const [out, lo, hi, col] of [[o, y0, y1, c], [o + 0.035, y0 + 0.02, y0 + 0.07, 0xb79b80], [o - 0.07, y0 - 0.14, y0 + 0.01, 0x4a4240]]) {
    b.span('woodDark', x0 - out, x1 + out, lo, hi, z1 + out - w, z1 + out, col, 0.012); b.span('woodDark', x0 - out, x1 + out, lo, hi, z0 - out, z0 - out + w, col, 0.012);
    b.span('woodDark', x0 - out, x0 - out + w, lo, hi, z0 - out + w - 0.005, z1 + out - w + 0.005, col, 0.012); b.span('woodDark', x1 + out - w, x1 + out, lo, hi, z0 - out + w - 0.005, z1 + out - w + 0.005, col, 0.012);
  }
  b.span('woodDark', x0, x1, y0 + 0.02, y0 + 0.06, z0, z1, 0x333333);
}

export function buildTerrain(ctx: Ctx, b: Builder, bedMaterial: THREE.MeshStandardMaterial) {
  const [lawn, bed] = groundGeometries();
  const ground = new THREE.Mesh(lawn, ctx.mats.get('grass')); ground.name = 'ground'; ground.receiveShadow = true; ground.castShadow = false;
  const bottom = new THREE.Mesh(bed, bedMaterial); bottom.name = 'pondBed'; bottom.receiveShadow = true;
  for (const m of [ground, bottom]) m.matrixAutoUpdate = false;
  cutGeometry(b.B); baseFrame(b);
  return { ground, bottom };
}
