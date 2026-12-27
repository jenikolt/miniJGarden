// decor/props/engawa.ts — веранда: подушка кота, чайный столик, гэта, книги, бонсай, прислонённые грабли.
import type { Ctx } from '../../core/types.ts';
import * as THREE from 'three';
import { mat4, cyl, box, tube, rng, type Batch } from '../../core/kit.ts';
import { PLACES, HOUSE, heightAt } from '../../core/layout.ts';
import { partsOf, pebbleGeo, FALL, type Fallback } from './parts.ts';
import { createSteam } from './water.ts';

const Y = HOUSE.engawa.y;

/** Цвет вершины, который сквозь базовый цвет ткани даёт нужный оттенок. */
function through(ctx: Ctx, matName: string, hex: THREE.ColorRepresentation) {
  const m = ctx.mats.get(matName).color, k = ctx.mats.get(matName).map ? 0.4 : 1, c = new THREE.Color(hex);
  return new THREE.Color(c.r / (m.r * k), c.g / (m.g * k), c.b / (m.b * k));
}
/** Пухлая квадратная подушка; dent — вмятина от кота. */
function cushion(w: number, h: number, d: number, dent = 0) {
  const g = new THREE.SphereGeometry(1, 32, 18), p = g.attributes.position, uv = g.attributes.uv, f = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e;
  for (let i = 0; i < p.count; i++) {
    const x = f(p.getX(i), 0.42), z = f(p.getZ(i), 0.42), r = Math.max(Math.abs(x), Math.abs(z)); let y = f(p.getY(i), 0.8) * (1 - 0.5 * r ** 4);
    if (y > 0) y -= dent * Math.max(0, 1 - (x * x + z * z) / 0.55);
    p.setXYZ(i, (x * w) / 2, h / 2 + (y * h) / 2, (z * d) / 2); uv.setXY(i, (x * w) / 2, (z * d) / 2);
  }
  g.computeVertexNormals(); return g;
}

export function buildEngawa(ctx: Ctx, batch: Batch) {
  const R = rng(5150), add = (g: THREE.BufferGeometry, m: string, mt: THREE.Matrix4, c?: THREE.ColorRepresentation) => batch.add(g, m, mt, c), wine = through(ctx, 'cloth', 0x63423c), ochre = through(ctx, 'cloth', 0xb08a4a);
  const put = (name: string, fall: Fallback, matrix: THREE.Matrix4) => { for (const p of partsOf(ctx, name, fall)) batch.add(p.geo, p.mat, matrix); };

  // подушка кота с кистями
  const c = PLACES.catBed, cy = Y + 0.004; add(cushion(0.66, 0.13, 0.56, 0.45), 'cloth', mat4(c.x, cy, c.z, 0, 0.08), wine);
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = new THREE.Vector3(sx * 0.315, 0.05, sz * 0.265).applyMatrix4(mat4(c.x, cy, c.z, 0, 0.08)); add(new THREE.ConeGeometry(0.018, 0.06, 7), 'cloth', mat4(p.x, p.y, p.z, sz * 1.1, 0, -sx * 1.1), ochre); }

  // столик и чай
  const tx = -8.35, tz = -2.98, th = 0.235; add(box(0.68, 0.028, 0.4, 0.007), 'woodDark', mat4(tx, Y + th, tz, 0, -0.06), 0xe8c8a8);
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(box(0.032, th - 0.01, 0.032, 0.005), 'woodDark', mat4(tx + sx * 0.29, Y + (th - 0.01) / 2, tz + sz * 0.155 - sx * 0.0174, 0, -0.06, sx * 0.05));
  for (const s of [-1, 1]) add(box(0.56, 0.03, 0.014), 'woodDark', mat4(tx, Y + th - 0.034, tz + s * 0.155, 0, -0.06));
  const top = Y + th + 0.014; add(cyl(0.098, 0.092, 0.008, 22), 'wood', mat4(tx - 0.08, top + 0.004, tz - 0.02), 0xd8b890);
  put('teapot', FALL.teapot, mat4(tx - 0.08, top + 0.008, tz - 0.02, 0, 0.5, 0, 1.15)); put('cup', FALL.cup, mat4(tx + 0.12, top, tz + 0.08, 0, 1.1)); put('cup', FALL.cup, mat4(tx + 0.21, top, tz - 0.05, 0, 0.3));
  add(cyl(0.028, 0.028, 0.002, 14), 'moss', mat4(tx + 0.12, top + 0.05, tz + 0.08), 0xd8e0a0);
  add(cushion(0.52, 0.065, 0.5), 'cloth', mat4(tx - 0.74, Y + 0.003, tz + 0.02, 0, 0.16));

  // стопка книг
  const bx = tx + 0.62, bz = tz + 0.12; let by = Y; for (const [hx, w, h, d, ry] of [[0x2f4a5e, 0.17, 0.026, 0.235, 0.2], [0x6d5a3a, 0.165, 0.02, 0.23, 0.32], [0x7c3a34, 0.15, 0.018, 0.21, 0.08]]) { add(box(w, h, d, 0.003), 'cloth', mat4(bx, by + h / 2, bz, 0, ry), through(ctx, 'cloth', hx)); add(box(w - 0.004, h * 0.72, d + 0.0015), 'paper', mat4(bx + 0.004, by + h / 2, bz, 0, ry), 0x8a8070); by += h; }

  // гэта на камне у веранды
  const gx = -5.65, gz = -2.03, gy = 0.2; // камень-ступень кладёт архитектор (world/house.ts)
  for (const [o, ry] of [[-0.065, 0.1], [0.062, -0.04]]) {
    const m = mat4(gx + o + 0.12, gy, gz, 0, ry), q = (x: number, y: number, z: number, ...r: number[]) => m.clone().multiply(mat4(x, y, z, ...r));
    add(box(0.092, 0.018, 0.225, 0.006), 'wood', q(0, 0.043, 0), 0xffe6c4); for (const z of [-0.052, 0.045]) add(box(0.086, 0.036, 0.017, 0.002), 'wood', q(0, 0.018, z), 0xe0c0a0);
    for (const s of [-1, 1]) add(tube([[0, 0.052, -0.07], [s * 0.022, 0.074, -0.035], [s * 0.039, 0.07, 0.01], [s * 0.043, 0.05, 0.045]], 0.0052, 10, 6), 'red', m);
  }

  // бонсай в неглубоком поддоне
  const tuft = new THREE.ConeGeometry(0.0085, 0.034, 4, 1, true).translate(0, 0.012, 0);
  const px = -9.75, pz = -3.05; add(box(0.42, 0.075, 0.27, 0.014), 'stoneDark', mat4(px, Y + 0.055, pz, 0, 0.1), 0xa88a78); for (const s of [-1, 1]) add(box(0.05, 0.02, 0.22), 'stoneDark', mat4(px + s * 0.15, Y + 0.01, pz, 0, 0.1), 0x94786a);
  add(pebbleGeo(0.175, 2, 2, 0.22), 'moss', mat4(px, Y + 0.088, pz, 0, 0.1, 0, [1.05, 1, 0.85]));
  add(tube([[-0.05, 0.08, 0], [-0.03, 0.17, 0.01], [0.045, 0.23, -0.01], [0.03, 0.32, 0.0], [-0.04, 0.4, 0.01]], 0.017, 16, 7), 'bark', mat4(px, Y, pz)); add(tube([[0.03, 0.22, 0], [0.11, 0.265, 0.02], [0.17, 0.27, 0.01]], 0.009, 8, 6), 'bark', mat4(px, Y, pz)); add(tube([[0.03, 0.31, 0], [-0.05, 0.315, 0.03], [-0.13, 0.31, 0.02]], 0.0085, 8, 6), 'bark', mat4(px, Y, pz));
  for (const [x, y, z, s] of [[0.17, 0.29, 0.01, 0.1], [0.11, 0.305, -0.04, 0.075], [-0.135, 0.335, 0.02, 0.095], [-0.07, 0.35, 0.06, 0.065], [-0.05, 0.425, 0.0, 0.1], [0.02, 0.44, 0.02, 0.07]]) {
    add(pebbleGeo(s * 0.82, 1, x * 9, 0.34), 'pineNeedle', mat4(px + x, Y + y - 0.012, pz + z), 0x8a9a84);
    for (let k = 0; k < 110; k++) { // пучки хвои по поверхности подушки
      const a = k * 2.39996, d = Math.sqrt((k + 0.5) / 110), h = s * 0.42 * Math.sqrt(1 - d * d * 0.92), c = R.range(0.75, 1.5);
      add(tuft, 'pineNeedle', mat4(px + x + Math.cos(a) * d * s, Y + y - 0.012 + h * 0.8, pz + z + Math.sin(a) * d * s * 0.9, Math.sin(a) * d * 1.1 + R.range(-0.3, 0.3), R() * 6, -Math.cos(a) * d * 1.1 + R.range(-0.3, 0.3), R.range(0.8, 1.3)), new THREE.Color(c, c * 1.06, c * 0.82));
    }
  }

  // грабли у боковой стены: рукоять на земле, гребень вверху
  const B = new THREE.Vector3(-1.2, heightAt(-1.2, -4.25) + 0.01, -4.25), T = new THREE.Vector3(HOUSE.x1 + 0.12, 1.42, -4.38), zA = B.clone().sub(T).normalize(), yA = new THREE.Vector3(-1, 0, 0).addScaledVector(zA, zA.x).normalize(), xA = yA.clone().cross(zA);
  put('rake', FALL.rake, new THREE.Matrix4().makeBasis(xA, yA, zA).setPosition(B.clone().addScaledVector(zA, -1.47)));

  return { steam: createSteam(ctx, new THREE.Vector3(tx + 0.12, top + 0.06, tz + 0.08), ctx.quality.mobile ? 4 : 6) };
}
