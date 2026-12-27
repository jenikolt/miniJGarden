// art/landscape/index.ts — выбор пейзажа и растворение. Одна сетка на пейзаж, программа шейдера общая, картинки грузятся по требованию.
import type { Ctx, LandscapeName } from '../../core/types.ts';
import type { Palette } from '../palette.ts';
import * as THREE from 'three';
import { decode } from '../textures.ts';
import { LAND_FRAG, LAND_VERT } from './shader.ts';
import { lakeScene, mistScene, valleyScene } from './scenes.ts';
import lakeBytes from '../../../assets/textures/land_lake.webp';
import valleyBytes from '../../../assets/textures/land_valley.webp';
import mistBytes from '../../../assets/textures/land_mist.webp';

const NAMES: LandscapeName[] = ['mist', 'lake', 'valley'];
const BYTES = { mist: mistBytes, lake: lakeBytes, valley: valleyBytes }, SCENE = { mist: mistScene, lake: lakeScene, valley: valleyScene };
const TINT = { mist: 0x5d7d78, lake: 0x5b7a5a, valley: 0xb0603a }, SAT = { mist: 0.85, lake: 0.9, valley: 0.72 };
const TONE = { mist: [0.97, 1, 1.03], lake: [0.96, 1, 1.04], valley: [0.86, 0.90, 0.74] }; // поправка к краскам картинок
const SECONDS = 1.6;
type Images = Record<LandscapeName, TexImageSource | null>;
const images: Images = { mist: null, lake: null, valley: null };
const loading: Partial<Record<LandscapeName, Promise<void>>> = {};
/** Раскрыть картинку пейзажа; тест просит все сразу, чтобы снимок был в нужном кадре. */
export const loadLand = (name: LandscapeName) => (loading[name] ??= decode(BYTES[name]).then((img) => { images[name] = img; }).catch((e) => console.error('[landscape]', e)));
export const loadAllLands = () => Promise.all(NAMES.map(loadLand));

export function createLandscapes(ctx: Ctx, pal: { now: Palette }, noise: THREE.Texture, weights: THREE.Vector3) {
  const p = pal.now, U = ctx.env.uniforms, v = <T>(value: T) => ({ value }), group = new THREE.Group(); group.name = 'sky:land';
  const shared = { uNoise: v(noise), uTime: U.uTime, uWind: U.uWind, uLantern: U.uLantern, uNight: U.uNight, uSunDir: v(ctx.env.sunDir), uHor: v(p.hor), uGlow: v(p.glow), uMist: v(p.mist), uShade: v(p.shade), uHill: v(p.hill), uFar: v(p.far), uCloud: v(p.cloud), uSun: v(new THREE.Color()) };
  interface Land { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; tex: THREE.Texture | null; fade: number }
  const lands = {} as Record<LandscapeName, Land>;
  let now: LandscapeName = 'mist', wantInstant = true;

  /** Сетка строится при первом показе. */
  function make(name: LandscapeName): Land {
    const mat = new THREE.ShaderMaterial({
      name: 'landscape', side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false, vertexShader: LAND_VERT, fragmentShader: LAND_FRAG,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...shared, uMap: v<THREE.Texture | null>(null), uFade: v(0), uSat: v(SAT[name]), uTone: v(new THREE.Vector3(...TONE[name])), uTint: v(new THREE.Color(TINT[name])) },
    });
    const mesh = new THREE.Mesh(SCENE[name](), mat); mesh.name = 'sky:' + name; mesh.frustumCulled = false; mesh.renderOrder = -900; mesh.matrixAutoUpdate = false; mesh.raycast = () => {}; mesh.visible = false; group.add(mesh);
    return { mesh, tex: null, fade: 0 };
  }
  /** Картинка в видеопамяти только у видимых пейзажей. */
  function ready(name: LandscapeName) {
    const land = (lands[name] ??= make(name)); if (land.tex) return true;
    const img = images[name]; if (!img) return false;
    const t = new THREE.Texture(img as HTMLImageElement); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.premultiplyAlpha = false; t.anisotropy = 4; t.needsUpdate = true;
    ctx.renderer.initTexture(t); land.tex = t; land.mesh.material.uniforms.uMap.value = t; return true;
  }
  const show = (name: LandscapeName, fade: number) => { const l = lands[name]; if (!l) return; l.fade = fade; l.mesh.visible = fade > 0; l.mesh.material.uniforms.uFade.value = fade; if (fade <= 0 && l.tex) { l.tex.dispose(); l.tex = null; } };

  return {
    group, get name() { return now; },
    set(name: LandscapeName, instant = false) { now = name; wantInstant = instant; void loadLand(name); if (instant) this.update(0); },
    light() { shared.uSun.value.copy(p.sun).multiplyScalar(Math.min(0.62, p.si * 0.155)); },
    update(dt: number) {
      if (dt > 0 && !images[now]) void loadLand(now);
      if (!ready(now)) return; // картинка ещё раскрывается — прежний вид на месте
      let total = 0;
      for (const n of NAMES) {
        const l = lands[n]; if (!l) continue; const to = n === now ? 1 : 0;
        // новый проступает чуть позже, чем начинает таять прежний
        if (l.fade !== to) show(n, wantInstant ? to : THREE.MathUtils.clamp(l.fade + (to ? 1 : -1) * dt / SECONDS, 0, 1));
        total += l.fade;
      }
      if (lands[now].fade >= 1) wantInstant = false;
      if (total > 0) weights.set((lands.mist?.fade ?? 0) / total, (lands.lake?.fade ?? 0) / total, (lands.valley?.fade ?? 0) / total);
    },
  };
}
