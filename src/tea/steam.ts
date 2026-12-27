// tea/steam.ts — пар над чашкой и из носика, мягкие тени-пятна под посудой: по одному вызову.
import * as THREE from 'three';
import type { Ctx } from '../core/types.ts';

/** Две ленты пара: 0 — чашка, 1 — носик. */
export function makeSteam(ctx: Ctx) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1, 1, 6); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); g.instanceCount = 2;
  const at = new THREE.InstancedBufferAttribute(new Float32Array(8), 4), size = new THREE.InstancedBufferAttribute(new Float32Array([0.1, 0.23, 0, 0, 0.055, 0.13, 5, 0]), 4);
  g.setAttribute('aAt', at); g.setAttribute('aSize', size);
  const color = new THREE.Color();
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: ctx.env.uniforms.uTime, uWind: ctx.env.uniforms.uWind, uColor: { value: color } },
    vertexShader: `attribute vec4 aAt, aSize; varying vec2 vUv; varying float vA, vSeed; uniform float uTime; uniform vec3 uWind;
void main() { vUv = uv; vSeed = aSize.z; vec3 view = cameraPosition - aAt.xyz; float dist = length(view); vA = aAt.w * smoothstep(0.16, 0.42, dist);
  vec3 right = normalize(vec3(view.z, 0.0, -view.x) + 1e-5); float h = uv.y;
  vec3 p = aAt.xyz + right * position.x * aSize.x * (0.55 + 0.75 * h) + vec3(0.0, 1.0, 0.0) * h * aSize.y;
  p += right * (sin(h * 5.0 - uTime * 0.9 + aSize.z) * 0.012 * h) + vec3(uWind.x, 0.0, uWind.y) * h * h * 0.02;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `varying vec2 vUv; varying float vA, vSeed; uniform float uTime; uniform vec3 uColor;
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
void main() { if (vA < 0.004) discard; vec2 p = vUv; float t = uTime + vSeed * 3.0;
  float bend = (ns(vec2(p.y * 2.4 - t * 0.42, vSeed + t * 0.05)) - 0.5) * 0.75 * p.y + (ns(vec2(p.y * 5.5 - t * 0.8, 9.0 + vSeed)) - 0.5) * 0.26 * p.y; float x = p.x - 0.5 + bend;
  float wide = 0.16 + 0.15 * p.y, body = exp(-x * x / (wide * wide));
  float wisp = ns(vec2(x * 7.0 + ns(vec2(x * 4.0, p.y * 3.0 - t * 0.5)) * 2.2, p.y * 3.2 - t * 0.62 + vSeed)); wisp = smoothstep(0.28, 0.85, wisp) * 0.8 + 0.2 * ns(vec2(x * 16.0, p.y * 7.0 - t * 1.3));
  float a = body * wisp * smoothstep(0.0, 0.1, p.y) * pow(1.0 - p.y, 1.2) * smoothstep(0.5, 0.32, abs(p.x - 0.5)) * vA;
  gl_FragColor = vec4(uColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const mesh = new THREE.Mesh(g, mat); mesh.name = 'tea-steam'; mesh.frustumCulled = false; mesh.renderOrder = 4;
  return {
    mesh,
    set(i: number, p: THREE.Vector3, amount: number) { at.setXYZW(i, p.x, p.y, p.z, amount); at.needsUpdate = true; mesh.visible = at.getW(0) > 0.004 || at.getW(1) > 0.004; },
    light() { const e = ctx.env, d = 1 - e.night; color.setRGB(0.05 + 0.62 * d + 0.36 * e.lantern, 0.055 + 0.62 * d + 0.25 * e.lantern, 0.07 + 0.62 * d + 0.15 * e.lantern); },
  };
}

/** Пятна мягкой тени на столе: бледнеют и расплываются, когда предмет поднят. */
export function makeBlobs(y: number, n: number) {
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: 'attribute float aK; varying vec2 vUv; varying float vK; void main() { vUv = uv * 2.0 - 1.0; vK = aK; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; varying float vK; void main() { float r = length(vUv), a = smoothstep(1.0, 0.45, r); gl_FragColor = vec4(0.012, 0.008, 0.005, a * a * vK); }' });
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), k = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); geo.setAttribute('aK', k);
  const mesh = new THREE.InstancedMesh(geo, mat, n), M = new THREE.Matrix4(), S = new THREE.Vector3(); mesh.name = 'tea-blobs'; mesh.frustumCulled = false; mesh.renderOrder = 1;
  return { mesh, set(i: number, x: number, z: number, r: number, lift: number, d = r, ry = 0) { const f = 1 + lift * 5, s = r * 2 * f; mesh.setMatrixAt(i, M.makeRotationY(ry).scale(S.set(s, 1, (s * d) / r)).setPosition(x, y + 0.0015, z)); k.setX(i, 0.72 * Math.max(0, 1 - lift * 4) / f); mesh.instanceMatrix.needsUpdate = k.needsUpdate = true; } };
}
