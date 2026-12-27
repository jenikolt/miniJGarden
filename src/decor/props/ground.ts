// decor/props/ground.ts — кайма песка (бортик, галька), дорожка, цукубаи.
import type { Ctx } from '../../core/types.ts';
import * as THREE from 'three';
import { mat4, cyl, box, rng, instanced, tint, lerp, type Batch, type Rng } from '../../core/kit.ts';
import { SAND, SAND_BORDER, PATH, PLACES, heightAt, rectDist } from '../../core/layout.ts';
import { partsOf, pebbleGeo, merge, FALL } from './parts.ts';
import { waterMaterial } from './water.ts';

/** Общий накопитель гальки: 2 крупные формы и 2 мелкие (вдвое легче) — 4 инстансные сетки. */
export function createPebbles(ctx: Ctx) {
  const R = rng(909), lists: THREE.Matrix4[][] = [[], [], [], []], cols: THREE.Color[][] = [[], [], [], []];
  return {
    add(x: number, z: number, r: number, y: number, color: THREE.ColorRepresentation) { const k = (r < 0.052 ? 2 : 0) + (R() < 0.5 ? 0 : 1); lists[k].push(mat4(x, y + r * 0.2, z, R.range(-0.16, 0.16), R() * 6.283, R.range(-0.16, 0.16), [r, r * R.range(0.8, 1.15), r])); cols[k].push(new THREE.Color(color).multiplyScalar(PALE * R.range(0.82, 1.12))); },
    /** Плотная россыпь в эллипсе; к краю реже и мельче. skip(x, z) — запретные места. */
    scatter(cx: number, cz: number, rx: number, rz: number, tries: number, skip: (x: number, z: number) => boolean, tones = TONES) {
      const placed: number[][] = [];
      for (let i = 0; i < tries; i++) {
        const a = R() * 6.283, d = Math.sqrt(R()), x = cx + Math.cos(a) * d * rx, z = cz + Math.sin(a) * d * rz, r = lerp(0.066, 0.034, Math.min(1, i / tries * 1.6)) * R.range(0.85, 1.1) * (1 - 0.3 * d);
        if ((d > 0.75 && R() < (d - 0.75) * 3.4) || skip(x, z) || placed.some((q) => Math.hypot(q[0] - x, q[1] - z) < (q[2] + r) * 0.76)) continue;
        placed.push([x, z, r]); this.add(x, z, r, heightAt(x, z), R.pick(tones));
      }
    },
    build() {
      const g = new THREE.Group(); g.name = 'pebbles';
      lists.forEach((l, k) => { if (!l.length) return; const m = instanced(pebbleGeo(1, k < 2 ? 1 : 'octa', k + 1, [0.62, 0.7, 0.55, 0.66][k], false), ctx.mats.get('stone'), l, cols[k]); m.name = 'pebbles:' + k; m.matrixAutoUpdate = false; g.add(m); });
      return g;
    },
  };
}
export type Pebbles = ReturnType<typeof createPebbles>;

// холоднее и светлее камня: речная галька рядом с тёплым песком
const TONES = [0xf1f1ec, 0xd6dade, 0xb4bcc4, 0x98a2ac, 0xe8e2d4, 0x8a949e, 0xccccc8, 0xc2cad0];
const PALE = 1.75;

export function buildBorder(ctx: Ctx, batch: Batch, pebbles: Pebbles) {
  const R = rng(2024), S = SAND, CURB = 0.075, B = SAND_BORDER;
  // гранитный поребрик: бруски разной длины с тонкими швами, внутрь прямоугольника не заходит
  const side = (len: number, put: (a: number, l: number, R: Rng) => void) => { let a = 0; while (a < len - 0.001) { let l = R.range(0.62, 1.05); if (len - a - l < 0.5) l = len - a; put(a + l / 2, l - 0.008, R); a += l; } };
  const curb = (x: number, z: number, l: number, ry: number) => batch.add(box(l, 0.12, CURB, 0.011), 'stone', mat4(x, 0.024 + R.range(-0.003, 0.003), z, 0, ry + R.range(-0.003, 0.003)), new THREE.Color(0xe2e4e6).multiplyScalar(R.range(1.0, 1.25)));
  const o = CURB / 2;
  side(S.w + CURB * 2, (a: number, l: number) => curb(S.x0 - CURB + a, S.z0 - o, l, 0)); side(S.w + CURB * 2, (a: number, l: number) => curb(S.x0 - CURB + a, S.z1 + o, l, 0));
  side(S.d, (a: number, l: number) => curb(S.x0 - o, S.z0 + a, l, Math.PI / 2)); side(S.d, (a: number, l: number) => curb(S.x1 + o, S.z0 + a, l, Math.PI / 2));
  // внешняя кромка: тёмная черепица ребром, утоплена в дёрн
  const tile = (x: number, z: number, ry: number) => batch.add(box(0.235, 0.1, 0.026, 0.006), 'stoneDark', mat4(x, 0.004 + R.range(-0.006, 0.006), z, R.range(-0.05, 0.05), ry + R.range(-0.02, 0.02)), new THREE.Color(0xc4c8cc).multiplyScalar(R.range(0.8, 1.1)));
  const X0 = S.x0 - B, X1 = S.x1 + B, Z0 = S.z0 - B, Z1 = S.z1 + B, nx = Math.round((X1 - X0) / 0.24), nz = Math.round((Z1 - Z0) / 0.24);
  for (let i = 0; i < nx; i++) { const x = X0 + ((i + 0.5) / nx) * (X1 - X0); tile(x, Z0, 0); tile(x, Z1, 0); }
  for (let i = 0; i < nz; i++) { const z = Z0 + ((i + 0.5) / nz) * (Z1 - Z0); tile(X0, z, Math.PI / 2); tile(X1, z, Math.PI / 2); }
  // подложка из мелкого гравия
  const strip = (x0: number, x1: number, z0: number, z1: number) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0.02, (z0 + z1) / 2), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getZ(i)); batch.add(g, 'gravel', null, 0xb6bcc2); };
  strip(X0, X1, Z0, S.z0); strip(X0, X1, S.z1, Z1); strip(X0, S.x0, S.z0, S.z1); strip(S.x1, X1, S.z0, S.z1);

  // плотная укладка: броски от крупных к мелким, сетка для проверки соседей
  const cell = 0.17, grid = new Map<number, number[][]>(), key = (i: number, j: number) => i * 4096 + j, T = PLACES.toroPath;
  const free = (x: number, z: number, r: number) => { const ci = Math.floor((x + 20) / cell), cj = Math.floor((z + 20) / cell); for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const q of grid.get(key(i, j)) || []) if (Math.hypot(q[0] - x, q[1] - z) < (q[2] + r) * 0.72) return false; return true; };
  const area = [[X0, X1, Z0, S.z0], [X0, X1, S.z1, Z1], [X0, S.x0, S.z0, S.z1], [S.x1, X1, S.z0, S.z1]], len = area.map(([a, b, c, d]) => (b - a) * (d - c)), total = len.reduce((a, b) => a + b);
  const stages = ctx.quality.mobile ? [[0.08, 1100], [0.06, 5000], [0.046, 7000]] : [[0.08, 1100], [0.06, 5000], [0.045, 9000], [0.033, 9000]];
  for (const [rad, tries] of stages) for (let n = 0; n < tries; n++) {
    let k = 0, u = R() * total; while (u > len[k]) u -= len[k++];
    const [a, b, c, d] = area[k], x = R.range(a, b), z = R.range(c, d), r = rad * R.range(0.86, 1.12), e = rectDist(x, z, S);
    if (e < CURB + r * 0.85 || e > B - 0.012 - r * 0.8 || Math.hypot(x - T.x, z - T.z) < 0.36 + r || !free(x, z, r)) continue;
    const id = key(Math.floor((x + 20) / cell), Math.floor((z + 20) / cell)); if (!grid.has(id)) grid.set(id, []); grid.get(id)!.push([x, z, r]);
    pebbles.add(x, z, r, 0.018, R.pick(TONES));
  }
}

export function buildPath(ctx: Ctx, batch: Batch) {
  const R = rng(31), sets = [1, 2, 3].map((i) => partsOf(ctx, 'step_' + i, FALL.step(i)));
  PATH.forEach(([x, z], i) => { const m = mat4(x, heightAt(x, z) - 0.042, z, R.range(-0.02, 0.02), R() * 6.283, R.range(-0.02, 0.02), [R.range(1.0, 1.14), 1, R.range(1.0, 1.14)]), c = new THREE.Color(0xffffff).multiplyScalar(R.range(0.84, 1.05)); for (const p of sets[(i * 2 + (i % 5 === 0 ? 1 : 0)) % 3]) batch.add(paint(p.geo, c), p.mat, m); });
}
/** Умножить цвет вершин, сохранив раскраску модели. */
function paint(geo: THREE.BufferGeometry, c: THREE.Color) {
  const g = geo.clone(), a = g.attributes.color; if (!a) return tint(g, c); const o = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) { o[i * 3] = a.getX(i) * c.r; o[i * 3 + 1] = a.getY(i) * c.g; o[i * 3 + 2] = a.getZ(i) * c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(o, 3)); return g;
}

/** Цукубаи: чаша, вода по внутреннему контуру, ковш, камни вокруг. */
export function buildTsukubai(ctx: Ctx, batch: Batch, pebbles: Pebbles) {
  const { x: X, z: Z } = PLACES.tsukubai, Y = heightAt(X, Z) - 0.03, R = rng(66), parts = partsOf(ctx, 'tsukubai', FALL.tsukubai), geo = merge(parts.map((p) => p.geo)); geo.computeBoundingBox();
  for (const p of parts) batch.add(p.geo, p.mat, mat4(X, Y, Z, 0, 0.4));
  // уровень воды и контур ищем лучами из центра чаши
  const top = geo.boundingBox!.max.y, level = top - 0.055, probe = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), ray = new THREE.Raycaster(), n = 28, pos = [0, 0, 0], idx = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; ray.set(new THREE.Vector3(0, level, 0), new THREE.Vector3(Math.cos(a), 0, Math.sin(a))); const d = Math.min(0.3, (ray.intersectObject(probe)[0]?.distance ?? 0.2) + 0.006); pos.push(Math.cos(a) * d, 0, Math.sin(a) * d); idx.push(0, 1 + ((i + 1) % n), 1 + i); }
  const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); w.setAttribute('uv', new THREE.Float32BufferAttribute(pos.filter((_, i) => i % 3 !== 1).map((v) => v * 1.6), 2)); w.setIndex(idx); w.computeVertexNormals();
  const water = waterMaterial(0.22, 0x16201f, 0.86), mesh = new THREE.Mesh(w, water); mesh.position.set(X, Y + level, Z); mesh.rotation.y = 0.4; mesh.renderOrder = 2; mesh.name = 'tsukubai:water'; mesh.receiveShadow = true;
  // две бамбуковые перекладины и ковш хисяку
  const hy = Y + top + 0.012;
  for (const s of [-1, 1]) batch.add(cyl(0.011, 0.012, 0.66, 8), 'bamboo', mat4(X + 0.13 + s * 0.045, hy, Z, Math.PI / 2, 0, s * 0.05), 0xd9cc98);
  const cx = X - 0.04, cz = Z + 0.02, ly = hy + 0.032; batch.add(cyl(0.04, 0.037, 0.055, 14, true), 'bamboo', mat4(cx, ly + 0.012, cz), 0xe8dcae); batch.add(cyl(0.035, 0.035, 0.05, 14), 'woodDark', mat4(cx, ly + 0.0, cz), 0xc0a070);
  batch.add(cyl(0.0075, 0.0085, 0.42, 7), 'bamboo', mat4(cx + 0.24, ly + 0.012, cz + 0.035, 0, -0.15, Math.PI / 2), 0xf0e2b0);
  // передний камень, боковые, «море» из гальки
  const rock = (name: string, seed: number, x: number, z: number, w0: number, h: number, ry: number) => { const pr = partsOf(ctx, name, FALL.rock(seed, 0.5)); for (const p of pr) { p.geo.computeBoundingBox(); const b = p.geo.boundingBox!, k = w0 / (b.max.x - b.min.x); batch.add(p.geo, p.mat, mat4(x, heightAt(x, z) - 0.05, z, 0, ry, 0, [k, (h + 0.05) / b.max.y, k])); } };
  rock('rock_flat_2', 11, X + 0.02, Z + 0.74, 0.66, 0.11, 0.2); rock('shore_1', 12, X + 0.56, Z + 0.26, 0.42, 0.24, 1.1); rock('shore_3', 13, X - 0.55, Z + 0.2, 0.44, 0.2, 2.1); rock('rock_low_2', 14, X + 0.5, Z - 0.42, 0.62, 0.36, 0.5);
  pebbles.scatter(X, Z + 0.16, 0.7, 0.66, 1500, (x: number, z: number) => Math.hypot(x - X, z - Z) < 0.35);
  return { mesh, update(dt: number) { water.normalMap!.offset.x += dt * 0.012; water.normalMap!.offset.y += dt * 0.008; } };
}
