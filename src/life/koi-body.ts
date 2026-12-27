// life/koi-body.ts — тело карпа: лофт по профилю, плавники, атлас окрасов на canvas, изгиб волной в вершинном шейдере.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Vec3 } from '../core/types.ts';
import { sheet } from './sculpt.ts';
import { rng, lerp, smoothstep } from '../core/kit.ts';

// s (0 нос … 1 корень хвоста): полуширина, верх, низ — для рыбы длиной 1
const PROF = [[0, 0.012, 0.01, 0.012], [0.012, 0.026, 0.02, 0.022], [0.035, 0.04, 0.033, 0.034], [0.075, 0.056, 0.05, 0.049], [0.13, 0.071, 0.069, 0.066], [0.19, 0.082, 0.086, 0.08], [0.26, 0.089, 0.1, 0.09], [0.35, 0.092, 0.108, 0.095], [0.45, 0.088, 0.106, 0.093], [0.56, 0.077, 0.094, 0.083], [0.67, 0.061, 0.075, 0.066], [0.78, 0.043, 0.056, 0.049], [0.88, 0.028, 0.042, 0.037], [0.96, 0.019, 0.037, 0.034], [1.0, 0.011, 0.037, 0.035]];
const at = (s: number, k: number) => { let i = 0; while (i < PROF.length - 2 && PROF[i + 1][0] < s) i++; const a = PROF[i], b = PROF[i + 1]; return lerp(a[k], b[k], Math.min(1, Math.max(0, (s - a[0]) / (b[0] - a[0])))); };
const COLS = 2, ROWS = 5, TW = 512, TH = 256, BODY = 0.75; // ячейка атласа: 3/4 — тело, 1/4 — плавники (слева веер, справа хвост)

/** Метка вершины: s, тип, вес, сторона и корень плавника. */
type Mark = [s: number, type: number, weight: number, side: number, root?: Vec3];
/** Атрибуты: aK = (s, тип, вес, сторона) ; aO = корень плавника. Типы: 0 тело, 1 грудной, 2 хвост, 3 спинной/анальный, 4 рот, 5 брюшной */
function geometry() {
  const SEG = 14, parts: THREE.BufferGeometry[] = [];
  const mark = (g: THREE.BufferGeometry, fn: (x: number, y: number, z: number, i: number) => Mark) => { const p = g.attributes.position, k = new Float32Array(p.count * 4), o = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const r = fn(p.getX(i), p.getY(i), p.getZ(i), i); k.set(r.slice(0, 4) as number[], i * 4); o.set(r[4] || [0, 0, 0], i * 3); } g.setAttribute('aK', new THREE.BufferAttribute(k, 4)); g.setAttribute('aO', new THREE.BufferAttribute(o, 3)); parts.push(g); return g; };
  // тело: рот внутрь, затем кольца профиля
  const rings = [[0.05, 0.006, 0.005, 0.005, 1], [0.012, 0.0105, 0.0085, 0.0095, 1], [0.0, 0.012, 0.01, 0.0115, 1], ...PROF.slice(1)], P: number[] = [], U: number[] = [], I: number[] = [], M: number[] = [];
  rings.forEach(([s, w, t, b, mouth]) => { for (let i = 0; i <= SEG; i++) { const a = (i / SEG) * Math.PI * 2 - Math.PI, c = Math.cos(a), sn = Math.sin(a), e = 0.88; P.push(Math.sign(sn) * Math.pow(Math.abs(sn), e) * w, (c > 0 ? c * t : c * b) - (s < 0.12 ? (0.12 - s) * 0.1 : 0), 0.5 - s); U.push(Math.max(0.004, s), (i / SEG) * BODY); M.push(mouth ? 1 : 0); } });
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < SEG; i++) { const a = r * (SEG + 1) + i, b = a + SEG + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  { const N = g.attributes.normal; for (let r = 0; r < rings.length; r++) { const a = r * (SEG + 1), b = a + SEG, y = -1; const x = (N.getX(a) + N.getX(b)) / 2, z = (N.getZ(a) + N.getZ(b)) / 2; N.setXYZ(a, x, y, z); N.setXYZ(b, x, y, z); } }
  mark(g, (x, y, z, i) => [0.5 - z, M[i] ? 4 : 0, i < SEG + 1 ? 1 : 0, 0]);
  const finUV = (g: THREE.BufferGeometry, tail?: boolean) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (tail ? 0.52 : 0.02) + uv.getX(i) * (tail ? 0.42 : 0.46), BODY + 0.02 + uv.getY(i) * 0.2); return g; };
  for (const s of [1, -1]) { // грудные веера: u — поперёк веера, v — от корня к краю
    const root: Vec3 = [s * 0.074, -0.035, 0.5 - 0.205];
    mark(finUV(sheet((u: number, v: number) => { const a = lerp(0.12, 1.5, u), R = 0.158 * (0.72 + 0.34 * Math.sin(Math.PI * (0.18 + 0.72 * u))) * v; const w = 0.014 * (1 - v) * (u - 0.5); return [root[0] + s * Math.cos(a) * R, root[1] - 0.012 * v * v - 0.004 * Math.sin(u * 9) * v, root[2] - Math.sin(a) * R + w]; }, 8, 4)), (x, y, z) => [0.205, 1, Math.min(1, Math.hypot(x - root[0], z - root[2]) / 0.15), s, root]);
    const r2: Vec3 = [s * 0.045, -0.075, 0.5 - 0.47]; // брюшные
    mark(finUV(sheet((u: number, v: number) => { const a = lerp(0.5, 1.45, u), R = 0.085 * (0.75 + 0.25 * Math.sin(Math.PI * u)) * v; return [r2[0] + s * Math.cos(a) * R, r2[1] - 0.02 * v, r2[2] - Math.sin(a) * R]; }, 5, 2)), (x, y, z) => [0.5 - z, 5, Math.min(1, Math.hypot(x - r2[0], z - r2[2]) / 0.085), s, r2]);
  }
  // хвост: вилка; лопасти слегка расходятся в стороны — сверху виден веер
  mark(finUV(sheet((u: number, v: number) => { const e = u * 2 - 1, ae = Math.abs(e), L = 0.31 * (0.5 + 0.5 * Math.pow(ae, 1.15)) * (1 - 0.12 * smoothstep(0.85, 1, ae)); const y = e * lerp(0.033, 0.135, Math.pow(v, 0.8)); return [e * 0.075 * v * v, y + 0.004, 0.5 - 0.985 - L * v]; }, 12, 5), true), (x, y, z) => [0.5 - z, 2, Math.min(1, (0.5 - z - 0.985) / 0.25), Math.sign(y)]);
  // спинной: высокий передний луч, длинное основание
  mark(finUV(sheet((u: number, v: number) => { const s = lerp(0.33, 0.7, u), h = 0.085 * Math.pow(1 - u, 0.55) * smoothstep(0, 0.07, u + 0.03) + 0.018; return [0.012 * Math.sin(u * 5) * v, at(s, 2) - 0.006 + h * v, 0.5 - s - 0.055 * v]; }, 12, 2), true), (x, y, z) => [0.5 - z, 3, Math.max(0, Math.min(1, (y - 0.07) / 0.09)), 1]);
  mark(finUV(sheet((u: number, v: number) => { const s = lerp(0.74, 0.83, u); return [0, -at(s, 3) + 0.006 - 0.062 * (1 - 0.5 * u) * v, 0.5 - s - 0.045 * v]; }, 4, 2)), (x, y, z) => [0.5 - z, 3, 0.5, -1]);
  for (const s of [1, -1]) { // глаза и усики
    const e = new THREE.SphereGeometry(0.0125, 8, 6); e.translate(s * 0.047, 0.012, 0.5 - 0.078); const uv = e.attributes.uv, p = e.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, Math.abs(p.getX(i)) > 0.0555 ? 0.985 : 0.965, 0.985); mark(e, () => [0.078, 0, 0, 0]);
    const b = sheet((u: number, v: number) => [s * (0.018 + 0.022 * v) + (u - 0.5) * 0.005 * (1 - v), -0.018 - 0.022 * v * v, 0.5 - 0.022 - 0.012 * v + (u - 0.5) * 0.004], 1, 3); const u2 = b.attributes.uv; for (let i = 0; i < u2.count; i++) u2.setXY(i, 0.03, 0.36); mark(b, () => [0.03, 0, 0, 0]);
  }
  return mergeGeometries(parts.map((p) => { for (const a of Object.keys(p.attributes)) if (!['position', 'normal', 'uv', 'aK', 'aO'].includes(a)) p.deleteAttribute(a); return p; }));
}

// ---------- окрасы ----------
const PAL = { white: '#f1e9da', red: '#c9401f', deep: '#a82c16', black: '#1d1a1c', gold: '#d99a2e', blue: '#6f8393', orange: '#dd6f22', plat: '#dcd8c8' };
export const KINDS = ['kohaku', 'showa', 'ogon', 'asagi', 'tancho', 'sanke', 'kohaku2', 'chagoi', 'yamabuki'];
function atlas() {
  const cv = document.createElement('canvas'); cv.width = TW * COLS; cv.height = TH * ROWS; const c = cv.getContext('2d')!, R = rng(77);
  const BH = TH * BODY, mid = BH / 2;
  KINDS.forEach((k, idx) => {
    c.save(); c.translate((idx % COLS) * TW, Math.floor(idx / COLS) * TH); c.beginPath(); c.rect(0, 0, TW, TH); c.clip();
    const base = { ogon: '#dba63c', yamabuki: '#e5c069', asagi: PAL.blue, showa: PAL.white, chagoi: '#9a6a3c' }[k] || PAL.white;
    c.fillStyle = base; c.fillRect(0, 0, TW, TH);
    // пятно с рваным чешуйчатым краем
    const patch = (col: string | CanvasGradient | CanvasPattern, s: number, side: number, rs: number, ra: number, n = 26) => { c.fillStyle = col; const x0 = s * TW, y0 = mid + side * BH; c.beginPath(); const j = [...Array(n)].map(() => 0.8 + R() * 0.38); for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, q = j[i % n]; c.lineTo(x0 + Math.cos(a) * rs * TW * q, y0 + Math.sin(a) * ra * BH * q); } c.fill(); for (let i = 0; i < 46; i++) { const a = R() * 6.28, q = 0.88 + R() * 0.2; c.beginPath(); c.ellipse(x0 + Math.cos(a) * rs * TW * q, y0 + Math.sin(a) * ra * BH * q, 5, 5.5, 0, 0, 7); c.fill(); } };
    if (k === 'kohaku') { patch(PAL.red, 0.1, 0.0, 0.052, 0.17); patch(PAL.red, 0.36, 0.03, 0.12, 0.24); patch(PAL.red, 0.66, -0.05, 0.09, 0.22); patch(PAL.red, 0.88, 0.02, 0.035, 0.24); }
    if (k === 'kohaku2') { patch(PAL.orange, 0.2, 0.05, 0.15, 0.2); patch(PAL.orange, 0.52, -0.07, 0.11, 0.2); patch(PAL.orange, 0.8, 0.04, 0.06, 0.22); }
    if (k === 'tancho') patch(PAL.red, 0.12, 0, 0.042, 0.125, 40);
    if (k === 'sanke') { patch(PAL.red, 0.28, -0.05, 0.15, 0.22); patch(PAL.red, 0.7, 0.06, 0.12, 0.2); for (const [s, d, r] of [[0.33, 0.12, 0.03], [0.46, -0.1, 0.035], [0.58, 0.06, 0.026], [0.74, -0.08, 0.03]]) patch(PAL.black, s, d, r, r * 2.6, 14); }
    if (k === 'showa') { patch(PAL.red, 0.14, -0.05, 0.08, 0.2); patch(PAL.red, 0.45, 0.06, 0.13, 0.24); patch(PAL.red, 0.8, -0.04, 0.07, 0.2); for (const [s, d, r, a] of [[0.07, 0.12, 0.05, 0.12], [0.27, -0.16, 0.075, 0.26], [0.33, 0.22, 0.05, 0.2], [0.6, -0.08, 0.055, 0.3], [0.72, 0.18, 0.05, 0.18], [0.92, 0, 0.045, 0.3]]) patch(PAL.black, s, d, r, a, 18); }
    if (k === 'asagi') { const g = c.createLinearGradient(0, 0, 0, BH); g.addColorStop(0, PAL.white); g.addColorStop(0.17, '#c4552a'); g.addColorStop(0.27, '#b9634a'); g.addColorStop(0.36, PAL.blue); g.addColorStop(0.64, PAL.blue); g.addColorStop(0.73, '#b9634a'); g.addColorStop(0.83, '#c4552a'); g.addColorStop(1, PAL.white); c.fillStyle = g; c.fillRect(0, 0, TW, BH); c.fillStyle = 'rgba(214,218,214,.85)'; c.fillRect(0, mid - 42, TW * 0.16, 84); }
    // чешуя: сетка дуг, у асаги контрастная, у огонов блестящая
    const strong = k === 'asagi' ? 0.5 : k === 'ogon' || k === 'yamabuki' || k === 'chagoi' ? 0.26 : 0.1, sx = 13, sy = 12;
    for (let i = 0; i < 34; i++) for (let j = -7; j <= 7; j++) { const x = TW * 0.185 + i * sx, y = mid + j * sy + (i % 2 ? sy / 2 : 0); if (x > TW * 0.97) continue; const f = strong * smoothstep(TW * 0.18, TW * 0.24, x); c.strokeStyle = k === 'asagi' ? `rgba(24,40,56,${f})` : `rgba(60,34,20,${f})`; c.lineWidth = 1.5; c.beginPath(); c.arc(x - 5, y, 8, -1.05, 1.05); c.stroke(); c.strokeStyle = `rgba(255,250,235,${f * 0.8})`; c.beginPath(); c.arc(x - 7.5, y, 8, -0.8, 0.8); c.stroke(); }
    const sh = c.createLinearGradient(0, 0, 0, BH); sh.addColorStop(0, 'rgba(250,244,230,.55)'); sh.addColorStop(0.25, 'rgba(250,244,230,0)'); sh.addColorStop(0.5, 'rgba(40,24,16,.12)'); sh.addColorStop(0.75, 'rgba(250,244,230,0)'); sh.addColorStop(1, 'rgba(250,244,230,.55)'); c.fillStyle = sh; c.fillRect(0, 0, TW, BH);
    // жаберные крышки, ноздри, рот
    for (const q of [-1, 1]) { c.strokeStyle = 'rgba(70,34,24,.42)'; c.lineWidth = 2.4; c.beginPath(); c.ellipse(TW * 0.13, mid + q * BH * 0.27, TW * 0.05, BH * 0.15, 0, -1.25, 1.25); c.stroke(); c.fillStyle = 'rgba(40,20,16,.6)'; c.beginPath(); c.arc(TW * 0.04, mid + q * 14, 2.4, 0, 7); c.fill(); }
    c.fillStyle = '#5a2a22'; c.fillRect(0, 0, 4, BH);
    // плавники: лучи с убывающей к краю плотностью
    const fc = { ogon: '#e4b95a', yamabuki: '#eed28c', asagi: '#d79a7c', chagoi: '#b98a58', showa: '#e8dccb' }[k] || PAL.white;
    const y0 = BH, fh = TH - BH, d = c.createImageData(TW, fh), col = new THREE.Color(fc), root = new THREE.Color({ showa: '#2a2526', asagi: '#c06038', kohaku2: '#e0a070' }[k] || fc), t = new THREE.Color(); col.convertLinearToSRGB(); root.convertLinearToSRGB();
    for (let y = 0; y < fh; y++) for (let x = 0; x < TW; x++) { const half = x < TW / 2, u = (half ? x : x - TW / 2) / (TW / 2), v = y / fh, rays = half ? 13 : 22, ray = Math.pow(Math.abs(Math.cos(u * Math.PI * rays + Math.sin(v * 3 + u * 5) * 0.25)), 3); t.copy(root).lerp(col, smoothstep(0.12, 0.6, v)); const i = (y * TW + x) * 4; d.data[i] = t.r * 255; d.data[i + 1] = t.g * 255; d.data[i + 2] = t.b * 255; d.data[i + 3] = 255 * (0.34 + 0.4 * ray + 0.4 * (1 - v) * (1 - v)) * smoothstep(1.02, 0.9, v + 0.05 * (1 - ray)) ; }
    c.putImageData(d, (idx % COLS) * TW, Math.floor(idx / COLS) * TH + y0);
    c.fillStyle = '#0b0a0c'; c.fillRect(TW - 14, TH - 8, 14, 8); c.fillStyle = '#a8843c'; c.fillRect(TW - 24, TH - 8, 10, 8);
    c.restore();
  });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.flipY = false; return tex;
}

const VERT = /* glsl */ `
attribute vec4 aK; attribute vec3 aO; attribute vec4 iA; attribute vec4 iB; varying float vFin;
// iA: фаза, амплитуда, изгиб, номер окраса; iB: рот, прижатие плавников, фаза плавников, крен хвоста
vec3 rotY(vec3 p, float a){ float c=cos(a), s=sin(a); return vec3(c*p.x+s*p.z, p.y, c*p.z-s*p.x); }
void koi(inout vec3 p, inout vec3 n){
  float s=aK.x, ty=aK.y, w=aK.z, sd=aK.w; vFin=step(.5,ty)*step(ty,3.5)+step(4.5,ty);
  if(ty>3.5&&ty<4.5){ float o=.35+1.75*iB.x; p.xy=vec2(p.x*o, (p.y+.012)*o*1.1-.012-.006*iB.x); p.z+=.012*iB.x*(1.-w); }
  if(ty>.5&&ty<1.5){ vec3 q=p-aO; float fl=sin(iB.z+(sd>0.?0.:.5)-w*1.1); q=rotY(q, sd*(iB.y*.95+.16*fl)); q.y+=w*w*(.035*fl*(1.-iB.y*.7)-.012); p=aO+q; }
  if(ty>4.5){ vec3 q=rotY(p-aO, sd*(iB.y*.6+.1*sin(iB.z*.8+1.))); q.y+=.012*w*sin(iB.z*.7+2.); p=aO+q; }
  if(ty>2.5&&ty<3.5) p.x+=w*(.018*sin(iA.x-s*5.4-.9)*(1.+iA.y*4.)-iA.z*.05);
  if(ty>1.5&&ty<2.5) p.x+=sd*w*w*.03*sin(iA.x-7.2)+w*w*.03*sin(iA.x-s*5.2-1.2+abs(p.y)*6.)*(.4+iA.y*5.);
  // волна: у головы почти нет, к хвосту растёт; изгиб поворота копится к хвосту
  float e=.10+s*s*.95-.12*s, de=1.9*s-.12, ph=iA.x-s*5.2, t=max(s-.22,0.);
  float L=iA.y*e*sin(ph)+iA.z*t*t, dL=iA.y*(de*sin(ph)-5.2*e*cos(ph))+iA.z*2.*t;
  float k=1./sqrt(1.+dL*dL); float x=p.x; vec2 lat=vec2(1.,dL)*k; p.x=L+x*lat.x; p.z=p.z+x*lat.y; 
  n=vec3(n.x*lat.x-n.z*lat.y, n.y, n.x*lat.y+n.z*lat.x);
}`;
/** Один InstancedMesh на всех карпов. */
export function createKoiMesh(count: number) {
  const geo = geometry(), g = new THREE.InstancedBufferGeometry(); for (const n in geo.attributes) g.setAttribute(n, geo.attributes[n]); g.setIndex(geo.index); g.instanceCount = count;
  const A = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4); A.setUsage(THREE.DynamicDrawUsage); B.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('iA', A); g.setAttribute('iB', B);
  const mat = new THREE.MeshStandardMaterial({ map: atlas(), roughness: 0.38, metalness: 0.0, side: THREE.DoubleSide, transparent: true, alphaTest: 0.04 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n { float k=iA.w; vMapUv=(vec2(mod(k,${COLS}.),floor(k/${COLS}.))+clamp(uv,.004,.996))/vec2(${COLS}.,${ROWS}.); }`)
      .replace('#include <beginnormal_vertex>', 'vec3 kp=position; vec3 objectNormal=normal; koi(kp,objectNormal);')
      .replace('#include <begin_vertex>', 'vec3 transformed=kp;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFin;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n if(vFin<.5) diffuseColor.a=1.;')
      .replace('#include <opaque_fragment>', '{ float r=pow(1.-saturate(abs(dot(normal,normalize(vViewPosition)))),3.); outgoingLight+=r*.12*vec3(.75,.88,.9)*(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)*2.; }\n#include <opaque_fragment>');
  };
  const mesh = new THREE.InstancedMesh(g, mat, count); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.renderOrder = -4; mesh.name = 'koi'; mesh.receiveShadow = true;
  return { mesh, A, B, tris: geo.index!.count / 3 };
}
