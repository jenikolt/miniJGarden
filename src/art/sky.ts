// art/sky.ts — небо, солнце/луна с плотной тенью по плите, полусфера, окружение для отражений, туман и экспозиция.
import type { Ctx, LandscapeName } from '../core/types.ts';
import * as THREE from 'three';
import { PLATE } from '../core/layout.ts';
import { createPalette } from './palette.ts';
import type { Palette } from './palette.ts';
import { createBackdrop } from './backdrop.ts';
import { createLandscapes } from './landscape/index.ts';

/** Маленькая сцена-градиент для PMREM: небо, свет у горизонта, зелень сада снизу. Дешевле и ровнее настоящего купола. */
function createEnvironment(ctx: Ctx, pal: { now: Palette }) {
  const p = pal.now, pm = new THREE.PMREMGenerator(ctx.renderer), scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false,
    uniforms: { uZen: { value: p.zen }, uMid: { value: p.mid }, uHor: { value: p.hor }, uGlow: { value: p.glow }, uGround: { value: p.hg }, uSunDir: { value: ctx.env.sunDir }, uLantern: ctx.env.uniforms.uLantern },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vD; uniform vec3 uZen, uMid, uHor, uGlow, uGround, uSunDir; uniform float uLantern;
void main(){ vec3 d = normalize(vD); vec3 c = mix(uHor, uMid, smoothstep(0.0, 0.3, d.y)); c = mix(c, uZen, smoothstep(0.2, 0.85, d.y));
  float s = max(dot(d, uSunDir), 0.0); c += uGlow * (0.35 * pow(s, 8.0) + 3.0 * pow(s, 180.0));
  vec3 g = uGround * 0.55 + vec3(1.0, 0.45, 0.14) * uLantern * 0.10 * smoothstep(-0.5, 0.0, d.y);
  gl_FragColor = vec4(mix(g, c, smoothstep(-0.06, 0.05, d.y)), 1.0); }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), mat));
  let target: THREE.WebGLCubeRenderTarget | null = null, hour = -99, wait = 0;
  return (dt: number) => {
    wait -= dt;
    const diff = Math.abs(ctx.env.hour - hour), settled = Math.abs(ctx.env.hour - ctx.env.targetHour) < 0.003;
    if (target && (diff < 0.004 || wait > 0 || (diff < 0.45 && !(settled && !ctx.env.auto)))) return;
    const old = target; hour = ctx.env.hour; wait = 0.6;
    target = pm.fromScene(scene, 0, 0.1, 50); ctx.scene.environment = target.texture; old?.dispose();
  };
}

/** Камера тени охватывает плиту с постройками впритык при любом направлении света. */
function fitShadow(light: THREE.DirectionalLight, dir: THREE.Vector3) {
  const c = light.shadow.camera, Y0 = -0.9, Y1 = 5.4;
  light.position.copy(dir).multiplyScalar(40); light.target.position.set(0, 0, 0);
  const f = fitShadow, z = f.z.copy(dir), x = f.x.set(0, 1, 0).cross(z).normalize(), y = f.y.crossVectors(z, x);
  let a = 1e9, b = -1e9, d = 1e9, e = -1e9, n = 1e9, m = -1e9;
  for (let i = 0; i < 8; i++) {
    const v = f.v.set(i & 1 ? PLATE.x1 : PLATE.x0, i & 2 ? Y1 : Y0, i & 4 ? PLATE.z1 : PLATE.z0), px = v.dot(x), py = v.dot(y), pz = 40 - v.dot(z);
    a = Math.min(a, px); b = Math.max(b, px); d = Math.min(d, py); e = Math.max(e, py); n = Math.min(n, pz); m = Math.max(m, pz);
  }
  c.left = a - 0.2; c.right = b + 0.2; c.bottom = d - 0.2; c.top = e + 0.2; c.near = Math.max(0.5, n - 1); c.far = m + 1;
  c.updateProjectionMatrix();
  // смещение по нормали ≈ 1.5 текселя: нет ни «акне», ни отрыва тени
  light.shadow.normalBias = 1.5 * Math.max(b - a, e - d) / light.shadow.mapSize.x;
}
declare namespace fitShadow { let x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3, v: THREE.Vector3 } // рабочие векторы
for (const k of ['x', 'y', 'z', 'v'] as const) fitShadow[k] = new THREE.Vector3();

export function createSky(ctx: Ctx) {
  const { env, scene, renderer, quality } = ctx;
  const group = new THREE.Group(); group.name = 'sky';
  const pal = createPalette(); pal.sample(env.hour);
  const weights = new THREE.Vector3(1, 0, 0); // доли тумана, озера и леса под садом
  const back = createBackdrop(ctx, pal, ctx.mats.textures.noise, weights), land = createLandscapes(ctx, pal, ctx.mats.textures.noise, weights);

  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true; sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
  sun.shadow.bias = -0.0002; sun.shadow.radius = quality.mobile ? 1.5 : 2.2;
  const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  group.add(sun, sun.target, hemi, back.dome, land.group);

  scene.background = null;
  scene.fog = new THREE.Fog(0xffffff, 26, 150);
  const refreshEnv = createEnvironment(ctx, pal), last = new THREE.Vector3();
  let hour = -1;

  function update(dt: number) {
    if (Math.abs(env.hour - hour) > 1e-4) {
      hour = env.hour; const p = pal.sample(hour);
      sun.color.copy(p.sun); sun.intensity = p.si;
      hemi.color.copy(p.hs); hemi.groundColor.copy(p.hg); hemi.intensity = p.hi;
      renderer.toneMappingExposure = p.exp; scene.environmentIntensity = p.ei;
      (scene.fog as THREE.Fog).color.copy(p.mist).multiplyScalar(0.9 / p.exp); (scene.fog as THREE.Fog).near = 30 - 4 * p.fog; (scene.fog as THREE.Fog).far = 190 - 45 * p.fog;
      renderer.setClearColor(p.mist);
      if (last.distanceToSquared(env.sunDir) > 1e-7) { last.copy(env.sunDir); fitShadow(sun, env.sunDir); }
      back.update(); land.light();
    }
    refreshEnv(dt); land.update(dt);
  }
  update(0);
  return { group, sun, hemi, palette: pal.now, update, get landscape() { return land.name; }, setLandscape(name: LandscapeName, instant = false) { land.set(name, instant); } };
}
