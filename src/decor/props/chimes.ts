// decor/props/chimes.ts — фурины и таблички эма под свесом крыши. Физика — physics.ts, рисунки — ink.ts.
import type { Ctx, Vec2, Vec3, EnvUniforms } from '../../core/types.ts';
import * as THREE from 'three';
import { mat4, cyl, tube, rng, type Batch } from '../../core/kit.ts';
import { HOUSE } from '../../core/layout.ts';
import { partsOf, byMaterial, merge, plainGeo, hitBox, FALL } from './parts.ts';
import { ChimeSim, EmaSim } from './physics.ts';
import { emaAtlas, tanzakuAtlas, EMA_COUNT } from './ink.ts';

const Z = HOUSE.eave.z - 0.13, Y = HOUSE.eave.y - 0.02;
const CORD = 0.075;
// x, масштаб, длина подвеса, стекло
const CHIMES: [x: number, size: number, drop: number, glass: 0 | 1][] = [[-7.52, 1.4, 0.02, 0], [-7.1, 1.2, 0.07, 0], [-6.68, 1.5, 0.0, 0], [-5.54, 1.3, 0.05, 0], [-5.1, 1.55, 0.0, 1], [-4.66, 1.25, 0.08, 0]];
const EMA = { x: -3.1, y: Y - 0.1, spacing: 0.192, width: 0.176, height: 0.15, drop: 0.075 };

const FACE = [0.35, -0.2, 0.5, 0.1, 0.3, -0.25]; // полоски развёрнуты к саду, ветер крутит их вокруг этого положения

const constUV = <G extends THREE.BufferGeometry>(g: G, u: number, v: number) => { const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, u, v); return g; };
/** Инстансный сдвиг по атласу для стандартного материала. */
function atlasMaterial(map: THREE.Texture, params: THREE.MeshStandardMaterialParameters, bend?: EnvUniforms) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.85, ...params });
  m.onBeforeCompile = (s) => {
    if (bend) Object.assign(s.uniforms, { uTime: bend.uTime, uWind: bend.uWind });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCell;' + (bend ? 'uniform float uTime; uniform vec3 uWind;' : ''))
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv += aCell;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + (bend ? '\nfloat dp = max(0.0, -position.y - 0.17); transformed.z += dp * dp * 5.0 * sin(uTime * 8.0 + aCell.x * 60.0 - dp * 16.0) * uWind.z;' : ''));
  };
  return m;
}
const cells = (list: number[][]) => new THREE.InstancedBufferAttribute(new Float32Array(list.flat()), 2);

export function createChimes(ctx: Ctx, batch: Batch) {
  const group = new THREE.Group(); group.name = 'chimes';
  const R = rng(33), bus = ctx.bus;

  // --- фурины ---
  const sims = CHIMES.map(([, size], i) => new ChimeSim(i * 1.31 + R.range(0, 0.7), size));
  const metal = CHIMES.map((c, i) => i).filter((i) => !CHIMES[i][3]), glass = CHIMES.map((c, i) => i).filter((i) => CHIMES[i][3]);
  const domeParts = partsOf(ctx, 'furin', FALL.furin); domeParts.forEach((p) => p.geo.translate(0, -CORD, 0));
  const domeMeshes: [mesh: THREE.InstancedMesh, index: number[]][] = []; // [сетка, индексы]
  const patina = [0x9fb8a4, 0x8a8a86, 0xc4a06a, 0x8fae9c, 0x9a8f80].map((c) => new THREE.Color(c));
  for (const [mat, g0] of byMaterial([...domeParts, { mat: 'metal', geo: cyl(0.0028, 0.0028, CORD, 5).translate(0, -CORD / 2, 0) }])) {
    const m = new THREE.InstancedMesh(g0, ctx.mats.get(mat), metal.length); metal.forEach((_, k) => m.setColorAt(k, patina[k % patina.length])); m.name = 'furin:' + mat; domeMeshes.push([m, metal]);
  }
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xbfe0e2, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false, map: glassTexture() });
  const glassGeo = plainGeo(merge(domeParts.map((p) => p.geo))); constLatUV(glassGeo);
  const gm = new THREE.InstancedMesh(glassGeo, glassMat, glass.length); gm.name = 'furin:glass'; gm.renderOrder = 4; domeMeshes.push([gm, glass]);
  // язычок, нить и тандзаку
  const paper = new THREE.PlaneGeometry(0.05, 0.19, 1, 6).translate(0, -0.265, 0), pu = paper.attributes.uv;
  for (let i = 0; i < pu.count; i++) pu.setXY(i, pu.getX(i) / 8, 0.06 + pu.getY(i) * 0.94);
  // Изнанка — тот же лист, повёрнутый на пол-оборота: из домика надпись не зеркальная.
  const back = paper.clone().rotateY(Math.PI);
  const tailGeo = merge([paper, back, constUV(cyl(0.0016, 0.0016, 0.17, 4).translate(0, -0.085, 0), 0.06, 0.02), constUV(cyl(0.013, 0.015, 0.012, 10).translate(0, -0.066, 0), 0.06, 0.02)]);
  tailGeo.setAttribute('aCell', cells(CHIMES.map((_, i) => [i / 8, 0])));
  const tails = new THREE.InstancedMesh(tailGeo, atlasMaterial(tanzakuAtlas(ctx), { side: THREE.FrontSide }, ctx.env.uniforms), CHIMES.length); tails.name = 'furin:tanzaku';
  for (const [m] of domeMeshes) { m.frustumCulled = false; group.add(m); } tails.frustumCulled = false; group.add(tails);
  CHIMES.forEach(([x, s, d], i) => {
    batch.add(cyl(0.004, 0.004, 0.14 + d, 5), 'rope', mat4(x, Y + 0.07 - d / 2, Z));
    group.add(hitBox(0.3, 0.62, 0.34, x, Y - d - 0.27, Z, 'chime', i));
  });

  // --- эма ---
  const n = EMA_COUNT, W = EMA.width, H = EMA.height, ema = new EmaSim(n, EMA.spacing, W, EMA.drop + H * 0.6), x0 = EMA.x - ((n - 1) / 2) * EMA.spacing;
  const emaGeo = buildEma(W, H, EMA.drop); emaGeo.setAttribute('aCell', cells(Array.from({ length: n }, (_, i) => [(i % 4) / 4, -Math.floor(i / 4) / 2])));
  const plaques = new THREE.InstancedMesh(emaGeo, atlasMaterial(emaAtlas(ctx), {}), n); plaques.name = 'ema'; plaques.frustumCulled = false; plaques.receiveShadow = true; group.add(plaques);
  const half = ((n - 1) / 2) * EMA.spacing + 0.16;
  batch.add(cyl(0.017, 0.019, half * 2, 9), 'bamboo', mat4(EMA.x, EMA.y, Z, 0, 0, Math.PI / 2));
  for (const s of [-1, 1]) { batch.add(cyl(0.006, 0.006, 0.24, 6), 'rope', mat4(EMA.x + s * (half - 0.07), EMA.y + 0.12, Z)); batch.add(cyl(0.024, 0.024, 0.03, 8), 'rope', mat4(EMA.x + s * (half - 0.07), EMA.y, Z, 0, 0, Math.PI / 2)); }
  group.add(hitBox(half * 2, 0.36, 0.3, EMA.x, EMA.y - 0.16, Z, 'ema'));

  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'XZY'), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _o = new THREE.Vector3();
  const chimeEvent = { x: 0, y: Y, z: Z, power: 0, index: 0 }, emaEvent = { x: 0, y: EMA.y - 0.15, z: Z, power: 0 };
  function update(dt: number) {
    const w = ctx.env.wind;
    for (let i = 0; i < sims.length; i++) {
      const hit = sims[i].step(dt, w);
      if (hit) { chimeEvent.x = CHIMES[i][0]; chimeEvent.power = hit; chimeEvent.index = i; bus.emit('chime:ring', { ...chimeEvent }); }
    }
    for (const [mesh, idx] of domeMeshes) {
      for (let k = 0; k < idx.length; k++) {
        const c = CHIMES[idx[k]], s = sims[idx[k]];
        mesh.setMatrixAt(k, _m.compose(_p.set(c[0], Y - c[2], Z), _q.setFromEuler(_e.set(-s.az, 0, s.ax)), _s.setScalar(c[1])));
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < sims.length; i++) {
      const c = CHIMES[i], s = sims[i];
      _o.set(0, -(CORD + 0.014) * c[1], 0).applyQuaternion(_q.setFromEuler(_e.set(-s.az, 0, s.ax)));
      tails.setMatrixAt(i, _m.compose(_p.set(c[0] + _o.x, Y - c[2] + _o.y, Z + _o.z), _q.setFromEuler(_e.set(-s.bz, FACE[i] + Math.sin((s.yaw - s.phase) * 0.6) * 0.8, s.bx)), _s.setScalar(c[1])));
    }
    tails.instanceMatrix.needsUpdate = true;

    const p = ema.step(dt, w);
    if (p) { emaEvent.x = x0 + (ema.hitIndex + 0.5) * EMA.spacing; emaEvent.power = p; bus.emit('ema:clack', { ...emaEvent }); }
    _s.setScalar(1);
    for (let i = 0; i < n; i++) plaques.setMatrixAt(i, _m.compose(_p.set(x0 + i * EMA.spacing, EMA.y, Z), _q.setFromEuler(_e.set(-ema.z[i], ema.yaw[i], ema.x[i])), _s));
    plaques.instanceMatrix.needsUpdate = true;
  }
  return {
    group, update, sims, ema,
    tapChime(i: number) { sims[i]?.push(1); sims[i - 1]?.push(0.25); sims[i + 1]?.push(0.25); },
    tapEma(x: number) { const i = Math.max(0, Math.min(n - 1, Math.round((x - x0) / EMA.spacing))); ema.push(i, 1); },
  };
}

/** Табличка-домик со шнуром; начало — жердь, UV клетки 1/4 × 1/2 (верхний ряд атласа). */
function buildEma(W: number, H: number, drop: number) {
  const s = new THREE.Shape(), sh = H * 0.3;
  s.moveTo(-W / 2, -H); s.lineTo(W / 2, -H); s.lineTo(W / 2, -sh); s.lineTo(0, 0); s.lineTo(-W / 2, -sh); s.closePath();
  const body = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false }).translate(0, 0, -0.006), p = body.attributes.position, uv = body.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (0.005 + (p.getX(i) / W + 0.5) * 0.99) / 4, 0.5 + (0.005 + (p.getY(i) / H + 1) * 0.99) / 2);
  const dark: Vec2 = [0.244, 0.985], red: Vec2 = [0.008, 0.985], list: THREE.BufferGeometry[] = [body], a = Math.atan2(sh, W / 2), L = Math.hypot(W / 2, sh) + 0.008;
  for (const k of [-1, 1]) list.push(constUV(new THREE.BoxGeometry(L, 0.012, 0.02).applyMatrix4(mat4((k * W) / 4, -sh / 2 + 0.005, 0, 0, 0, -k * a)), ...dark));
  for (const g of list) g.translate(0, -drop, 0);
  const cord = (pts: Vec3[]) => list.push(constUV(tube(pts, 0.0032, 8, 5), ...red));
  cord([[0, 0.022, 0.0], [-0.012, 0.0, 0.021], [-0.016, -drop * 0.6, 0.012], [-0.004, -drop - 0.022, 0.0095]]); cord([[0, 0.022, 0.0], [0.012, 0.0, -0.021], [0.016, -drop * 0.6, 0.004], [0.004, -drop - 0.022, 0.0095]]);
  list.push(constUV(new THREE.SphereGeometry(0.0085, 8, 6).translate(0, -drop - 0.022, 0.009), ...red));
  return merge(list);
}

/** Стеклянный фурин: v по высоте, u по кругу — для росписи. */
function constLatUV(g: THREE.BufferGeometry) {
  g.computeBoundingBox(); const b = g.boundingBox!, p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, Math.atan2(p.getX(i), p.getZ(i)) / (Math.PI * 2) + 0.5, (p.getY(i) - b.min.y) / (b.max.y - b.min.y));
}
function glassTexture() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const c = cv.getContext('2d')!;
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, 256, 128); c.fillStyle = '#4a8fb5'; c.fillRect(0, 112, 256, 7);
  for (const [x, y, s] of [[128, 74, 1], [48, 84, 0.8], [210, 66, 0.75]]) { // золотые рыбки
    c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = '#d2301c'; c.beginPath(); c.ellipse(0, 0, 17, 9, 0, 0, 7); c.fill();
    c.beginPath(); c.moveTo(-13, 0); c.quadraticCurveTo(-32, -15, -36, -8); c.quadraticCurveTo(-28, 0, -36, 9); c.quadraticCurveTo(-30, 14, -13, 0); c.fill(); c.restore();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
