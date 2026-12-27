// game/hints.ts — куда поставить камень: дешёвая оценка точки, поиск лучших мест и одна общая подсказка.
import { SAND } from '../core/layout.ts';
import { normalize, groupStones, dimsOf, massOf, triangle, voidField, largestVoid, voidScore, edgeGap, offCenter, smooth, bell, signature, overlap, type Composition, type Mass, type NormStone, type RawStones, type SizeLike, type StoneGroup } from './geometry.ts';
import type { PointXZ, StoneKind } from '../core/types.ts';
import { PRINCIPLES, type Measured, type PrincipleId } from './principles.ts';

export const REASONS = {
  edge: 'Слишком близко к краю', nearEdge: 'У края граблям тесно', busy: 'Место уже занято', center: 'Ровно середина, лучше чуть в сторону',
  golden: 'В стороне от середины — место главного камня', free: 'Спокойное место, можно начать и отсюда',
  tight: 'Почти вплотную, камням тесно', between: 'Ни рядом, ни отдельно', second: 'Рядом с главным, чуть глубже или ближе',
  row: 'Встанет в ряд с соседом', third: 'Третий камень: неравный треугольник', line: 'Три камня вытянутся в линию', even: 'Стороны почти равны, сдвинуть немного',
  join: 'Дополнит группу', crowd: 'Группа уже полна', rival: 'Будет спорить с главным камнем',
  group: 'Начало новой группы, поодаль', groupTri: 'Третья вершина: группы сложатся в треугольник', fill: 'Займёт последнее пустое место', lonely: 'Мелкий камень здесь потеряется',
};
// Точки примерно на трети: дальняя от камеры сторона чуть предпочтительнее для высоких
const GOLD: (PointXZ & { back: number; left: number })[] = [];
for (const sx of [-1, 1]) for (const sz of [-1, 1]) GOLD.push({ x: SAND.cx + sx * SAND.w * 0.2, z: SAND.cz + sz * SAND.d * 0.19, back: sz < 0 ? 1 : 0, left: sx < 0 ? 1 : 0 });
const AFTER = [0, 0, 0.85, 1, 0.6, 0.82, 0.4, 0.45, 0.25]; // насколько хороша группа такого размера

/** Подготовка неизменной части: все камни, кроме переносимого. */
/** Кому переносимый камень — сам себе не помеха. */
type StoneId = number | null | undefined;
type Prepared = ReturnType<typeof prepare>;
export interface Spot extends PointXZ { r: number }
export interface PlacementHint extends Spot { score: number; reason: string }
export interface Advice { text: string; spot?: Spot | undefined }
export type Hints = ReturnType<typeof createHints>;

export function prepare(stones: RawStones, movingId: StoneId) {
  const all = normalize(stones), st = movingId === undefined || movingId === null ? all : all.filter((s) => s.id !== movingId);
  const groups = groupStones(st), of = new Map<NormStone, StoneGroup>();
  for (const g of groups) for (const s of g.stones) of.set(s, g);
  let maxM = 0; for (const s of st) maxM = Math.max(maxM, s.m);
  return { st, groups, of, maxM, field: voidField(st), moving: all.find((s) => s.id === movingId) || null };
}

const out = { score: 0, reason: '' }; // общий результат: в кадре ничего не создаём
const give = (score: number, reason: string) => { out.score = score; out.reason = reason; return out; };
const cand = { x: 0, z: 0, r: 0, h: 0, m: 0 };

/** Оценка точки для камня c = {r,h,m,kind}. Возвращает общий объект — копируйте, если храните. */
export function scorePoint(C: Prepared, c: Omit<Mass, 'x' | 'z'>, x: number, z: number) {
  const edge = edgeGap(x, z, c.r);
  if (edge < 0.03) return give(0, REASONS.edge);
  const edgeS = 0.35 + 0.65 * smooth(0.1, 0.45, edge);
  cand.x = x; cand.z = z; cand.r = c.r; cand.h = c.h; cand.m = c.m;
  const off = offCenter(x, z);
  if (!C.st.length) {
    let g = 0;
    for (const p of GOLD) { const d = (x - p.x) ** 2 + (z - p.z) ** 2, tall = c.h > 0.55 ? p.back : 1 - p.back; g = Math.max(g, Math.exp(-d / 0.9) * (0.92 + 0.05 * tall + 0.03 * p.left)); }
    const s = (0.4 + 0.6 * g) * edgeS * (0.45 + 0.55 * smooth(0.08, 0.3, off));
    return give(s, off < 0.16 ? REASONS.center : edge < 0.25 ? REASONS.nearEdge : g > 0.55 ? REASONS.golden : REASONS.free);
  }
  let gap = 9, near = C.st[0]!;
  for (const s of C.st) { const e = Math.hypot(s.x - x, s.z - z) - s.r - c.r; if (e < gap) { gap = e; near = s; } }
  if (gap < -0.12 * Math.min(c.r, near.r)) return give(0, REASONS.busy);
  const g = C.of.get(near)!, cnt = g.stones.length, rel = c.m / g.lead.m, n1 = C.st.length + 1;

  // Вариант «спутник»: встать рядом с группой
  let comp = 0, why = REASONS.join;
  if (gap < 0.95) {
    const gapS = smooth(-0.05, 0.08, gap) * (1 - smooth(0.38, 0.8, gap));
    const sub = rel <= 1 ? 1 - 0.6 * smooth(0.65, 1, rel) : 0.4 + 0.5 * smooth(1.05, 1.5, rel);
    let shape;
    if (cnt === 1) { const a = Math.abs(z - near.z) / Math.hypot(x - near.x, z - near.z); shape = 0.35 + 0.65 * bell(0.15, 0.4, 0.8, 1, a); if (shape < 0.55) why = REASONS.row; else why = REASONS.second; } else {
      shape = triangle(g.stones[0], g.stones[1], cand);
      why = cnt > 2 ? (cnt > 4 ? REASONS.crowd : REASONS.join) : shape > 0.6 ? REASONS.third : shape < 0.25 ? REASONS.line : REASONS.even;
    }
    comp = gapS * (0.22 + 0.24 * (AFTER[cnt + 1] ?? 0.2) + 0.2 * sub + 0.34 * shape);
    if (gap < 0.03) why = REASONS.tight; else if (gapS < 0.45) why = REASONS.between; else if (sub < 0.5) why = REASONS.rival;
    let hide = 0; for (const s of g.stones) hide = Math.max(hide, overlap(s, cand)); // чуть прикрыть — хорошо, спрятать целиком — нет
    comp *= 1 - 0.12 * smooth(0.85, 1, hide);
  }
  // Вариант «новая группа»: встать поодаль
  let alone = 0, whyA = REASONS.group;
  if (gap > 0.55) {
    let shape, tri = false;
    if (C.groups.length === 1) shape = 0.25 + 0.6 * smooth(0.25, 1.1, Math.abs(z - g.z)) * smooth(0.3, 1.5, Math.abs(x - g.x));
    else { shape = triangle(C.groups[0], C.groups[1], cand); tri = C.groups.length === 2 && shape > 0.6; }
    const odd = C.groups.length % 2 === 0 ? 1 : 0.7, first = C.groups[0].stones.length < 3 && C.groups.length === 1 ? 0.72 : 1;
    const small = 0.35 + 0.65 * smooth(0.05, 0.4, c.m);
    alone = smooth(0.7, 1.7, gap) * (0.34 + 0.4 * shape + 0.26 * odd) * first * small * (0.6 + 0.4 * smooth(0.1, 0.32, off));
    if (small < 0.6) whyA = REASONS.lonely; else if (tri) whyA = REASONS.groupTri; else if (shape < 0.3) whyA = REASONS.line;
    if (gap < 1.0) whyA = REASONS.between;
  }
  let s = comp, reason = why;
  if (alone > comp) { s = alone; reason = whyA; }
  const v = voidScore(largestVoid(C.field, x, z, c.r).r); if (v < 0.4) reason = REASONS.fill;
  s *= edgeS * (0.55 + 0.45 * v) * (1 - 0.5 * smooth(13, 22, n1));
  if (c.m > C.maxM && off < 0.2) { s *= 0.6; reason = REASONS.center; }
  if (edge < 0.2) reason = REASONS.nearEdge;
  return give(Math.min(1, s), reason);
}

/** Поиск мест: getStones() → массив камней. Кеш живёт, пока композиция не меняется. */
export function createHints(getStones: () => RawStones) {
  let sig: number | null = null, id: StoneId, C: Prepared | null = null;
  const dims = { r: 0, h: 0, m: 0 };
  const context = (movingId: StoneId): Prepared => {
    const stones = getStones();
    // положение переносимого камня меняется каждый кадр и на кеш влиять не должно
    const s = signature(movingId === undefined || movingId === null || !Array.isArray(stones) ? stones : stones.filter((x) => x && x.id !== movingId));
    if (!C || s !== sig || id !== movingId) { C = prepare(stones, movingId); sig = s; id = movingId; }
    return C;
  };
  const shape = (C: Prepared, kind: StoneKind, size: SizeLike) => {
    const live = C.moving && !(size && typeof size === 'object') ? C.moving : null;
    const d = live || dimsOf(kind, size); dims.r = d.r; dims.h = d.h; dims.m = massOf(d.r, d.h); return dims;
  };
  function scoreAt(kind: StoneKind, size: SizeLike, x: number, z: number, movingId?: StoneId): { score: number; reason: string } {
    const C = context(movingId), o = scorePoint(C, shape(C, kind, size), x, z); return { score: o.score, reason: o.reason };
  }
  const STEP = 0.32;
  function placementHints(kind: StoneKind, size: SizeLike, movingId?: StoneId): PlacementHint[] {
    const C = context(movingId), c = shape(C, kind, size), found: (PointXZ & { s: number })[] = [];
    const pad = c.r + 0.12;
    for (let z = SAND.z0 + pad; z <= SAND.z1 - pad + 1e-6; z += STEP) for (let x = SAND.x0 + pad; x <= SAND.x1 - pad + 1e-6; x += STEP) { const s = scorePoint(C, c, x, z).score; if (s > 0.4) found.push({ x, z, s }); }
    found.sort((a, b) => b.s - a.s);
    const best: PlacementHint[] = [];
    for (const f of found) {
      if (best.length === 5) break;
      if (best.some((b) => Math.hypot(b.x - f.x, b.z - f.z) < 1.1)) continue;
      let { x, z, s } = f; // одно уточнение вокруг узла сетки
      for (const step of [STEP / 2, STEP / 4]) { const ox = x, oz = z; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const v = scorePoint(C, c, ox + i * step, oz + j * step).score; if (v > s) { s = v; x = ox + i * step; z = oz + j * step; } } }
      best.push({ x, z, r: c.r, score: s, reason: scorePoint(C, c, x, z).reason });
    }
    return best.sort((a, b) => b.score - a.score);
  }
  return { scoreAt, placementHints };
}

const spotOf = (s: Spot, pad = 0.25): Spot => ({ x: s.x, z: s.z, r: s.r + pad });
// Тексты общей подсказки: функция получает снимок S и поисковик мест, возвращает {text, spot?}
const ADVICE: Record<PrincipleId, (S: Composition, H: Hints) => Advice> = {
  odd: (S, H) => { const p = H.placementHints(S.n < 4 ? 'low' : 'flat', S.n < 4 ? 0.55 : 0.3)[0]; return { text: S.n >= 15 ? 'Камней чётное число и уже много. Один можно убрать.' : 'Камней чётное число. Можно добавить один небольшой или один убрать.', spot: S.n < 15 && p ? { x: p.x, z: p.z, r: p.r } : undefined }; },
  triangle: (S) => {
    const g = S.groups.find((a) => a.stones.length >= 3 && triangle(...a.stones) < 0.6), t = g ? g.stones : S.byMass, q = triangle(t[0], t[1], t[2]);
    return { text: q < 0.3 ? 'Три камня почти на одной линии. Меньший можно сдвинуть вбок.' : 'Стороны треугольника близки по длине. Меньший камень можно немного отодвинуть.', spot: spotOf(t[2]) };
  },
  asymmetry: (S) => ({ text: S.n > 3 ? 'Камни стоят слишком ровно. Стоит сбить строй, переставив один.' : 'Композиция повторяет себя, как в зеркале. Один камень можно сдвинуть.', spot: spotOf(S.byMass[S.n - 1]) }),
  emptiness: (S) => (S.tight > 0.3 ? { text: 'Камни стоят друг на друге. Небольшой просвет между ними пойдёт на пользу.', spot: spotOf(S.byMass[S.n - 1]) } : { text: 'Камни заняли весь песок. Если сдвинуть их в группы, появится пустое место.', spot: { x: S.empty.x, z: S.empty.z, r: Math.max(0.4, S.empty.r) } }),
  lead: (S, H) => {
    if (S.byMass[0].m / S.byMass[1].m > 1.4) return { text: 'Главному камню не хватает спутника рядом.', spot: H.placementHints('low', 0.55).map((p) => ({ x: p.x, z: p.z, r: p.r })).find((p) => Math.hypot(p.x - S.lead.x, p.z - S.lead.z) < 1.8) };
    return { text: 'Камни почти равны. Пусть один будет заметно крупнее остальных.', spot: spotOf(S.lead) };
  },
  place: (S, H) => {
    if (S.edge < 0.85) { const s = [...S.st].sort((a, b) => Math.min(a.x - SAND.x0, SAND.x1 - a.x, a.z - SAND.z0, SAND.z1 - a.z) - a.r - (Math.min(b.x - SAND.x0, SAND.x1 - b.x, b.z - SAND.z0, SAND.z1 - b.z) - b.r))[0]; return { text: 'Камень стоит у самой каймы. Между ними стоит оставить место для грабель.', spot: spotOf(s) }; }
    if (offCenter(S.lead.x, S.lead.z) < 0.3) { const p = H.placementHints(S.lead.kind, undefined, S.lead.id)[0]; return { text: 'Главный камень почти в середине. На трети длины ему будет спокойнее.', spot: p ? { x: p.x, z: p.z, r: p.r } : spotOf(S.lead) }; }
    return { text: 'Все камни собрались у одного края. Небольшой камень напротив вернёт равновесие.', spot: { x: S.empty.x, z: S.empty.z, r: 0.4 } };
  },
  depth: (S) => ({ text: 'Камни стоят на одном расстоянии от веранды. Один можно придвинуть, другой отодвинуть.', spot: spotOf(S.byMass[S.n - 1]) }),
  heights: (S) => ({ text: S.lead.h > 0.6 ? 'Все камни одной высоты. Рядом с высоким хорошо смотрится лежачий.' : 'Все камни низкие. Один стоячий поднимет взгляд.', spot: undefined }),
  kinship: () => ({ text: 'Лежачие камни смотрят в разные стороны. Можно повернуть их вдоль одного направления.', spot: undefined }),
  samon: (S) => {
    if (S.raked < 0.35) return { text: S.n ? 'Песок ещё гладкий. Грабли с пятью зубцами, длинные линии вдоль.' : 'Начать можно и с узора: одна длинная линия граблями.' };
    if (S.coherence < 0.45) return { text: 'Борозды спорят о направлении. Несколько длинных параллельных проходов их помирят.' };
    const s = S.st.filter((a) => a.kind !== 'pebble').sort((a, b) => (S.rings.get(a.id) || 0) - (S.rings.get(b.id) || 0))[0];
    return { text: 'Вокруг этого камня ещё нет колец. Инструмент «Кольца» обведёт его.', spot: s && spotOf(s, 0.45) };
  },
  kanso: (S) => ({ text: 'Камней больше, чем нужно взгляду. Можно убрать тот, без которого ничего не изменится.', spot: S.byMass.length ? spotOf(S.byMass[S.n - 1]) : undefined }),
  green: (S) => (S.bushes ? { text: 'Зелени уже много. У части камней её можно снять.' } : { text: 'Немного мха у подножия смягчит границу камня и песка.', spot: spotOf(S.lead) }),
};
const URGENCY: Partial<Record<PrincipleId, number>> = { emptiness: 1.15, place: 1.15, samon: 1.1, odd: 1, kinship: 0.8, kanso: 1.2, green: 0.8 };

/** Самая полезная подсказка сейчас или null, если сад уже хорош. */
export function adviseOn(S: Composition, result: Measured, H: Hints): Advice | null {
  if (!S.n) {
    if (S.raked > 0.35) return { text: 'Песок расчёсан. Теперь первый камень, или оставить так.', spot: first(H) };
    return { text: 'Песок пуст. Первый камень ставят не в середину.', spot: first(H) };
  }
  if (S.n === 1 && result.scores.place.score > 0.5) { const p = H.placementHints('low', 0.6)[0]; return { text: 'Главному камню пригодится спутник пониже.', spot: p && { x: p.x, z: p.z, r: p.r } }; }
  if (S.n === 2) { const p = H.placementHints('flat', 0.36)[0]; return { text: 'Третий камень превратит пару в группу.', spot: p && { x: p.x, z: p.z, r: p.r } }; }
  if (result.harmony >= 93) return null;
  if (S.tight > 0.4) return clean(ADVICE.emptiness(S, H)); // пока камни друг на друге, остальное неважно
  let best: PrincipleId | null = null, loss = 0.12;
  for (const p of PRINCIPLES) { const r = result.scores[p.id]; if (!r.relevant || r.score > 0.72) continue; const l = (1 - r.score) * p.weight * (URGENCY[p.id] ?? 1); if (l > loss) { loss = l; best = p.id; } }
  return best ? clean(ADVICE[best](S, H)) : null;
}
const clean = (a: Advice) => { if (!a.spot) delete a.spot; return a; };
const first = (H: Hints): Spot | undefined => { const p = H.placementHints('tall', 1)[0]; return p && { x: p.x, z: p.z, r: p.r }; };
