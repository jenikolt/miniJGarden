// world/interior-light.ts — свет в комнате без новых источников: дневной через проём и бумагу, тёплый от двух андонов.
// roomMats(ctx).get(имя) — клоны общих материалов; годятся любым предметам в комнате, в том числе движущимся.
import * as THREE from 'three';
import type { Ctx, Mats } from '../core/types.ts';
import { HOUSE, TEA } from '../core/layout.ts';
import { patched } from './util.ts';

const X0 = -8.25, X1 = -3.95; // стены комнаты: опоры фасада 1 и 3
export const ROOM = { x0: X0, x1: X1, z0: -7.15, z1: HOUSE.z1, back: -7.77, ceil: 2.84, y: HOUSE.floorY };
/** Андоны: x, y пламени, z, сила. */
export const LAMPS = [new THREE.Vector4(-4.52, 0.86, -4.2, 1), new THREE.Vector4(-7.86, 0.86, -6.72, 0.62)];
/** Очаг-ро, врезанный в татами слева от сидящего. */
export const HEARTH = { x0: -5.3, x1: -4.875, z0: -5.75, z1: -5.325 };

const f = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const rect = (x0: number, x1: number, z0: number, z1: number) => `vec4(${f((x0 + x1) / 2)}, ${f((z0 + z1) / 2)}, ${f((x1 - x0) / 2)}, ${f((z1 - z0) / 2)})`;
const T = TEA.table;

const PARS = `#include <common>
uniform vec2 uGap; uniform vec4 uLampA, uLampB;
#ifndef ART_PAPER
uniform float uLantern, uTime;
#endif
const vec3 R0 = vec3(${f(X0)}, ${f(ROOM.y)}, ${f(ROOM.z0)}), R1 = vec3(${f(X1)}, ${f(ROOM.ceil)}, ${f(ROOM.z1)});
// Сколько света приходит по лучу D: проём пропускает всё, бумага створок — треть, стены — ничего
float roomThrough(vec3 P, vec3 D, float s){
  if (D.z < 0.002) return 0.0;
  vec2 q = P.xy + D.xy * max(R1.z - P.z, 0.0) / D.z;
  float h = smoothstep(0.5 - s, 0.52 + s, q.y) * (1.0 - smoothstep(2.28 - s, 2.3 + s, q.y));
  float gap = h * smoothstep(uGap.x - s, uGap.x + s, q.x) * (1.0 - smoothstep(uGap.y - s, uGap.y + s, q.x));
  float paper = smoothstep(0.84 - s, 0.86 + s, q.y) * (1.0 - smoothstep(2.24 - s, 2.26 + s, q.y)) * step(R0.x, q.x) * step(q.x, R1.x);
  return max(gap, 0.3 * paper);
}
float roomArea(vec3 P, vec3 N, vec3 C, float A){ vec3 d = C - P; float l = length(d); d /= l; return A * max(d.z, 0.0) * (max(dot(N, d), 0.0) * 0.82 + 0.18) / (3.14 * l * l + A); }
float roomLamp(vec3 P, vec3 N, vec4 L){ vec3 d = L.xyz - P; float l2 = dot(d, d); return L.w * (max(dot(N, d) / sqrt(l2), 0.0) * 0.85 + 0.1) / (0.16 + l2); }
float roomBlot(vec2 p, vec4 r, float w){ vec2 d = abs(p - r.xy) - r.zw; return 1.0 - smoothstep(-w * 0.6, w, length(max(d, 0.0)) + min(max(d.x, d.y), 0.0)); }
`;

// Фонари сада не светят сквозь стены: луч должен пройти через проём или бумагу
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace('getPointLightInfo( pointLight, geometryPosition, directLight );', `getPointLightInfo( pointLight, geometryPosition, directLight );
  if (roomIn > 0.5) { vec3 rl = (vec4(pointLight.position, 0.0) * viewMatrix).xyz + cameraPosition - vArtW; directLight.color *= roomThrough(vArtW, normalize(rl), 0.05); }`);

const BEFORE = `
vec3 roomN = normalize(vArtN) * (gl_FrontFacing ? 1.0 : -1.0);
float roomIn = (roomN.z > 0.5 && vArtW.z > R1.z - 0.06) || vArtW.z > R1.z + 0.045 ? 0.0 : 1.0; // наружные грани живут по-садовому
#ifdef ART_PAPER
if (!gl_FrontFacing) { diffuseColor.rgb /= mix(vec3(1.0), vec3(0.42, 0.33, 0.22), uLantern); totalEmissiveRadiance = vec3(0.0); }
#endif
if (vColor.r > 30.0) { diffuseColor.rgb = vec3(0.05, 0.03, 0.025); totalEmissiveRadiance += vec3(1.5, 0.2, 0.03) * (0.75 + 0.25 * sin(uTime * 0.9 + vArtW.x * 60.0) * sin(uTime * 1.7 + vArtW.z * 47.0)); } // угли
#include <lights_physical_fragment>`;

const AFTER = `#include <aomap_fragment>
if (roomIn > 0.5) {
  vec3 P = vArtW, a = abs(roomN), lo = P - R0, hi = R1 - P;
  float ao = 1.0;
  if (a.x < 0.5) ao *= mix(0.6, 1.0, smoothstep(0.0, 0.42, min(lo.x, hi.x)));
  if (a.y < 0.5) ao *= mix(0.6, 1.0, smoothstep(0.0, 0.42, min(lo.y, hi.y)));
  if (a.z < 0.5) ao *= mix(0.6, 1.0, smoothstep(0.0, 0.42, abs(lo.z))) * mix(0.62, 1.0, smoothstep(-0.35, 0.05, lo.z));
  if (roomN.y > 0.5 && P.y < 0.56) { // мягкие тени мебели на татами
    ao *= 1.0 - 0.62 * roomBlot(P.xz, ${rect(T.x - T.w / 2, T.x + T.w / 2, T.z - T.d / 2, T.z + T.d / 2)}, 0.2);
    ao *= 1.0 - 0.5 * roomBlot(P.xz, vec4(uLampA.xz, 0.12, 0.12), 0.1);
    ao *= 1.0 - 0.5 * roomBlot(P.xz, vec4(uLampB.xz, 0.12, 0.12), 0.1);
    ao *= 1.0 - 0.45 * roomBlot(P.xz, ${rect(TEA.seat.x - 0.27, TEA.seat.x + 0.27, TEA.seat.z - 0.26, TEA.seat.z + 0.26)}, 0.09);
    ao *= 1.0 - 0.5 * roomBlot(P.xz, ${rect(X0, X0 + 0.4, -5.12, -3.9)}, 0.14);
  }
  float w = uGap.y - uGap.x;
  float day = 1.15 * roomArea(P, roomN, vec3((uGap.x + uGap.y) * 0.5, 1.4, R1.z + 0.05), w * 1.78) + roomArea(P, roomN, vec3(-6.1, 1.55, R1.z + 0.05), (4.2 - w) * 0.55);
  vec3 toEye = normalize(cameraPosition - P), wn = (vec4(normal, 0.0) * viewMatrix).xyz;
  float seen = mix(1.0, 0.42, smoothstep(R1.z - 0.1, R1.z + 0.6, cameraPosition.z)); // глаз снаружи привык к солнцу: комната темнее
  reflectedLight.indirectDiffuse *= seen * mix(vec3(1.2, 0.98, 0.85), vec3(1.0), uLantern) * mix(1.5 + 17.0 * day, 0.42 + 8.0 * day, uLantern) * ao; // днём — отсвет соломы и дерева
  reflectedLight.indirectSpecular *= 0.05 + 1.1 * roomThrough(P, reflect(-toEye, wn), 0.04 + 0.7 * roughnessFactor * roughnessFactor) + 0.2 * day;
  float flick = 1.0 + 0.03 * sin(uTime * 7.1) * sin(uTime * 2.3) + 0.02 * sin(uTime * 13.0);
  vec3 lampBase = mix(roomN, wn, 0.6);
  reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.56, 0.25) * uLantern * flick * (0.62 * (roomLamp(P, lampBase, uLampA) + roomLamp(P, lampBase, uLampB)) + 0.075) * ao;
#ifdef ART_PAPER
  if (!gl_FrontFacing) { // бумага на просвет: небо, солнце с тенями веток и столбов, огни веранды
    vec3 through = vec3(0.0); float side = abs(roomN.z);
#if NUM_HEMI_LIGHTS > 0
    through += getHemisphereLightIrradiance(hemisphereLights[0], -normal);
#endif
#ifdef USE_ENVMAP
    through += getIBLIrradiance(-normal);
#endif
#if NUM_DIR_LIGHTS > 0
    through += directLight.color * max(-dot(normal, directLight.direction), 0.0) * 1.5 * step(0.5, side);
#endif
    through += vec3(1.0, 0.5, 0.2) * uLantern * 0.5 * side;
    float fibre = 0.9 + 0.2 * texture2D(uArtNoise, vec2(P.x + P.z, P.y) * 0.9).b;
    totalEmissiveRadiance += diffuseColor.rgb * mix(vec3(1.5, 1.38, 1.22), vec3(0.9, 0.72, 0.52), uLantern) * through * RECIPROCAL_PI * 1.0 * fibre * mix(mix(0.5, 0.14, uLantern), 1.0, side);
  }
#endif
}`;

const cache = new WeakMap<Ctx, RoomMats>();
/** gap — просвет между створками (x0, x1): от него зависит свет. */
export interface RoomMats extends Pick<Mats, 'get'> { gap: THREE.Vector2 }
export function roomMats(ctx: Ctx): RoomMats {
  const had = cache.get(ctx); if (had) return had;
  const map = new Map<string, THREE.MeshStandardMaterial>(), gap = new THREE.Vector2(TEA.open.x0, TEA.open.x1), uGap = { value: gap }, u = ctx.env.uniforms;
  const room: RoomMats = { gap, get(name) {
    const old = map.get(name); if (old) return old;
    const m = patched(ctx.mats.get(name), 'room', (s) => {
      Object.assign(s.uniforms, { uGap, uLampA: { value: LAMPS[0] }, uLampB: { value: LAMPS[1] }, uLantern: u.uLantern, uTime: u.uTime });
      s.fragmentShader = s.fragmentShader.replace('#include <common>', PARS).replace('#include <lights_physical_fragment>', BEFORE).replace('#include <lights_fragment_begin>', LIGHTS).replace('#include <aomap_fragment>', AFTER);
    });
    if (name === 'plaster') m.normalScale.setScalar(0.24); // внутри стена затёрта гладко
    map.set(name, m); return m;
  } };
  cache.set(ctx, room); return room;
}
