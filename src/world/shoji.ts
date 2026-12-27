// world/shoji.ts — створки сёдзи перед комнатой: четыре одинаковые, две средние разъезжаются.
import * as THREE from 'three';
import type { Ctx } from '../core/types.ts';
import { Batch, clamp, isMesh, lerp } from '../core/kit.ts';
import { HOUSE } from '../core/layout.ts';
import { roomMats, ROOM } from './interior-light.ts';
import { bar, builder } from './util.ts';

const Y0 = 0.515, H = 2.3 - Y0, W = (ROOM.x1 - ROOM.x0) / 4 + 0.02, TIME = 1.4;
const OUT = HOUSE.z1 + 0.026, IN = HOUSE.z1 - 0.018;
const c = (i: number) => ROOM.x0 + ((ROOM.x1 - ROOM.x0) * (i + 0.5)) / 4;
/** Створки: место закрытой и открытой, дорожка. Раскрытые почти прячутся за крайними, край выглядывает. */
const LEAVES = [
  { shut: c(0) + 0.03, open: c(0) + 0.03, z: IN }, { shut: c(1) - 0.01, open: c(0) + 0.002, z: OUT },
  { shut: c(2) + 0.88, open: c(3) - 0.002, z: OUT }, { shut: c(3) - 0.03, open: c(3) - 0.03, z: IN },
];

/** Одна створка вокруг x = 0, низ на y = 0: рамка, филёнка, бумага, решётка с обеих сторон. */
function leaf(ctx: Ctx) {
  const B = new Batch(ctx.mats), b = builder(B), S = 0.034, T = 0.015, K = 0.3, l = -W / 2, r = W / 2, t = 0.0055, wood = 0xd8bfa4, thin = 0xd2b89c;
  for (const x of [l, r - S]) b.span('woodDark', x, x + S, 0, H, -T, T, wood, 0.002);
  for (const [y0, y1] of [[0, 0.05], [K, K + 0.035], [H - 0.045, H]]) b.span('woodDark', l + S, r - S, y0, y1, -T + 0.0008, T - 0.0008, wood);
  B.add(bar(W - 2 * S, K - 0.05, 0.012).translate(0, (K + 0.05) / 2, 0), 'woodDark', null, new THREE.Color(1.7, 2.1, 2.2));
  for (const s of [-1, 1]) B.add(new THREE.CircleGeometry(0.021, 16).rotateY(s < 0 ? Math.PI : 0).translate(0, 0, s * (T + 0.0006)).translate(0, 0, 0), 'woodDark', new THREE.Matrix4().makeTranslation(l + S / 2, 0.86, 0).multiply(new THREE.Matrix4().makeScale(0.55, 1.7, 1)), 0x3a3230); // хикитэ
  const y0 = K + 0.035, y1 = H - 0.045;
  B.add(new THREE.PlaneGeometry(W - 2 * S, y1 - y0).translate(0, (y0 + y1) / 2, 0), 'paper');
  const uv = B.map.get('paper')![0]!.attributes.uv!; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (W - 2 * S), uv.getY(i) * (y1 - y0));
  for (const s of [-1, 1]) {
    const z = (d: number): [number, number] => (s > 0 ? [0.0005, d] : [-d, -0.0005]);
    for (let i = 1; i < 4; i++) { const x = l + S + ((W - 2 * S) * i) / 4; b.span('woodDark', x - t, x + t, y0, y1, ...z(0.0125), thin); }
    for (let i = 1; i < 7; i++) { const y = y0 + ((y1 - y0) * i) / 7; b.span('woodDark', l + S, r - S, y - t, y + t, ...z(0.0105), thin); }
  }
  return B.build({ name: 'leaf' }).children.filter(isMesh);
}

export function buildShoji(ctx: Ctx) {
  const group = new THREE.Group(), mats = roomMats(ctx), m = new THREE.Matrix4(); group.name = 'shoji';
  const meshes = leaf(ctx).map((part) => {
    const mesh = new THREE.InstancedMesh(part.geometry, mats.get(part.name.split(':')[1]!), LEAVES.length);
    mesh.name = 'shoji'; mesh.castShadow = mesh.receiveShadow = true; mesh.userData.dynamic = true;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3((ROOM.x0 + ROOM.x1) / 2, 1.4, HOUSE.z1), 2.6); // весь ход створок
    group.add(mesh); return mesh;
  });
  let from = 0, to = 0, pos = 0, time = TIME;
  function place() {
    LEAVES.forEach((s, i) => { m.makeTranslation(lerp(s.shut, s.open, pos), Y0, s.z); for (const mesh of meshes) mesh.setMatrixAt(i, m); });
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    mats.gap.set(lerp(LEAVES[1]!.shut, LEAVES[1]!.open, pos) + W / 2, lerp(LEAVES[2]!.shut, LEAVES[2]!.open, pos) - W / 2);
    if (pos > 0.5) mats.gap.set(Math.max(mats.gap.x, LEAVES[0]!.shut + W / 2), Math.min(mats.gap.y, LEAVES[3]!.shut - W / 2));
    ctx.shadowsDirty = true;
  }
  place();
  return {
    group,
    get moving() { return time < TIME; },
    set(open: boolean, instant = false) {
      if (+open === to) { if (instant && time < TIME) { time = TIME; pos = to; place(); } return; }
      to = +open; from = pos;
      if (instant) { time = TIME; pos = to; place(); return; }
      time = 0; ctx.bus.emit('shoji:slide', { x: (ROOM.x0 + ROOM.x1) / 2, y: 1.2, z: HOUSE.z1, open });
    },
    update(dt: number) {
      if (time >= TIME) return;
      time = Math.min(TIME, time + dt); const k = clamp(time / TIME);
      // рука трогает плавно, створка докатывается и чуть замедляется у края
      const e = k < 0.45 ? 1.9 * k * k : 1 - Math.pow((1 - k) / 0.55, 2.2) * (1 - 1.9 * 0.2025);
      pos = lerp(from, to, e); place(); ctx.poke?.();
    },
  };
}
