// tea/warm.ts — материалы посуды: свет комнаты даёт архитектор (roomMats), здесь — блики андонов на глазури и кожа.
import * as THREE from 'three';
import type { Ctx } from '../core/types.ts';
import { isMesh } from '../core/kit.ts';
import { LAMPS, roomMats } from '../world/interior-light.ts';
import { patched } from '../world/util.ts';

type Extra = (s: THREE.WebGLProgramParametersWithUniforms) => void;
/** Блики двух андонов: у чая, глазури и чугуна без них вечером нет объёма. */
const glint = (k: number): Extra => (s) => {
  s.uniforms.uGlint = { value: k };
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlint;').replace('#include <opaque_fragment>', `
{ vec3 gv = normalize(cameraPosition - vArtW), gn = (vec4(normal, 0.0) * viewMatrix).xyz, sum = vec3(0.0); float e = mix(420.0, 14.0, roughnessFactor), fr = 0.12 + 0.88 * pow(1.0 - saturate(dot(gn, gv)), 4.0);
  vec4 L[2]; L[0] = uLampA; L[1] = uLampB;
  for (int i = 0; i < 2; i++) { vec3 d = L[i].xyz - vArtW; float l2 = dot(d, d); sum += pow(saturate(dot(gn, normalize(normalize(d) + gv))), e) * L[i].w / (0.3 + l2); }
  outgoingLight += vec3(1.0, 0.56, 0.25) * sum * uLantern * uGlint * fr * 14.0 * (1.0 - roughnessFactor); }
#include <opaque_fragment>`);
};
/** Белый гладкий материал в свете комнаты со своей правкой шейдера: чай, струя. */
export function wet(ctx: Ctx, key: string, roughness: number, extra?: Extra): THREE.MeshStandardMaterial {
  const m = patched(roomMats(ctx).get('plain'), 'tea-' + key, (s) => { glint(1)(s); extra?.(s); }); m.roughness = roughness; m.name = key; return m;
}

/** Набор материалов чаепития: общие имена сада + своя кожа. */
export function teaMats(ctx: Ctx) {
  const map = new Map<string, THREE.MeshStandardMaterial>(), room = roomMats(ctx);
  const get = (name: string): THREE.MeshStandardMaterial => {
    const have = map.get(name); if (have) return have;
    let m: THREE.MeshStandardMaterial;
    if (name === 'skin') {
      m = patched(room.get('plain'), 'tea-skin', (s) => { // мягкий красноватый край вместо подповерхностного рассеяния
        s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * vec3(0.34, 0.1, 0.06) * pow(1.0 - saturate(dot(normal, geometryViewDir)), 2.0) * dot(outgoingLight, vec3(0.6));\n#include <opaque_fragment>'); });
      m.color.set(0xd3a78a); m.roughness = 0.62; m.envMapIntensity = 0.7;
    } else m = name === 'ceramic' || name === 'metal' ? patched(room.get(name), 'tea-glint', glint(0.6)) : room.get(name);
    m.name = name; map.set(name, m); return m;
  };
  return { get, dress(o: THREE.Object3D) { o.traverse((n) => { if (isMesh(n)) { n.material = get(n.material.name); n.castShadow = false; n.receiveShadow = true; } }); return o; } };
}
export type TeaMats = ReturnType<typeof teaMats>;
