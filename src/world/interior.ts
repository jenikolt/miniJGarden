// world/interior.ts — комната за приоткрытой створкой: татами, токонома со свитком, тёплый полумрак.
import type { Ctx, Mats, Vec2, Vec3 } from '../core/types.ts';
import * as THREE from 'three';
import { Batch, cyl, mat4 } from '../core/kit.ts';
import { ROOM } from './house.ts';
import { builder, patched } from './util.ts';

const LAMP: Vec3 = [-6.95, 0.85, -5.9];

/** Клоны материалов: мягкое тепло от невидимой лампы, без настоящего источника света. */
function warmMats(ctx: Ctx) {
  const map = new Map<string, THREE.MeshStandardMaterial>(), pos = new THREE.Vector3(...LAMP);
  return { get(name: string) {
    if (map.has(name)) return map.get(name)!;
    if (name === 'paper') return ctx.mats.get(name);
    const m = patched(ctx.mats.get(name), 'room', (s) => {
      s.uniforms.uLantern = ctx.env.uniforms.uLantern; s.uniforms.uNight = ctx.env.uniforms.uNight; s.uniforms.uLamp = { value: pos };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRoom;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoom = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRoom; uniform float uLantern; uniform float uNight; uniform vec3 uLamp;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float d = distance(vRoom, uLamp); float k = 1.0 / (1.0 + d * d * 0.55);
          totalEmissiveRadiance += diffuseColor.rgb * (vec3(1.0, 0.6, 0.28) * uLantern * (0.12 + 2.1 * k) + vec3(1.0, 0.82, 0.6) * 0.2 * (1.0 - uNight)); }`);
    });
    map.set(name, m); return m;
  } };
}

/** Свиток: тушевые горы, солнце и иероглиф «静» — тишина. */
function scrollTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 320; const g = c.getContext('2d')!;
  g.fillStyle = '#efe4cb'; g.fillRect(0, 0, 128, 320);
  g.fillStyle = 'rgba(176,52,36,.9)'; g.beginPath(); g.arc(88, 74, 13, 0, 7); g.fill();
  for (const [y, h, a, f, s] of [[190, 62, 0.22, 0.045, 1], [216, 46, 0.42, 0.06, 4], [246, 34, 0.75, 0.083, 2.4]]) {
    const G = g.createLinearGradient(0, y - h, 0, y + 34); G.addColorStop(0, `rgba(38,40,42,${a})`); G.addColorStop(1, 'rgba(38,40,42,0)'); g.fillStyle = G;
    g.beginPath(); g.moveTo(0, y + 34); for (let x = 0; x <= 128; x += 2) g.lineTo(x, y - h * Math.pow(Math.abs(Math.sin(x * f * 0.5 + s)), 1.6) - 3 * Math.sin(x * 0.4 + s)); g.lineTo(128, y + 34); g.fill();
  }
  g.fillStyle = '#26282a'; g.font = '30px "Yu Mincho","MS Mincho","Hiragino Mincho ProN",serif'; g.fillText('静', 16, 58);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function buildInterior(ctx: Ctx): { group: THREE.Group; update(dt: number, t: number): void } {
  const B = new Batch(warmMats(ctx)), b = builder(B), { x0, x1, z0, z1, ceil } = ROOM, y = 0.5;
  // татами 2×4 с тёмной тканевой каймой
  const zf = z1 - 0.09, rows = 4, h = (zf - z0) / rows, mid = (x0 + x1) / 2;
  b.span('woodDark', x0, x1, 0.42, 0.47, z0, zf, 0x554a40);
  for (let i = 0; i < rows; i++) for (const [a, e] of [[x0 + 0.05, mid], [mid, x1 - 0.05]]) {
    const za = z0 + i * h; b.span('tatami', a + 0.004, e - 0.004, 0.46, y + 0.006, za + 0.004, za + h - 0.004, i % 2 ? 0xffffff : 0xeeeedd);
    for (const zz of [za + 0.004, za + h - 0.034]) b.span('cloth', a + 0.004, e - 0.004, y, y + 0.009, zz, zz + 0.03, 0x6a7a70);
  }
  // стены, потолок
  b.span('plaster', x0 - 0.02, x0 + 0.03, y, ceil, z0, z1 - 0.07, 0xd8c8a8); b.span('plaster', x1 - 0.03, x1 + 0.02, y, ceil, z0, z1 - 0.07, 0xd8c8a8);
  for (let i = 0; i < 8; i++) { const w = (x1 - x0) / 8; b.span('wood', x0 + i * w, x0 + (i + 1) * w - 0.006, ceil, ceil + 0.02, z0, z1 - 0.07, i % 2 ? 0xb8a890 : 0xa89880); }
  for (let i = 1; i < 5; i++) b.span('woodDark', x0, x1, ceil - 0.03, ceil, z0 + i * 0.7 - 0.012, z0 + i * 0.7 + 0.012, 0xb0a090);
  for (const x of [x0 + 0.03, x1 - 0.06]) b.span('woodDark', x, x + 0.03, 2.28, 2.35, z0, z1 - 0.08, 0xb8a593);
  // токонома слева, тигайдана справа
  const tx = x0 + 2.05, back = z0 - 0.62;
  b.span('plaster', x0, x1, y, ceil, back - 0.03, back, 0xb8a888); b.span('plaster', x0, x1, 2.1, ceil, z0 - 0.03, z0 + 0.03, 0xd8c8a8);
  b.span('woodDark', x0, tx, y, y + 0.12, back, z0 + 0.06, 0xe0c0a0, 0.008); b.span('woodDark', x0, x1, 2.06, 2.13, z0 - 0.045, z0 + 0.045, 0xb8a593);
  b.add(cyl(0.055, 0.062, ceil - y, 12, true), 'wood', mat4(tx, (y + ceil) / 2, z0 + 0.01), 0xc8a888);
  b.span('plaster', tx - 0.02, tx + 0.02, y, ceil, back, z0, 0xc8b898);
  b.span('woodDark', tx, x1, y, y + 0.42, back, z0, 0xb89c84, 0.006);
  b.span('woodDark', tx + 0.02, tx + 1.25, 1.36, 1.385, back, z0 - 0.12, 0xd0b498); b.span('woodDark', tx + 0.95, x1, 1.6, 1.625, back, z0 - 0.12, 0xd0b498); b.span('woodDark', tx + 1.0, tx + 1.03, 1.385, 1.6, back + 0.05, z0 - 0.15, 0xd0b498);
  // свиток: рамка-ткань, валики, шнур
  const sx = x0 + 1.02, sz = back + 0.012, w = 0.42;
  b.span('cloth', sx - w / 2 - 0.05, sx + w / 2 + 0.05, 0.92, 2.32, sz - 0.004, sz, 0x9a8f70);
  for (const v of [0.92, 2.32]) b.add(cyl(0.014, 0.014, w + 0.18, 8), 'woodDark', mat4(sx, v, sz + 0.008, 0, 0, Math.PI / 2), 0xffffff);
  // ваза с веткой, столик, подушки дзабутон, напольный светильник
  const vase = new THREE.LatheGeometry(([[0.001, 0], [0.05, 0], [0.075, 0.07], [0.062, 0.15], [0.026, 0.21], [0.032, 0.25]] as Vec2[]).map((v) => new THREE.Vector2(...v)), 14);
  b.add(vase, 'ceramic', mat4(x0 + 1.6, y + 0.12, z0 - 0.3), 0x8fa8a0);
  for (const [dx, dy, dz] of [[0.16, 0.5, 0.06], [-0.1, 0.36, 0.05]]) {
    const o: Vec3 = [x0 + 1.6, y + 0.34, z0 - 0.3]; b.add(cyl(0.004, 0.006, 0.02, 4), 'bark', mat4(...o));
    b.beam('bark', o, [o[0] + dx, o[1] + dy, o[2] + dz], 0.008, 0.008, 0xffffff);
    for (let i = 0; i < 6; i++) { const t = 0.45 + i * 0.11; b.add(new THREE.IcosahedronGeometry(0.02, 0), 'red', mat4(o[0] + dx * t + 0.02 * Math.sin(i * 3), o[1] + dy * t, o[2] + dz * t + 0.02 * Math.cos(i * 4)), 0xffc0b0); }
  }
  const tc = [-5.55, -5.05]; // столик виден через проём
  b.span('woodDark', tc[0] - 0.5, tc[0] + 0.5, y + 0.27, y + 0.31, tc[1] - 0.33, tc[1] + 0.33, 0xe0b898, 0.012);
  for (const [sx2, sz2] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.span('woodDark', tc[0] + sx2 * 0.42 - 0.025, tc[0] + sx2 * 0.42 + 0.025, y, y + 0.27, tc[1] + sz2 * 0.25 - 0.025, tc[1] + sz2 * 0.25 + 0.025, 0xb8a593);
  for (const [px, pz, c] of [[-5.5, -4.42, 0xffffff], [-5.5, -5.72, 0xffffff], [-6.45, -5.0, 0xc8a0a0]]) b.span('cloth', px - 0.26, px + 0.26, y + 0.005, y + 0.075, pz - 0.26, pz + 0.26, c, 0.034);
  const [lx, , lz] = LAMP; // андон
  b.span('paper', lx - 0.12, lx + 0.12, y + 0.12, y + 0.56, lz - 0.12, lz + 0.12);
  for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.span('woodDark', lx + i * 0.125 - 0.012, lx + i * 0.125 + 0.012, y, y + 0.6, lz + j * 0.125 - 0.012, lz + j * 0.125 + 0.012, 0xc8b19a);
  b.span('woodDark', lx - 0.14, lx + 0.14, y + 0.09, y + 0.12, lz - 0.14, lz + 0.14, 0xc8b19a); b.span('woodDark', lx - 0.14, lx + 0.14, y + 0.56, y + 0.58, lz - 0.14, lz + 0.14, 0xc8b19a);
  const group = B.build({ name: 'interior', cast: false });
  const art = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.05), new THREE.MeshStandardMaterial({ map: scrollTexture(), roughness: 1, emissive: 0xffa050, emissiveIntensity: 0 }));
  art.material.emissiveMap = art.material.map; art.position.set(sx, 1.64, sz + 0.004); art.receiveShadow = true; group.add(art);
  return { group, update() { art.material.emissiveIntensity = 0.06 + 0.5 * ctx.env.lantern; } };
}
