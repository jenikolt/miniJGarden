// game/geometry.ts — чистая геометрия композиции: группы, треугольники, пустота, вид с веранды.
// Без three: модуль проверяется в node (tools/test-game.mjs).
import type { GreenKind, PointXZ, SandStats, StoneKind } from '../core/types.ts';
import { SAND, HOUSE } from '../core/layout.ts';
import { STONE_DIMS, KIND_SIZE } from '../core/stone-kinds.ts';

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Плавное «окно»: 0 → 1 на [a,b], 1 → 0 на [c,d]. */
export const bell = (a: number, b: number, c: number, d: number, v: number) => smooth(a, b, v) * (1 - smooth(c, d, v));

/** Место созерцания: край веранды напротив песка, глаза сидящего. */
export const VIEW = { x: -3.0, y: HOUSE.floorY + 0.75, z: HOUSE.engawa.z1 - 0.4 };
export const JOIN_GAP = 0.6; // камни с просветом меньше этого читаются одной группой, м

/** Камень, каким его видят правила: песок отдаёт больше полей, пресет — меньше. Лишнее и битое отсеивает normalize. */
export interface RawStone extends Partial<PointXZ> { id?: number; kind?: StoneKind; rot?: number; scale?: number; r?: number; h?: number; state?: string; bushes?: { kind: GreenKind }[] }
export type RawStones = readonly (RawStone | null)[] | null | undefined;
/** Сводка песка: любая часть может отсутствовать. */
export interface RawStats { raked?: number; direction?: Partial<SandStats['direction']> | null; rings?: (SandStats['rings'][number] | null)[] }
/** Пятно с весом: камень или его воображаемая копия. */
export interface Mass extends PointXZ { r: number; h: number; m: number }
/** Камень с проверенными полями. */
export interface NormStone extends Mass { id: number | undefined; kind: StoneKind; rot: number; bushes: { kind: GreenKind }[] }
export interface StoneGroup extends PointXZ { stones: NormStone[]; lead: NormStone; m: number }
/** Размер вида числом (доля KIND_SIZE) или готовыми габаритами. */
export type SizeLike = number | { r: number; h: number } | undefined;
/** Полный снимок композиции. */
export type Composition = ReturnType<typeof analyze>;

const num = (v: number | undefined, d: number): number => (v !== undefined && Number.isFinite(v) ? v : d);
/** Габариты по виду и размеру: size = KIND_SIZE × scale или готовый {r,h}. */
export function dimsOf(kind: StoneKind, size?: SizeLike) {
  const d = STONE_DIMS[kind] || STONE_DIMS.low;
  if (size && typeof size === 'object') return { r: num(size.r, d.r), h: num(size.h, d.h) };
  const k0 = KIND_SIZE[kind] || KIND_SIZE.low, s = clamp(num(size, k0) / k0, 0.4, 1.7);
  return { r: d.r * s, h: d.h * s };
}
/** Зрительный вес: силуэт плюс немного от пятна на песке. */
export const massOf = (r: number, h: number) => 2 * r * h + 0.8 * r * r;

/** Приводит запись песка к полному виду; битые координаты отбрасываются. */
export function normalize(stones: RawStones): NormStone[] {
  const out: NormStone[] = [];
  if (!Array.isArray(stones)) return out;
  for (const s of stones as readonly (RawStone | null | undefined)[]) {
    if (!s || s.x === undefined || s.z === undefined || !Number.isFinite(s.x) || !Number.isFinite(s.z)) continue;
    const d = STONE_DIMS[s.kind || 'low'] || STONE_DIMS.low, k = num(s.scale, 1);
    const r = Math.max(0.03, num(s.r, d.r * k)), h = Math.max(0.03, num(s.h, d.h * k));
    out.push({ id: s.id, kind: s.kind || 'low', x: s.x, z: s.z, rot: num(s.rot, 0), r, h, m: massOf(r, h), bushes: Array.isArray(s.bushes) ? s.bushes : [] });
  }
  return out;
}

/** Группы одиночной связью: просвет < JOIN_GAP. Внутри группы камни по убыванию веса, группы — тоже. */
export function groupStones(st: NormStone[]): StoneGroup[] {
  const n = st.length, seen = new Uint8Array(n), groups: StoneGroup[] = [];
  for (let i = 0; i < n; i++) {
    if (seen[i]) continue;
    const stack = [i], g: NormStone[] = []; seen[i] = 1;
    while (stack.length) {
      const a = st[stack.pop()!]!; g.push(a);
      for (let j = 0; j < n; j++) if (!seen[j] && Math.hypot(a.x - st[j].x, a.z - st[j].z) - a.r - st[j].r < JOIN_GAP) { seen[j] = 1; stack.push(j); }
    }
    g.sort((a, b) => b.m - a.m);
    let m = 0, x = 0, z = 0;
    for (const s of g) { m += s.m; x += s.x * s.m; z += s.z * s.m; }
    groups.push({ stones: g, lead: g[0], m, x: x / m, z: z / m });
  }
  return groups.sort((a, b) => b.m - a.m);
}

/** Качество треугольника: 0 — линия, ~0.48 — равносторонний, 1 — заметно разные стороны. */
export function triangle(a: PointXZ, b: PointXZ, c: PointXZ): number;
/** Список, в котором не меньше трёх точек: считаются первые три. */
export function triangle(...list: PointXZ[]): number;
export function triangle(a: PointXZ, b: PointXZ, c: PointXZ): number {
  const p = Math.hypot(a.x - b.x, a.z - b.z), q = Math.hypot(b.x - c.x, b.z - c.z), r = Math.hypot(c.x - a.x, c.z - a.z);
  const max = Math.max(p, q, r), min = Math.min(p, q, r), mid = p + q + r - max - min;
  if (max < 1e-6) return 0;
  const area2 = Math.abs((b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z));
  const uneven = smooth(0.01, 0.09, Math.min(max - mid, mid - min) / max);
  return smooth(0.08, 0.26, area2 / (max * max)) * (0.48 + 0.52 * uneven);
}

/** Насколько узнаваема зеркальная симметрия или строй, 0..1. */
export function symmetry(st: Mass[]) {
  const n = st.length;
  if (n < 3) return 0;
  let gx = 0, gz = 0, mass = 0;
  for (const s of st) { gx += s.x; gz += s.z; mass += s.m; }
  gx /= n; gz /= n; mass /= n;
  let g2 = 0;
  for (const s of st) g2 += (s.x - gx) ** 2 + (s.z - gz) ** 2;
  const spread = Math.sqrt(g2 / n) + 0.15;
  let best = 9;
  const test = (px: number, pz: number, a: number) => {
    const c = Math.cos(2 * a), s = Math.sin(2 * a); let sum = 0;
    for (const p of st) {
      const dx = p.x - px, dz = p.z - pz, x = px + dx * c + dz * s, z = pz + dx * s - dz * c;
      let e = 9;
      for (const q of st) { const d = Math.hypot(q.x - x, q.z - z) + 0.45 * spread * Math.abs(q.m - p.m) / (q.m + p.m); if (d < e) e = d; }
      sum += e; if (sum / n > best * spread) return;
    }
    best = Math.min(best, sum / n / spread);
  };
  for (let i = 0; i < 12; i++) test(gx, gz, (i / 12) * Math.PI);
  test(SAND.cx, SAND.cz, 0); test(SAND.cx, SAND.cz, Math.PI / 2);
  return 1 - smooth(0.08, 0.34, best);
}

// Сетка песка для поиска пустоты
const GX = 18, GZ = 11, GN = GX * GZ;
const gridX = new Float32Array(GN), gridZ = new Float32Array(GN);
for (let j = 0, k = 0; j < GZ; j++) for (let i = 0; i < GX; i++, k++) { gridX[k] = SAND.x0 + ((i + 0.5) / GX) * SAND.w; gridZ[k] = SAND.z0 + ((j + 0.5) / GZ) * SAND.d; }
/** Поле расстояний до ближайшего камня. */
export function voidField(st: Mass[], out = new Float32Array(GN)) {
  for (let k = 0; k < GN; k++) { let d = 9; for (const s of st) { const e = Math.hypot(gridX[k] - s.x, gridZ[k] - s.z) - s.r; if (e < d) d = e; } out[k] = d; }
  return out;
}
/** Наибольший пустой круг; камень (x,z,r) можно «примерить» поверх готового поля. */
export function largestVoid(field: Float32Array, x?: number, z = 0, r = 0) {
  let best = 0, at = 0; const trial = x !== undefined;
  for (let k = 0; k < GN; k++) {
    let d = field[k];
    if (d <= best) continue;
    if (trial) { const dx = gridX[k] - x, dz = gridZ[k] - z, e = Math.sqrt(dx * dx + dz * dz) - r; if (e < d) d = e; }
    if (d > best) { best = d; at = k; }
  }
  return { r: best, x: gridX[at], z: gridZ[at] };
}
export const voidScore = (r: number) => smooth(0.7, 1.6, r);

/** Просвет до края песка (отрицательный — камень выходит за край). */
export const edgeGap = (x: number, z: number, r: number) => Math.min(x - SAND.x0, SAND.x1 - x, z - SAND.z0, SAND.z1 - z) - r;
/** 0 в середине песка … 1 на углу полосы у края. */
export const offCenter = (x: number, z: number) => Math.hypot((x - SAND.cx) / (SAND.w / 2), (z - SAND.cz) / (SAND.d / 2));

/** Угловое перекрытие двух камней с веранды: доля ширины меньшего, 0..1. */
export function overlap(a: Mass, b: Mass) {
  const da = Math.hypot(a.x - VIEW.x, a.z - VIEW.z), db = Math.hypot(b.x - VIEW.x, b.z - VIEW.z);
  const ta = Math.atan2(a.x - VIEW.x, a.z - VIEW.z), tb = Math.atan2(b.x - VIEW.x, b.z - VIEW.z), wa = a.r / da, wb = b.r / db;
  return clamp((wa + wb - Math.abs(ta - tb)) / (2 * Math.min(wa, wb)));
}

/** Полный снимок композиции для принципов и тем. */
export function analyze(rawStones: RawStones, rawStats?: RawStats | null) {
  const st = normalize(rawStones), q: RawStats = rawStats || {};
  const groups = groupStones(st), n = st.length;
  const byMass = [...st].sort((a, b) => b.m - a.m);
  const field = voidField(st);
  let cover = 0, bushes = 0, green = 0, gx = 0, gz = 0, mass = 0, tight = 0, edge = 0, minEdge = 9;
  const kinds = new Set<GreenKind>();
  for (const s of st) {
    cover += Math.PI * s.r * s.r; mass += s.m; gx += s.x * s.m; gz += s.z * s.m;
    bushes += s.bushes.length; if (s.bushes.length) green++;
    for (const b of s.bushes) if (b) kinds.add(b.kind);
    let near = 9; // отношение расстояния к сумме радиусов
    for (const o of st) if (o !== s) near = Math.min(near, Math.hypot(o.x - s.x, o.z - s.z) / (o.r + s.r));
    tight += 1 - smooth(0.7, 0.98, near);
    const e = edgeGap(s.x, s.z, s.r); edge += smooth(0.02, 0.3, e); minEdge = Math.min(minEdge, e);
  }
  const rings = new Map<number | undefined, number>();
  if (Array.isArray(q.rings)) for (const r of q.rings) if (r) rings.set(r.id, clamp(num(r.coverage, 0)));
  let ringSum = 0, ringW = 0;
  for (const s of st) { const w = s.kind === 'pebble' ? 0.25 : 1; ringSum += w * (rings.get(s.id) || 0); ringW += w; }
  return {
    st, n, groups, byMass, lead: byMass[0] || null, field, empty: largestVoid(field), cover: cover / (SAND.w * SAND.d),
    mass, cx: mass ? gx / mass : SAND.cx, cz: mass ? gz / mass : SAND.cz, tight: n ? tight / n : 0, edge: n ? edge / n : 1, minEdge,
    bushes, green, bushKinds: kinds, rings,
    raked: clamp(num(q.raked, 0)), angle: num(q.direction?.angle, 0), coherence: clamp(num(q.direction?.coherence, 0)), ring: ringW ? ringSum / ringW : 0,
    hasStats: !!rawStats,
  };
}
/** Дешёвая подпись состояния: меняется — пора пересчитать. */
export function signature(stones: RawStones, stats?: RawStats | null): number {
  let h = 17; const add = (v: number | undefined) => { h = (Math.imul(h, 31) + Math.round(num(v, 0) * 200)) | 0; };
  if (Array.isArray(stones)) { add(stones.length); for (const s of stones) if (s) { add(s.x); add(s.z); add(s.r ?? s.scale); add(s.h); add(s.rot); add(s.bushes?.length); if (s.bushes) for (const b of s.bushes) add(b?.kind?.charCodeAt?.(0)); } }
  if (stats) { add(stats.raked); add(stats.direction?.angle); add(stats.direction?.coherence); if (Array.isArray(stats.rings)) for (const r of stats.rings) add(r?.coverage); }
  return h;
}
