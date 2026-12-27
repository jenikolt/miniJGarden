// world/bridge.ts — арочный мостик: косоуры, настил, перила в состаренной киновари, навершия гибоси.
import * as THREE from 'three';
import type { Vec2, Vec3 } from '../core/types.ts';
import { rng, cyl, tube, mat4 } from '../core/kit.ts';
import { BRIDGE, POND } from '../core/layout.ts';
import { bar, ribbon, type Builder } from './util.ts';

const { x0, x1, z: Z, width: W, rise } = BRIDGE, CX = (x0 + x1) / 2, HL = (x1 - x0) / 2, BASE = 0.06;
/** Высота настила мостика в точке x (вне мостика — 0). */
export const bridgeY = (x: number) => { const t = Math.abs(x - CX) / HL; return t > 1 ? 0 : BASE + rise * (1 - t * t) * (1 - 0.18 * t * t); };
const angle = (x: number) => Math.atan2(bridgeY(Math.min(x1, x + 0.02)) - bridgeY(Math.max(x0, x - 0.02)), 0.04);

export function buildBridge(b: Builder) {
  const r = rng(303), RED = 0xe8b0a0, n = 27, zs = [Z - W / 2 + 0.09, Z + W / 2 - 0.09];
  for (let i = 0; i < n; i++) { // настил
    const w = (x1 - x0) / n, x = x0 + w * (i + 0.5), t = r.range(0.84, 1.12), dz = r.range(-0.012, 0.012);
    b.add(bar(w * 0.95, 0.045, W + 0.06, 0.007), 'woodOld', mat4(x, bridgeY(x) - 0.022 + r() * 0.004, Z + dz, 0, r.range(-0.006, 0.006), angle(x)), new THREE.Color(0xe4d2bc).multiplyScalar(t));
  }
  const xs = Array.from({ length: 21 }, (_, i) => x0 + 0.03 + ((x1 - x0 - 0.06) * i) / 20);
  const strip = (mat: string, top: number, bot: number, z: number, th: number, c: number) => b.add(ribbon(xs.map((x): Vec3 => [x, bridgeY(x) + top, z]), xs.map((x): Vec3 => [x, bridgeY(x) + bot, z]), [0, 0, th]), mat, null, c);
  for (const z of [zs[0], Z - 0.035, zs[1] - 0.07]) strip('woodDark', -0.046, -0.21, z, 0.07, 0xb09c88);
  for (const s of [0, 1]) {
    const z = zs[s], out = s ? 1 : -1;
    strip('red', 0.075, -0.09, z + out * 0.125 - 0.0175, 0.035, RED);  // бортовая доска
    const posts = [x0 + 0.1, x0 + (x1 - x0) * 0.3, x0 + (x1 - x0) * 0.7, x1 - 0.1];
    posts.forEach((x, i) => {
      const end = i === 0 || i === 3, y = bridgeY(x), h = end ? 0.74 : 0.62, R = end ? 0.05 : 0.036;
      b.add(cyl(R, R, h + 0.16, 12), 'red', mat4(x, y + h / 2 - 0.08, z), RED);
      if (end) { b.add(cyl(R + 0.007, R + 0.007, 0.045, 12), 'metal', mat4(x, y + h - 0.06, z), 0xa09070); b.add(giboshi(), 'metal', mat4(x, y + h - 0.005, z), 0xb8a070); }
    });
    const rx = Array.from({ length: 11 }, (_, i) => posts[0] + ((posts[3] - posts[0]) * i) / 10);
    b.add(tube(rx.map((x): Vec3 => [x, bridgeY(x) + 0.6, z]), 0.033, 24, 9), 'red', null, 0xf0bcac);
    b.add(tube(rx.map((x): Vec3 => [x, bridgeY(x) + 0.35, z]), 0.02, 22, 7), 'red', null, 0xd8a090);
    for (const f of [0.15, 0.5, 0.85]) { const x = x0 + (x1 - x0) * f; b.add(cyl(0.02, 0.02, 0.56, 8, true), 'red', mat4(x, bridgeY(x) + 0.31, z), RED); }
  }
  for (const x of [CX - 0.95, CX + 0.95]) { // опоры в воде
    const top = bridgeY(x) - 0.2, bot = POND.waterY - 0.85;
    for (const z of zs) b.add(cyl(0.055, 0.062, top - bot, 10), 'woodDark', mat4(x, (top + bot) / 2, z), 0x9a8878);
    b.span('woodDark', x - 0.05, x + 0.05, top - 0.06, top + 0.06, zs[0] - 0.14, zs[1] + 0.14, 0xb09c88, 0.008);
    b.span('woodDark', x - 0.02, x + 0.02, top - 0.32, top - 0.26, zs[0] - 0.1, zs[1] + 0.1, 0x9a8878);
  }
  for (const [x, w] of [[x0 - 0.08, 0.36], [x1 + 0.08, 0.36]]) b.span('stone', x - w / 2, x + w / 2, -0.14, 0.062, Z - W / 2 - 0.12, Z + W / 2 + 0.12, 0xb8b4aa, 0.035); // пороги
}
function giboshi() {
  const p: Vec2[] = [[0.001, 0], [0.05, 0], [0.052, 0.018], [0.036, 0.026], [0.033, 0.042], [0.05, 0.062], [0.056, 0.09], [0.047, 0.118], [0.022, 0.14], [0.008, 0.16], [0.001, 0.168]];
  return new THREE.LatheGeometry(p.map((v) => new THREE.Vector2(...v)), 14);
}
