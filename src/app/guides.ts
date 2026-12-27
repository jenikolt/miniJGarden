// app/guides.ts — подсказки прямо на песке: места для камня и оценка под камнем в руке.
import type { PlacementHint } from '../game/hints.ts';
import type { Ctx, Stone } from '../core/types.ts';
import * as THREE from 'three';
import { SAND } from '../core/layout.ts';
import { damp } from '../core/kit.ts';

export type Guides = ReturnType<typeof createGuides>;
export function createGuides(ctx: Ctx) {
  const group = new THREE.Group(); group.name = 'guides'; ctx.scene.add(group);
  const geo = new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2);
  const make = () => {
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { uA: { value: 0 }, uC: { value: new THREE.Color(1, 1, 1) }, uT: ctx.env.uniforms.uTime, uDash: { value: 1 } },
      vertexShader: 'varying vec2 v; void main(){ v = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 v; uniform float uA, uT, uDash; uniform vec3 uC;
void main(){ float r = length(v), w = fwidth(r) * 1.2, a = atan(v.y, v.x); float ring = 1.0 - smoothstep(0.022, 0.022 + w, abs(r - 1.0));
 float dash = mix(1.0, smoothstep(0.25, 0.35, abs(fract(a * 14.0 / 6.28318 + uT * 0.05) - 0.5) * 2.0), uDash);
 float fill = smoothstep(1.0, 0.0, r) * 0.20 + smoothstep(1.28, 1.0, r) * step(1.0, r) * 0.10; float al = (ring * dash * 0.85 + fill) * uA; if (al < 0.003) discard; gl_FragColor = vec4(uC, al);
#include <colorspace_fragment>
}` }));
    m.visible = false; m.renderOrder = 3; group.add(m); return m;
  };
  const spots = Array.from({ length: 5 }, make), held = make(); held.material.uniforms.uDash.value = 0;
  const bad = new THREE.Color(0.75, 0.32, 0.2), good = new THREE.Color(0.36, 0.55, 0.24), white = new THREE.Color(0.16, 0.24, 0.1), nightC = new THREE.Color(0.95, 0.9, 0.7);
  const radius = (h: PlacementHint) => Math.max(0.16, h.r);
  let list: PlacementHint[] = [], heldSt: Stone | null = null, score = 0;
  return {
    group,
    /** Для какого камня в руке уже посчитаны места. */
    shownFor: null as Stone | null,
    /** list: [{x,z,r,score}] */
    show(a: PlacementHint[]) {
      list = []; for (const h of a) if (list.every((q) => Math.hypot(q.x - h.x, q.z - h.z) > radius(q) + radius(h) + 0.12)) list.push(h); // лучшие первыми; пересекающиеся кружки путают
      spots.forEach((m, i) => { const h = list[i]; if (h) { m.position.set(h.x, SAND.y + 0.018, h.z); m.userData.r = radius(h); m.material.uniforms.uC.value.copy(ctx.env.night > 0.5 ? nightC : white); } m.userData.on = h ? 0.45 + 0.55 * h.score : 0; });
    },
    hold(st: Stone | null, s = 0) { heldSt = st; score = s; },
    update(dt: number) {
      for (const m of spots) { const u = m.material.uniforms.uA; u.value = damp(u.value, m.userData.on || 0, 5, dt); m.visible = u.value > 0.01; if (m.visible) m.scale.setScalar(m.userData.r * (0.9 + 0.1 * u.value)); }
      const u = held.material.uniforms; u.uA.value = damp(u.uA.value, heldSt ? 1 : 0, 9, dt); held.visible = u.uA.value > 0.01;
      if (heldSt) { held.position.set(heldSt.x, SAND.y + 0.02, heldSt.z); held.scale.setScalar(heldSt.r * 1.12); u.uC.value.lerpColors(bad, good, score); }
    },
  };
}
