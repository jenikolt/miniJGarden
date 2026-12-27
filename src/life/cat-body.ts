// life/cat-body.ts — тело кота: цельная лепка из неявных капсул, скиннинг с проекцией на позированное поле, шерсть, глаза.
// «Неявный скиннинг»: после обычного LBS вершина притягивается к гладкому объединению капсул в текущей позе —
// локти, колени и сгиб спины не сминаются и не теряют объём.
import * as THREE from 'three';
import type { Uniforms } from '../core/types.ts';
import { capsule, ellipsoid, smin, smax, ticks, polygonize, sheet } from './sculpt.ts';
import { J, BONES, BI, TAIL, TAIL_LEN, CatRig } from './cat-rig.ts';

const K = 0.009; // мягкость слияния капсул
const HC = [0, 0.302, 0.205]; // центр черепа
export const EYE = { x: 0.0205, y: 0.3065, z: 0.2385, r: 0.0148 };

// ---------- капсулы тела: [группа, костьA, костьB, ax,ay,az,ra, bx,by,bz,rb] ; группы: 0 торс, 1–4 лапы, 5 хвост, 6 голова
/** c — капсула для capsule(); d — расстояние до текущей вершины при расчёте весов. */
interface Part { g: number; a: string; b: string; c: number[]; d?: number }
const PR: Part[] = [];
const add = (g: number, a: string, b: string, ...c: number[]) => PR.push({ g, a, b, c });
for (const s of [1, -1]) add(0, 'pelvis', 'pelvis', 0.017 * s, 0.206, -0.166, 0.044, 0.016 * s, 0.206, -0.115, 0.046);
add(0, 'pelvis', 'sp1', 0, 0.208, -0.125, 0.054, 0, 0.204, -0.06, 0.0535);
add(0, 'sp1', 'sp2', 0, 0.204, -0.06, 0.0535, 0, 0.2, 0.012, 0.056);
add(0, 'sp2', 'chest', 0, 0.2, 0.012, 0.056, 0, 0.196, 0.075, 0.058);
add(0, 'pelvis', 'sp2', 0, 0.178, -0.1, 0.03, 0, 0.168, 0.0, 0.041);
add(0, 'sp2', 'chest', 0, 0.168, 0.0, 0.041, 0, 0.172, 0.075, 0.047);
add(0, 'chest', 'chest', 0, 0.196, 0.075, 0.058, 0, 0.2, 0.122, 0.043);
add(0, 'chest', 'neck', 0, 0.21, 0.105, 0.05, 0, 0.25, 0.148, 0.044);
add(0, 'neck', 'head', 0, 0.25, 0.148, 0.044, 0, 0.288, 0.186, 0.039);
[1, -1].forEach((s, i) => {
  const S = s > 0 ? 'L' : 'R', p = (n: string) => J[n + S], seg = (g: number, bone: string, a: THREE.Vector3, ra: number, b: THREE.Vector3, rb: number) => add(g, bone, bone, a.x, a.y, a.z, ra, b.x, b.y, b.z, rb);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x * s, y, z);
  seg(1 + i, 'chest', V(0.027, 0.232, 0.088), 0.027, V(0.038, 0.2, 0.105), 0.031);
  seg(1 + i, 'fUp' + S, p('fUp'), 0.031, p('fLo'), 0.0215);
  seg(1 + i, 'fLo' + S, p('fLo'), 0.0205, p('fPa'), 0.0142);
  seg(1 + i, 'fPa' + S, p('fPa'), 0.0142, V(0.043, 0.0165, 0.114), 0.0152);
  seg(1 + i, 'fTo' + S, V(0.043, 0.016, 0.114), 0.0156, V(0.043, 0.0125, 0.132), 0.0135);
  // бедро натянуто между тазом и коленом: при глубоком сгибе не выворачивается наверх
  add(3 + i, 'pelvis', 'hLo' + S, 0.032 * s, 0.196, -0.145, 0.045, 0.049 * s, 0.136, -0.108, 0.03);
  add(3 + i, 'pelvis', 'hLo' + S, 0.032 * s, 0.18, -0.17, 0.034, 0.047 * s, 0.124, -0.126, 0.022);
  seg(3 + i, 'hLo' + S, p('hLo'), 0.0265, p('hPa'), 0.0135);
  seg(3 + i, 'hPa' + S, p('hPa'), 0.0135, V(0.048, 0.0165, -0.15), 0.0145);
  seg(3 + i, 'hTo' + S, V(0.048, 0.016, -0.152), 0.0152, V(0.048, 0.0128, -0.128), 0.0137);
});
const tailR = (i: number) => 0.0165 - 0.0042 * Math.pow(i / TAIL, 1.5);
for (let i = 0; i < TAIL; i++) {
  const a = J['tail' + i], d = J.tail1.clone().sub(J.tail0), b = a.clone().add(d), n = i < TAIL - 1 ? 'tail' + (i + 1) : 'tail' + i;
  add(5, 'tail' + i, n, a.x, a.y, a.z, tailR(i), b.x, b.y, b.z, tailR(i + 1));
}
add(6, 'head', 'head', 0, HC[1] - 0.002, HC[2] - 0.006, 0.0425, 0, HC[1] - 0.008, HC[2] + 0.022, 0.034); // упрощённая голова для шеи
export const NP = PR.length;

const mask = (vg: number, pg: number) => vg === 0 || pg === 0 || vg === pg;
function bodyField(x: number, y: number, z: number, vg = -1) {
  let s = 0, m = 1e9;
  for (let i = 0; i < NP; i++) { const p = PR[i]; if (vg >= 0 ? !mask(vg, p.g) : p.g === 6) continue; const d = capsule(p.c, x, y, z); if (d < m) m = d; if (d < 0.09) s += Math.exp(-d / K); }
  return s > 0 ? -K * Math.log(s) : m;
}
function headField(x: number, y: number, z: number) {
  const ax = Math.abs(x), hx = ax, hy = y - HC[1], hz = z - HC[2];
  let d = ellipsoid(hx, hy, hz, 0, 0.001, -0.004, 0.0455, 0.041, 0.047);
  d = smin(d, ellipsoid(hx, hy, hz, 0.021, -0.013, 0.014, 0.0285, 0.0255, 0.03), 0.014); // щёки
  d = smin(d, capsule([0, 0.004, 0.024, 0.019, 0, -0.0075, 0.047, 0.0115], hx, hy, hz), 0.012); // переносица
  d = smax(d, -ellipsoid(hx, hy, hz, 0.0225, 0.0045, 0.052, 0.0135, 0.0125, 0.0135), 0.012); // глазницы
  d = smin(d, ellipsoid(hx, hy, hz, 0.0088, -0.0185, 0.0455, 0.0118, 0.0098, 0.0125), 0.006); // подушечки усов
  d = smin(d, ellipsoid(hx, hy, hz, 0, -0.0275, 0.0385, 0.0105, 0.008, 0.011), 0.005); // подбородок
  d = smin(d, ellipsoid(hx, hy, hz, 0, -0.0095, 0.0555, 0.0052, 0.0038, 0.0042), 0.004); // нос
  return d;
}
const field = (x: number, y: number, z: number) => smin(bodyField(x, y, z), z > 0.12 && y > 0.21 ? headField(x, y, z) : 1, 0.016);

/** Геометрия (общая): шерстяное тело + уши + глаза + усы. */
function buildGeometry() {
  const half = ticks([0, 0.0054], [0.05, 0.0078], [0.105]), xs = [...half.slice(1).reverse().map((v) => -v), ...half];
  const ys = ticks([-0.012, 0.0085], [0.2, 0.0085], [0.25, 0.005], [0.362]);
  const zs = ticks([-0.53, 0.014], [-0.23, 0.0105], [0.12, 0.008], [0.17, 0.0056], [0.215, 0.0048], [0.285]);
  const body = polygonize(field, xs, ys, zs, { mirror: true, relax: 2 });
  const parts = [body], n0 = body.attributes.position.count;
  const furIndexCount = body.index!.count;
  // уши: линза из двух листов
  for (const s of [1, -1]) {
    const w = (v: number) => 0.0215 * Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, v), 1.55)), 0.8) + 0.0012, H = 0.0455;
    const M = new THREE.Matrix4().compose(new THREE.Vector3(0.0275 * s, 0.327, 0.198), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.1, 0.42 * s, -0.33 * s, 'YXZ')), new THREE.Vector3(1, 1, 1));
    for (const inner of [0, 1]) {
      const g = sheet((a: number, b: number) => { const u = (inner ? 1 - a : a) * 2 - 1, v = b * 1.22 - 0.22, c = 1 - u * u, q = Math.max(0, v); return [u * w(v), v * H, -0.0135 * c * (1 - 0.75 * q) + 0.004 * q + (inner ? 0.0022 * c : 0)]; }, 10, 9);
      g.userData = { tag: inner ? 1 : 0, bone: s > 0 ? 'earL' : 'earR' }; g.applyMatrix4(M); parts.push(g);
    }
  }
  for (const s of [1, -1]) { // глаза
    const g = new THREE.SphereGeometry(EYE.r, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5); g.rotateX(Math.PI / 2);
    const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) / EYE.r) * s, p.getY(i) / EYE.r); // u>0 — к виску
    g.rotateY(0.3 * s); g.rotateX(-0.06); g.translate(EYE.x * s, EYE.y, EYE.z - 0.0088); g.userData = { tag: 2, bone: 'head' }; parts.push(g);
  }
  for (const s of [1, -1]) for (let k = 0; k < 7; k++) { // усы и брови
    const brow = k > 4, a = brow ? 0.9 + (k - 5) * 0.25 : (k - 2) * 0.17 - 0.05, L = brow ? 0.034 : 0.056 - Math.abs(k - 2) * 0.006;
    const o = brow ? [0.015 + (k - 5) * 0.004, 0.0195, 0.03] : [0.0135 + (k % 2) * 0.003, -0.0165 + (k - 2) * 0.0022, 0.0515 - (k % 2) * 0.004];
    const g = sheet((u: number, v) => { const t = v, r = 0.00042 * (1 - t * 0.85); return [s * (o[0] + Math.cos(a) * L * t), HC[1] + o[1] + Math.sin(a) * L * t - 0.012 * t * t * (brow ? -0.3 : 1) + (u - 0.5) * 2 * r, HC[2] + o[2] + (brow ? 0.4 : 0.1) * L * t - 0.018 * t * t]; }, 1, 6);
    g.userData = { tag: 3, bone: 'head' }; parts.push(g);
  }
  let nv = 0, ni = 0; for (const g of parts) { nv += g.attributes.position.count; ni += g.index!.count; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), T = new Float32Array(nv * 4), R = new Float32Array(nv * 3), SI = new Uint16Array(nv * 4), SW = new Float32Array(nv * 4), I = new Uint32Array(ni);
  let v0 = 0, i0 = 0;
  const acc = new Float32Array(BONES.length);
  for (const g of parts) {
    const c = g.attributes.position.count, u = g.userData, uv = g.attributes.uv;
    P.set(g.attributes.position.array, v0 * 3); N.set(g.attributes.normal.array, v0 * 3);
    for (let i = 0; i < g.index!.count; i++) I[i0 + i] = g.index!.array[i] + v0;
    for (let i = 0; i < c; i++) {
      const v = v0 + i, x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      if (u.tag !== undefined) { T.set([u.tag, uv.getX(i), uv.getY(i), 0], v * 4); SI[v * 4] = BI[u.bone]; SW[v * 4] = 1; R.set([0, 0, 6], v * 3); continue; }
      acc.fill(0); let m = 1e9, g0 = 0;
      const dh = z > 0.12 && y > 0.21 ? headField(x, y, z) : 1;
      for (const p of PR) { if (p.g === 6) continue; p.d = capsule(p.c, x, y, z); if (p.d < m) { m = p.d; g0 = p.g; } }
      const m2 = Math.min(m, dh); if (dh < m) g0 = 6;
      for (const p of PR) {
        if (p.g === 6 || (g0 > 0 && p.g > 0 && p.g !== g0)) continue;
        const w = Math.max(0, 1 - (p.d! - m2) / 0.022) ** 3; if (!w) continue;
        const k = p.c, bx = k[4] - k[0], by = k[5] - k[1], bz = k[6] - k[2];
        let h = Math.min(1, Math.max(0, ((x - k[0]) * bx + (y - k[1]) * by + (z - k[2]) * bz) / (bx * bx + by * by + bz * bz)));
        acc[BI[p.a]] += w * (1 - h); acc[BI[p.b]] += w * h;
      }
      acc[BI.head] += 1.5 * Math.max(0, 1 - (dh - m2) / 0.022) ** 3;
      let sum = 0;
      for (let k = 0; k < 4; k++) { let b = 0; for (let q = 1; q < acc.length; q++) if (acc[q] > acc[b]) b = q; SI[v * 4 + k] = b; SW[v * 4 + k] = acc[b]; sum += acc[b]; acc[b] = 0; }
      for (let k = 0; k < 4; k++) SW[v * 4 + k] /= sum;
      const w = Math.min(1, Math.max(0, (dh - m + 0.004) / 0.018)); // лицо жёсткое, без проекции
      R.set([bodyField(x, y, z, g0), w * w * (3 - 2 * w), g0], v * 3);
      // длина шерсти: морда и лапы короткие, грудь, щёки, живот, хвост — длиннее
      const face = Math.max(0, 1 - Math.hypot(x, y - HC[1], z - (HC[2] + 0.05)) / 0.052), low = Math.max(0, 1 - y / 0.1) * (z > -0.2 ? 1 : 0);
      let f = 0.0075 + (g0 === 5 ? 0.0035 : 0) + 0.004 * Math.max(0, 1 - Math.hypot(x, y - 0.215, z - 0.16) / 0.06);
      f *= (1 - 0.9 * Math.min(1, face * 1.5)) * (1 - 0.65 * low); if (g0 === 6) f *= 0.72;
      T.set([0, 0, 0, f], v * 4);
    }
    v0 += c; i0 += g.index!.count;
  }
  const g = new THREE.BufferGeometry(), A = (n: string, a: THREE.TypedArray, s: number) => g.setAttribute(n, new THREE.BufferAttribute(a, s));
  A('position', P, 3); A('normal', N, 3); A('aTag', T, 4); A('aRig', R, 3); A('skinIndex', SI, 4); A('skinWeight', SW, 4);
  g.setIndex(new THREE.BufferAttribute(I, 1));
  // оболочки шерсти: те же вершины, только пушистые треугольники, экземпляр = слой
  const f = new THREE.InstancedBufferGeometry(); for (const n in g.attributes) f.setAttribute(n, g.attributes[n]);
  f.setIndex(new THREE.BufferAttribute(I.slice(0, furIndexCount), 1)); f.instanceCount = 0;
  return { body: g, fur: f, n0 };
}

// ---------- шейдер ----------
const VERT_HEAD = /* glsl */ `
attribute vec4 aTag; attribute vec3 aRig; varying vec3 vB; varying vec4 vT; uniform vec4 uPA[${NP}]; uniform vec4 uPB[${NP}]; uniform float uFloor;
const float PG[${NP}] = float[${NP}](${PR.map((p) => p.g.toFixed(1)).join(',')});
float dOwn, dOth;
vec4 catField(vec3 p, float vg){ float s=0.; dOwn=dOth=9.; vec3 g=vec3(0.);
  for(int i=0;i<${NP};i++){ float pg=PG[i]; if(vg>.5&&pg>.5&&abs(vg-pg)>.5) continue; vec3 a=uPA[i].xyz, b=uPB[i].xyz-a, q=p-a; float h=clamp(dot(q,b)/(dot(b,b)+1e-9),0.,1.); q-=b*h; float l=length(q)+1e-6, d=l-mix(uPA[i].w,uPB[i].w,h); if(abs(vg-pg)<.5) dOwn=min(dOwn,d); else dOth=min(dOth,d); if(d<.08){ float w=exp(-d/${K.toFixed(4)}); s+=w; g+=w*q/l; } }
  if(s<1e-9) return vec4(0.,1.,0.,.05); return vec4(g/s, -${K.toFixed(4)}*log(s)); }
vec3 catProject(vec3 p, inout vec3 n){ if(aRig.y>.001){ vec4 f; vec3 o=p; float in0=1.; for(int i=0;i<3;i++){ f=catField(p,aRig.z); float e=f.w-aRig.x; if(i==0&&e<0.) in0=smoothstep(-.011,-.001,dOth-min(dOwn,.0)); p-=f.xyz*clamp(e,-.012,.02)*.9; } vec3 m=p-o; float l=length(m); p=o+m*min(1.,.03/max(l,1e-5))*aRig.y*in0; // утонувшие в соседней форме вершины не выталкиваем
  n=normalize(mix(n,normalize(f.xyz+1e-6),aRig.y*.8)); }
  float e=p.y-uFloor; if(e<.006){ p.y=uFloor+.006*exp((e-.006)/.006); } return p; }`;
const NOISE = /* glsl */ `
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
const COAT = /* glsl */ `
varying vec3 vB; varying vec4 vT; uniform float uLid, uPupil; uniform vec2 uGaze;
${NOISE}
float blob(vec3 b, vec3 c, vec3 r){ return 1.-length((b-c)/r); }
vec3 coat(vec3 b){
  float n=(vn(b*36.)-.5)*.8+(vn(b*95.+7.)-.5)*.42+(vn(b*vec3(520.,420.,210.))-.5)*.34;
  float o=blob(b,vec3(.031,.337,.198),vec3(.03,.04,.046)); o=max(o,blob(b,vec3(.03,.245,-.035),vec3(.062,.062,.075))); o=max(o,blob(b,vec3(-.056,.18,-.135),vec3(.034,.06,.05))); o=max(o,blob(b,vec3(.05,.2,.1),vec3(.028,.036,.032)));
  float k=blob(b,vec3(-.033,.339,.196),vec3(.03,.042,.044)); k=max(k,blob(b,vec3(-.034,.252,.05),vec3(.05,.052,.052))); k=max(k,blob(b,vec3(.022,.25,-.155),vec3(.062,.052,.05)));
  float t=smoothstep(-.215,-.225,b.z); if(t>0.){ float r=sin((b.z+.2)*52.); o=max(o,t*.6); k=max(k,t*(smoothstep(-.1,.5,r)*.9+smoothstep(-.42,-.45,b.z)-.1)); }
  vec3 c=vec3(.80,.735,.64); c*=.93+.14*vn(b*60.);
  float om=smoothstep(-.03,.09,o+n*.36); float st=smoothstep(.35,.7,vn(vec3(b.x*30.,b.y*26.,b.z*120.)+n)); vec3 oc=mix(vec3(.60,.235,.06),vec3(.41,.125,.028),st*.6);
  float km=smoothstep(-.03,.09,k+n*.36); vec3 kc=mix(vec3(.034,.026,.022),vec3(.10,.06,.038),vn(b*70.)*.6);
  c=mix(c,oc,om); return mix(c,kc,km); }`;
const FACE = /* glsl */ `
  vec3 fb=vB; vec3 fur=coat(fb); float eyeM=0., spec=0.; vec3 h=fb-vec3(${HC.map((v) => v.toFixed(4)).join(',')});
  float tag=floor(vT.x+.5); bool isEye=tag>1.5&&tag<2.5;
  if(tag<.5){
    float ns=smoothstep(.0062,.0048,length(vec2(h.x,(h.y+.0082)*(h.y>-.0082?1.5:.95)))+max(0.,-h.y-.0082)*abs(h.x)*70.)*smoothstep(.0535,.0555,h.z); // нос — сердечко
    fur=mix(fur,vec3(.62,.23,.19),ns); spec=ns;
    if(h.z>.03){ float ax=abs(h.x); float line=min(abs(h.x)+step(-.0125,h.y)*.0+smoothstep(-.0205,-.0215,h.y)+smoothstep(-.012,-.0112,h.y), abs(h.y+.0215+.0028*sin(min(ax,.0105)/.0105*3.14159)-.12*ax)+smoothstep(.0095,.0115,ax)*.02); fur*=1.-.72*smoothstep(.0011,.0004,line)*step(ax,.013);
      fur*=1.-.35*smoothstep(.0011,.0005,length(vec2(fract(ax*230.)-.5,fract(h.y*260.)-.5)/230.))*step(.004,ax)*smoothstep(.0135,.0115,ax)*smoothstep(-.0235,-.021,h.y)*smoothstep(-.0125,-.0145,h.y); }
    if(fb.y<.026&&(fb.z>.12||(fb.z>-.142&&fb.z<-.1))){ float px=abs(fb.x)-(fb.z>0.?.043:.048); float l=min(abs(px),min(abs(px-.0075),abs(px+.0075))); fur*=1.-.5*smoothstep(.0011,.0003,l); } // пальцы
  } else if(tag<1.5){ float e=smoothstep(.0,.35,min(vT.y,1.-vT.y))*smoothstep(1.,.75,vT.z); fur=mix(fur,vec3(.62,.30,.24),e*.85); fur*=mix(1.,.62,e*smoothstep(.7,.1,vT.z)); }
  else if(tag>2.5) fur=vec3(.88,.86,.82);
  if(isEye){ vec2 e=vT.yz; float up=mix(-.40,.92,uLid)-.42*e.x*e.x+.04*e.x*uLid, lo=mix(-.40,-.62,uLid)+(uLid*.95-.42)*e.x*e.x+.1*e.x; float op=min(up-e.y,e.y-lo); float aa=fwidth(e.y)+.012;
    float open=smoothstep(-aa,aa,op), rim=smoothstep(.13,.05,abs(op+.03)); vec2 g=e-uGaze*.2; float r=length(g);
    vec3 iris=mix(vec3(.50,.40,.05),vec3(.22,.34,.07),smoothstep(.15,.62,r)); iris*=.75+.5*vn(vec3(atan(g.y,g.x)*7.,r*3.,2.)); iris*=smoothstep(.86,.62,r)*.85+.15;
    float pw=mix(.10,.52,uPupil); iris*=smoothstep(-.05,.05,length(vec2(g.x/pw,g.y/.56))-1.); iris*=.55+.45*smoothstep(0.,.3,up-e.y); // тень века
    vec2 hl=e-vec2(-.2,.24); iris+=vec3(.9)*smoothstep(.13,.07,length(hl))+vec3(.25)*smoothstep(.1,.04,length(e-vec2(.2,-.22)));
    fur=mix(fur,vec3(.035,.022,.02),rim*.92); fur=mix(fur,iris,open); eyeM=open; }`;

function patch(mat: THREE.MeshStandardMaterial, U: Uniforms, shell: boolean) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_HEAD + (shell ? 'varying float vL; uniform float uShells;' : ''))
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>\n vB=position; vT=aTag; vec4 sv0=bindMatrix*vec4(position,1.); vec3 cp=(bindMatrixInverse*(boneMatX*sv0*skinWeight.x+boneMatY*sv0*skinWeight.y+boneMatZ*sv0*skinWeight.z+boneMatW*sv0*skinWeight.w)).xyz; objectNormal=normalize(objectNormal); cp=catProject(cp,objectNormal);`
        + (shell ? `vL=(float(gl_InstanceID)+1.)/uShells; vec3 comb=(boneMatX*vec4(0.,-.5,-1.,0.)).xyz; comb-=objectNormal*dot(comb,objectNormal); cp+=objectNormal*aTag.w*vL+comb*aTag.w*vL*vL*.75; cp.y=max(cp.y,uFloor+.001);` : ''))
      .replace('#include <skinning_vertex>', 'transformed=cp;');
    let f = s.fragmentShader.replace('#include <common>', '#include <common>\n' + COAT + (shell ? 'varying float vL;' : ''));
    if (shell) f = f.replace('#include <color_fragment>', `if(vT.w<.0016) discard; float fz=step(.215,vB.z); vec3 q=vB*mix(vec3(760.,760.,560.),vec3(980.),fz); vec3 ci=floor(q); float rn=h31(ci+3.); float len=.35+.65*rn; vec3 cc=fract(q)-.5-(vec3(h31(ci+9.),h31(ci+17.),h31(ci+23.))-.5)*.5; float rad=.62*(1.-vL/len); if(vL>len||length(cc)>rad) discard; diffuseColor.rgb=coat(vB)*(.80+.27*vL+.10*(rn-.5));`);
    else f = f.replace('#include <color_fragment>', FACE + ' diffuseColor.rgb=fur;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(.92,.42,spec),.12,eyeM);')
      .replace('#include <normal_fragment_maps>', `if(!isEye&&tag<.5){ vec3 fq=vB*vec3(620.,480.,170.); float px=length(fwidth(fq)); float hh=(vn(fq)+.5*vn(fq*2.1))*smoothstep(1.1,.3,px)*.0005; vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition); vec3 r1=cross(dy,normal), r2=cross(normal,dx); float dt=dot(dx,r1); normal=normalize(abs(dt)*normal-sign(dt)*(dFdx(hh)*r1+dFdy(hh)*r2)); }`);
    // мягкий ворсистый край: свет заворачивает по силуэту
    f = f.replace('#include <opaque_fragment>', `{ float rim=pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.5); outgoingLight+=${shell ? '.35' : '(1.-eyeM)*.5'}*rim*reflectedLight.directDiffuse+rim*.35*reflectedLight.indirectDiffuse; }\n#include <opaque_fragment>`);
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => 'cat' + (shell ? 'S' : 'B');
}

let shared: ReturnType<typeof buildGeometry> | null = null;
/** Готовое тело: group, rig, uniforms, sync() после rig.solve. */
export function createCatBody() {
  const G = shared || (shared = buildGeometry());
  const rig = new CatRig(), U = { uPA: { value: PR.map(() => new THREE.Vector4()) }, uPB: { value: PR.map(() => new THREE.Vector4()) }, uFloor: { value: 0 }, uLid: { value: 1 }, uPupil: { value: 0 }, uGaze: { value: new THREE.Vector2() }, uShells: { value: 12 } };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), matS = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  mat.name = 'cat'; matS.name = 'catFur'; patch(mat, U, false); patch(matS, U, true);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_HEAD).replace('#include <skinning_vertex>', '#include <skinning_vertex>\n{ vec3 nn=vec3(0.,1.,0.); transformed=catProject(transformed,nn); }'); };
  const mesh = new THREE.SkinnedMesh(G.body, mat); mesh.name = 'cat'; mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = depth; mesh.frustumCulled = false;
  const inv = BONES.map((n) => new THREE.Matrix4().makeTranslation(-J[n].x, -J[n].y, -J[n].z)), skel = new THREE.Skeleton(rig.bones, inv);
  for (const b of rig.bones) mesh.add(b);
  mesh.bind(skel, new THREE.Matrix4());
  const furG = new THREE.InstancedBufferGeometry(); for (const n in G.fur.attributes) furG.setAttribute(n, G.fur.attributes[n]); furG.setIndex(G.fur.index); furG.instanceCount = 0;
  const fur = new THREE.SkinnedMesh(furG, matS); fur.name = 'cat:fur'; fur.receiveShadow = true; fur.frustumCulled = false; fur.visible = false; fur.bind(skel, new THREE.Matrix4()); mesh.add(fur);
  const rel = PR.map((p) => ({ a: rig.bones[BI[p.a]], b: rig.bones[BI[p.b]], oa: new THREE.Vector3(p.c[0], p.c[1], p.c[2]).sub(J[p.a]), ob: new THREE.Vector3(p.c[4], p.c[5], p.c[6]).sub(J[p.b]), ra: p.c[3], rb: p.c[7], br: p.g === 0 && !/pelvis|neck/.test(p.a) ? 1 : p.g === 0 ? 0.35 : 0 }));
  const v = new THREE.Vector3();
  return {
    mesh, rig, U, fur, tris: { body: G.body.index!.count / 3, shell: G.fur.index!.count / 3 },
    setFur(layers: number) { fur.visible = layers > 0; furG.instanceCount = layers; U.uShells.value = Math.max(1, layers); },
    /** breath −1…1 — рёбра раздвигаются через радиусы капсул */
    sync(breath = 0) {
      for (let i = 0; i < rel.length; i++) {
        const r = rel[i], k = r.br * breath * 0.0032;
        v.copy(r.oa).applyQuaternion(r.a.quaternion).add(r.a.position); U.uPA.value[i].set(v.x, v.y, v.z, r.ra + k);
        v.copy(r.ob).applyQuaternion(r.b.quaternion).add(r.b.position); U.uPB.value[i].set(v.x, v.y, v.z, r.rb + k);
      }
    },
  };
}
