// life/insects.ts — стрекозы, бабочки, светлячки, сверчки.
import type { Ctx, PointXYZ } from '../core/types.ts';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loft, sheet, paint, noise, wrapPi, rand } from './sculpt.ts';
import { rng, damp, clamp, smoothstep, lerp } from '../core/kit.ts';

/** Материал «летуна»: aW = (сторона крыла, доля от корня, задержка пары); iF = (угол взмаха, прозрачность-смаз) на экземпляр. */
function flyerMaterial({ time, ...opts }: { roughness: number; metalness?: number; time: THREE.IUniform<number>; }, blur: boolean) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, ...opts });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aW; attribute vec4 iF; attribute vec3 iT; varying float vW; varying vec2 vWU; varying vec3 vIT;')
      .replace('#include <beginnormal_vertex>', 'vec3 fp=position; vec3 objectNormal=normal; vW=abs(aW.x); vWU=vec2(aW.y,position.z); vIT=iT; if(vW>.5){ float a=mix(iF.x,iF.y,aW.z)+aW.y*aW.y*iF.z; float c=cos(a), sn=sin(a)*sign(aW.x); fp.xy=vec2(fp.x*c, fp.y+abs(fp.x)*sin(a)); objectNormal=normalize(vec3(-sn,c,0.)); }')
      .replace('#include <begin_vertex>', 'vec3 transformed=fp;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vW; varying vec2 vWU; varying vec3 vIT;').replace('#include <color_fragment>', blur
      ? `diffuseColor.rgb*=mix(vIT,vec3(1.),step(.5,vW)); diffuseColor.rgb*=vColor.rgb; if(vW>.5){ float v=abs(fract(vWU.x*24.)-.5), h=abs(fract(vWU.y*290.)-.5); float vein=max(smoothstep(.42,.5,v),smoothstep(.4,.5,h)); diffuseColor.rgb=mix(vec3(.75,.85,.88),vec3(.1,.08,.06),vein*.6); diffuseColor.a=.2+.3*vein; if(vWU.x>.86&&vWU.x<.94&&h<.9&&vColor.r<.5) diffuseColor=vec4(.12,.05,.03,.9); }`
      : 'diffuseColor.rgb*=vColor.rgb*mix(vec3(1.),vIT,step(.5,vW));');
  };
  m.customProgramCacheKey = () => 'fly' + blur; return m;
}
function flyers(geo: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial, n: number, name: string) {
  const g = new THREE.InstancedBufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index); g.instanceCount = n;
  const F = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), T = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); F.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iF', F); g.setAttribute('iT', T);
  const m = new THREE.InstancedMesh(g, mat, n); m.frustumCulled = false; m.name = name; m.renderOrder = 4; m.raycast = () => {}; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return { m, F, T, tris: (g.index!.count / 3) * n };
}
const tagW = (g: THREE.BufferGeometry, side: number, len: number, d = 0) => { const p = g.attributes.position, a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) a.set([side, Math.min(1, Math.abs(p.getX(i)) / len), d], i * 3); g.setAttribute('aW', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };

function dragonflyGeo() {
  const parts: THREE.BufferGeometry[] = [], body = loft([[0.021, 0, 0, 0.001, 0.001], [0.02, 0, 0, 0.0035, 0.003], [0.013, 0, 0.001, 0.0045, 0.0055], [0.004, 0, 0.001, 0.0052, 0.0062], [-0.006, 0, 0, 0.0036, 0.0036], [-0.014, 0, -0.0005, 0.0021, 0.0022], [-0.035, 0, -0.001, 0.0018, 0.0019], [-0.05, 0, -0.001, 0.0023, 0.002], [-0.056, 0, 0, 0.0008, 0.0008]], 8);
  parts.push(tagW(paint(body, (x, y, z, a, b, c, o) => o.setScalar(z < -0.012 && Math.abs(((z * 160) % 1 + 1) % 1 - 0.5) > 0.42 ? 0.25 : y < 0 ? 0.6 : 1)), 0, 1));
  for (const s of [1, -1]) { const e = new THREE.SphereGeometry(0.0042, 8, 6); e.translate(s * 0.0032, 0.0012, 0.0225); parts.push(tagW(paint(e, 0x6a3018), 0, 1)); }
  for (const s of [1, -1]) for (const h of [0, 1]) { const L = h ? 0.039 : 0.043, W = h ? 0.0125 : 0.0095; const g = sheet((u: number, v: number) => { const w = W * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + u * 0.93)), 0.45) * (h ? 1.15 - 0.4 * u : 1); return [s * (0.003 + u * L), 0.0062, (h ? 0.001 : 0.0095) + (h ? -0.12 : 0.1) * u * L * 1.2 + (v - (h ? 0.75 : 0.35)) * w]; }, 8, 1); parts.push(tagW(paint(g, 0x222222), s, 0.046, h)); }
  return mergeGeometries(parts);
}
function butterflyGeo() {
  const parts: THREE.BufferGeometry[] = [], body = loft([[0.012, 0, 0, 0.0004, 0.0004], [0.01, 0, 0.0004, 0.0017, 0.0016], [0.005, 0, 0, 0.0019, 0.0021], [-0.002, 0, -0.0003, 0.0015, 0.0016], [-0.013, 0, -0.001, 0.0008, 0.0009]], 6); parts.push(tagW(paint(body, 0x2a211c), 0, 1));
  for (const s of [1, -1]) {
    // крылья-лепестки: радиус плавно спадает к обоим краям сектора
    const petal = (R: number, a0: number, a1: number, p0: number, tip: number, z0: number, y: number) => sheet((u: number, v: number) => { const an = lerp(a0, a1, v), r = R * u * Math.pow(Math.sin(Math.PI * clamp(0.04 + 0.92 * v)), p0) * (1 + tip * v); return [s * Math.cos(an) * r, y, z0 + Math.sin(an) * r]; }, 5, 9);
    const a = petal(0.03, -0.35, 1.25, 0.42, 0.18, 0.003, 0.0008), b = petal(0.0245, 0.15, -1.6, 0.4, 0.05, 0.001, 0.0003);
    for (const [g, hind] of [[a, 0], [b, 1]] as [THREE.BufferGeometry, number][]) parts.push(tagW(paint(g, (x, y, z, i, j, k, o) => { const r = Math.hypot(x, z - 0.003) / (hind ? 0.0235 : 0.0305), q = smoothstep(0.74, 0.92, r); o.setRGB(1, 1, 1).multiplyScalar(lerp(1.05 - 0.18 * (1 - r), 0.13, q)); if (Math.hypot(Math.abs(x) - 0.015, z - (hind ? -0.005 : 0.011)) < 0.003) o.setScalar(0.16); }), s, 0.03, hind));
    const an = sheet((u: number, v: number) => [s * (0.0006 + v * 0.006 + u * 0.0003), 0.001 + 0.003 * v, 0.0115 + 0.009 * v], 1, 3); parts.push(tagW(paint(an, 0x1c1614), 0, 1));
  }
  return mergeGeometries(parts);
}

/** Куда садятся: кончики травы и перила — стрекозы, верхушки кустов — бабочки. */
export interface InsectSpots { perches: PointXYZ[]; flowers: PointXYZ[] }
/** t* — цель полёта, spot — занятый насест, out 0…1 — видна ли (ночью прячется). */
interface Dragonfly extends PointXYZ { vx: number; vy: number; vz: number; tx: number; ty: number; tz: number; yaw: number; pitch: number; roll: number; mode: 'hover' | 'dash' | 'land' | 'perch'; t: number; spot: PointXYZ | null; flap: number; out: number; seed: number }
interface Butterfly extends PointXYZ { vy: number; yaw: number; sp: number; ph: number; home: PointXYZ; mode: 'fly' | 'rest'; t: number; wander: number; out: number; seed: number; burst: number; pitch: number; open: number }

export function createInsects(ctx: Ctx, spots: InsectSpots) {
  const L = ctx.layout, { env } = ctx, group = new THREE.Group(); group.name = 'insects'; const time = env.uniforms.uTime;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), s = new THREE.Vector3(), hue = new THREE.Color();

  // ---- стрекозы: зависла — рывок — зависла — села ----
  const ND = 3, dg = flyers(dragonflyGeo(), flyerMaterial({ roughness: 0.3, metalness: 0.1, time }, true), ND, 'dragonflies'); group.add(dg.m);
  [0xb8321e, 0x3a6f86, 0xc9862a].forEach((c, i) => { hue.set(c); dg.T.setXYZ(i, hue.r, hue.g, hue.b); });
  const D = Array.from({ length: ND }, (_, i): Dragonfly => ({ x: 7 + i, y: 0.6, z: i * 2 - 3, vx: 0, vy: 0, vz: 0, tx: 7, ty: 0.6, tz: 0, yaw: i * 2, pitch: 0, roll: 0, mode: 'hover', t: rand(0.3, 3), spot: null, flap: 1, out: 1, seed: i * 9 }));
  function overWater(d: Dragonfly) { for (let k = 0; k < 10; k++) { const c = Math.random() < 0.6 ? L.POND.a : L.POND.b; d.tx = c.x + rand(-1, 1) * c.r; d.tz = c.z + rand(-1, 1) * c.r; if (L.pondSDF(d.tx, d.tz) < 0.15) break; } d.ty = rand(0.18, 0.95); }
  function dragonfly(d: Dragonfly, i: number, dt: number, t: number, day: number) {
    d.t -= dt;
    if (d.mode === 'perch') { d.flap = damp(d.flap, 0, 8, dt); if (d.t < 0 || day < 0.3) { d.mode = 'dash'; overWater(d); d.ty += 0.3; d.t = 3; } } else {
      d.flap = 1;
      if (d.mode === 'hover' && d.t < 0) {
        const perches = spots.perches; if (Math.random() < 0.28 && perches.length) { const sp = perches[Math.floor(Math.random() * perches.length)]; if (!D.some((o) => o.spot === sp)) { d.spot = sp; d.mode = 'land'; d.tx = sp.x; d.tz = sp.z; d.ty = sp.y + 0.16; d.t = 9; } } else { d.mode = 'dash'; overWater(d); d.t = 3; }
      }
      const dx = d.tx - d.x, dy = d.ty - d.y, dz = d.tz - d.z, r = Math.hypot(dx, dy, dz);
      if (d.mode === 'dash' && (r < 0.12 || d.t < 0)) { d.mode = 'hover'; d.t = Math.random() < 0.35 ? rand(0.25, 0.6) : rand(1.2, 4); d.spot = null; }
      if (d.mode === 'land') { if (d.ty > d.spot!.y + 0.02 && r < 0.07) d.ty = d.spot!.y + 0.012; else if (r < 0.012 || d.t < 0) { d.mode = 'perch'; d.t = rand(5, 16); } }
      const k = d.mode === 'dash' ? 13 : d.mode === 'land' ? 9 : 16, c = d.mode === 'dash' ? 4.6 : 6.5, mx = 5.5;
      const jx = d.mode === 'hover' ? noise(t * 1.7, d.seed) * 0.03 : 0, jy = d.mode === 'hover' ? noise(t * 1.3, d.seed + 1) * 0.035 : 0;
      const cl = (v: number) => Math.max(-mx, Math.min(mx, v));
      d.vx += (cl((dx + jx) * k) - d.vx * c) * dt; d.vy += (cl((dy + jy) * k) - d.vy * c) * dt; d.vz += (cl(dz * k) - d.vz * c) * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      const sp = Math.hypot(d.vx, d.vz), want = sp > 0.18 ? Math.atan2(d.vx, d.vz) : d.yaw + noise(t * 0.7, d.seed + 3) * 0.6, er = wrapPi(want - d.yaw); d.yaw += er * Math.min(1, dt * (sp > 0.18 ? 9 : 1.5));
      d.pitch = damp(d.pitch, clamp(sp * 0.35, 0, 0.45) - clamp(-(dx * d.vx + dz * d.vz), 0, 0.5), 7, dt); d.roll = damp(d.roll, clamp(-er * 1.4, -0.7, 0.7), 7, dt);
    }
    d.out = damp(d.out, day > 0.25 ? 1 : 0, 0.8, dt);
    const f = d.flap, a = t * 95 + i * 2; dg.F.setXYZW(i, 0.08 + Math.sin(a) * 0.62 * f - 0.1 * (1 - f), 0.05 + Math.sin(a + 2.6) * 0.62 * f - 0.16 * (1 - f), 0, 0);
    m4.compose(p.set(d.x, d.y, d.z), q.setFromEuler(e.set(d.pitch + (d.mode === 'perch' ? -0.12 : 0), d.yaw, d.roll)), s.setScalar(1.7 * smoothstep(0.02, 0.3, d.out))); dg.m.setMatrixAt(i, m4);
  }

  // ---- бабочки: порхание с просадками, посадка со сложенными крыльями ----
  const NB = 3, bg = flyers(butterflyGeo(), flyerMaterial({ roughness: 0.75, time }, false), NB, 'butterflies'); group.add(bg.m);
  [0xe8b04a, 0xf0ece0, 0x7fa0c8].forEach((c, i) => { hue.set(c); bg.T.setXYZ(i, hue.r, hue.g, hue.b); });
  const Bf = Array.from({ length: NB }, (_, i): Butterfly => { const h = spots.flowers[i % spots.flowers.length]; return { x: h.x, y: h.y + 0.4, z: h.z, vy: 0, yaw: i * 2, sp: 0.3, ph: 0, home: h, mode: 'fly', t: rand(3, 9), wander: rand(2, 5), out: 1, seed: 100 + i * 7, burst: 0, pitch: 0, open: 0.4 }; });
  const lure = Bf[0]; // за этой следит кот
  function butterfly(b: Butterfly, i: number, dt: number, t: number, day: number) {
    b.t -= dt; const h = b.home; let ang;
    if (b.mode === 'rest') {
      b.open = 0.5 + 0.5 * noise(t * 0.55, b.seed); ang = lerp(0.25, 1.42, clamp(b.open)); if (b.t < 0 || (day > 0.25 && b.t < 5 && ctx.env.wind.gust > 0.5)) { b.mode = 'fly'; b.t = rand(9, 22); b.home = spots.flowers[Math.floor(Math.random() * spots.flowers.length)]; b.vy = 0.5; }
      b.pitch = damp(b.pitch, -0.1, 5, dt);
    } else {
      const landing = b.t < 0, ty = landing ? h.y : h.y + 0.5 + 0.35 * noise(t * 0.4, b.seed + 1), gx = h.x + (landing ? 0 : noise(t * 0.17, b.seed + 2) * 1.6), gz = h.z + (landing ? 0 : noise(t * 0.19, b.seed + 3) * 1.6), dx = gx - b.x, dz = gz - b.z, d = Math.hypot(dx, dz);
      const want = Math.atan2(dx, dz) + noise(t * 1.4, b.seed + 4) * (landing && d < 0.4 ? 0.3 : 1.5); b.yaw += clamp(wrapPi(want - b.yaw) * 4, -6, 6) * dt; b.sp = damp(b.sp, landing ? clamp(d * 1.6, 0.0, 0.5) : 0.42 + 0.22 * noise(t * 0.8, b.seed + 5), 4, dt);
      b.x += Math.sin(b.yaw) * b.sp * dt; b.z += Math.cos(b.yaw) * b.sp * dt; b.x += env.wind.x * env.wind.gust * 0.25 * dt; b.z += env.wind.z * env.wind.gust * 0.25 * dt;
      const pw = clamp(0.55 + (ty - b.y) * 2.4, 0.12, 1.5); b.ph += dt * (30 + 26 * pw); const st = Math.cos(b.ph); b.vy += ((st > 0 ? 9 * pw : -1.2) - 1.9 - b.vy * 3.2) * dt; b.y += b.vy * dt * 0.75; // каждый взмах подбрасывает
      b.y = Math.max(b.y, h.y - 0.02); ang = 0.35 + 0.95 * Math.sin(b.ph) * clamp(0.5 + pw * 0.6); b.pitch = damp(b.pitch, -0.25 - b.vy * 0.5, 8, dt);
      if (landing && d < 0.04 && b.y < h.y + 0.05) { b.mode = 'rest'; b.t = rand(4, 13); }
    }
    b.out = damp(b.out, day > 0.35 ? 1 : 0, 0.8, dt);
    bg.F.setXYZW(i, ang, ang * 0.92 + 0.05, 0.12 * Math.cos(b.ph), 0);
    m4.compose(p.set(b.x, b.y, b.z), q.setFromEuler(e.set(b.pitch, b.yaw, noise(t * 1.1, b.seed + 6) * 0.25)), s.setScalar(1.9 * smoothstep(0.02, 0.3, b.out))); bg.m.setMatrixAt(i, m4);
  }

  // ---- светлячки: вся жизнь в вершинном шейдере ----
  const NF = ctx.quality.mobile ? 26 : 40, R = rng(911), fp = new Float32Array(NF * 3), fs = new Float32Array(NF * 4);
  for (let i = 0; i < NF; i++) { let x, z, k = 0; do { const w = i % 5; x = w < 2 ? R.range(4.6, 10.6) : w < 4 ? R.range(-0.8, 5.2) : R.range(-11, -6.4); z = w < 2 ? R.range(-7.4, 6.8) : w < 4 ? R.range(-8, -1.4) : R.range(1.2, 7.8); k++; } while (k < 40 && L.pondSDF(x, z) > 0.4 && !L.isLawn(x, z, 0)); fp.set([x, Math.max(L.heightAt(x, z), L.POND.waterY) + R.range(0.22, 0.95), z], i * 3); fs.set([R() * 100, R.range(0.55, 1.4), R.range(0.6, 1.3), R()], i * 4); }
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3)); fg.setAttribute('aS', new THREE.BufferAttribute(fs, 4));
  const H = { value: 900 }, flies = new THREE.Points(fg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: time, uNight: env.uniforms.uNight, uWind: env.uniforms.uWind, uH: H },
    vertexShader: `attribute vec4 aS; uniform float uTime, uNight, uH; uniform vec3 uWind; varying float vG;
      void main(){ float t=uTime*aS.y*.32+aS.x; vec3 p=position; p.x+=.55*sin(t*.73+aS.x)+.28*sin(t*1.61+2.*aS.x)+.1*sin(t*4.1); p.z+=.55*cos(t*.61+aS.x*1.7)+.26*sin(t*1.37+aS.x)+.1*cos(t*3.7); p.y+=.16*sin(t*.9+aS.x*3.)+.07*sin(t*2.7); p.xz+=uWind.xy*max(0.,uWind.z-.3)*.3;
        float c=fract(uTime/(3.6+3.4*aS.w)+aS.x), g=smoothstep(0.,.14,c)*(1.-smoothstep(.3,.72,c)); g*=.86+.14*sin(uTime*17.+aS.x); float on=smoothstep(.45+.35*aS.w,.62+.36*aS.w,uNight); vG=(.05+g)*on;
        vec4 v=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; gl_PointSize=clamp(uH*.23*aS.z/-v.z,3.,90.)*step(.001,on); }`,
    fragmentShader: `varying float vG; void main(){ float d=length(gl_PointCoord-.5)*2.; if(d>1.) discard; float core=smoothstep(.16,.03,d), halo=pow(1.-d,3.); vec3 c=vec3(.62,1.,.22)*halo*.55+vec3(1.,1.,.62)*core*1.6; gl_FragColor=vec4(c*vG,1.);\n#include <colorspace_fragment>\n }` }));
  flies.frustumCulled = false; flies.renderOrder = 8; flies.name = 'fireflies'; flies.raycast = () => {}; group.add(flies);

  // ---- сверчки: переклички, замолкают от касания рядом ----
  const cr = [[3.9, -4.6], [-9.6, 5.9], [5.4, 6.4]].map(([x, z], i) => ({ x, y: L.heightAt(x, z) + 0.05, z, t: 2 + i * 1.7, n: 0 }));
  ctx.bus.on('pointer:tap', (ev) => { const x = ev.x ?? ev.point?.x, z = ev.z ?? ev.point?.z; for (const c of cr) if (Math.hypot(c.x - x, c.z - z) < 2.2) { c.t = rand(6, 11); c.n = 0; } for (const d of D) if (d.mode === 'perch' && Math.hypot(d.x - x, d.z - z) < 0.9) d.t = 0; for (const b of Bf) if (b.mode === 'rest' && Math.hypot(b.x - x, b.z - z) < 0.9) b.t = 0; });

  return {
    group, lure, dragonflies: D, butterflies: Bf, tris: dg.tris + bg.tris,
    update(dt: number, t: number) {
      const day = 1 - env.night;
      const vis = day > 0.1 || D[0].out > 0.03; dg.m.visible = bg.m.visible = vis;
      if (vis) { for (let i = 0; i < ND; i++) dragonfly(D[i], i, dt, t, day); for (let i = 0; i < NB; i++) butterfly(Bf[i], i, dt, t, day); dg.m.instanceMatrix.needsUpdate = bg.m.instanceMatrix.needsUpdate = dg.F.needsUpdate = bg.F.needsUpdate = true; }
      flies.visible = env.night > 0.4; if (flies.visible) H.value = ctx.canvas.height / (2 * Math.tan(ctx.camera.fov * 0.008727));
      if (env.night > 0.35 || env.dusk > 0.6) for (const c of cr) { c.t -= dt; if (c.t < 0) { ctx.bus.emit('cricket:chirp', c); c.n = c.n > 0 ? c.n - 1 : Math.floor(rand(2, 7)); c.t = c.n > 0 ? rand(0.75, 1.3) : rand(5, 14); } }
    },
  };
}
