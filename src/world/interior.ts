// world/interior.ts — комната на девять татами: стены, потолок, токонома, полки, фусума, окно, столик, очаг.
import type { Ctx, Mats, Vec2, Vec3 } from '../core/types.ts';
import * as THREE from 'three';
import { Batch, cyl, mat4, rng, tube } from '../core/kit.ts';
import { TEA } from '../core/layout.ts';
import { HEARTH, LAMPS, ROOM, roomMats } from './interior-light.ts';
import { artPlane, artTexture, type ArtName } from './interior-art.ts';
import { bar } from './util.ts';
import { furnish } from './interior-things.ts';

const { x0, x1, z0, z1, back, ceil, y: Y } = ROOM;
const HEAD = 2.3, IN = 0.03; // низ верхней обвязки; толщина стены внутрь

/** Сборщик комнаты: брусья без «старения» улицы, цвет — настоящий, а не множитель. */
export interface Kit {
  B: Batch; hue(mat: string, hex: number, k?: number): THREE.Color;
  box(mat: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, hex: number, bevel?: number): void;
  add(g: THREE.BufferGeometry, mat: string, m: THREE.Matrix4 | null, hex: number): void;
}
function kit(ctx: Ctx, art: THREE.MeshStandardMaterial): Kit {
  const room = roomMats(ctx), mats: Pick<Mats, 'get'> = { get: (n) => (n === 'art' ? art : room.get(n)) }, B = new Batch(mats);
  const hue = (mat: string, hex: number, k = 1) => { const m = ctx.mats.get(mat), a = m.map ? 0.4 : 1, c = new THREE.Color(hex).multiplyScalar(k); return new THREE.Color(c.r / (m.color.r * a), c.g / (m.color.g * a), c.b / (m.color.b * a)); };
  return {
    B, hue, add: (g, mat, m, hex) => { B.add(g, mat, m, hue(mat, hex)); g.dispose(); },
    box: (mat, a, b, c, d, e, f, hex, bevel = 0) => { const g = bar(b - a, d - c, f - e, bevel); B.add(g, mat, mat4((a + b) / 2, (c + d) / 2, (e + f) / 2), hue(mat, hex)); g.dispose(); },
  };
}

const POST = 0x6a4e38, RAIL = 0x74573e, DARK = 0x2a1f18, WALL = 0xbda683, LIGHT = 0xa5855c;

/** Пластина с прямоугольными отверстиями в плоскости XY, UV в метрах. */
export function holed(ax: number, bx: number, ay: number, by: number, holes: [number, number, number, number][], depth: number) {
  const s = new THREE.Shape(); s.moveTo(ax, ay); s.lineTo(bx, ay); s.lineTo(bx, by); s.lineTo(ax, by); s.closePath();
  for (const [a, b, c, d] of holes) { const p = new THREE.Path(); p.moveTo(a, c); p.lineTo(a, d); p.lineTo(b, d); p.lineTo(b, c); p.closePath(); s.holes.push(p); }
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
}
/** Стена вдоль Z: лицом внутрь комнаты. side −1 — левая по X (x0), +1 — правая (x1). */
const alongZ = (side: number, x: number) => mat4(x, 0, 0, 0, side < 0 ? Math.PI / 2 : -Math.PI / 2);

function floor(k: Kit) {
  const m = 0.055, X0 = x0 + m, X1 = x1 - m, zf = z1 - 0.09, S = (zf - z0) / 4, mid = (X0 + X1) / 2, w = (X1 - X0) / 5, tone = [0xc6b27e, 0xbeaa75, 0xc9b785];
  k.B.add(holed(x0, x1, -zf, -back, [[HEARTH.x0, HEARTH.x1, -HEARTH.z1, -HEARTH.z0]], 0.04), 'woodDark', mat4(0, 0.445, 0, -Math.PI / 2), k.hue('woodDark', DARK));
  const mats: [number, number, number, number, 'x' | 'z'][] = [[X0, mid, z0, z0 + S, 'x'], [mid, X1, z0, z0 + S, 'x'], [X0, mid, zf - S, zf, 'x'], [mid, X1, zf - S, zf, 'x']];
  for (let i = 0; i < 5; i++) mats.push([X0 + w * i, X0 + w * (i + 1), z0 + S, zf - S, 'z']);
  mats.forEach(([a, b, c, d, dir], i) => {
    const g = 0.0012, L = dir === 'x' ? b - a : d - c, D = dir === 'x' ? d - c : b - a, cx = (a + b) / 2, cz = (c + d) / 2, hole: [number, number, number, number][] = [];
    if (dir === 'z' && HEARTH.x0 > a && HEARTH.x1 < b) hole.push([HEARTH.x0 - cx, HEARTH.x1 - cx, -(HEARTH.z1 - cz), -(HEARTH.z0 - cz)]);
    const mat = holed(-(b - a) / 2 + g, (b - a) / 2 - g, -(d - c) / 2 + g, (d - c) / 2 - g, hole, 0.05), uv = mat.attributes.uv!; // соломка поперёк длинной стороны
    if (dir === 'x') for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getY(j), uv.getX(j));
    k.B.add(mat, 'tatami', mat4(cx, Y - 0.05, cz, -Math.PI / 2), k.hue('tatami', tone[i % 3]!));
    for (const s of [-1, 1]) { const o = s * (D / 2 - g - 0.0139), h = 0.029; if (dir === 'x') k.box('cloth', cx - L / 2 + g, cx + L / 2 - g, Y - 0.02, Y + 0.0016, cz + o - h / 2, cz + o + h / 2, 0x2f3b34); else k.box('cloth', cx + o - h / 2, cx + o + h / 2, Y - 0.02, Y + 0.0016, cz - L / 2 + g, cz + L / 2 - g, 0x2f3b34); }
  });
  for (const [a, b] of [[x0, X0], [X1, x1]] as const) k.box('woodDark', a, b, Y - 0.05, Y + 0.003, z0, zf, POST);
  // порог с дорожками створок
  k.box('woodDark', x0, x1, 0.43, 0.5172, z1 - 0.0895, z1 + 0.066, RAIL);
  for (const z of [z1 - 0.018, z1 + 0.026]) k.box('woodDark', x0 + 0.06, x1 - 0.06, 0.51, 0.5186, z - 0.017, z + 0.017, DARK);
}

function shell(k: Kit, art: (n: ArtName, w: number, h: number, m: THREE.Matrix4, u0?: number, u1?: number) => void) {
  const zi = z1 - 0.05, top = ceil + 0.02;
  // --- потолок: широкие доски, рейки вдоль токонома, карниз ---
  const n = 10, w = (x1 - x0) / n, r = rng(44);
  for (let i = 0; i < n; i++) k.B.add(bar(w - 0.004, 0.02, z1 - z0), 'wood', mat4(x0 + w * (i + 0.5), ceil + 0.01, (z0 + z1) / 2), k.hue('wood', 0xa88a62, r.range(0.82, 1.1)));
  k.box('woodDark', x0, x1, ceil + 0.012, ceil + 0.03, z0, z1, DARK);
  for (let i = 1; i < 8; i++) { const z = z0 + ((zi - z0) * i) / 8; k.box('wood', x0, x1, ceil - 0.028, ceil + 0.004, z - 0.013, z + 0.013, 0x8d6f4c, 0.004); }
  for (const x of [x0 + IN, x1 - IN - 0.04]) k.box('woodDark', x, x + 0.04, ceil - 0.05, ceil + 0.004, z0, zi, POST, 0.005);
  for (const z of [z0 + 0.03, zi - 0.06]) k.box('woodDark', x0, x1, ceil - 0.05, ceil + 0.004, z, z + 0.04, POST, 0.005);

  // --- фасад изнутри: обвязка, рамма над створками, столбы проёма ---
  const holes: [number, number, number, number][] = [[-7.86, -6.34, 2.49, 2.72], [-5.86, -4.34, 2.49, 2.72]];
  k.B.add(holed(x0, x1, HEAD + 0.05, top, holes, 0.02), 'plaster', mat4(0, 0, z1 - 0.07), k.hue('plaster', WALL));
  for (const [a, b, c, d] of holes) {
    k.B.add(new THREE.PlaneGeometry(b - a, d - c), 'paper', mat4((a + b) / 2, (c + d) / 2, z1 - 0.0505), 0xffffff);
    for (const q of [c, d - 0.014]) k.box('woodDark', a, b, q, q + 0.014, z1 - 0.082, z1 - 0.051, RAIL); for (const q of [a, b - 0.014]) k.box('woodDark', q, q + 0.014, c + 0.014, d - 0.014, z1 - 0.082, z1 - 0.051, RAIL);
    for (let i = 1; i < 34; i++) { const x = a + ((b - a) * i) / 34; k.box('woodDark', x - 0.004, x + 0.004, c + 0.014, d - 0.014, z1 - 0.066, z1 - 0.055, RAIL); } // частая решётка осагоси
    k.box('woodDark', a + 0.014, b - 0.014, (c + d) / 2 - 0.004, (c + d) / 2 + 0.004, z1 - 0.0665, z1 - 0.054, RAIL);
  }
  k.box('woodDark', x0, x1, HEAD - 0.002, HEAD + 0.095, z1 - 0.086, z1 + 0.06, RAIL);
  k.box('woodDark', x0 + IN, x1 - IN, HEAD + 0.02, HEAD + 0.125, z1 - 0.112, z1 - 0.084, POST, 0.004); // нагэси
  for (const [a, b] of [[x0 - 0.02, x0 + 0.074], [x1 - 0.074, x1 + 0.02]] as const) k.box('woodDark', a, b, Y - 0.02, top, z1 - 0.118, z1 - 0.002, POST, 0.004);

  // --- правая от сидящего стена (−X): земляная, с окном ситадзимадо ---
  const wz: [number, number] = [-6.42, -5.42], wy: [number, number] = [1.02, 1.74]; // z и y окна
  k.B.add(holed(-zi, -back, Y - 0.02, top, [[-wz[1], -wz[0], ...wy]], 0.05), 'plaster', mat4(x0 - 0.02, 0, 0, 0, Math.PI / 2), k.hue('plaster', WALL));
  k.B.add(new THREE.PlaneGeometry(1.06, 0.78), 'paper', mat4(x0 - 0.021, (wy[0] + wy[1]) / 2, (wz[0] + wz[1]) / 2, 0, -Math.PI / 2), 0xffffff);
  const rr = rng(18), reed = (p: Vec3[], q: number, hex: number) => k.add(tube(p, q, 4, 5), 'bamboo', null, hex);
  for (let i = 1; i < 11; i++) { const z = wz[0] + (i / 11) + rr.range(-0.012, 0.012); for (const o of i % 3 ? [0] : [-0.008, 0.008]) reed([[x0 + 0.006, wy[0] - 0.02, z + o], [x0 + 0.006 + rr.range(-0.002, 0.002), 1.38, z + o + rr.range(-0.005, 0.005)], [x0 + 0.006, wy[1] + 0.02, z + o]], 0.0062, 0x9b8152); }
  for (let i = 1; i < 7; i++) { const y = wy[0] + (i * 0.72) / 7 + rr.range(-0.01, 0.01); reed([[x0 - 0.006, y, wz[0] - 0.02], [x0 - 0.006, y + rr.range(-0.004, 0.004), -5.92], [x0 - 0.006, y, wz[1] + 0.02]], 0.0062, 0x8c7448); }
  k.add(cyl(0.017, 0.019, 0.78, 8), 'bamboo', mat4(x0 + 0.022, 1.38, wz[0] + 0.3), 0xa98f5a); // бамбуковая стойка перед решёткой

  // --- левая от сидящего стена (+X): четыре расписные фусума ---
  const za = z0 + 0.075, zb = z1 - 0.118, pw = (zb - za) / 4 + 0.012, py0 = Y + 0.012, ph = HEAD - py0;
  k.box('plaster', x1 - IN, x1 + 0.02, HEAD, top, back, zi, WALL); k.box('woodDark', x1 - 0.004, x1 + 0.02, Y - 0.02, HEAD, z0, zi, DARK); k.box('plaster', x1 - IN, x1 + 0.02, Y - 0.02, HEAD, back, z0, WALL);
  k.box('woodDark', x1 - 0.062, x1, Y - 0.02, Y + 0.012, za, zb, RAIL); k.box('woodDark', x1 - 0.066, x1, HEAD, HEAD + 0.05, za, zb, RAIL);
  for (let i = 0; i < 4; i++) {
    const front = i === 1 || i === 2, x = x1 - (front ? 0.054 : 0.03), c = za + ((zb - za) * (i + 0.5)) / 4, a = c - pw / 2, b = c + pw / 2, F = 0.024;
    art('fusuma', pw - F * 2, ph - F * 2, mat4(x + 0.004, py0 + ph / 2, c, 0, -Math.PI / 2), i / 4 + 0.006, (i + 1) / 4 - 0.006); // смотрим на +X: слева направо растёт z
    for (const [q0, q1] of [[a, a + F], [b - F, b]] as const) k.box('ceramic', x, x + 0.018, py0, py0 + ph, q0, q1, 0x191310, 0.002);
    for (const [q0, q1] of [[py0, py0 + F], [py0 + ph - F, py0 + ph]] as const) k.box('ceramic', x + 0.0005, x + 0.0175, q0, q1, a + F, b - F, 0x191310);
    const s = i % 2 ? -1 : 1, hz = c + (i === 1 ? 1 : i === 2 ? -1 : -s) * (pw / 2 - 0.085); // круглая ручка хикитэ
    k.add(cyl(0.031, 0.031, 0.006, 20), 'metal', mat4(x + 0.003, 1.28, hz, 0, 0, Math.PI / 2), 0x6b5132); k.add(cyl(0.023, 0.023, 0.0015, 18), 'plain', mat4(x - 0.0006, 1.28, hz, 0, 0, Math.PI / 2), 0x18120d);
  }

  // --- столбы и нагэси боковых стен ---
  for (const z of [-5.12]) k.box('woodDark', x0 + 0.01, x0 + 0.062, Y - 0.02, ceil, z - 0.05, z + 0.05, POST, 0.005);
  for (const [a, b] of [[x0 + 0.01, x0 + 0.07], [x1 - 0.07, x1 - 0.01]] as const) k.box('woodDark', a, b, Y - 0.02, ceil, z0 - 0.06, z0 + 0.074, POST, 0.005);
  k.box('woodDark', x0 + 0.02, x0 + 0.056, HEAD + 0.02, HEAD + 0.125, z0 + 0.07, z1 - 0.115, POST, 0.004); k.box('woodDark', x1 - 0.078, x1 - 0.02, HEAD + 0.045, HEAD + 0.14, z0 + 0.07, z1 - 0.115, POST, 0.004);
  k.box('woodDark', x0 + 0.02, x0 + 0.044, Y - 0.02, Y + 0.03, z0 + 0.07, z1 - 0.115, POST);
  art('tablet', 0.86, 0.262, mat4(x0 + 0.078, 2.58, -5.92, 0, Math.PI / 2, 0).multiply(mat4(0, 0, 0, 0.16)));
  { const m = mat4(x0 + 0.066, 2.58, -5.92, 0, Math.PI / 2, 0).multiply(mat4(0, 0, 0, 0.16)); for (const s of [-1, 1]) { k.B.add(bar(0.91, 0.026, 0.026, 0.004), 'woodDark', m.clone().multiply(mat4(0, s * 0.137, 0.004)), k.hue('woodDark', DARK)); k.B.add(bar(0.026, 0.25, 0.024), 'woodDark', m.clone().multiply(mat4(s * 0.442, 0, 0.004)), k.hue('woodDark', DARK)); } }
}

/** Задняя стена: ниша токонома и полки тигайдана. */
function alcove(k: Kit, art: (n: ArtName, w: number, h: number, m: THREE.Matrix4, u0?: number, u1?: number) => void) {
  const tx = -5.6, top = ceil + 0.02;
  k.box('plaster', x0, tx, Y, top, back - 0.03, back, 0x94825f); k.box('plaster', tx, x1, Y, top, back - 0.03, back, 0xa8936d);
  k.box('plaster', x0, x1, HEAD + 0.04, top, z0 - 0.03, z0 + 0.03, WALL); k.box('woodDark', x0, x1, HEAD - 0.02, HEAD + 0.06, z0 - 0.05, z0 + 0.052, RAIL, 0.006);
  k.box('wood', x0, x1, HEAD + 0.1, HEAD + 0.12, back, z0 - 0.03, 0x7a6040);                                        // потолок ниши
  k.box('plaster', tx - 0.022, tx + 0.022, Y, HEAD + 0.1, back, z0, WALL);                                           // простенок
  // столб токобасира: некрашеный ствол, чуть неровный
  const p: Vec3[] = [[tx, Y - 0.04, z0 + 0.012], [tx + 0.007, 1.1, z0 + 0.012], [tx - 0.006, 1.75, z0 + 0.014], [tx + 0.004, 2.35, z0 + 0.012], [tx, ceil + 0.01, z0 + 0.012]];
  k.add(tube(p, 0.06, 20, 14), 'wood', null, 0xb28a5c); for (const [h, a] of [[0.86, 0.6], [1.62, 1.5], [2.12, 0.2]]) k.add(new THREE.SphereGeometry(0.02, 8, 6), 'wood', mat4(tx + 0.05 * Math.cos(a), h, z0 + 0.012 + 0.05 * Math.sin(a), 0, 0, 0, [1, 1.7, 0.8]), 0x7c5a38);
  // помост ниши: лаковая кромка и цельная доска
  k.box('ceramic', x0 + 0.02, tx - 0.03, Y - 0.03, Y + 0.115, z0 - 0.035, z0 + 0.03, 0x1d1511, 0.006); k.box('wood', x0 + 0.02, tx - 0.02, Y + 0.07, Y + 0.108, back, z0 - 0.034, 0x9a774e);
  // свиток на шнуре
  const sx = -7.02, sw = 0.62, sh = 1.26, sy = 1.5, sz = back + 0.018;
  art('scroll', sw, sh, mat4(sx, sy, sz)); k.box('cloth', sx - sw / 2, sx + sw / 2, sy - sh / 2, sy + sh / 2, sz - 0.004, sz - 0.0015, 0x5c5844);
  k.add(cyl(0.016, 0.016, sw + 0.09, 12), 'ceramic', mat4(sx, sy - sh / 2, sz + 0.006, 0, 0, Math.PI / 2), 0x201612); k.add(cyl(0.008, 0.008, sw, 8), 'woodDark', mat4(sx, sy + sh / 2, sz + 0.004, 0, 0, Math.PI / 2), RAIL);
  k.add(tube([[sx - 0.2, sy + sh / 2, sz + 0.004], [sx, sy + sh / 2 + 0.09, sz + 0.004], [sx + 0.2, sy + sh / 2, sz + 0.004]], 0.0022, 10, 4), 'cloth', null, 0x7a6a48);
  // полки: нижняя доска, две ступени со стойкой эбидзука, шкафчик под потолком
  const a = tx + 0.022, m = -4.72;
  k.box('wood', a, x1 - IN, Y - 0.02, Y + 0.05, back, z0 + 0.03, 0x8f6f49, 0.004);
  k.box('wood', a, m + 0.14, 1.16, 1.184, back, z0 - 0.17, 0xa07f55, 0.003); k.box('wood', m - 0.14, x1 - IN, 1.4, 1.424, back, z0 - 0.17, 0xa07f55, 0.003); k.box('wood', m + 0.06, m + 0.085, 1.184, 1.4, back + 0.04, z0 - 0.19, 0x7a5b3b); k.box('wood', m - 0.115, m - 0.09, 1.184, 1.4, back + 0.04, z0 - 0.19, 0x7a5b3b);
  const c0 = 1.9, zc = z0 - 0.14; k.box('wood', a, x1 - IN, c0, c0 + 0.022, back, zc + 0.02, 0x8f6f49); k.box('woodDark', a, x1 - IN, c0 + 0.02, HEAD, back, zc - 0.02, DARK);
  const dw = (x1 - IN - a) / 2; for (let i = 0; i < 2; i++) { const q = a + dw * i, F = 0.014, zd = zc - 0.006 + (i ? 0 : 0.012); art('doors', dw - F * 2, HEAD - 0.02 - c0 - 0.022 - F * 2, mat4(q + dw / 2, (c0 + 0.022 + HEAD - 0.02) / 2, zd), i / 2, (i + 1) / 2); for (const u of [q, q + dw - F]) k.box('ceramic', u, u + F, c0 + 0.022, HEAD - 0.02, zd - 0.012, zd + 0.003, 0x1d1511); for (const v of [c0 + 0.022, HEAD - 0.02 - F]) k.box('ceramic', q + F, q + dw - F, v, v + F, zd - 0.012, zd + 0.0025, 0x1d1511); k.add(cyl(0.014, 0.014, 0.004, 14), 'metal', mat4(q + (i ? 0.07 : dw - 0.07), 2.08, zd + 0.001, Math.PI / 2), 0x6b5132); }
}

/** Чайный столик: толстая доска с фаской, царга, ножки на конус. */
function table(k: Kit) {
  const { x, z, y, w, d } = TEA.table, wood = 0x5b3b25, L = (sx: number, sz: number) => { const g = new THREE.CylinderGeometry(0.032, 0.022, y - Y - 0.03, 4, 1).toNonIndexed().rotateY(Math.PI / 4); g.computeVertexNormals(); k.add(g, 'woodDark', mat4(x + sx * (w / 2 - 0.075), (y - 0.03 + Y) / 2, z + sz * (d / 2 - 0.07)), 0x4b301e); };
  k.box('woodDark', x - w / 2, x + w / 2, y - 0.034, y, z - d / 2, z + d / 2, wood, 0.007);
  for (const s of [-1, 1]) { k.box('woodDark', x - w / 2 + 0.08, x + w / 2 - 0.08, y - 0.082, y - 0.034, z + s * (d / 2 - 0.07) - 0.01, z + s * (d / 2 - 0.07) + 0.01, 0x4b301e, 0.003); k.box('woodDark', x + s * (w / 2 - 0.075) - 0.01, x + s * (w / 2 - 0.075) + 0.01, y - 0.082, y - 0.034, z - d / 2 + 0.08, z + d / 2 - 0.08, 0x4b301e, 0.003); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) L(sx, sz);
}

/** Напольный андон: бумажный короб на лаковых стойках. */
function andon(k: Kit, at: THREE.Vector4, ry: number) {
  const M = mat4(at.x, Y, at.z, 0, ry), W = 0.118, put = (g: THREE.BufferGeometry, m: THREE.Matrix4, mat = 'woodDark', hex = DARK) => k.add(g, mat, M.clone().multiply(m), hex);
  const g = new THREE.BoxGeometry(W * 2, 0.44, W * 2); k.B.add(g, 'paper', M.clone().multiply(mat4(0, 0.35, 0)), 0xffffff);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(bar(0.02, 0.61, 0.02, 0.003), mat4(sx * (W + 0.004), 0.305, sz * (W + 0.004)));
  for (const h of [0.02, 0.12, 0.575]) for (const s of [-1, 1]) { put(bar(W * 2, 0.018, 0.016), mat4(0, h, s * (W + 0.004))); put(bar(0.016, 0.018, W * 2), mat4(s * (W + 0.004), h, 0)); }
  for (const h of [0.235, 0.35, 0.465]) for (const s of [-1, 1]) { put(bar(W * 2, 0.005, 0.006), mat4(0, h, s * (W + 0.002))); put(bar(0.006, 0.005, W * 2), mat4(s * (W + 0.002), h, 0)); }
  for (const s of [-1, 1]) { put(bar(0.005, 0.44, 0.006), mat4(0, 0.35, s * (W + 0.002))); put(bar(0.006, 0.44, 0.005), mat4(s * (W + 0.002), 0.35, 0)); }
  put(tube([[-W, 0.575, 0], [-W * 0.8, 0.72, 0], [0, 0.76, 0], [W * 0.8, 0.72, 0], [W, 0.575, 0]], 0.005, 14, 6), mat4(), 'metal', 0x2c2622);
  put(bar(W * 2 + 0.03, 0.016, W * 2 + 0.03, 0.004), mat4(0, 0.108, 0));
}

export const lathe = (pts: Vec2[], seg = 20) => new THREE.LatheGeometry(pts.map((v) => new THREE.Vector2(...v)), seg);

export function buildInterior(ctx: Ctx): { group: THREE.Group } {
  const art = roomMats(ctx).get('plain').clone(); art.map = artTexture(ctx.quality.mobile); art.roughness = 0.9; art.name = 'art';
  const k = kit(ctx, art), pic = (n: ArtName, w: number, h: number, m: THREE.Matrix4, u0 = 0, u1 = 1) => { k.B.add(artPlane(n, w, h, u0, u1), 'art', m, 0xffffff); };
  floor(k); shell(k, pic); alcove(k, pic); table(k); andon(k, LAMPS[0]!, 0.35); andon(k, LAMPS[1]!, 0.1); furnish(k);
  return { group: k.B.build({ name: 'interior', cast: false }) };
}
