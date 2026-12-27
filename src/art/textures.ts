// art/textures.ts — загрузка встроенных webp (Uint8Array из esbuild) в текстуры. Без fetch: работает из file:// и офлайн.
import type { Ctx, TextureSet, Vec2 } from '../core/types.ts';
import * as THREE from 'three';
import noise from '../../assets/textures/noise.webp';
import rockA from '../../assets/textures/rock_a.webp';
import rockN from '../../assets/textures/rock_n.webp';
import rockdarkA from '../../assets/textures/rockdark_a.webp';
import rockdarkN from '../../assets/textures/rockdark_n.webp';
import mossA from '../../assets/textures/moss_a.webp';
import mossN from '../../assets/textures/moss_n.webp';
import grassA from '../../assets/textures/grass_a.webp';
import grassN from '../../assets/textures/grass_n.webp';
import gravelA from '../../assets/textures/gravel_a.webp';
import gravelN from '../../assets/textures/gravel_n.webp';
import woodA from '../../assets/textures/wood_a.webp';
import woodN from '../../assets/textures/wood_n.webp';
import woodoldA from '../../assets/textures/woodold_a.webp';
import woodoldN from '../../assets/textures/woodold_n.webp';
import plasterA from '../../assets/textures/plaster_a.webp';
import plasterN from '../../assets/textures/plaster_n.webp';
import barkA from '../../assets/textures/bark_a.webp';
import barkN from '../../assets/textures/bark_n.webp';
import soilA from '../../assets/textures/soil_a.webp';
import soilN from '../../assets/textures/soil_n.webp';
import bedA from '../../assets/textures/bed_a.webp';
import bedN from '../../assets/textures/bed_n.webp';
import tatamiA from '../../assets/textures/tatami_a.webp';
import tatamiN from '../../assets/textures/tatami_n.webp';
import bambooA from '../../assets/textures/bamboo_a.webp';
import bambooN from '../../assets/textures/bamboo_n.webp';
import weaveA from '../../assets/textures/weave_a.webp';
import weaveN from '../../assets/textures/weave_n.webp';
import ropeA from '../../assets/textures/rope_a.webp';
import ropeN from '../../assets/textures/rope_n.webp';
import washiA from '../../assets/textures/washi_a.webp';
import washiN from '../../assets/textures/washi_n.webp';

// Размер плитки в метрах [U, V]
const TILE: Record<string, Vec2> = {
  rock: [1.5, 1.5], rockdark: [1.1, 1.1], moss: [0.9, 0.9], grass: [1.7, 1.7], gravel: [0.85, 0.85], wood: [0.75, 1.5], woodold: [0.9, 1.35],
  plaster: [1.8, 1.8], bark: [0.6, 0.75], soil: [1.4, 1.4], bed: [1.3, 1.3], tatami: [0.9, 0.9], bamboo: [0.28, 1.12], weave: [0.08, 0.08], rope: [0.1, 0.1], washi: [0.6, 0.6],
};
const BYTES = {
  rock: [rockA, rockN],
  rockdark: [rockdarkA, rockdarkN],
  moss: [mossA, mossN],
  grass: [grassA, grassN],
  gravel: [gravelA, gravelN],
  wood: [woodA, woodN],
  woodold: [woodoldA, woodoldN],
  plaster: [plasterA, plasterN],
  bark: [barkA, barkN],
  soil: [soilA, soilN],
  bed: [bedA, bedN],
  tatami: [tatamiA, tatamiN],
  bamboo: [bambooA, bambooN],
  weave: [weaveA, weaveN],
  rope: [ropeA, ropeN],
  washi: [washiA, washiN],
};
export type TextureName = keyof typeof BYTES;

/** Байты → ImageBitmap; запасной путь через <img> для старых WebKit. Картинки уже перевёрнуты, flipY не нужен. */
export async function decode(bytes: Uint8Array): Promise<ImageBitmap | HTMLImageElement> {
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/webp' });
  if (typeof createImageBitmap === 'function') { try { return await createImageBitmap(blob, { premultiplyAlpha: 'none' }); } catch { /* ниже запасной путь */ } }
  const url = URL.createObjectURL(blob), img = new Image();
  try { img.src = url; await img.decode(); return img; } finally { URL.revokeObjectURL(url); }
}

function make(bytes: Uint8Array, repeat: Vec2 | null, srgb: boolean, aniso: number, jobs: Promise<void>[]) {
  const t = new THREE.Texture();
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.flipY = false; t.anisotropy = aniso;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.repeat.set(1 / repeat[0], 1 / repeat[1]);
  jobs.push(decode(bytes).then((img) => { t.image = img; t.needsUpdate = true; }).catch((e) => console.error('[textures]', e)));
  return t;
}

/** → { ready, noise, get(set) → {map, normalMap, tile} } */
export function createTextures(ctx: Ctx) {
  const max = ctx.renderer.capabilities.getMaxAnisotropy(), aniso = Math.min(max, ctx.quality.mobile ? 4 : 8), jobs: Promise<void>[] = [], sets: Record<string, TextureSet> = {};
  for (const [name, [a, n]] of Object.entries(BYTES)) sets[name] = { map: make(a, TILE[name], true, aniso, jobs), normalMap: make(n, TILE[name], false, Math.min(aniso, 4), jobs), tile: TILE[name] };
  const noiseTex = make(noise, null, false, 1, jobs);
  return { ready: Promise.all(jobs), noise: noiseTex, get: (name: string) => sets[name] };
}
