// life/koi-body.ts — отрисовка стаи: тело (непрозрачное), плавники (просвечивают) и тени на дне; изгиб хребта сохраняет длину и толщину.
import * as THREE from 'three';
import type { Ctx } from '../core/types.ts';
import { POND } from '../core/layout.ts';
import { CAUSTIC } from '../world/water.ts';
import { bakeSkin, COATS, KINDS } from './koi-skin.ts';
import { bodyGeometry, finGeometry } from './koi-shape.ts';

// iA: фаза волны, размах, изгиб поворота, окрас; iB: рот, прижатие плавников, фаза гребка, поворот (−1…1, + к левому боку рыбы)
const SPINE = /* glsl */ `
attribute vec4 iA; attribute vec4 iB; uniform float uTime;
float phi(float s){ float x = max(s - .12, 0.); return iA.y * (.13 * (1. - x) + 1.12 * pow(x, 1.35)) * sin(iA.x - s * 5.1)  + iA.z * (s - .24) * smoothstep(1.7, .9, s); }
// хребет — кривая с заданным углом касательной: сколько ни гни, рыба не растягивается и не сплющивается
vec2 spine(float s, out float f){ vec2 c = vec2(0., .26); float d = (s - .24) / 8.; for (int i = 0; i < 8; i++) { float q = phi(.24 + (float(i) + .5) * d); c += d * vec2(sin(q), -cos(q)); } f = phi(s); return c; }`;
const VERT = SPINE + /* glsl */ `
attribute vec4 aK; attribute vec3 aO; varying vec4 vF; varying float vKind; varying vec2 vS; varying vec3 vTan; varying vec3 vW;
vec3 rotY(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(c*p.x + s*p.z, p.y, c*p.z - s*p.x); }
vec3 koiT;
void koi(inout vec3 p, inout vec3 n){
  float ty = aK.y, w = aK.z, sd = aK.w, sl = .5 - p.z; vF = vec4(ty, w, sd, iB.x); vKind = iA.w; vS = uv;
  if (ty > .5 && ty < 1.5) { // грудной: веер отгребает назад и возвращается ребром; внутренний в повороте раскрыт тормозом
    float ph = iB.z + (sd > 0. ? 0. : 1.1), fold = clamp(iB.y - max(0., sd * iB.w) * .9 + max(0., -sd * iB.w) * .25, -.25, 1.), row = 1. - max(fold, 0.) * .85;
    float st = sin(ph - w * 1.2), lift = cos(ph - w * .9); vec3 q = p - aO; q = rotY(q, sd * (fold * .98 + .34 * row * st)); q.y += w * w * row * .05 * lift + w * .012 * sin(ph * 2. + q.z * 30.) - .01 * w; q.x *= 1. - .1 * row * max(st, 0.); p = aO + q; sl = aK.x;
    n = normalize(vec3(-sd * w * .25 * lift * row, 1., .35 * row * st)); }
  if (ty > 4.5 && ty < 5.5) { vec3 q = rotY(p - aO, sd * (iB.y * .55 + .14 * sin(iB.z * .8 + 1.))); q.y += .014 * w * sin(iB.z * .7 + 2.); p = aO + q; sl = aK.x; }
  if (ty > 2.5 && ty < 3.5) { vec3 q = p - aO; float an = sd * (.42 + .75 * clamp(iB.y, 0., 1.) + .16 * sin(iA.x * .5 - aK.x * 7.)) + iA.z * .25; float h = q.y; q.x = h * sin(an) + h * h * 2.6 * sin(iA.x - aK.x * 6. - 1.); q.y = h * cos(an); p = aO + q; n = normalize(vec3(cos(an), .8 * sin(an) + .3, 0.)); }
  if (ty > 1.5 && ty < 2.5) { // лопасти расходятся веером и запаздывают за стеблем
    float up = sd, a = abs(sd), lag = sin(iA.x - 6.2 - w * 1.6); p.x += up * w * (.17 + .05 * w) + w * w * (.02 + .11 * iA.y) * lag * (.6 + .4 * a) + .010 * w * sin(iA.x * .8 + sd * 5. + w * 7.); p.y *= 1. - .34 * w; n = normalize(vec3(.75, .8 * up + .25, .3 * w * lag)); }
  if (ty > 3.5 && ty < 4.5) { float o = iB.x; p.x *= 1. + .42 * o * w; p.y = mix(p.y, (p.y + .02) * (1. + 1.35 * o) - .02 - .006 * o, w); p.z += .026 * o * w * smoothstep(.06, .0, aK.x); }
  if (ty > 6.5) { p.x += sd * w * w * .012 * sin(uTime * 1.7 + iA.w * 3. + sd); p.y += w * .008 * sin(uTime * 1.3 + iA.w); }
  if (ty < .5) p.x += p.x * .022 * smoothstep(.045, .0, abs(aK.x - .19)) * (.5 + .5 * sin(uTime * 2.6 + iA.w * 2.1)); // жабры дышат
  float f, off = (.5 - p.z) - sl; vec2 c = spine(sl, f), T = vec2(sin(f), -cos(f)), L = vec2(cos(f), sin(f));
  p.xz = c + L * p.x + T * off; n = vec3(L.x * n.x - T.x * n.z, n.y, L.y * n.x - T.y * n.z); koiT = vec3(T.x, 0., T.y);
  p.x += .0032 * sin(uTime * 2.3 + p.z * 13. + iA.w * 4.) + .002 * sin(uTime * 3.9 - p.z * 27.); // преломление рябью
}`;
const FRAG = /* glsl */ `
varying vec4 vF; varying float vKind; varying vec2 vS; varying vec3 vTan; varying vec3 vW;
uniform highp sampler2DArray uCoat; uniform sampler2D uRelief, uFins; uniform vec4 uFin[9]; uniform vec4 uRoot[9]; uniform vec4 uTrait[9]; uniform float uTime, uDay; uniform vec3 uSkyC;
${CAUSTIC}
// толща воды над рыбой: красный гаснет первым; каустика ложится только сверху
vec3 underwater(vec3 c, vec3 lit, float up){ float dep = clamp(${POND.waterY.toFixed(3)} - vW.y, 0., 1.); float k = caustic(vW.xz + vW.y * .4) * uDay * up * smoothstep(.0, .08, dep);
  c += lit * k * 1.5; return c * exp(-dep * vec3(.85, .36, .55)) ; }`;

export function createKoiMesh(ctx: Ctx, count: number) {
  const skin = bakeSkin(ctx), dyn = (n: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(count * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
  const A = dyn(4), B = dyn(4), col = (h: number, w: number) => { const c = new THREE.Color(h); return new THREE.Vector4(c.r, c.g, c.b, w); };
  const u = {
    uCoat: { value: skin.coat }, uRelief: { value: skin.relief }, uFins: { value: skin.fins }, uTime: ctx.env.uniforms.uTime, uDay: { value: 1 }, uSkyC: { value: new THREE.Color(1, 1, 1) },
    uFin: { value: KINDS.map((k) => col(COATS[k].fin, COATS[k].alpha ?? 1)) }, uRoot: { value: KINDS.map((k) => col(COATS[k].root, COATS[k].rootTo ?? 0.3)) }, uTrait: { value: KINDS.map((k) => new THREE.Vector4(COATS[k].metal ?? 0, COATS[k].stripes ?? 0, 0, 0)) },
  };
  const inst = (geo: THREE.BufferGeometry) => { const g = new THREE.InstancedBufferGeometry(); for (const n in geo.attributes) g.setAttribute(n, geo.attributes[n]); g.setIndex(geo.index); g.instanceCount = count; g.setAttribute('iA', A); g.setAttribute('iB', B); return g; };
  const vertex = (s: THREE.WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT).replace('#include <beginnormal_vertex>', 'vec3 kp = position; vec3 objectNormal = normal; koi(kp, objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed = kp;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n vTan = (modelViewMatrix * vec4(mat3(instanceMatrix) * koiT, 0.)).xyz; vW = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG);
  };
  const skinMat = new THREE.MeshStandardMaterial({ roughness: 0.36, metalness: 0 });
  skinMat.customProgramCacheKey = () => 'koi-body';
  skinMat.onBeforeCompile = (s) => {
    vertex(s);
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `
      int kind = int(floor(vKind + .5)); vec4 trait = uTrait[kind]; vec4 coat = texture(uCoat, vec3(vS, float(kind))), rel = texture2D(uRelief, vS); diffuseColor.rgb = coat.rgb * coat.rgb;
      float eye = step(5.5, vF.x) * step(vF.x, 6.5), feeler = step(6.5, vF.x), plain = max(eye, feeler);
      if (eye > .5) { rel = vec4(.5, .5, 0., 0.); diffuseColor.rgb = mix(mix(vec3(.10, .07, .05), trait.x > .3 ? vec3(.45, .30, .10) : vec3(.34, .24, .11), smoothstep(.70, .76, vS.x)), vec3(.004), smoothstep(.83, .86, vS.x)); }
      if (feeler > .5) { rel = vec4(.5, .5, 0., 0.); vec3 q = texture(uCoat, vec3(.05, .68, float(kind))).rgb; diffuseColor.rgb = q * q * vec3(.62, .44, .32); }
      if (vS.x < -.01) { rel = vec4(.5, .5, 0., 0.); diffuseColor.rgb = mix(vec3(.30, .085, .06), vec3(.03, .008, .006), smoothstep(-.1, -.9, vS.x)); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.40, .30, trait.x) + .22 * rel.b + .10 * (rel.a - .5); roughnessFactor = mix(roughnessFactor, .12, eye);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = trait.x * (1. - rel.b * .7) * (1. - plain);')
      .replace('#include <normal_fragment_maps>', `{ vec3 T = normalize(vTan - normal * dot(vTan, normal)), Bn = cross(T, normal); vec2 d = (rel.rg - .5) * (1.5 + trait.x * .7) + (rel.a - .5) * vec2(.10, .16) * (.35 + trait.x) * step(.001, rel.a); normal = normalize(normal + T * d.x + Bn * d.y); }`)
      .replace('#include <opaque_fragment>', `{ vec3 V = normalize(vViewPosition), up = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz); float nu = dot(normal, up), rim = pow(1. - saturate(dot(normal, V)), 3.);
        vec3 H = normalize(V + normalize(up + vec3(.35, .0, -.1))); float wet = pow(saturate(dot(normal, H)), 60.) * .42 + pow(saturate(dot(normal, H)), 9.) * .022;
        vec3 tintS = mix(vec3(1.), diffuseColor.rgb * 1.5, trait.x); float glint = smoothstep(.80, 1., rel.a) * pow(saturate(dot(normal, H)), 14.) * (.10 + .9 * trait.x);
        outgoingLight += uSkyC * tintS * (wet * (1. + 1.6 * trait.x) + glint * .35 + rim * .05) * (1. - plain * .6);
        outgoingLight = underwater(outgoingLight, reflectedLight.directDiffuse + reflectedLight.directSpecular * .5 + trait.x * reflectedLight.indirectSpecular * .6, saturate(nu * 1.3)); }
      #include <opaque_fragment>`);
  };
  const finMat = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0, side: THREE.DoubleSide, transparent: true, depthWrite: false });
  finMat.customProgramCacheKey = () => 'koi-fin';
  finMat.onBeforeCompile = (s) => {
    vertex(s);
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `
      int kind = int(floor(vKind + .5)); vec4 f = texture2D(uFins, vS), fc = uFin[kind], rc = uRoot[kind], trait = uTrait[kind]; float tail = step(1.5, vF.x) * step(vF.x, 2.5), pect = step(.5, vF.x) * step(vF.x, 1.5);
      float to = rc.w * (pect > .5 ? 1. : .55), rootK = smoothstep(to + .16, to - .16, vS.y + (f.a - .5) * .5 - f.r * .06);
      diffuseColor.rgb = mix(fc.rgb, rc.rgb, rootK) * (.80 + .28 * f.r); float ink = trait.y * pect * smoothstep(.35, .75, f.r) * smoothstep(.25, .6, f.a) * smoothstep(.95, .6, vS.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.02), ink * .85);
      diffuseColor.a = clamp(f.g * fc.w * (.86 + .3 * rootK) + ink * .25, 0., .97);`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + cross(normalize(vTan), normal) * (f.b - .5) * .9);')
      .replace('#include <opaque_fragment>', `{ outgoingLight += diffuseColor.rgb * uSkyC * .10 + reflectedLight.directDiffuse * .25; // свет сквозь перепонку
        outgoingLight = underwater(outgoingLight, reflectedLight.directDiffuse, .7); }
      #include <opaque_fragment>`);
  };
  const gb = bodyGeometry(), gf = finGeometry(), body = new THREE.InstancedMesh(inst(gb), skinMat, count), fins = new THREE.InstancedMesh(inst(gf), finMat, count);
  // тень на дне повторяет изгиб рыбы: настоящая карта теней обновляется слишком редко для движения
  const strip = new THREE.PlaneGeometry(1, 1, 1, 16); strip.rotateX(-Math.PI / 2);
  const shade = new THREE.InstancedMesh(inst(strip), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { uTime: u.uTime, uDay: u.uDay },
    vertexShader: SPINE + `varying vec2 vU; void main(){ vU = uv; float s = (1. - uv.y) * 1.5 - .1, f; vec2 c = spine(s, f); vec3 p = vec3(c.x + (uv.x - .5) * .62 * cos(f), 0., c.y + (uv.x - .5) * .62 * sin(f)); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.); }`,
    fragmentShader: `varying vec2 vU; uniform float uDay; void main(){ float s = (1. - vU.y) * 1.5 - .1, x = abs(vU.x - .5) * .62; float w = .115 * smoothstep(-.03, .3, s) * smoothstep(1.25, .35, s) + .03 * smoothstep(1.38, 1.2, s) * smoothstep(.7, 1.05, s);
      float a = smoothstep(w + .055, max(w - .055, 0.), x) * smoothstep(-.08, .05, s) * smoothstep(1.4, 1.2, s); float fin = smoothstep(.27, .08, x) * smoothstep(.17, .25, s) * smoothstep(.46, .3, s); gl_FragColor = vec4(.010, .022, .018, max(a, fin * .4) * mix(.22, .58, uDay)); }` }), count);
  for (const [m, name, order] of [[body, 'koi', 0], [fins, 'koi:fins', -4], [shade, 'koi:shadow', -6]] as const) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.name = name; m.renderOrder = order; m.raycast = () => {}; }
  body.receiveShadow = fins.receiveShadow = true; fins.instanceMatrix = body.instanceMatrix;
  return { body, fins, shade, A, B, day: u.uDay, sky: u.uSkyC, bytes: skin.bytes, tris: ((gb.index!.count + gf.index!.count) / 3 + 32) * count };
}
