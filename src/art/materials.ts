// art/materials.ts — палитра и таблица поверхностей. ctx.mats.get(имя) → общий MeshStandardMaterial.
// Альбедо-текстуры приведены к серому 0.40, поэтому color здесь — это настоящий средний цвет поверхности.
import type { Ctx, Mats, Uniforms } from '../core/types.ts';
import * as THREE from 'three';
import { createTextures } from './textures.ts';
import type { TextureName } from './textures.ts';
import { loadAllLands } from './landscape/index.ts';
import { applySurface } from './surface.ts';

const MEAN = 0.4; // линейное среднее альбедо-карт (tools/textures/prepare.py)
// c — цвет; t — набор текстур; n — сила нормали; r — шероховатость; m — металличность; env — отражения
// a/b — два оттенка макровариации, s — её частота (1/м); untile, moss, wet, streak, leaf, paper, fuzz — функции шейдера
interface SurfaceDef {
  c: number; t: TextureName | null; n?: number; r: number; m?: number; env?: number; sat?: number; a: number; b: number; s: number; side?: THREE.Side;
  untile?: number; moss?: number; wet?: number; streak?: number; leaf?: number; paper?: number; fuzz?: number;
}
const T: Record<string, SurfaceDef> = {
  stone:      { c: 0x96938b, t: 'rock', n: 1.0, r: 0.92, a: 0xcfd2d6, b: 0xfff8ea, s: 0.23, wet: 1 },
  stoneDark:  { c: 0x5c5e5e, t: 'rockdark', n: 1.1, r: 0.86, a: 0xc4ccd4, b: 0xfff6e8, s: 0.27, wet: 1 },
  stoneMoss:  { c: 0x87867c, t: 'rock', n: 1.0, r: 0.94, a: 0xc9cfcd, b: 0xfff8ea, s: 0.23, wet: 1, moss: 0.0 },
  gravel:     { c: 0x9c988e, t: 'gravel', n: 1.0, r: 0.95, a: 0xe0e1e2, b: 0xfffaf2, s: 0.2, untile: 1, wet: 1 },
  wood:       { c: 0x966b43, t: 'wood', n: 0.9, r: 0.66, a: 0xe2d9cf, b: 0xfff6ea, s: 0.31 },
  woodDark:   { c: 0x4b3424, t: 'wood', n: 1.0, r: 0.68, a: 0xc8c4c4, b: 0xffeede, s: 0.31 },
  woodOld:    { c: 0x857a6d, t: 'woodold', n: 0.9, r: 0.95, a: 0xcfd2d2, b: 0xfff2e0, s: 0.29 },
  bamboo:     { c: 0xb29552, t: 'bamboo', n: 0.8, r: 0.62, a: 0xd9d6c0, b: 0xfff0d2, s: 0.4 },
  bambooGreen:{ c: 0x718f47, t: 'bamboo', n: 0.7, r: 0.55, a: 0xccdcc0, b: 0xfff6d0, s: 0.4 },
  plaster:    { c: 0xe3d8c0, t: 'plaster', n: 0.55, r: 0.98, a: 0xeceae6, b: 0xffffff, s: 0.24, streak: 1 },
  roof:       { c: 0x4b5157, t: 'rockdark', n: 0.35, r: 0.62, m: 0.12, a: 0xb9c2cc, b: 0xfffaf0, s: 0.5 },
  tatami:     { c: 0xb5ab72, t: 'tatami', n: 1.0, r: 0.9, a: 0xe4e6d6, b: 0xffffff, s: 0.3 },
  paper:      { c: 0xf0e6cf, t: 'washi', n: 0.5, r: 0.95, a: 0xf4f0ea, b: 0xffffff, s: 0.3, paper: 0.72, side: 2 },
  rope:       { c: 0xa98f60, t: 'rope', n: 1.0, r: 0.98, a: 0xe0dcd2, b: 0xffffff, s: 0.5 },
  metal:      { c: 0x7d8a80, t: 'washi', n: 0.4, r: 0.52, m: 0.8, env: 1.3, a: 0xc8d6ce, b: 0xfff2e0, s: 1.1 },
  gold:       { c: 0xd8ac4e, t: 'washi', n: 0.3, r: 0.38, m: 0.95, env: 1.4, a: 0xf4eee4, b: 0xffffff, s: 0.9 },
  red:        { c: 0xa03a28, t: 'wood', n: 0.45, r: 0.5, a: 0xe4dad8, b: 0xfff6f0, s: 0.35 },
  cloth:      { c: 0x3a4b6e, t: 'weave', n: 0.8, r: 0.95, a: 0xe4e4e8, b: 0xffffff, s: 0.5, fuzz: 0.5 },
  grass:      { c: 0x6e8a42, t: 'grass', n: 0.9, r: 0.96, a: 0xcad5b6, b: 0xf8edcc, s: 0.17, untile: 1, fuzz: 0.45 },
  moss:       { c: 0x5f7a32, t: 'moss', n: 1.0, r: 0.98, a: 0xc6d2b0, b: 0xfff2c8, s: 0.33, untile: 1, fuzz: 0.7 },
  soil:       { c: 0x57432f, t: 'soil', n: 1.0, r: 0.97, a: 0xd0ccc8, b: 0xfff4e6, s: 0.2, untile: 1, wet: 1 },
  pondBed:    { c: 0x57543f, t: 'bed', n: 1.0, r: 0.9, a: 0xa9bfa4, b: 0xfff0d0, s: 0.25, untile: 1 },
  bark:       { c: 0x604939, t: 'bark', n: 1.1, r: 0.95, a: 0xc9ccc4, b: 0xffeedd, s: 0.5 },
  leaf:       { c: 0x638840, t: 'washi', n: 0.5, r: 0.7, a: 0xc8dcb4, b: 0xfff2c4, s: 0.45, leaf: 0.8, side: 2 },
  leafMaple:  { c: 0xb8482f, t: 'washi', n: 0.5, r: 0.72, a: 0xd9b0a4, b: 0xffe6b0, s: 0.4, leaf: 0.75, side: 2 },
  pineNeedle: { c: 0x47683c, t: 'washi', n: 0.4, r: 0.8, a: 0xbcd4c0, b: 0xfff4cc, s: 0.5, leaf: 0.5, side: 2 },
  ceramic:    { c: 0xd6cfbe, t: 'washi', n: 0.25, r: 0.26, env: 1.2, a: 0xf2f2f0, b: 0xffffff, s: 1.3 },
  fur:        { c: 0xffffff, t: null, r: 1.0, a: 0xfaf9f8, b: 0xffffff, s: 1.5, fuzz: 0.8 },
  skin:       { c: 0xe8c4a8, t: null, r: 0.78, env: 0.7, a: 0xfaf0ea, b: 0xffffff, s: 6 },
  plain:      { c: 0xffffff, t: null, r: 0.85, a: 0xffffff, b: 0xffffff, s: 0.5 },
};

export function createMaterials(ctx: Ctx): Mats {
  const tex = createTextures(ctx), map = new Map<string, THREE.MeshStandardMaterial>(), noise = { value: tex.noise }, env = ctx.env.uniforms;
  const mossMap = { value: tex.get('moss').map };
  // color ∕ MEAN: материал умножается на карту со средним 0.40
  const linear = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);
  // ACES усиливает насыщенность, палитра сада приглушённая — гасим основной цвет заранее
  const muted = (hex: number, k: number, keep = 0.74) => { const c = new THREE.Color(hex), l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722; return c.setRGB(l + (c.r - l) * keep, l + (c.g - l) * keep, l + (c.b - l) * keep).multiplyScalar(k); };

  function build(name: string) {
    const d = T[name];
    if (!d) { console.warn('[mats] нет материала ' + name); const m = new THREE.MeshStandardMaterial({ color: 0xff00ff, vertexColors: true }); m.name = name; return m; }
    const set = d.t && tex.get(d.t);
    const m = new THREE.MeshStandardMaterial({
      color: muted(d.c, set ? 1 / MEAN : 1, d.sat), roughness: d.r, metalness: d.m ?? 0, vertexColors: true, envMapIntensity: d.env ?? 1,
      map: set?.map ?? null, normalMap: set?.normalMap ?? null, side: d.side ?? THREE.FrontSide,
    });
    if (set) m.normalScale.setScalar(d.n!);
    m.name = name;
    const u: Uniforms = { uArtNoise: noise, uTintA: { value: linear(d.a) }, uTintB: { value: linear(d.b) }, uMacro: { value: d.s } }, defines: Record<string, string> = {};
    if (d.moss !== undefined) { defines.ART_MOSS = ''; u.uMossMap = mossMap; u.uMossColor = { value: muted(0x627a34, 1 / MEAN) }; u.uMossAmount = { value: d.moss }; }
    if (d.untile) defines.ART_GROUND = '';
    if (d.wet) defines.ART_WET = '';
    if (d.streak) defines.ART_STREAK = '';
    if (d.leaf) { defines.ART_LEAF = ''; u.uTrans = { value: d.leaf }; }
    if (d.fuzz) { defines.ART_FUZZ = ''; u.uFuzz = { value: d.fuzz }; }
    if (d.paper) { defines.ART_PAPER = ''; u.uGlow = { value: d.paper }; u.uLantern = env.uLantern; u.uTime = env.uTime; }
    return applySurface(m, u, { untile: !!d.untile, defines });
  }

  return {
    ready: ctx.QA ? Promise.all([tex.ready, loadAllLands()]) : tex.ready,
    names: Object.keys(T),
    get(name: string) { if (!map.has(name)) map.set(name, build(name)); return map.get(name)!; },
    /** Набор карт для своих материалов: textures.get('rock') → {map, normalMap (B — шероховатость), tile}. */
    textures: tex,
  };
}
