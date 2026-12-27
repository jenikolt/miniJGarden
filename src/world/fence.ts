// world/fence.ts — бамбуковая ограда кэнниндзи-гаки, калитка с крышей, передний бортик.
import type { Ctx, Vec2 } from '../core/types.ts';
import * as THREE from 'three';
import { rng, cyl, tube, mat4, instanced, tint, type Rng } from '../core/kit.ts';
import { FENCE, GATE, heightAt } from '../core/layout.ts';
import { ribbon, type Builder } from './util.ts';

const { x0, x1, z0, z1, height: H } = FENCE, HALF = Math.PI / 2;
const DRYB = new THREE.Color(0.9, 1.0, 1.5); // сухой, выгоревший бамбук
const gA = GATE.z - GATE.width / 2, gB = GATE.z + GATE.width / 2;

/** Прогоны ограды: от/до, нормаль внутрь сада. */
interface Run { a: Vec2; b: Vec2; n: Vec2 }
const RUNS: Run[] = [
  { a: [x0, z0], b: [x1, z0], n: [0, 1] }, { a: [x1, z0], b: [x1, z1], n: [-1, 0] },
  { a: [x0, z0], b: [x0, gA - 0.09], n: [1, 0] }, { a: [x0, gB + 0.09], b: [x0, z1], n: [1, 0] },
];

export function buildFence(ctx: Ctx, b: Builder, group: THREE.Group) {
  const r = rng(909), canes: THREE.Matrix4[] = [], cc: THREE.Color[] = [], rails: THREE.Matrix4[] = [], rc: THREE.Color[] = [], ties: THREE.Matrix4[] = [], posts: [x: number, z: number, run: Run][] = [];
  const tone = (v: number) => new THREE.Color().setHSL(0.115 + (r() - 0.5) * 0.03, 0.16 + r() * 0.2, 0.74 * v).multiplyScalar(1.15).multiply(DRYB);
  for (const run of RUNS) {
    const dx = run.b[0] - run.a[0], dz = run.b[1] - run.a[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, ry = Math.atan2(-uz, ux);
    const at = (s: number): Vec2 => [run.a[0] + ux * s, run.a[1] + uz * s], nP = Math.max(1, Math.round(L / 1.95));
    const knots = Array.from({ length: nP + 1 }, (_, i) => heightAt(...at((L * i) / nP)));
    const base = (s: number) => { const k = Math.min(nP - 1e-6, (s / L) * nP), i = Math.floor(k); return knots[i] + (knots[i + 1] - knots[i]) * (k - i); };
    for (let s = 0.03; s < L - 0.02;) { // стволы вплотную, разной толщины
      const w = r.range(0.72, 1.18), rad = 0.034 * w, p = at(s + rad), j = (r() - 0.5) * 0.012, k = r.range(0.985, 1.008);
      canes.push(mat4(p[0] + run.n[0] * j, base(s) - 0.06, p[1] + run.n[1] * j, (r() - 0.5) * 0.012, r() * 6.28, (r() - 0.5) * 0.012, [w, k, w]));
      const old = r() < 0.07 ? 0.66 : 1; cc.push(tone(r.range(0.8, 1.08) * old)); s += rad * 1.66;
    }
    for (let i = 0; i < nP; i++) {
      const s0 = (L * i) / nP, s1 = (L * (i + 1)) / nP, m = at((s0 + s1) / 2), h0 = base(s0), h1 = base(s1), tilt = Math.atan2(h1 - h0, s1 - s0);
      for (const y of [0.22, 0.68, 1.14, 1.6]) for (const q of [1, -1]) {
        rails.push(new THREE.Matrix4().multiplyMatrices(mat4(m[0] + run.n[0] * 0.052 * q, (h0 + h1) / 2 + y + r.range(-0.01, 0.01), m[1] + run.n[1] * 0.052 * q, 0, ry, 0), mat4(0, 0, 0, 0, 0, tilt - HALF, [1, (s1 - s0) + 0.01, 0.62])));
        rc.push(tone(r.range(0.78, 0.98)));
      }
      const n = 4; for (let k = 0; k < n; k++) { const s = s0 + ((k + 0.5 + (r() - 0.5) * 0.12) * (s1 - s0)) / n, p = at(s); for (const y of [0.22, 0.68, 1.14, 1.6]) if ((k + Math.round(y / 0.46)) % 2 === 0 || y > 1.5) for (const f of run.n[0] < 0 ? [0, Math.PI] : [0]) ties.push(mat4(p[0], base(s) + y, p[1], 0, Math.atan2(run.n[0], run.n[1]) + f, (r() - 0.5) * 0.1)); }
      // верхняя накладка тамабути: половинка толстого бамбука
      const top = (h0 + h1) / 2 + H - 0.055;
      b.add(cyl(0.062, 0.062, s1 - s0 + 0.02, 9, true), 'bamboo', new THREE.Matrix4().multiplyMatrices(mat4(m[0], top, m[1], 0, ry, 0), mat4(0, 0, 0, 0, 0, tilt - HALF)), tone(0.92));
    }
    for (let i = 0; i <= nP; i++) posts.push([...at((L * i) / nP), run]);
  }
  const seen = new Set<string>();
  for (const [x, z] of posts) {
    const k = x.toFixed(1) + z.toFixed(1); if (seen.has(k)) continue; seen.add(k);
    const y = heightAt(x, z), t = 0.85 + 0.2 * r(), corner = Math.abs(x) > 11.4 && (z < z0 + 0.1 || z > z1 - 0.1), rad = corner ? 0.085 : 0.066;
    b.add(cyl(rad, rad * 1.06, H + 0.14, 10), 'woodDark', mat4(x, y + H / 2 + 0.01, z, 0, r() * 6), new THREE.Color(0xc0ac98).multiplyScalar(t));
    b.add(cyl(rad * 0.72, rad * 1.02, 0.025, 10), 'woodDark', mat4(x, y + H + 0.09, z), 0x8f8070);
  }
  frontCurb(b, r, tone, ties);

  // ствол: без нижней крышки, верхний срез виден сверху
  const cane = new THREE.CylinderGeometry(0.032, 0.035, H, 6, 1); cane.translate(0, H / 2, 0);
  cane.setIndex([...cane.index!.array].slice(0, 6 * 6 + 6 * 3)); metric(cane, 0.034, H); tint(cane, 0xffffff);
  const rail = new THREE.CylinderGeometry(0.029, 0.029, 1, 6, 1, true); metric(rail, 0.029, 1.9); tint(rail, 0xffffff);
  const bam = ctx.mats.get('bamboo'), add = (m: THREE.Object3D, n: string) => { m.name = n; group.add(m); return m; };
  add(instanced(cane, bam, canes, cc, { cast: true }), 'fence:canes'); add(instanced(rail, bam, rails, rc, { cast: false }), 'fence:rails');
  add(instanced(tieGeometry(), ctx.mats.get('rope'), ties, null, { cast: false }), 'fence:ties');
  gate(b, r);
}

function metric(g: THREE.CylinderGeometry, rad: number, h: number) { const uv = g.attributes.uv, n = g.attributes.normal; for (let i = 0; i < uv.count; i++) if (Math.abs(n.getY(i)) < 0.9) uv.setXY(i, uv.getX(i) * Math.PI * 2 * rad, uv.getY(i) * h); else uv.setXY(i, uv.getX(i) * rad * 2, uv.getY(i) * rad * 2); }

/** Чёрная вязка: крест из двух петель, узел и два хвостика. Локально: X — вдоль ограды, Z — внутрь сада. */
function tieGeometry() {
  const pos: number[] = [], quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d), w = 0.0065;
  for (const s of [1, -1]) { // две наклонные ленты, облегающие рейку снаружи и изнутри
    const prof = [[-0.04, 0.045], [-0.03, 0.073], [0, 0.0815], [0.03, 0.073], [0.04, 0.045]];
    const f = 1; for (let i = 0; i < 4; i++) { const [y0, q0] = prof[i], [y1, q1] = prof[i + 1], X = (y: number) => y * 0.55 * s, A = [X(y0) - w, y0, q0 * f], B = [X(y0) + w, y0, q0 * f], C = [X(y1) + w, y1, q1 * f], D = [X(y1) - w, y1, q1 * f]; quad(A, B, C, D); }
  }
  const k = new THREE.OctahedronGeometry(0.014, 0); k.translate(0, 0, 0.088); pos.push(...k.attributes.position.array);
  for (const s of [1, -1]) { quad([s * 0.004 - 0.004, 0, 0.09], [s * 0.026 - 0.004, -0.085, 0.078], [s * 0.026 + 0.004, -0.085, 0.078], [s * 0.004 + 0.004, 0, 0.09]); }
  const g = new THREE.BufferGeometry(), n = pos.length / 3, uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { uv[i * 2] = pos[i * 3]; uv[i * 2 + 1] = pos[i * 3 + 1]; }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.computeVertexNormals();
  return tint(g, 0x2e2822);
}

function frontCurb(b: Builder, r: Rng, tone: (v: number) => THREE.Color, ties: THREE.Matrix4[]) { // бортик ≤ 0.25 м
  const n = 24, L = x1 - x0;
  for (let i = 0; i <= n; i++) { const x = x0 + (L * i) / n, y = heightAt(x, z1); if (i > 0 && i < n) b.add(cyl(0.03, 0.032, 0.3, 8), 'woodDark', mat4(x, y + 0.07, z1), 0xb8a593); }
  for (let i = 0; i < n / 2; i++) {
    const a = x0 + (2 * L * i) / n, e = a + (2 * L) / n, ya = heightAt(a, z1), ye = heightAt(e, z1);
    for (const [y, q, R] of [[0.15, 0.047, 0.024], [0.055, 0.05, 0.028]]) b.add(tube([[a - 0.03, ya + y, z1 + q], [(a + e) / 2, (ya + ye) / 2 + y, z1 + q], [e + 0.03, ye + y, z1 + q]], R, 3, 8), 'bamboo', null, tone(r.range(0.85, 1.05)));
  }
  for (let i = 1; i < n; i++) { const x = x0 + (L * i) / n; ties.push(mat4(x, heightAt(x, z1) + 0.15, z1)); }
}

function gate(b: Builder, r: Rng) {
  const x = GATE.x, h = GATE.height, wood = 0xc0aa94, y0 = heightAt(x, GATE.z);
  for (const z of [gA, gB]) {
    b.span('woodDark', x - 0.075, x + 0.075, y0, 2.08, z - 0.075, z + 0.075, wood, 0.012);
    b.span('stone', x - 0.14, x + 0.14, y0 - 0.1, y0 + 0.09, z - 0.14, z + 0.14, 0xb8b4aa, 0.03);
    b.beam('woodDark', [x - 0.42, 2.0, z], [x + 0.42, 2.0, z], 0.08, 0.1, wood, 0.008); // консоль под крышу
    b.beam('woodDark', [x + 0.05, 1.68, z], [x + 0.34, 1.97, z], 0.05, 0.06, wood);
  }
  b.span('woodDark', x - 0.06, x + 0.06, 1.86, 1.98, gA - 0.22, gB + 0.22, wood, 0.01); b.span('woodDark', x - 0.05, x + 0.05, 0.02, 0.08, gA, gB, 0x9a8878, 0.008);
  // крыша: два ската из дранки рядами, конёк из бамбука
  const zA = gA - 0.42, zB = gB + 0.42, half = 0.62, yE = 2.1, yR = h - 0.09, rows = 6;
  for (const s of [1, -1]) {
    for (let k = 0; k < rows; k++) {
      const t0 = k / rows, t1 = Math.min(1, (k + 1.35) / rows), P = (t: number, dy: number) => [x + s * half * (1 - t), yE + (yR - yE) * (t * 0.85 + 0.15 * t * t) + dy];
      const A = P(t0, 0.035), B = P(t1, 0.012), n = 9;
      for (let i = 0; i < n; i++) { const a = zA + ((zB - zA) * i) / n, e = zA + ((zB - zA) * (i + 1)) / n, j = r() * 0.012; const g = ribbon([[A[0] + s * j, A[1], a + 0.002], [A[0] + s * j, A[1], e - 0.002]], [[B[0], B[1], a + 0.002], [B[0], B[1], e - 0.002]], [0, -0.018, 0]); b.add(g, 'woodOld', null, new THREE.Color(0x9a8a7c).multiplyScalar(r.range(0.72, 1.1))); }
    }
    for (let i = 0; i <= 6; i++) { const z = zA + 0.06 + ((zB - zA - 0.12) * i) / 6; b.beam('wood', [x + s * (half - 0.05), yE - 0.02, z], [x, yR - 0.03, z], 0.035, 0.045, 0x9a8878); }
    for (const z of [zA, zB]) b.beam('woodDark', [x + s * (half + 0.01), yE + 0.005, z], [x, yR + 0.01, z], 0.035, 0.09, wood);
  }
  for (const s of [1, -1]) b.span('woodDark', x + s * 0.4 - 0.04, x + s * 0.4 + 0.04, 2.04, 2.17, zA + 0.03, zB - 0.03, wood, 0.008); // прогоны
  b.span('woodDark', x - 0.04, x + 0.04, yR - 0.14, yR - 0.03, zA + 0.03, zB - 0.03, wood);
  for (const z of [gA, gB]) b.span('woodDark', x - 0.05, x + 0.05, 2.04, yR - 0.1, z - 0.05, z + 0.05, wood);
  b.add(cyl(0.055, 0.055, zB - zA + 0.1, 10), 'bamboo', mat4(x, yR + 0.055, GATE.z, HALF), 0xc8b890);
  for (let i = 0; i < 5; i++) { const z = zA + 0.15 + ((zB - zA - 0.3) * i) / 4; b.add(cyl(0.061, 0.061, 0.035, 10, true), 'rope', mat4(x, yR + 0.055, z, HALF), 0x2e2822); }
  // створки: рама и бамбуковые планки; правая чуть приоткрыта в сад
  for (const [hinge, dir, ang] of [[gA + 0.08, 1, 0.05], [gB - 0.08, -1, 0.42]]) {
    const w = GATE.width / 2 - 0.09, m = new THREE.Matrix4().makeRotationY(dir > 0 ? ang : -ang).setPosition(x, 0, hinge);
    const put = (g: THREE.BufferGeometry, mat: string, mm: THREE.Matrix4, c: THREE.ColorRepresentation) => b.add(g, mat, m.clone().multiply(mm), c), bx = (d: number, hh: number, ww: number, y: number, z: number, c: number) => put(new THREE.BoxGeometry(d, hh, ww), 'woodDark', mat4(0, y, dir * z), c);
    for (const z of [0.03, w - 0.03]) bx(0.045, 1.66, 0.055, 0.95, z, wood); for (const y of [0.15, 0.75, 1.75]) bx(0.045, 0.06, w - 0.06, y, w / 2, wood);
    for (let i = 0; i < 11; i++) put(cyl(0.017, 0.018, 1.56, 6, true), 'bamboo', mat4(0, 0.95, dir * (0.09 + ((w - 0.18) * i) / 10)), new THREE.Color(0xe0d0a8).multiplyScalar(r.range(0.8, 1.05)));
    put(new THREE.TorusGeometry(0.03, 0.006, 5, 12), 'metal', mat4(0.035, 0.95, dir * (w - 0.03), 0, HALF), 0x8a8a8a);
  }
}
