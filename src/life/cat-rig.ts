// life/cat-rig.ts — скелет кота: параметры позы → FK позвоночника и хвоста, IK лап. Кости плоские (в системе кота).
import * as THREE from 'three';

const V = (x?: number, y?: number, z?: number) => new THREE.Vector3(x, y, z);
const HEAD = 1.1; // голова чуть крупнее — мягче характер
export const TAIL = 9, TAIL_LEN = 0.034;
/** Суставы в позе привязки (кот стоит, смотрит на +Z, пол y=0). */
export const J: Record<string, THREE.Vector3> = {
  pelvis: V(0, 0.222, -0.14), sp1: V(0, 0.228, -0.068), sp2: V(0, 0.226, 0.01), chest: V(0, 0.22, 0.085), neck: V(0, 0.245, 0.142), head: V(0, 0.29, 0.186),
  earL: V(0.0295, 0.341, 0.196), earR: V(-0.0295, 0.341, 0.196), tail0: V(0, 0.238, -0.19),
};
const side = (n: string, s: number) => n + (s > 0 ? 'L' : 'R');
for (const s of [1, -1]) {
  J[side('fUp', s)] = V(0.042 * s, 0.198, 0.112); J[side('fLo', s)] = V(0.046 * s, 0.122, 0.082); J[side('fPa', s)] = V(0.043 * s, 0.046, 0.098); J[side('fTo', s)] = V(0.043 * s, 0.014, 0.118);
  J[side('hUp', s)] = V(0.038 * s, 0.2, -0.15); J[side('hLo', s)] = V(0.052 * s, 0.128, -0.1); J[side('hPa', s)] = V(0.048 * s, 0.07, -0.182); J[side('hTo', s)] = V(0.048 * s, 0.014, -0.148);
}
const TD = V(0, -0.35, -1).normalize();
for (let i = 1; i < TAIL; i++) J['tail' + i] = J.tail0.clone().addScaledVector(TD, TAIL_LEN * i);
export const BONES = Object.keys(J);
export const BI: Record<string, number> = Object.fromEntries(BONES.map((n, i) => [n, i]));

/** Каналы позы. Все нули = стоит. Углы в градусах, смещения в метрах. */
export const CH = [
  'px', 'py', 'pz', 'pp', 'pyaw', 'pr', // таз
  's1p', 's1y', 's1r', 's2p', 's2y', 's2r', 'cp', 'cy', 'cr', 'np', 'ny', 'nr', 'hp', 'hy', 'hr',
  'tp0', 'tp1', 'ty0', 'ty1', 'ty2', // хвост: подъём у корня/на кончике (абс.), курс, изгиб на звено, добавка кончика
  'elp', 'elr', 'erp', 'err', // уши: наклон вперёд, отведение наружу
  'lid', 'breath',
  ...['fL', 'fR', 'hL', 'hR'].flatMap((l) => ['x', 'y', 'z', 'yaw', 'lift', 'pole', 'toe'].map((c) => l + c)),
];
export const C: Record<string, number> = Object.fromEntries(CH.map((n, i) => [n, i]));
/** Скорость пружины по каналам: голова ведёт, хвост и таз догоняют. */
export const OMEGA = CH.map((n) => (/^(lid)/.test(n) ? 16 : /^e[lr]/.test(n) ? 14 : /^(h[pyr]|n[pyr])$/.test(n) ? 5.2 : /^t[py]/.test(n) ? 2.6 : /^[fh][LR]/.test(n) ? 5.6 : /^s|^c/.test(n) ? 4 : 3.7));

/** Заданные каналы: имя → значение. */
export type Channels = Record<string, number>;
/** Поза: значения всех каналов в порядке CH. */
export type Pose = Float32Array<ArrayBuffer>;
export function pose(o: Channels, base?: Pose): Pose { const a = base ? Float32Array.from(base) : new Float32Array(CH.length); for (const k in o) { if (!(k in C)) throw new Error('поза: нет канала ' + k); a[C[k]] = o[k]; } return a; }

const RAD = Math.PI / 180;
/** Мировая (в системе кота) цель лапы из походки; w — вес. */
export interface PawGoal { x: number; y: number; z: number; w: number; lift: number; toe: number }
/** Звено позвоночника a→b; p, y, r — номера каналов. */
interface SpineLink { a: string; b: string; off: THREE.Vector3; p: number; y: number; r: number }
/** Лапа: имена костей, длины звеньев, поправки привязки; c — номер первого канала. */
export interface Leg {
  k: string; f: boolean; sgn: number; Up: string; Lo: string; Pa: string; To: string; parent: string; off: THREE.Vector3; l1: number; l2: number;
  ank: THREE.Vector3; home: THREE.Vector3; q1: THREE.Quaternion; q2: THREE.Quaternion; c: number; pole: THREE.Vector3;
}
export class CatRig {
  declare bones: THREE.Bone[]; declare P: Record<string, THREE.Vector3>; declare Q: Record<string, THREE.Quaternion>; declare spine: SpineLink[]; declare legs: Leg[];
  declare swishAmp: number; declare swish: number; declare tipFlick: number; declare tailEnd?: THREE.Vector3;
  declare _e: THREE.Euler; declare _q: THREE.Quaternion; declare _m: THREE.Matrix4;
  declare _a: THREE.Vector3; declare _b: THREE.Vector3; declare _c: THREE.Vector3; declare _d: THREE.Vector3; declare _x: THREE.Vector3; declare _y: THREE.Vector3; declare _z: THREE.Vector3;
  constructor() {
    this.bones = BONES.map((n) => { const b = new THREE.Bone(); b.name = n; b.position.copy(J[n]); return b; });
    this.P = Object.fromEntries(this.bones.map((b) => [b.name, b.position]));
    this.Q = Object.fromEntries(this.bones.map((b) => [b.name, b.quaternion]));
    this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this._q = new THREE.Quaternion(); this._a = V(); this._b = V(); this._c = V(); this._d = V(); this._m = new THREE.Matrix4(); this._x = V(); this._y = V(); this._z = V();
    for (const b of this.bones) if (/^(head|ear)/.test(b.name)) b.scale.setScalar(HEAD);
    this.swishAmp = 0; this.swish = 0; this.tipFlick = 0;
    this.spine = [['pelvis', 'sp1', 's1'], ['sp1', 'sp2', 's2'], ['sp2', 'chest', 'c'], ['chest', 'neck', 'n'], ['neck', 'head', 'h']].map(([a, b, k]) => ({ a, b, off: J[b].clone().sub(J[a]), p: C[k + 'p'], y: C[k + 'y'], r: C[k + 'r'] }));
    this.legs = ['fL', 'fR', 'hL', 'hR'].map((k) => {
      const f = k[0] === 'f', s = k[1], n = (x: string) => k[0] + x + s, up = J[n('Up')], lo = J[n('Lo')], pa = J[n('Pa')], to = J[n('To')];
      const poleB = V(0, 0, f ? -1 : 1), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
      this.basis(up, lo, poleB, q1); this.basis(lo, pa, poleB, q2);
      return { k, f, sgn: s === 'L' ? 1 : -1, Up: n('Up'), Lo: n('Lo'), Pa: n('Pa'), To: n('To'), parent: f ? 'chest' : 'pelvis', off: up.clone().sub(J[f ? 'chest' : 'pelvis']), l1: up.distanceTo(lo), l2: lo.distanceTo(pa), ank: pa.clone().sub(to), home: to.clone(), q1: q1.invert(), q2: q2.invert(), c: C[k + 'x'], pole: poleB };
    });
  }
  /** Ориентация звена a→b с шарниром, перпендикулярным полюсу. */
  basis(a: THREE.Vector3, b: THREE.Vector3, pole: THREE.Vector3, out: THREE.Quaternion) {
    this._y.subVectors(b, a).normalize(); this._x.crossVectors(this._y, pole).normalize(); this._z.crossVectors(this._x, this._y);
    this._m.makeBasis(this._x, this._y, this._z); return out.setFromRotationMatrix(this._m);
  }
  /** p — массив каналов; paws — необязательные мировые (в системе кота) цели лап из походки [{x,y,z,w,lift}] */
  solve(p: Pose, paws: PawGoal[] | null) {
    const { P, Q, _e: e, _q: q } = this;
    P.pelvis.set(J.pelvis.x + p[0], J.pelvis.y + p[1], J.pelvis.z + p[2]);
    Q.pelvis.setFromEuler(e.set(p[3] * RAD, p[4] * RAD, p[5] * RAD));
    for (const s of this.spine) {
      P[s.b].copy(s.off).applyQuaternion(Q[s.a]).add(P[s.a]);
      Q[s.b].copy(Q[s.a]).multiply(q.setFromEuler(e.set(p[s.p] * RAD, p[s.y] * RAD, p[s.r] * RAD)));
    }
    for (const [n, i, sg] of EARS) { P[n].subVectors(J[n], J.head).multiplyScalar(HEAD).applyQuaternion(Q.head).add(P.head); Q[n].copy(Q.head).multiply(q.setFromEuler(e.set(p[i] * RAD, 0, -sg * p[i + 1] * RAD))); }
    // хвост: абсолютный подъём, курс от таза; лежит на полу, а не проходит сквозь него
    P.tail0.subVectors(J.tail0, J.pelvis).applyQuaternion(Q.pelvis).add(P.pelvis);
    this._a.set(0, 0, -1).applyQuaternion(Q.pelvis);
    let yaw = Math.hypot(this._a.x, this._a.z) > 0.25 ? Math.atan2(this._a.x, -this._a.z) : p[4] * -RAD; yaw += p[C.ty0] * RAD;
    for (let i = 0; i < TAIL; i++) {
      const u = i / (TAIL - 1), w = u * u * this.swishAmp;
      const pit = (p[C.tp0] * (1 - u) + p[C.tp1] * u + this.tipFlick * u * u * u) * RAD + w * 0.35 * Math.sin(this.swish * 0.7 - i * 0.55);
      const a = P['tail' + i], cp = Math.cos(pit), yy = yaw + w * Math.sin(this.swish - i * 0.5);
      this._d.set(Math.sin(yy) * cp, Math.sin(pit), -Math.cos(yy) * cp);
      const floor = 0.0145 - u * 0.003, y1 = a.y + this._d.y * TAIL_LEN;
      if (y1 < floor) { const dy = Math.max(-0.95, Math.min(0.95, (floor - a.y) / TAIL_LEN)), k = Math.sqrt(1 - dy * dy) / (Math.hypot(this._d.x, this._d.z) || 1); this._d.set(this._d.x * k, dy, this._d.z * k); }
      Q['tail' + i].setFromUnitVectors(TD, this._d);
      if (i < TAIL - 1) P['tail' + (i + 1)].copy(a).addScaledVector(this._d, TAIL_LEN); else this.tailEnd = (this.tailEnd || V()).copy(a).addScaledVector(this._d, TAIL_LEN);
      yaw += (p[C.ty1] + p[C.ty2] * u) * RAD;
    }
    for (let i = 0; i < 4; i++) this.leg(this.legs[i], p, paws && paws[i]);
  }
  leg(L: Leg, p: Pose, w: PawGoal | null) {
    const { P, Q, _e: e, _a: A, _b: B, _c: K } = this, c = L.c;
    const up = P[L.Up].copy(L.off).applyQuaternion(Q[L.parent]).add(P[L.parent]);
    const to = P[L.To].set(L.home.x + p[c], L.home.y + p[c + 1], L.home.z + p[c + 2]);
    let lift = p[c + 4], yaw = p[c + 3], toe = p[c + 6];
    if (w && w.w > 0) { to.x += (w.x - to.x) * w.w; to.y += (w.y - to.y) * w.w; to.z += (w.z - to.z) * w.w; lift += (w.lift - lift) * w.w; yaw *= 1 - w.w; toe += (w.toe - toe) * w.w; }
    Q[L.To].setFromEuler(e.set(toe * RAD, yaw * RAD, 0));
    Q[L.Pa].setFromEuler(e.set(lift * RAD, yaw * RAD, 0));
    const pa = P[L.Pa].copy(L.ank).applyQuaternion(Q[L.Pa]).add(to);
    A.subVectors(pa, up); let d = A.length(); const max = (L.l1 + L.l2) * 0.995;
    if (L.f && d > max) { const g = Math.min(0.036, d - max); up.addScaledVector(A, g / d); A.subVectors(pa, up); d = A.length(); } // лопатка скользит вслед за лапой
    if (d > max) { const k = max / d; B.copy(A).multiplyScalar(k - 1); pa.add(B); to.add(B); A.multiplyScalar(k); d = max; } // лапа не дотянулась
    const min = Math.abs(L.l1 - L.l2) + 0.012; const dd = Math.max(d, min); A.multiplyScalar(1 / Math.max(d, 1e-5));
    // полюс: локоть назад, колено вперёд; pole — отведение наружу; следует за корпусом
    const po = p[c + 5] * RAD; K.set(Math.sin(po) * L.sgn, 0, Math.cos(po) * (L.f ? -1 : 1));
    if (L.f) K.y = -0.15; K.applyQuaternion(this._q.copy(Q[L.parent]).slerp(IDQ, 0.35)).normalize();
    const cos = Math.max(-1, Math.min(1, (L.l1 * L.l1 + dd * dd - L.l2 * L.l2) / (2 * L.l1 * dd))), sin = Math.sqrt(1 - cos * cos);
    B.copy(K).addScaledVector(A, -K.dot(A)).normalize();
    const lo = P[L.Lo].copy(up).addScaledVector(A, L.l1 * cos).addScaledVector(B, L.l1 * sin);
    this.basis(up, lo, B, Q[L.Up]); Q[L.Up].multiply(L.q1);
    this.basis(lo, pa, B, Q[L.Lo]); Q[L.Lo].multiply(L.q2);
  }
}
const EARS: [bone: string, channel: number, side: number][] = [['earL', C.elp, 1], ['earR', C.erp, -1]], IDQ = new THREE.Quaternion();
