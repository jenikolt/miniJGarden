// art/surface.ts — общая шейдерная надстройка MeshStandardMaterial: макровариация по миру, мох, сырость, просвет листвы, свет бумаги.
// Токены #include сохраняются, поэтому владельцы частей могут добавлять свои замены поверх.
import * as THREE from 'three';
import type { Uniforms } from '../core/types.ts';

type OnCompile = THREE.Material['onBeforeCompile'];
export interface SurfaceOpts { untile?: boolean; defines?: Record<string, unknown> }

const VERT_PARS = `#include <common>
varying vec3 vArtW; varying vec3 vArtN;`;
const VERT_MAIN = `#include <project_vertex>
{ vec4 artW = vec4(transformed, 1.0); vec3 artN = objectNormal;
#ifdef USE_INSTANCING
artW = instanceMatrix * artW; artN = mat3(instanceMatrix) * artN;
#endif
vArtW = (modelMatrix * artW).xyz; vArtN = mat3(modelMatrix) * artN; }`;

const FRAG_PARS = `#include <common>
varying vec3 vArtW; varying vec3 vArtN;
uniform sampler2D uArtNoise; uniform vec3 uTintA, uTintB; uniform float uMacro;
#ifdef ART_MOSS
uniform sampler2D uMossMap; uniform vec3 uMossColor; uniform float uMossAmount;
#endif
#ifdef ART_LEAF
uniform float uTrans;
#endif
#ifdef ART_PAPER
uniform float uLantern, uTime, uGlow;
#endif
#ifdef ART_FUZZ
uniform float uFuzz;
#endif`;

// Две выборки с разным поворотом и масштабом, смешанные крупным шумом, убирают решётку повтора.
const UNTILE = `
#ifdef USE_MAP
vec4 artT1 = texture2D(map, vMapUv), artT2 = texture2D(map, mat2(0.545, 0.42, -0.42, 0.545) * vMapUv + 0.37);
float artMix = smoothstep(0.35, 0.65, texture2D(uArtNoise, vArtW.xz * 0.21 + 0.13).g);
diffuseColor.rgb *= mix(artT1.rgb, artT2.rgb, artMix);
#endif`;

const COLOR = `#include <color_fragment>
vec2 artP = vArtW.xz;
vec4 artN1 = texture2D(uArtNoise, artP * uMacro);
#ifndef ART_GROUND
{ vec2 side = vec2(vArtW.x * 0.8 + vArtW.z * 0.6 + 3.1, vArtW.y); float w = smoothstep(0.35, 0.8, abs(normalize(vArtN).y)); artN1 = mix(texture2D(uArtNoise, side * uMacro), artN1, w); }
#endif
float artM = artN1.r * 0.62 + artN1.g * 0.38;
diffuseColor.rgb *= mix(uTintA, uTintB, smoothstep(0.15, 0.85, artM + (artN1.b - 0.5) * 0.25));
float artRough = 1.0;
#ifdef ART_MOSS
{ vec4 mn = mix(texture2D(uArtNoise, vec2(artP.x * 0.8 + artP.y * 0.6, vArtW.y) * 0.55 + 0.31), texture2D(uArtNoise, artP * 0.55 + 0.31), smoothstep(0.35, 0.8, abs(normalize(vArtN).y)));
  float up = normalize(vArtN).y, crev = 1.0 - smoothstep(0.12, 0.5, dot(diffuseColor.rgb, vec3(0.333)));
  float m = smoothstep(0.44, 0.66, up * 0.62 + (mn.g - 0.5) * 0.75 + (mn.b - 0.5) * 0.3 + crev * 0.2 + uMossAmount - 0.12 * smoothstep(0.0, 1.3, vArtW.y));
  vec3 mc = texture2D(uMossMap, (artP + vArtW.y * vec2(0.43, 0.71)) * 1.7).rgb * uMossColor * mix(vec3(0.72, 0.86, 0.7), vec3(1.3, 1.14, 0.9), mn.r);
  diffuseColor.rgb = mix(diffuseColor.rgb, mc, m); artRough = mix(1.0, 1.15, m); }
#endif
#ifdef ART_WET
{ float wet = 1.0 - smoothstep(-0.13, 0.0, vArtW.y + (artN1.b - 0.5) * 0.05); diffuseColor.rgb *= 1.0 - 0.45 * wet; artRough *= 1.0 - 0.55 * wet; }
#endif
#ifdef ART_STREAK
{ // потёки и пыль у основания стены
  float s = texture2D(uArtNoise, vec2((vArtW.x + vArtW.z) * 0.55, vArtW.y * 0.05)).g;
  diffuseColor.rgb *= 1.0 - 0.13 * smoothstep(0.45, 0.95, s) - 0.16 * (1.0 - smoothstep(0.45, 1.05, vArtW.y + (artN1.b - 0.5) * 0.35)); }
#endif`;

const ROUGH = `#include <roughnessmap_fragment>
#ifdef USE_NORMALMAP
roughnessFactor = clamp(roughnessFactor * texture2D(normalMap, vNormalMapUv).b * 1.25, 0.06, 1.0);
#endif
roughnessFactor = min(roughnessFactor * artRough, 1.0);`;

const LIGHT = `#include <lights_fragment_begin>
#if defined(ART_LEAF) && NUM_DIR_LIGHTS > 0
{ // свет сквозь лист: сзади освещённая сторона светится насыщеннее; directLight ещё хранит солнце с тенью
  vec3 L = directionalLights[0].direction; vec3 sunC = mix(directionalLights[0].color * 0.3, directLight.color, 0.7);
  float back = clamp(-dot(normal, L) * 0.7 + 0.3, 0.0, 1.0), halo = pow(clamp(-dot(geometryViewDir, L), 0.0, 1.0), 4.0);
  vec3 through = diffuseColor.rgb * mix(vec3(1.0), diffuseColor.rgb / max(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), 1e-3), 0.55);
  reflectedLight.directDiffuse += sunC * through * RECIPROCAL_PI * uTrans * (back + halo * 1.6); }
#endif
#ifdef ART_FUZZ
{ float rim = pow(1.0 - saturate(dot(normal, geometryViewDir)), 2.5) * uFuzz; reflectedLight.directDiffuse *= 1.0 + rim; irradiance *= 1.0 + rim; }
#endif`;

const PAPER = `#include <emissivemap_fragment>
#ifdef ART_PAPER
{ vec4 pn = texture2D(uArtNoise, vec2(vArtW.x * 0.8 + vArtW.z * 0.6, vArtW.y) * 0.21 + 0.17);
  float lum = 0.72 + 0.6 * (pn.g - 0.5) + 0.34 * (1.0 - smoothstep(0.5, 2.5, vArtW.y)) // светильник стоит внизу комнаты
     + 0.02 * sin(uTime * 2.1 + vArtW.x * 1.7) + 0.015 * sin(uTime * 5.3 + vArtW.z * 2.3);
  float edge = 0.62 + 0.38 * abs(dot(normalize(vNormal), normalize(vViewPosition))); // к краю фонаря темнее — бумага объёмная
  totalEmissiveRadiance += mix(vec3(1.0, 0.27, 0.035), vec3(1.0, 0.36, 0.065), clamp(lum, 0.0, 1.0)) * diffuseColor.rgb * uLantern * uGlow * lum * edge;
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.33, 0.22), uLantern); } // на просвет бумага почти не отражает: янтарь не выбеливается
#endif`;

function patch(sh: THREE.WebGLProgramParametersWithUniforms, uniforms: Uniforms, untile: boolean) {
  if (sh.uniforms.uArtNoise) return; // уже применено (цепочка клонов)
  Object.assign(sh.uniforms, uniforms);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT_PARS).replace('#include <project_vertex>', VERT_MAIN);
  let f = sh.fragmentShader.replace('#include <common>', FRAG_PARS);
  if (untile) f = f.replace('#include <map_fragment>', UNTILE);
  sh.fragmentShader = f.replace('#include <color_fragment>', COLOR).replace('#include <roughnessmap_fragment>', ROUGH)
    .replace('#include <emissivemap_fragment>', PAPER).replace('#include <lights_fragment_begin>', LIGHT);
}

/**
 * Подключить надстройку. Клон материала сохраняет её, а присвоенный клону onBeforeCompile
 * выполняется ПОСЛЕ неё — владелец флоры просто дописывает качание на ветру.
 */
export function applySurface(mat: THREE.MeshStandardMaterial, uniforms: Uniforms, { untile = false, defines = {} }: SurfaceOpts = {}) {
  mat.defines = { ...mat.defines, ...defines }; // STANDARD терять нельзя
  if (mat.normalMap) mat.defines.USE_PACKED_NORMALMAP = ''; // z из xy: в канале B — шероховатость
  let own: OnCompile | null = null;
  const base = (sh: THREE.WebGLProgramParametersWithUniforms) => patch(sh, uniforms, untile);
  Object.defineProperty(mat, 'onBeforeCompile', {
    configurable: true, enumerable: false,
    get: () => (own ? (sh: THREE.WebGLProgramParametersWithUniforms, r: THREE.WebGLRenderer) => { base(sh); own!(sh, r); } : base),
    set: (fn: OnCompile) => { own = fn === base ? null : fn; mat.needsUpdate = true; },
  });
  mat.customProgramCacheKey = () => 'art' + (untile ? 'U' : '') + (own ? own.toString() : '');
  mat.clone = () => { const c = THREE.MeshStandardMaterial.prototype.clone.call(mat); applySurface(c, uniforms, { untile, defines: mat.defines }); if (own) c.onBeforeCompile = own; return c; };
  mat.userData.artUniforms = Object.keys(uniforms);
  return mat;
}
