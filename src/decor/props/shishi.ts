// decor/props/shishi.ts — сиси-одоси: стойка, жёлоб, качалка, струи и ручеёк к пруду. Логика — ShishiSim.
import type { Ctx } from '../../core/types.ts';
import * as THREE from 'three';
import { mat4, cyl, rng, tint, type Batch } from '../../core/kit.ts';
import { PLACES, POND, heightAt, pondSDF } from '../../core/layout.ts';
import { partsOf, merge, hitBox, FALL } from './parts.ts';
import type { Pebbles } from './ground.ts';
import { ShishiSim, SHISHI_REST } from './physics.ts';
import { createStream, createSplash, waterMaterial } from './water.ts';

const PY = 0.64, TAIL = -0.44, MOUTH = 0.55, RAD = 0.054, SLANT = 1.25;

/** Бамбуковое колено вдоль X: косой раструб справа, перегородки, тёмное нутро. */
function buildTube() {
  const g = new THREE.CylinderGeometry(RAD, RAD * 1.05, MOUTH - TAIL, 18, 9, true).rotateZ(-Math.PI / 2).translate((MOUTH + TAIL) / 2, 0, 0);
  const cut = <G extends THREE.BufferGeometry>(geo: G) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) if (p.getX(i) > MOUTH - 0.01) p.setX(i, MOUTH - p.getY(i) * SLANT); geo.computeVertexNormals(); return geo; };
  cut(g); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.34, g.attributes.position.getX(i) - TAIL);
  const list: THREE.BufferGeometry[] = [tint(g, 0xe2dcae)];
  const inner = new THREE.CylinderGeometry(RAD * 0.82, RAD * 0.82, 0.4, 16, 1, true).rotateZ(-Math.PI / 2).translate(MOUTH - 0.2, 0, 0); cut(inner);
  const idx = inner.index!.array; for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; } inner.computeVertexNormals(); list.push(tint(inner, 0x6b5f38));
  const rim = new THREE.RingGeometry(RAD * 0.81, RAD, 18, 1).rotateY(Math.PI / 2), rp = rim.attributes.position; for (let i = 0; i < rp.count; i++) rp.setX(i, MOUTH - rp.getY(i) * SLANT); rim.computeVertexNormals(); list.push(tint(rim, 0xfff2c8));
  list.push(tint(new THREE.CircleGeometry(RAD * 1.05, 18).rotateY(-Math.PI / 2).translate(TAIL, 0, 0), 0xe8dcb0), tint(new THREE.CircleGeometry(RAD * 0.82, 14).rotateY(Math.PI / 2).translate(MOUTH - 0.39, 0, 0), 0x3a3320));
  for (const x of [TAIL + 0.07, -0.13, 0.17]) list.push(tint(cyl(RAD * 1.1, RAD * 1.1, 0.014, 18).rotateZ(Math.PI / 2).translate(x, 0, 0), 0xb0a578), tint(cyl(RAD * 1.065, RAD * 1.1, 0.012, 18).rotateZ(Math.PI / 2).translate(x + 0.013, 0, 0), 0xd8cc98));
  return merge(list);
}

export function createShishi(ctx: Ctx, batch: Batch, pebbles: Pebbles) {
  const group = new THREE.Group(); group.name = 'shishi';
  const { x: X, z: Z } = PLACES.shishi, Y = heightAt(X, Z), R = rng(512), sim = new ShishiSim(R), at = (x: number, y: number, z: number, ...r: number[]) => mat4(X + x, Y + y, Z + z, ...r);

  // стойка и ось
  for (const s of [-1, 1]) batch.add(cyl(0.026, 0.03, PY + 0.2, 10), 'bamboo', at(0, (PY + 0.12) / 2 - 0.02, s * 0.105, 0, 0, s * 0.015), 0xcabf94);
  batch.add(cyl(0.012, 0.012, 0.3, 8), 'woodDark', at(0, PY, 0, Math.PI / 2)); batch.add(cyl(0.018, 0.018, 0.27, 8), 'bamboo', at(0, PY - 0.34, 0, Math.PI / 2), 0xb5a878);
  for (const s of [-1, 1]) for (const y of [PY + 0.035, PY - 0.34]) batch.add(cyl(0.034, 0.034, 0.03, 10), 'rope', at(0, y, s * 0.105), 0x8a6d4a);
  // подача воды: столбик и носик
  const outX = 0.475, outY = 1.05;
  batch.add(cyl(0.04, 0.045, 1.24, 12), 'bamboo', at(outX - 0.02, 0.6, -0.42), 0xb8ad80); batch.add(cyl(0.036, 0.036, 0.006, 12), 'woodDark', at(outX - 0.02, 1.222, -0.42));
  batch.add(cyl(0.021, 0.023, 0.42, 10), 'bamboo', at(outX - 0.01, outY + 0.045, -0.23, Math.PI / 2 + 0.16, 0, 0), 0xd6cb98); batch.add(cyl(0.017, 0.017, 0.004, 10), 'woodDark', at(outX, outY + 0.012, -0.021, Math.PI / 2 + 0.16, 0, 0));
  batch.add(cyl(0.05, 0.05, 0.045, 12), 'rope', at(outX - 0.02, outY + 0.07, -0.42), 0x8a6d4a);

  // камень-наковальня под хвостом: верх подогнан к точке удара
  const hitX = TAIL * Math.cos(SHISHI_REST) + 0.03, hitY = PY + TAIL * Math.sin(SHISHI_REST) - RAD * 1.05;
  const seat = (name: string, seed: number, x: number, z: number, w: number, h: number, ry: number, sink = 0.04) => {
    for (const p of partsOf(ctx, name, FALL.rock(seed, 0.6))) { p.geo.computeBoundingBox(); const b = p.geo.boundingBox!; batch.add(p.geo, p.mat, new THREE.Matrix4().makeTranslation(X + x, heightAt(X + x, Z + z) - sink, Z + z).multiply(mat4(0, 0, 0, 0, ry, 0, [w / (b.max.x - b.min.x), (h + sink) / b.max.y, w / (b.max.x - b.min.x)]))); }
  };
  for (const p of partsOf(ctx, 'rock_low_1', FALL.rock(3, 0.8))) { // высоту подгоняем по вершинам у самой точки удара
    p.geo.applyMatrix4(mat4(0, 0, 0, 0, 0.9, 0, [0.6, 0.95, 0.72])); const q = p.geo.attributes.position; let top = 0;
    for (let i = 0; i < q.count; i++) if (Math.hypot(q.getX(i), q.getZ(i)) < 0.09) top = Math.max(top, q.getY(i));
    batch.add(p.geo, p.mat, at(hitX - 0.01, hitY - top + 0.006, 0));
  }
  seat('shore_1', 5, 0.42, 0.36, 0.42, 0.17, 0.4); seat('shore_2', 6, 0.86, 0.3, 0.38, 0.16, 1.7); seat('shore_3', 7, 0.82, -0.42, 0.44, 0.2, 2.6); seat('shore_2', 8, 0.08, -0.5, 0.36, 0.15, 0.3);

  // ручеёк по рельефу к воде
  const path = [[0.36, 0.02], [0.6, 0.01], [0.85, -0.05], [1.02, -0.13], [1.2, -0.21]], curve = new THREE.CatmullRomCurve3(path.map(([a, b]) => new THREE.Vector3(X + a, 0, Z + b))), ROW = 16, rib = new THREE.PlaneGeometry(1, 1, 4, ROW), rp = rib.attributes.position, uv = rib.attributes.uv;
  const p = new THREE.Vector3(), tg = new THREE.Vector3();
  for (let i = 0; i < rp.count; i++) {
    const v = 1 - uv.getY(i), s = uv.getX(i) - 0.5; curve.getPoint(v, p); curve.getTangent(v, tg);
    const w = 0.3 * Math.min(1, 0.25 + v * 5) * (1 + 0.14 * Math.sin(v * 17) + 0.1 * Math.sin(v * 31 + s * 4)), px = p.x - tg.z * s * w, pz = p.z + tg.x * s * w;
    rp.setXYZ(i, px, Math.max(POND.waterY + 0.006, heightAt(px, pz) + 0.028 - s * s * 0.05), pz); uv.setXY(i, s * w * 3, -v * 4);
  }
  // исток и устье растворяются
  const col = new Float32Array(rp.count * 4).fill(1); for (let i = 0; i < rp.count; i++) { const v = -uv.getY(i) / 4; col[i * 4 + 3] = Math.min(1, v * 9) * Math.min(1, (1 - v) * 4); } rib.setAttribute('color', new THREE.BufferAttribute(col, 4));
  rib.computeVertexNormals(); const nn = rib.attributes.normal; if (nn.getY(0) < 0) { const ix = rib.index!.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } rib.computeVertexNormals(); }
  const water = waterMaterial(0.8, 0x2b3936, 0.66), run = new THREE.Mesh(rib, water); water.vertexColors = true; run.renderOrder = 2; run.name = 'shishi:run'; run.receiveShadow = true; run.matrixAutoUpdate = false; group.add(run);
  // мокрая галька: русло и берега ручья
  const samples = curve.getPoints(14); pebbles.scatter(X + 0.68, Z - 0.03, 0.66, 0.46, 1500, (x: number, z: number) => pondSDF(x, z) < -0.02 || samples.some((q) => Math.hypot(q.x - x, q.z - z) < 0.085));

  const tube = new THREE.Mesh(buildTube(), ctx.mats.get('bamboo')); tube.castShadow = tube.receiveShadow = true; tube.position.set(X, Y + PY, Z); tube.name = 'shishi:tube'; group.add(tube);
  const feed = createStream(ctx, 'shishi:feed'), pour = createStream(ctx, 'shishi:pour'), splash = createSplash(ctx); group.add(feed.mesh, pour.mesh, splash.points);
  feed.u.uP.value.set(X + outX, Y + outY + 0.004, Z - 0.015); feed.u.uV.value.set(0, -0.1, 0.05); feed.u.uR.value = 0.0085;
  group.add(hitBox(1.5, 1.3, 0.8, X + 0.1, Y + 0.65, Z - 0.1, 'shishi'));

  const ev = { x: X + hitX, y: Y + hitY, z: Z }, land = { x: X + 0.72, z: Z }, rip = { x: X + 1.62, z: Z - 0.42 }; let drip = 0, gush = 0, ripT = 0, shake = 0, shown = SHISHI_REST;
  const fall = (dy: number, vy: number) => (vy + Math.sqrt(Math.max(0.01, vy * vy + 19.6 * dy))) / 9.8;
  function update(dt: number) {
    sim.step(dt);
    if (sim.knock) { ctx.bus.emit('shishi:knock', { ...ev, power: sim.knock }); shake = 1; }
    if (sim.poured) { ctx.bus.emit('shishi:pour', { x: land.x, y: Y + 0.1, z: land.z }); ripT = 0.45; }
    shake = Math.max(0, shake - dt * 5); const a = sim.a; tube.rotation.z = a + shake * shake * 0.012 * Math.sin(shake * 60);
    if (Math.abs(a - shown) > 0.12) { shown = a; ctx.shadowsDirty = true; }
    const c = Math.cos(a), s = Math.sin(a), mx = X + MOUTH * c, my = Y + PY + MOUTH * s;
    // струя подачи упирается в раструб или летит до земли
    const into = a > 0.12, end = into ? my - 0.025 : heightAt(X + outX, Z) + 0.03; feed.u.uT.value = fall(feed.u.uP.value.y - end, -0.1);
    if ((drip -= dt) < 0) { drip = into ? 0.16 : 0.05; splash.emit(X + outX, end, Z + 0.01, into ? 0.5 : 0.9); }
    // слив: из нижней губы раструба
    const flow = Math.min(1, sim.pour * 1.1); pour.mesh.visible = flow > 0.03;
    if (pour.mesh.visible) {
      const lx = MOUTH + RAD * 0.7, ly = -RAD * 0.72; pour.u.uP.value.set(X + lx * c - ly * s, Y + PY + lx * s + ly * c, Z); pour.u.uV.value.set(0.55 * c + 0.25, 0.6 * s, 0);
      const gx = pour.u.uP.value.x + 0.16, gy = heightAt(gx, Z) + 0.03; pour.u.uT.value = fall(pour.u.uP.value.y - gy, pour.u.uV.value.y); pour.u.uR.value = 0.012 + 0.022 * flow; pour.u.uA.value = 0.55 + 0.45 * flow;
      gush += dt * 90 * flow; while (gush > 1) { gush--; splash.emit(pour.u.uP.value.x + pour.u.uV.value.x * pour.u.uT.value, gy, Z + (R() - 0.5) * 0.05, 1.25); }
    }
    if (ripT > 0 && (ripT -= dt) <= 0) ctx.parts.world?.ripple?.(rip.x, rip.z, 0.55);
    splash.update(dt); water.normalMap!.offset.y += dt * (0.55 + flow * 1.2);
  }
  return { group, update, sim, tap: () => sim.tip() };
}
