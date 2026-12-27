// decor/flora/trees.ts — сосна нивaки, красный клён, бамбуковая роща.
import type { Ctx, PointXZ, Vec3 } from '../../core/types.ts';
import * as THREE from 'three';
import { Batch, mat4, tube, tint, rng, cyl } from '../../core/kit.ts';
import { TILE } from './atlas.ts';
import { Soup, Cards, alignY, patchGeo, windify, type Foliage } from './foliage.ts';

const V = (x?: number, y?: number, z?: number) => new THREE.Vector3(x, y, z);
const C = (h: THREE.ColorRepresentation) => new THREE.Color(h);
const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _n = new THREE.Vector3(), _col = new THREE.Color();

/** Точка кроны и её радиус. */
interface Tip { p: THREE.Vector3; r: number }
interface Branch { pts: Vec3[]; r0: number; r1: number; seg?: number; rad?: number; color?: number }
interface TreeShape { branches: Branch[]; tips: [x: number, y: number, z: number, r: number][] }
/** Ствол из Blender или запасной; возвращает точки крон в мире: {p, r}. */
function trunk(ctx: Ctx, batch: Batch, name: string, at: PointXZ, ry: number, fallback: TreeShape): Tip[] {
  const y = ctx.layout.heightAt(at.x, at.z) - 0.03, m = mat4(at.x, y, at.z, 0, ry, 0), tips: Tip[] = [], obj = ctx.models?.get(name);
  if (obj) {
    batch.addObject(obj, m); // addObject обновляет matrixWorld
    obj.traverse((o) => { if (/^tip_/.test(o.name)) { const p = V().setFromMatrixPosition(o.matrixWorld).applyMatrix4(m); tips.push({ p, r: Math.abs(o.scale.x) }); } });
    if (tips.length) return tips;
  }
  for (const b of fallback.branches) { // сужающиеся трубы
    const g = tube(b.pts, 1, b.seg ?? 14, b.rad ?? 8), pos = g.attributes.position, nrm = g.attributes.normal, seg = b.seg ?? 14, rad = (b.rad ?? 8) + 1;
    for (let i = 0; i < pos.count; i++) { const t = Math.floor(i / rad) / seg, r = b.r0 + (b.r1 - b.r0) * t; const k = 1 + 0.12 * Math.sin(i * 2.7) * Math.sin(t * 23); pos.setXYZ(i, pos.getX(i) - nrm.getX(i) * (1 - r * k), pos.getY(i) - nrm.getY(i) * (1 - r * k), pos.getZ(i) - nrm.getZ(i) * (1 - r * k)); }
    if (!obj) batch.add(g, 'bark', m, b.color ?? 0xffffff);
  }
  return fallback.tips.map(([x, yy, z, r]) => ({ p: V(x, yy, z).applyMatrix4(m), r }));
}

// ---------------------------------------------------------------- сосна
const PINE: TreeShape = {
  branches: [
    { pts: [[0, 0, 0], [0.12, 0.45, 0.05], [-0.18, 1.0, -0.05], [0.18, 1.6, 0.02], [0.55, 2.15, -0.05], [0.5, 2.75, 0]], r0: 0.2, r1: 0.05, seg: 22, rad: 10 },
    { pts: [[-0.15, 1.0, -0.03], [0.5, 1.2, 0.25], [1.15, 1.2, 0.35], [1.6, 1.28, 0.3]], r0: 0.08, r1: 0.025 },
    { pts: [[0.1, 1.5, 0], [-0.4, 1.7, 0.3], [-0.95, 1.72, 0.4]], r0: 0.07, r1: 0.02 },
    { pts: [[0.25, 1.75, 0], [0.4, 1.95, -0.5], [0.35, 1.95, -0.95]], r0: 0.06, r1: 0.02 },
    { pts: [[0.5, 2.1, 0], [1.0, 2.2, 0.25], [1.3, 2.2, 0.35]], r0: 0.05, r1: 0.02 },
  ],
  tips: [[0.5, 2.85, 0, 0.62], [1.55, 1.36, 0.3, 0.58], [-0.95, 1.8, 0.4, 0.55], [0.35, 2.03, -0.95, 0.52], [1.3, 2.28, 0.35, 0.46], [0.75, 1.3, 0.45, 0.36], [-0.35, 2.25, -0.25, 0.42]],
};

function buildPine(ctx: Ctx, F: Foliage, batch: Batch, group: THREE.Group) {
  const R = rng(77), tips = trunk(ctx, batch, 'pine_trunk', ctx.layout.PLACES.pine, 0, PINE);
  const core = new Soup(), fans = new Cards(), stars = new Cards(), dens = ctx.quality.density;
  const deep = C(0x2c4a26), mid = C(0x4c7434), lit = C(0x86a447);
  tips.forEach(({ p, r }, k) => {
    // Облако: главный купол и несколько спутников, снизу плоско
    const lobes = [{ x: p.x, y: p.y, z: p.z, r: r * 0.74, h: r * 0.46 }], n = 5 + Math.floor(r * 4), a0 = R() * 6;
    for (let i = 0; i < n; i++) { const a = a0 + (i / n) * 6.283 + R.range(-0.25, 0.25), q = r * R.range(0.5, 0.66), s = r * R.range(0.36, 0.48); lobes.push({ x: p.x + Math.cos(a) * q, y: p.y - r * R.range(0.03, 0.1), z: p.z + Math.sin(a) * q, r: s, h: s * R.range(0.62, 0.78) }); }
    const tone = R.range(-0.08, 0.1);
    lobes.forEach((b, i) => core.dome(b.x, b.y, b.z, b.r * 0.9, b.h * 0.88, b.r * 0.9, { detail: i ? 1 : 2, cut: -0.32, tile: TILE.needleDense, col: C(0x49703a), l0: 0.45, l1: 1.05, bump: 0.05, seed: k * 9 + i, sway: 0.012 }));
    const area = lobes.map((b) => b.r * b.r), sum = area.reduce((a, b) => a + b, 0), N = Math.round(sum * 1150 * (0.45 + 0.55 * dens));
    for (let i = 0; i < N; i++) {
      let w = R() * sum, j = 0; while ((w -= area[j]) > 0 && j < lobes.length - 1) j++;
      const b = lobes[j], a = R() * 6.283, u = R.range(-0.28, 1), q = Math.sqrt(1 - u * u); _d.set(Math.cos(a) * q, u, Math.sin(a) * q);
      _p.set(b.x + _d.x * b.r * 0.93, b.y + _d.y * b.h * 0.93, b.z + _d.z * b.r * 0.93);
      if (lobes.some((o, m) => m !== j && ((_p.x - o.x) / o.r) ** 2 + ((_p.y - o.y) / o.h) ** 2 + ((_p.z - o.z) / o.r) ** 2 < 0.8)) continue;
      _n.set(_d.x / b.r, _d.y / b.h, _d.z / b.r).normalize();
      const top = THREE.MathUtils.smoothstep(_n.y, -0.3, 0.95), v = R.range(-0.14, 0.14) + tone;
      _col.copy(deep).lerp(mid, Math.min(1, top * 1.5)).lerp(lit, Math.max(0, top - 0.45) * 1.05).multiplyScalar(1 + v);
      const cn = _n.clone().lerp(V(0, 1, 0), 0.15).normalize();
      _d.copy(_n).addScaledVector(V(R() - 0.5, R() * 0.9, R() - 0.5), 0.75).normalize(); // побеги тянутся вверх
      if (i % 5 < 3) fans.add(alignY(_p, _d, R() * 6.283, R.range(0.13, 0.19)), _col, cn);
      else stars.add(alignY(_p.addScaledVector(_n, 0.045), _d, R() * 6.283, R.range(0.17, 0.24)), _col, cn);
    }
  });
  const fan = new Soup(), W = C(0xffffff);
  for (const a of [0.2, 1.77]) fan.card(V(0, -0.2, 0), V(Math.cos(a) * 1.1, 0, Math.sin(a) * 1.1), V(0, 1.15, 0), V(0, 1, 0), TILE.needleFan, W, { l0: 0.55, l1: 1.08, sway: 0.05, base: 0.03, flut: 0.004 });
  const cm = new THREE.Mesh(core.build(), F.mesh); cm.castShadow = cm.receiveShadow = true; cm.customDepthMaterial = F.depth; cm.name = 'pine:core';
  group.add(cm, fans.build(fan.build(), F.leaf, F.depth, { cast: true, name: 'pine:fans' }), stars.build(patchGeo(TILE.needleStar, 1, 1, 0.12, 0.04, 0.003), F.leaf, F.depth, { cast: false, name: 'pine:stars' }));
}

// ---------------------------------------------------------------- клён
const MAPLE: TreeShape = {
  branches: [
    { pts: [[0, 0, 0], [0.05, 0.4, 0.05], [-0.05, 0.8, 0.02]], r0: 0.14, r1: 0.1, seg: 8 },
    { pts: [[-0.05, 0.75, 0], [-0.45, 1.3, 0.15], [-0.95, 1.8, 0.35], [-1.35, 2.05, 0.5]], r0: 0.08, r1: 0.02 },
    { pts: [[-0.04, 0.75, 0], [0.25, 1.35, -0.1], [0.3, 2.0, -0.05], [0.15, 2.7, 0]], r0: 0.085, r1: 0.02 },
    { pts: [[0.1, 1.1, 0], [0.7, 1.55, 0.3], [1.3, 1.85, 0.5]], r0: 0.06, r1: 0.018 },
    { pts: [[0.28, 1.6, 0], [0.7, 2.1, -0.4], [1.05, 2.35, -0.6]], r0: 0.045, r1: 0.015 },
    { pts: [[-0.3, 1.1, 0.1], [-0.4, 1.7, -0.45], [-0.7, 2.2, -0.75]], r0: 0.045, r1: 0.015 },
    { pts: [[0.25, 1.4, 0], [0.1, 1.75, 0.6], [0.1, 1.95, 1.0]], r0: 0.045, r1: 0.015 },
  ],
  tips: [[-1.35, 2.1, 0.5, 0.72], [0.15, 2.85, 0, 0.8], [1.3, 1.92, 0.5, 0.72], [1.05, 2.45, -0.6, 0.65], [-0.7, 2.35, -0.75, 0.65], [0.1, 2.05, 1.0, 0.7], [-0.6, 2.65, 0.2, 0.6], [0.75, 2.6, 0.25, 0.6]],
};

function buildMaple(ctx: Ctx, F: Foliage, batch: Batch, group: THREE.Group) {
  const R = rng(31), tips = trunk(ctx, batch, 'maple_trunk', ctx.layout.PLACES.maple, 0, MAPLE);
  const cards = new Cards(), dens = 0.5 + 0.5 * ctx.quality.density, twigs = new Soup(), bark = C(0x5a4038);
  { // верхушка закрывает просвет в середине кроны
    const c = V(); let hi = -1e9; tips.forEach((t) => { c.add(t.p); hi = Math.max(hi, t.p.y); }); c.divideScalar(tips.length);
    const e = V(c.x + 0.1, hi - 0.12, c.z), o = V(c.x, c.y - 0.55, c.z), pts = [o, o.clone().lerp(e, 0.5).add(V(0.09, 0, 0.05)), e];
    for (const s of [V(1, 0, 0), V(0, 0, 1)]) twigs.strip(pts, (q) => 0.05 - 0.032 * q, s, 0, bark, { l0: 0.8, l1: 1, solid: true });
    tips.push({ p: e, r: 0.62 });
  }
  const pal = [C(0x861f1b), C(0xa52e20), C(0xb93e24), C(0xc85a2a), C(0xd08038)], c0 = V();
  tips.forEach((t) => c0.add(t.p)); c0.divideScalar(tips.length);
  let top = -1e9, low = 1e9; for (const t of tips) { top = Math.max(top, t.p.y + t.r * 0.4); low = Math.min(low, t.p.y - t.r * 0.4); }
  tips.forEach(({ p, r }) => {
    // Горизонтальные «полки» листвы — характерный силуэт момидзи
    const shelves = 3, warm = R.range(-0.4, 0.5);
    for (let s = 0; s < shelves; s++) {
      const sy = p.y + (s - 0.9) * r * 0.34, sr = r * [1.02, 0.95, 0.62][s] * R.range(0.92, 1.08), ox = R.range(-0.14, 0.14) * r, oz = R.range(-0.14, 0.14) * r;
      for (let i = 0; i < 5; i++) { // веточки
        const a = (i / 5) * 6.283 + R() + s, e = V(p.x + ox + Math.cos(a) * sr * 0.85, sy - 0.03, p.z + oz + Math.sin(a) * sr * 0.85), m = p.clone().lerp(e, 0.5); m.y += 0.05;
        const pts = [p.clone().add(V(0, -0.1, 0)), m, e], side = V(-Math.sin(a), 0, Math.cos(a));
        twigs.strip(pts, (q) => 0.02 * (1 - q * 0.7), side, 0, bark, { l0: 0.9, l1: 1, sway: 0.05, solid: true });
        twigs.strip(pts, (q) => 0.02 * (1 - q * 0.7), V(0, 1, 0), 0, bark, { l0: 0.7, l1: 0.8, sway: 0.05, solid: true });
      }
      const N = Math.round(330 * sr * sr * dens / 0.5);
      for (let i = 0; i < N; i++) {
        const a = R() * 6.283, q = Math.pow(R(), 0.52), edge = 1 + 0.16 * Math.sin(a * 5 + s * 2 + p.x * 3);
        _p.set(p.x + ox + Math.cos(a) * sr * q * edge, sy + R.range(-0.05, 0.05) * r + (1 - q * q) * r * 0.16 - q * q * 0.05, p.z + oz + Math.sin(a) * sr * q * edge);
        const out = V(Math.cos(a), 0, Math.sin(a)); _d.copy(out).multiplyScalar(0.25 + q * 0.4).add(V(R.range(-0.4, 0.4), 1, R.range(-0.4, 0.4))).normalize();
        const h = (_p.y - low) / (top - low), sun = Math.min(3.99, Math.max(0, h * 2.5 + q * 0.7 + warm + R.range(-0.7, 0.9))), i0 = Math.floor(sun);
        _col.copy(pal[i0]).lerp(pal[i0 + 1], sun - i0).multiplyScalar(R.range(0.82, 1.12) * (0.72 + 0.3 * h));
        const cn = _p.clone().sub(c0).normalize().add(V(0, 0.55, 0)).normalize();
        cards.add(alignY(_p, _d, -a + Math.PI / 2 + R.range(-0.7, 0.7), R.range(0.24, 0.36)), _col, cn);
      }
    }
  });
  const tw = new THREE.Mesh(twigs.build(), F.mesh); tw.name = 'maple:twigs'; tw.receiveShadow = true;
  group.add(tw, cards.build(patchGeo(TILE.mapleSpray, 1, 1, 0.2, 0.32, 0.05), F.thin, F.depth, { cast: true, name: 'maple:leaves' }));
  return { center: c0, tips };
}

// ---------------------------------------------------------------- бамбук
function buildBamboo(ctx: Ctx, F: Foliage, group: THREE.Group) {
  const R = rng(909), { bamboo } = ctx.layout.PLACES, culm = [], leaves = new Cards(), twig = new Soup(), n = Math.round(30 * (0.55 + 0.45 * ctx.quality.density));
  const greens = [C(0xfdfbe0), C(0xe6f0d0), C(0xfff2c4), C(0xd2e4c0)], lg = [C(0x4f7a2c), C(0x6c9438), C(0x8fae48), C(0xb0b255)];
  const bend = (y: number, H: number) => 0.34 * Math.pow(Math.max(0, y) / H, 2.2); // вес ветра = функция высоты, общая для ствола и листьев
  for (let i = 0; i < n; i++) {
    const x = bamboo.x0 + (i + R.range(0.1, 0.9)) * ((bamboo.x1 - bamboo.x0) / n), z = bamboo.z + R.range(-0.38, 0.42), H = R.range(3.7, 5.3), r0 = R.range(0.026, 0.045);
    if (ctx.layout.pondSDF(x, z) < 0.25) continue;
    const y0 = ctx.layout.heightAt(x, z) - 0.04, la = R() * 6.283, lean = R.range(0.12, 0.5), col = R.pick(greens).clone().multiplyScalar(R.range(0.85, 1.1));
    const at = (y: number, o: THREE.Vector3) => { const q = Math.pow(y / H, 2) * lean; return o.set(x + Math.cos(la) * q, y0 + y - q * 0.2, z + Math.sin(la) * q); };
    let y = 0, k = 0; const step = R.range(0.2, 0.26);
    while (y < H - 0.05) {
      const L = Math.min(H - y, step * (0.7 + Math.min(1, k * 0.16) + 0.25 * Math.sin((y / H) * 3.1))), rA = r0 * (1 - 0.8 * Math.pow(y / H, 1.5)), rB = r0 * (1 - 0.8 * Math.pow((y + L) / H, 1.5));
      const A = at(y, V()), B = at(y + L, V()), dir = B.clone().sub(A), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.clone().normalize()), m = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, V(1, 1, 1));
      // Междоузлие с расширением у коленца
      const g = cyl(rB * 1.0, rA, dir.length(), 7, true); tint(g, col.clone().multiplyScalar(0.8 + 0.3 * (y / H)));
      const nd = cyl(rB * 1.13, rB * 1.13, 0.014, 7, true); nd.translate(0, dir.length() / 2 - 0.01, 0); tint(nd, _col.setRGB(1.25, 1.2, 1.0).multiply(col));
      for (const e of [g, nd]) { e.applyMatrix4(m); const pos = e.attributes.position, w = new Float32Array(pos.count * 2); for (let v = 0; v < pos.count; v++) w[v * 2] = bend(pos.getY(v) - y0, H); e.setAttribute('aWind', new THREE.BufferAttribute(w, 2)); culm.push(e); }
      y += L; k++;
      if (y > H * 0.34) { // ветви из коленца
        const br = 2 + (y > H * 0.6 ? 1 : 0);
        for (let b = 0; b < br; b++) {
          const a = R() * 6.283, bl = R.range(0.3, 0.62) * (1.15 - 0.55 * (y / H)), o = at(y, V()), e = o.clone().add(V(Math.cos(a) * bl, bl * R.range(0.35, 0.8), Math.sin(a) * bl)), wB = bend(o.y - y0, H), wE = bend(e.y - y0, H);
          twig.card(o, V(-Math.sin(a) * 0.009, 0.004, Math.cos(a) * 0.009), e.clone().sub(o), V(0, 1, 0), TILE.solid, C(0x8a9a50), { l0: 0.8, l1: 0.8, sway: wE, base: wB });
          const cnt = Math.max(2, Math.round(4 * (0.5 + 0.5 * ctx.quality.density)));
          for (let c = 0; c < cnt; c++) {
            _p.copy(o).lerp(e, 0.45 + 0.6 * (c / (cnt - 1))); _p.y -= 0.02;
            _d.set(Math.cos(a) * 0.75 + R.range(-0.7, 0.7), R.range(0.35, 1), Math.sin(a) * 0.75 + R.range(-0.7, 0.7)).normalize();
            const h = y / H, i0 = Math.min(2, Math.floor(R() * 2 + h * 1.4)); _col.copy(lg[i0]).lerp(lg[i0 + 1], R()).multiplyScalar(R.range(0.75, 1.08) * (0.68 + 0.4 * h));
            const cn = V(_p.x - x, 0.35, _p.z - z + 0.12).normalize(); leaves.add(alignY(_p, _d, R() * 6.283, R.range(0.3, 0.46)), _col, cn);
            leaves.w = leaves.w || []; leaves.w.push(bend(_p.y - y0, H));
          }
        }
      }
    }
  }
  // Стволы — клон материала художника с ветром
  const list = culm.map((g) => g.toNonIndexed()), tot = list.reduce((a, g) => a + g.attributes.position.count, 0), geo = new THREE.BufferGeometry();
  for (const [name, s] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3], ['aWind', 2]] as [string, number][]) { const a = new Float32Array(tot * s); let o = 0; for (const g of list) { a.set(g.attributes[name].array, o); o += g.attributes[name].array.length; } geo.setAttribute(name, new THREE.BufferAttribute(a, s)); }
  const src = ctx.mats.get('bambooGreen'), mat = src.clone(); mat.name = 'floraCulm'; windify(mat, ctx.env, { key: 'culm', prev: src });
  const cd = windify(new THREE.MeshDepthMaterial(), ctx.env, { key: 'culmD' });
  const cm = new THREE.Mesh(geo, mat); cm.castShadow = cm.receiveShadow = true; cm.customDepthMaterial = cd; cm.name = 'bamboo:culms';
  const tm = new THREE.Mesh(twig.build(), F.mesh); tm.name = 'bamboo:twigs'; tm.receiveShadow = true;
  const lm = leaves.build(swayInst(patchGeo(TILE.bambooSpray, 1, 1, 0.22, 0, 0.05, { root: 0.1 }), leaves.w!), F.thinSway, F.depthSway, { cast: true, name: 'bamboo:leaves' });
  group.add(cm, tm, lm);
}
/** Вес ветра на инстанс: заменяет aWind.x (для бамбука — высота на стволе). */
function swayInst(geo: THREE.BufferGeometry, w: number[]) { geo.setAttribute('aSway', new THREE.InstancedBufferAttribute(new Float32Array(w), 1)); return geo; }

export type Maple = ReturnType<typeof buildMaple>;
export function createTrees(ctx: Ctx, F: Foliage) {
  const group = new THREE.Group(); group.name = 'trees'; const batch = new Batch(ctx.mats);
  buildPine(ctx, F, batch, group);
  const maple = buildMaple(ctx, F, batch, group);
  buildBamboo(ctx, F, group);
  group.add(batch.build({ name: 'trunks' }));
  return { group, maple };
}
