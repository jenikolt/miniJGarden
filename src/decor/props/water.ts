// decor/props/water.ts — дешёвая вода реквизита: струи-параболы, брызги, гладь чаши и ручеёк, пар над чаем.
import type { Ctx } from '../../core/types.ts';
import * as THREE from 'three';

const LIGHT = 'vec3 day = vec3(0.80, 0.88, 0.90), ngt = vec3(0.13, 0.18, 0.25); vec3 wc = mix(day, ngt, uNight) + vec3(0.16, 0.08, 0.02) * uLantern;';

/** Струя: вершины едут по параболе p0 + v·t + g·t²/2. set(p0, v, время полёта, радиус). */
export function createStream(ctx: Ctx, name: string) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 7, 16, true);
  const u = { uP: { value: new THREE.Vector3() }, uV: { value: new THREE.Vector3() }, uT: { value: 0.4 }, uR: { value: 0.012 }, uA: { value: 1 }, uTime: ctx.env.uniforms.uTime, uNight: ctx.env.uniforms.uNight, uLantern: ctx.env.uniforms.uLantern };
  const m = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `uniform vec3 uP, uV; uniform float uT, uR, uTime; varying float vT; varying vec3 vN, vE; varying float vA;
      void main(){ float t = (0.5 - position.y) * uT; vT = t; vec3 c = uP + uV * t + vec3(0.0, -4.9 * t * t, 0.0);
        vec3 d = normalize(uV + vec3(0.0, -9.8 * t - 0.001, 0.0)); vec3 s = normalize(cross(d, vec3(0.31, 0.0, 0.95))), b = cross(d, s);
        float wob = 1.0 + 0.28 * sin(t * 46.0 - uTime * 21.0 + position.x * 2.0) * smoothstep(0.03, 0.25, t); float r = uR * wob * mix(1.0, 0.68, smoothstep(0.0, 0.3, t));
        vec3 n = s * position.x + b * position.z; vec4 v = viewMatrix * vec4(c + n * r, 1.0); vN = (viewMatrix * vec4(n, 0.0)).xyz; vE = -v.xyz; vA = atan(position.x, position.z); gl_Position = projectionMatrix * v; }`,
    fragmentShader: `uniform float uTime, uNight, uLantern, uA; varying float vT, vA; varying vec3 vN, vE;
      void main(){ ${LIGHT} float f = 1.0 - abs(dot(normalize(vN), normalize(vE))); float s = 0.5 + 0.5 * sin(vA * 3.0 + sin(vT * 31.0 - uTime * 15.0) * 1.6 + vT * 12.0);
        float a = (0.26 + 0.5 * f * f + 0.32 * s * s) * uA; gl_FragColor = vec4(wc * (0.72 + 0.5 * s), a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.name = name; mesh.matrixAutoUpdate = false;
  return { mesh, u };
}

/** Брызги: кольцевой пул точек с баллистикой; живых нет — буфер не трогаем. */
export function createSplash(ctx: Ctx, count = 44) {
  const pos = new Float32Array(count * 3).fill(-50), life = new Float32Array(count), vel = new Float32Array(count * 3);
  const g = new THREE.BufferGeometry(), ap = new THREE.BufferAttribute(pos, 3), al = new THREE.BufferAttribute(life, 1);
  ap.usage = al.usage = THREE.DynamicDrawUsage; g.setAttribute('position', ap); g.setAttribute('aLife', al);
  const m = new THREE.ShaderMaterial({
    uniforms: { uNight: ctx.env.uniforms.uNight, uLantern: ctx.env.uniforms.uLantern, uH: { value: 900 } }, transparent: true, depthWrite: false,
    vertexShader: 'attribute float aLife; uniform float uH; varying float vL; void main(){ vL = aLife; vec4 v = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = aLife > 0.0 ? max(1.5, uH * projectionMatrix[1][1] * 0.0075 / -v.z) : 0.0; }',
    fragmentShader: `uniform float uNight, uLantern; varying float vL; void main(){ vec2 q = gl_PointCoord - 0.5; float d = dot(q, q); if (d > 0.25 || vL <= 0.0) discard; ${LIGHT} gl_FragColor = vec4(wc * 1.15, (0.8 - d * 2.4) * min(1.0, vL * 5.0));
      #include <colorspace_fragment>
    }`,
  });
  const points = new THREE.Points(g, m); points.frustumCulled = false; points.renderOrder = 5; points.name = 'splash'; points.matrixAutoUpdate = false;
  let next = 0, alive = 0;
  return {
    points,
    emit(x: number, y: number, z: number, power: number) {
      const i = next; next = (next + 1) % count; const a = Math.random() * 6.283, s = (0.25 + Math.random() * 0.75) * power;
      pos[i * 3] = x + Math.cos(a) * 0.02; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z + Math.sin(a) * 0.02;
      vel[i * 3] = Math.cos(a) * s * 0.55; vel[i * 3 + 1] = 0.5 * power + Math.random() * 0.9 * power; vel[i * 3 + 2] = Math.sin(a) * s * 0.55; life[i] = 0.22 + Math.random() * 0.2; alive = 1;
    },
    update(dt: number) {
      if (!alive) return; alive = 0;
      for (let i = 0; i < count; i++) if (life[i] > 0) { life[i] -= dt; vel[i * 3 + 1] -= 9.8 * dt; pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt; alive = 1; }
      ap.needsUpdate = al.needsUpdate = true; m.uniforms.uH.value = ctx.renderer.domElement.height * 0.5;
    },
  };
}

/** Бесшовная карта ряби из суммы волн с целыми периодами. */
function rippleNormals() {
  const S = 64, d = new Uint8Array(S * S * 4), W = [[1, 2, 0.4, 1], [3, -1, 1.7, 0.7], [-2, 4, 2.9, 0.55], [5, 3, 0.3, 0.35], [-4, -5, 4.1, 0.3]];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let dx = 0, dy = 0; for (const [a, b, p, k] of W) { const c = Math.cos(((a * x + b * y) / S) * 6.28318 + p) * k * 0.09; dx += c * a; dy += c * b; }
    const l = 1 / Math.hypot(dx, dy, 1), i = (y * S + x) * 4; d[i] = 127.5 - dx * l * 127; d[i + 1] = 127.5 - dy * l * 127; d[i + 2] = 127.5 + l * 127; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
export function waterMaterial(scale = 0.35, color = 0x1d2a2a, opacity = 0.72) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.07, metalness: 0.1, transparent: true, opacity, normalMap: rippleNormals(), normalScale: new THREE.Vector2(scale, scale), depthWrite: false, envMapIntensity: 1.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
}

/** Пар: несколько мягких клубов, целиком в шейдере. */
export function createSteam(ctx: Ctx, at: THREE.Vector3, n = 5) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv; g.instanceCount = n;
  g.setAttribute('aK', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => i / n), 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uAt: { value: at }, uTime: ctx.env.uniforms.uTime, uWind: ctx.env.uniforms.uWind, uNight: ctx.env.uniforms.uNight, uLantern: ctx.env.uniforms.uLantern },
    vertexShader: `attribute float aK; uniform vec3 uAt, uWind; uniform float uTime; varying vec2 vU; varying float vA; void main(){ float k = fract(uTime * 0.17 + aK); vU = uv - 0.5;
      vec3 p = uAt + vec3(sin(k * 7.0 + aK * 20.0 + uTime * 0.4) * 0.022 * (0.3 + k), k * 0.32, cos(k * 5.0 + aK * 11.0) * 0.015); p.xz += uWind.xy * uWind.z * k * k * 0.3;
      vA = smoothstep(0.0, 0.18, k) * (1.0 - k) * (1.0 - k); float s = 0.045 + k * 0.12; vec4 v = viewMatrix * vec4(p, 1.0); v.xy += vec2(position.x * 0.75, position.y * 1.25) * s; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `uniform float uNight, uLantern; varying vec2 vU; varying float vA; void main(){ float d = max(0.0, 1.0 - length(vU) * 2.0); ${LIGHT} gl_FragColor = vec4(wc, d * d * vA * 0.42);
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 7; mesh.name = 'steam'; mesh.matrixAutoUpdate = false; return mesh;
}
