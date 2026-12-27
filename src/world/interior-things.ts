// world/interior-things.ts — вещи в комнате: очаг с котелком, комод с посудой, полки, ваза, подушки. На столике ничего: он занят чаем.
import * as THREE from 'three';
import type { Vec2 } from '../core/types.ts';
import { cyl, mat4, rng, tube } from '../core/kit.ts';
import { TEA } from '../core/layout.ts';
import { HEARTH, ROOM } from './interior-light.ts';
import { lathe, type Kit } from './interior.ts';

const { x0, x1, z0, back, y: Y } = ROOM;

/** Дзабутон: две выпуклые простёжки, сходящиеся в шов; бока чуть втянуты, в середине стежок. */
function cushion(w: number, h: number, d: number) {
  const n = 14, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const s of [1, -1]) {
    const o = pos.length / 3;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const u = Math.sin(((i / n) * 2 - 1) * Math.PI / 2), v = Math.sin(((j / n) * 2 - 1) * Math.PI / 2), x = (u * (0.965 + 0.035 * v * v) * w) / 2, z = (v * (0.965 + 0.035 * u * u) * d) / 2;
      pos.push(x, h * 0.45 + s * h * 0.5 * (Math.sqrt((1 - u ** 4) * (1 - v ** 4)) - 0.3 * Math.exp(-(u * u + v * v) * 90)), z); uv.push(x, z);
      if (i < n && j < n) { const q = o + j * (n + 1) + i, t = q + n + 1; if (s > 0) idx.push(q, t, q + 1, q + 1, t, t + 1); else idx.push(q, q + 1, t, q + 1, t + 1, t); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setIndex(idx); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}

function hearth(k: Kit) {
  const { x0: a, x1: b, z0: c, z1: d } = HEARTH, cx = (a + b) / 2, cz = (c + d) / 2, F = 0.034, r = rng(7);
  for (const [p, q] of [[a, a + F], [b - F, b]] as const) k.box('ceramic', p, q, 0.42, Y + 0.008, c, d, 0x1f1612, 0.004);
  for (const [p, q] of [[c, c + F], [d - F, d]] as const) k.box('ceramic', a + F, b - F, 0.42, Y + 0.0075, p, q, 0x1f1612, 0.004);
  // пепел с уложенными валиками, угли, тренога
  const ash = new THREE.PlaneGeometry(b - a - F, d - c - F, 18, 18).rotateX(-Math.PI / 2), p = ash.attributes.position!;
  for (let i = 0; i < p.count; i++) { const l = Math.hypot(p.getX(i), p.getZ(i)); p.setY(i, 0.018 * Math.sin(Math.min(1, l / 0.18) * Math.PI) + r.range(-0.002, 0.002)); }
  ash.computeVertexNormals();
  const tone = k.hue('plain', 0x857f76), col = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const v = 0.3 + 0.7 * Math.min(1, Math.max(0, (Math.hypot(p.getX(i), p.getZ(i)) - 0.08) / 0.13)); col.set([tone.r * v, tone.g * v, tone.b * v], i * 3); } // тень под котелком
  ash.setAttribute('color', new THREE.BufferAttribute(col, 3)); k.B.add(ash, 'plain', mat4(cx, 0.443, cz));
  for (let i = 0; i < 7; i++) { const t = (i / 7) * 6.28, m = mat4(cx + Math.cos(t) * 0.1, 0.462, cz + Math.sin(t) * 0.1, 0.3, -t + 0.5, Math.PI / 2 - 0.2); k.add(cyl(0.017, 0.019, 0.075, 9), 'plain', m, 0x2a2624); k.B.add(cyl(0.0125, 0.0125, 0.0765, 9), 'plain', m, new THREE.Color(40, 6, 1)); }
  // котелок кама: чугун с пояском, крышка, кольца
  const M = mat4(cx, 0.468, cz), put = (g: THREE.BufferGeometry, m: THREE.Matrix4, mat: string, hex: number) => k.add(g, mat, M.clone().multiply(m), hex);
  put(lathe([[0.001, 0], [0.07, 0.004], [0.112, 0.03], [0.128, 0.066], [0.137, 0.072], [0.137, 0.078], [0.126, 0.084], [0.118, 0.12], [0.094, 0.152], [0.066, 0.166], [0.062, 0.182], [0.055, 0.182]], 28), mat4(), 'metal', 0x2b2724);
  put(lathe([[0.058, 0.18], [0.054, 0.187], [0.02, 0.192], [0.008, 0.193], [0.009, 0.202], [0.013, 0.208], [0.009, 0.214], [0.001, 0.215]], 22), mat4(), 'metal', 0x6e5236);
  for (const s of [-1, 1]) { put(new THREE.TorusGeometry(0.024, 0.0036, 6, 18), mat4(s * 0.121, 0.118, 0, 0, Math.PI / 2 - s * 0.35, 0), 'metal', 0x2b2724); }
  // ковш хисяку и подставка
  k.add(cyl(0.027, 0.025, 0.045, 14), 'bamboo', mat4(b + 0.13, Y + 0.05, cz - 0.02), 0xb99a60); k.add(tube([[b + 0.13, Y + 0.05, cz - 0.02], [b + 0.13, Y + 0.05, cz + 0.12], [b + 0.13, Y + 0.012, cz + 0.36]], 0.0048, 10, 6), 'bamboo', null, 0xc2a468);
  k.add(cyl(0.021, 0.026, 0.028, 14), 'bamboo', mat4(b + 0.13, Y + 0.015, cz - 0.02), 0x8a9a5a);
}

/** Комод под стеной справа и посуда на нём. */
function chest(k: Kit) {
  const a = x0 + 0.046, b = a + 0.35, c = -5.02, d = -3.98, h = 0.62, top = Y + h, w = 0x7b5535;
  k.box('wood', a, b, Y + 0.03, top - 0.02, c + 0.01, d - 0.01, w); k.box('wood', a, b + 0.012, top - 0.022, top, c - 0.008, d + 0.008, 0x86603c, 0.004); k.box('woodDark', a, b - 0.02, Y, Y + 0.03, c + 0.03, d - 0.03, 0x2a1f18);
  const rows: [number, number, number][] = [[0.045, 0.215, 2], [0.225, 0.395, 1], [0.405, 0.585, 3]];
  for (const [lo, hi, n] of rows) for (let i = 0; i < n; i++) {
    const s = c + 0.025 + ((d - c - 0.05) * i) / n + 0.005, e = c + 0.025 + ((d - c - 0.05) * (i + 1)) / n - 0.005, m = (s + e) / 2;
    k.box('wood', b - 0.004, b + 0.007, Y + lo, Y + hi, s, e, 0x8a6440, 0.003);
    k.add(tube([[b + 0.008, Y + hi - 0.06, m - 0.035], [b + 0.022, Y + hi - 0.078, m - 0.026], [b + 0.022, Y + hi - 0.078, m + 0.026], [b + 0.008, Y + hi - 0.06, m + 0.035]], 0.0032, 10, 5), 'metal', null, 0x2a2623);
    for (const q of [-1, 1]) k.add(cyl(0.011, 0.011, 0.003, 10), 'metal', mat4(b + 0.0085, Y + hi - 0.058, m + q * 0.035, 0, 0, Math.PI / 2), 0x2a2623);
  }
  for (const s of [c + 0.01, d - 0.034]) for (const y of [Y + 0.03, top - 0.05]) k.box('metal', b - 0.02, b + 0.009, y, y + 0.03, s, s + 0.024, 0x2a2623);
  // кувшин для воды, миски, стопка полотенец
  const jar: Vec2[] = [[0.001, 0], [0.062, 0], [0.084, 0.04], [0.088, 0.11], [0.074, 0.15], [0.066, 0.16], [0.07, 0.172], [0.062, 0.172], [0.06, 0.15]];
  k.add(lathe(jar, 26), 'ceramic', mat4(a + 0.17, top, -4.78), 0x7c857a); k.add(lathe([[0.066, 0.171], [0.04, 0.178], [0.012, 0.18], [0.011, 0.192], [0.001, 0.194]], 20), 'ceramic', mat4(a + 0.17, top, -4.78), 0x1f1612);
  const bowl: Vec2[] = [[0.001, 0.006], [0.028, 0.006], [0.028, 0], [0.034, 0], [0.034, 0.01], [0.058, 0.028], [0.064, 0.07], [0.06, 0.071], [0.054, 0.032], [0.001, 0.016]];
  k.add(lathe(bowl, 22), 'ceramic', mat4(a + 0.13, top, -4.5), 0x2c2624); k.add(lathe(bowl, 22), 'ceramic', mat4(a + 0.24, top, -4.4), 0xa9765a);
  for (const [i, hex] of [0xc9bfa6, 0x4a5a6a, 0xb8aa88].entries()) k.box('cloth', a + 0.08, a + 0.27, top + i * 0.017, top + 0.0165 + i * 0.017, -4.24, -4.1, hex, 0.006);
}

function shelves(k: Kit) {
  const zc = (back + z0 - 0.17) / 2, at = (x: number, y: number, z = zc) => mat4(x, y, z);
  // нацумэ, чаша тэммоку, свёрнутые свитки, книги
  k.add(lathe([[0.001, 0], [0.03, 0], [0.036, 0.012], [0.037, 0.045], [0.0375, 0.046], [0.036, 0.062], [0.022, 0.07], [0.001, 0.071]], 24), 'ceramic', at(-5.36, 1.184), 0x5e1f18);
  k.add(lathe([[0.001, 0.006], [0.02, 0.006], [0.02, 0], [0.025, 0], [0.026, 0.01], [0.06, 0.046], [0.066, 0.066], [0.062, 0.066], [0.05, 0.042], [0.001, 0.016]], 24), 'ceramic', at(-5.12, 1.184), 0x33261f);
  for (const [i, [dx, dy]] of ([[-0.05, 0.024], [0, 0.024], [0.05, 0.024], [-0.025, 0.066], [0.025, 0.066]] as Vec2[]).entries()) { const m = mat4(-4.24 + dx, 1.424 + dy, zc, 0, 0, 0).multiply(mat4(0, 0, 0, Math.PI / 2)); k.add(cyl(0.022, 0.022, 0.3, 12), 'cloth', m, [0x6a6a50, 0x7c5a48, 0x4c5c62, 0x8a7a54, 0x5a4a50][i]!); k.add(cyl(0.008, 0.008, 0.335, 8), 'ceramic', m, 0x1f1612); }
  let by = 1.424; for (const [h, w, ry, hex] of [[0.028, 0.17, 0.05, 0x2f4a5e], [0.02, 0.165, -0.08, 0x6d5a3a], [0.024, 0.155, 0.12, 0x5c3a34]] as const) { k.B.add(new THREE.BoxGeometry(w, h, 0.23), 'cloth', mat4(-4.62, by + h / 2, zc, 0, ry), k.hue('cloth', hex)); k.B.add(new THREE.BoxGeometry(w - 0.006, h * 0.7, 0.232), 'plain', mat4(-4.617, by + h / 2, zc, 0, ry), k.hue('plain', 0xcfc4a8)); by += h; }
  // низ: широкая корзина с крышкой и курильница
  k.add(lathe([[0.001, 0], [0.1, 0], [0.13, 0.03], [0.142, 0.1], [0.136, 0.15], [0.128, 0.153], [0.09, 0.172], [0.001, 0.18]], 22), 'bamboo', at(-5.15, Y + 0.05, back + 0.3), 0x7d6238);
  k.add(lathe([[0.001, 0.02], [0.04, 0.02], [0.052, 0.045], [0.05, 0.075], [0.038, 0.09], [0.03, 0.094], [0.03, 0.102], [0.012, 0.116], [0.001, 0.12]], 20), 'metal', at(-4.4, Y + 0.05, back + 0.32), 0x6a5a3c); for (let i = 0; i < 3; i++) k.add(cyl(0.006, 0.004, 0.03, 6), 'metal', at(-4.4 + Math.cos(i * 2.1) * 0.034, Y + 0.062, back + 0.32 + Math.sin(i * 2.1) * 0.034), 0x6a5a3c);
}

/** Ваза с веткой камелии в нише. */
function ikebana(k: Kit) {
  const o = new THREE.Vector3(-6.18, Y + 0.108, back + 0.3), r = rng(23);
  k.box('ceramic', o.x - 0.15, o.x + 0.15, o.y, o.y + 0.016, o.z - 0.1, o.z + 0.1, 0x1f1612, 0.004);
  k.add(lathe([[0.001, 0], [0.045, 0], [0.072, 0.05], [0.07, 0.1], [0.036, 0.17], [0.024, 0.21], [0.034, 0.24], [0.028, 0.24], [0.018, 0.2]], 24), 'ceramic', mat4(o.x, o.y + 0.016, o.z), 0x87918a);
  const branch = (pts: [number, number, number][], q: number) => { const w = pts.map((p) => new THREE.Vector3(o.x + p[0], o.y + p[1], o.z + p[2])); k.add(tube(w, q, 14, 5), 'woodDark', null, 0x4a3626); return new THREE.CatmullRomCurve3(w); };
  const leaf = new THREE.SphereGeometry(1, 6, 4); // листья — плоские лодочки
  const crown = [branch([[0, 0.2, 0], [0.05, 0.42, 0.02], [0.0, 0.62, 0.03], [0.09, 0.86, 0.02], [0.06, 1.02, 0.05]], 0.006), branch([[0, 0.2, 0], [-0.08, 0.36, 0.05], [-0.22, 0.46, 0.08], [-0.33, 0.62, 0.07]], 0.0045), branch([[0.02, 0.24, 0], [0.12, 0.34, 0.08], [0.24, 0.36, 0.12]], 0.004)];
  for (const c of crown) for (let i = 0; i < 16; i++) { const p = c.getPoint(0.36 + i * 0.042), a = r() * 6.3, L = r.range(0.026, 0.042); k.add(leaf, 'ceramic', mat4(p.x + Math.cos(a) * L * 0.8, p.y + r.range(-0.01, 0.015), p.z + Math.sin(a) * L * 0.8, r.range(-0.5, 0.5), -a, r.range(-0.6, 0.5), [L, 0.0035, L * 0.48]), r() < 0.5 ? 0x3c5a30 : 0x4d6b3a); }
  for (const [c, t, s] of [[0, 0.72, 1], [1, 0.98, 0.9], [2, 1, 0.75], [0, 1, 0.5]] as const) {
    const p = crown[c]!.getPoint(t); for (let i = 0; i < 10; i++) { const inner = i > 5, a = i * 1.257 + (inner ? 0.6 : 0), q = (inner ? 0.012 : 0.022) * s; k.add(leaf, 'plain', mat4(p.x + Math.cos(a) * q, p.y + 0.008 * s, p.z + Math.sin(a) * q + 0.014, inner ? 0.6 : 0.25, -a, 0.7, [0.021 * s, 0.006 * s, 0.018 * s]), i % 3 ? 0xa8342c : 0xbc4a3c); }
    k.add(new THREE.SphereGeometry(0.008 * s, 8, 6), 'plain', mat4(p.x, p.y + 0.018 * s, p.z + 0.018), 0xd9ac48);
  }
}

export function furnish(k: Kit) {
  hearth(k); chest(k); shelves(k); ikebana(k);
  const s = TEA.seat; k.add(cushion(0.56, 0.075, 0.54), 'cloth', mat4(s.x, Y + 0.004, s.z), 0x54424a);
  for (let i = 0; i < 3; i++) k.add(cushion(0.54, 0.075, 0.52), 'cloth', mat4(x1 - 0.42 + i * 0.008, Y + 0.004 + i * 0.062, z0 + 0.42, 0, i * 0.05 - 0.05), [0x3f4a3c, 0x6b4a30, 0x55504a][i]!); // запасные
}
