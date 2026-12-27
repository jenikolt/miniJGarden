// game/themes.ts — «темы дня»: необязательные замыслы. check(stones, stats, S?) → 0..1, снимок S можно передать готовым.
import { analyze, smooth, bell, offCenter, triangle, type Composition, type NormStone, type RawStones, type RawStats } from './geometry.ts';
import type { GreenKind, PointXZ } from '../core/types.ts';

export interface Theme { id: string; title: string; jp: string; text: string; hint: string; check(stones?: RawStones, stats?: RawStats | null, S?: Composition | null): number }

const TAU = Math.PI * 2;
const angleTo = (a: PointXZ, b: PointXZ) => Math.atan2(b.z - a.z, b.x - a.x);
const diff = (a: number, b: number) => Math.abs(((a - b + Math.PI * 3) % TAU) - Math.PI);
const dist = (a: PointXZ, b: PointXZ) => Math.hypot(a.x - b.x, a.z - b.z);
const waves = (S: Composition, a = 0.1, b = 0.55) => smooth(a, b, S.raked);
/** Кольцо вокруг конкретного камня. */
const ringOf = (S: Composition, s: NormStone) => smooth(0.1, 0.65, S.rings.get(s.id) || 0);
const hasBush = (s: NormStone, ...kinds: GreenKind[]) => s.bushes.some((b) => b && kinds.includes(b.kind));
/** Насколько камни лежат на одной прямой с равным шагом, 0..1. */
function evenRow(list: NormStone[]) {
  if (list.length < 3) return 0;
  let a = list[0], b = list[1], far = 0;
  for (const p of list) for (const q of list) if (dist(p, q) > far) { far = dist(p, q); a = p; b = q; }
  if (far < 0.5) return 0;
  const ux = (b.x - a.x) / far, uz = (b.z - a.z) / far; let off = 0; const pos = [];
  for (const p of list) { const dx = p.x - a.x, dz = p.z - a.z; off = Math.max(off, Math.abs(dx * uz - dz * ux)); pos.push(dx * ux + dz * uz); }
  pos.sort((p, q) => p - q);
  const step = far / (list.length - 1); let err = 0;
  for (let i = 0; i < pos.length; i++) err = Math.max(err, Math.abs(pos[i] - i * step));
  return (1 - smooth(0.12, 0.5, off)) * (1 - smooth(0.2, 0.7, err / step));
}

const T = (id: string, title: string, jp: string, text: string, hint: string, measure: (S: Composition) => number): Theme => ({ id, title, jp, text, hint, check(stones, stats, S) { const s = S || analyze(stones, stats); const v = measure(s); return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0; } });

export const THEMES = [
  T('islands', 'Острова в тумане', '霧の島', 'Песок — море, камни — острова. Туман добавит воображение.', 'Три отдельные группы камней и много волн между ними.', (S) => {
    if (S.groups.length < 2) return S.n ? 0.15 : 0;
    const g = Math.min(1, S.groups.length / 3) * (1 - 0.5 * smooth(4, 7, S.groups.length));
    let near = 9; for (let i = 0; i < Math.min(3, S.groups.length); i++) for (let j = 0; j < i; j++) near = Math.min(near, dist(S.groups[i], S.groups[j]));
    return g * (0.35 + 0.65 * smooth(1, 2, near)) * (0.45 + 0.55 * waves(S));
  }),
  T('tiger', 'Тигрица переводит тигрят', '虎の子渡し · тора-но ко ватаси', 'Старое имя сада Рёан-дзи. Тигрица переправляет тигрят через реку и ни одного не оставляет без присмотра.', 'Один большой камень и трое заметно меньших следом, цепочкой.', (S) => {
    if (S.n < 2) return 0;
    const mother = S.byMass[0], cubs = S.byMass.filter((s) => s !== mother && s.m < mother.m * 0.62);
    if (!cubs.length) return 0.1;
    let chain = 0, prev = mother, dir = null;
    for (let i = 0; i < 3 && cubs.length; i++) { // каждый следующий — ближайший к предыдущему
      const c = cubs.reduce((a, b) => (dist(b, prev) < dist(a, prev) ? b : a)); cubs.splice(cubs.indexOf(c), 1);
      const gap = dist(prev, c) - prev.r - c.r, a = angleTo(mother, c); if (dir === null) dir = a; chain += bell(-0.1, 0.05, 1.0, 1.8, gap) * (1 - smooth(0.7, 1.5, diff(a, dir))); prev = c;
    }
    return (chain / 3) * (0.75 + 0.25 * waves(S)) * (1 - 0.4 * smooth(6, 11, S.n));
  }),
  T('waterfall', 'Сухой водопад', '枯滝 · карэтаки', 'Вода, которой нет: её показывают высокие камни и песок, расчёсанный как поток.', 'Два высоких камня рядом, низкий у подножия и волны перед ними.', (S) => {
    const tall = S.st.filter((s) => s.h > 0.55).sort((a, b) => b.h - a.h);
    if (!tall.length) return 0;
    let pair = 0, foot = 0;
    for (const t of tall) for (const u of tall) if (t !== u) pair = Math.max(pair, 1 - smooth(0.2, 0.9, dist(t, u) - t.r - u.r));
    for (const s of S.st) if (s.h < 0.5) foot = Math.max(foot, 1 - smooth(0.4, 1.2, dist(s, tall[0]) - s.r - tall[0].r));
    return 0.15 + 0.3 * pair + 0.25 * foot + 0.3 * waves(S) * (0.4 + 0.6 * smooth(0.1, 0.6, S.coherence));
  }),
  T('crane', 'Журавль и черепаха', '鶴亀 · цуру-камэ', 'Пожелание долгой жизни, записанное камнями: журавль стройный, черепаха приземистая.', 'Группа с высоким камнем и группа из одних низких, поодаль друг от друга.', (S) => {
    let best = 0; const top = (g: Composition['groups'][number]) => { let h = 0; for (const s of g.stones) h = Math.max(h, s.h); return h; };
    for (const a of S.groups) for (const b of S.groups) if (a !== b) best = Math.max(best, smooth(0.4, 0.75, top(a)) * (1 - smooth(0.45, 0.7, top(b))) * smooth(0.9, 2, dist(a, b)) * (0.6 + 0.2 * Math.min(1, a.stones.length - 1) + 0.2 * Math.min(1, b.stones.length - 1)));
    return best * (0.75 + 0.25 * waves(S)) * (1 - 0.4 * smooth(3, 6, S.groups.length));
  }),
  T('triad', 'Три камня', '三尊石 · сандзонсэки', 'Высокий посередине, двое пониже рядом. Больше сегодня ничего не нужно.', 'Ровно три камня одной группой, самый высокий — главный.', (S) => {
    if (!S.n) return 0;
    if (S.n !== 3) return S.n < 3 ? 0.3 * S.n / 3 : Math.max(0, 0.3 - 0.05 * (S.n - 3));
    const h = [...S.st].sort((a, b) => b.h - a.h);
    return (S.groups.length === 1 ? 1 : 0.4) * (0.3 + 0.35 * triangle(...S.st) + 0.35 * smooth(0.1, 0.35, (h[0].h - h[1].h) / h[0].h)) * (0.75 + 0.25 * waves(S));
  }),
  T('boat', 'Лодка на глади', '舟石 · фунаиси', 'Один вытянутый камень плывёт в стороне от остальных. Куда, он не говорит.', 'Лежачий или наклонный камень отдельно от группы, вокруг него кольца.', (S) => {
    let best = 0;
    for (const s of S.st) if (s.kind === 'low' || s.kind === 'arch') { let near = 3; for (const o of S.st) if (o !== s) near = Math.min(near, dist(o, s) - o.r - s.r); best = Math.max(best, smooth(0.5, 1.5, near) * (0.4 + 0.3 * ringOf(S, s) + 0.3 * waves(S))); }
    return best * (S.n > 1 ? 1 : 0.7);
  }),
  T('horai', 'Гора Хорай', '蓬莱 · Хорай', 'Остров бессмертных, до которого никто не доплыл. Говорят, там растут сосны.', 'Самый высокий камень с сосной или мхом и полное кольцо волн вокруг.', (S) => {
    if (!S.n) return 0;
    const t = S.st.reduce((a, b) => (b.h > a.h ? b : a));
    return smooth(0.4, 0.8, t.h) * (0.25 + 0.3 * (hasBush(t, 'pine') ? 1 : hasBush(t, 'moss') ? 0.7 : 0) + 0.3 * ringOf(S, t) + 0.15 * waves(S));
  }),
  T('moored', 'Лодки на ночной стоянке', '夜泊石 · ёдомари-иси', 'Камни в ряд, как суда, что ждут утра по дороге к Хорай. Редкий случай, когда строй уместен.', 'Четыре или больше похожих камня одной линией с равным шагом.', (S) => {
    if (S.n < 3) return 0;
    // остальные камни не мешают: ряд ищется среди близких по весу
    let best = 0;
    for (const a of S.byMass) { const like = S.byMass.filter((s) => s.m > a.m * 0.6 && s.m <= a.m * 1.01); if (like.length >= 3) best = Math.max(best, evenRow(like) * (like.length === 3 ? 0.7 : 1)); }
    return best * (0.75 + 0.25 * waves(S));
  }),
  T('shichigosan', 'Семь, пять, три', '七五三 · сити-го-сан', 'Счастливый счёт, по которому устроены несколько старых садов. Всего пятнадцать.', 'Три группы: семь камней, пять и три.', (S) => {
    if (!S.n) return 0;
    const c = S.groups.map((g) => g.stones.length).sort((a, b) => b - a), miss = Math.abs((c[0] || 0) - 7) + Math.abs((c[1] || 0) - 5) + Math.abs((c[2] || 0) - 3) + c.slice(3).reduce((a, b) => a + b, 0);
    return (1 - Math.min(1, miss / 15)) * (0.85 + 0.15 * waves(S));
  }),
  T('moss', 'После дождя', '苔 · кокэ', 'Мох никуда не торопится и поэтому везде успевает.', 'Мох у двух-трёх камней и никакой другой зелени.', (S) => {
    let m = 0, other = 0; for (const s of S.st) { if (hasBush(s, 'moss')) m++; if (hasBush(s, 'azalea', 'fern', 'pine', 'grass')) other++; }
    return Math.min(1, m / 2) * (1 - 0.35 * Math.min(2, other)) * (0.8 + 0.2 * waves(S)) * (S.n > m || S.n <= 3 ? 1 : 0.7);
  }),
  T('one', 'Один камень', '一石 · иссэки', 'Проверка на терпение: поставить один и остановиться.', 'Единственный камень в стороне от середины, кольца и волны.', (S) => (S.n !== 1 ? (S.n ? 0.1 : 0) : (0.4 + 0.6 * smooth(0.1, 0.32, offCenter(S.lead.x, S.lead.z))) * (0.35 + 0.35 * waves(S) + 0.3 * ringOf(S, S.lead)))),
  T('blank', 'Пустой двор', '空庭 · кутэй', 'Ни одного камня. Есть храмовые дворы, где только расчёсанный песок, и им хватает.', 'Убрать камни и провести ровные линии по всему песку.', (S) => (S.n ? 0 : waves(S, 0.2, 0.75) * (0.4 + 0.6 * smooth(0.2, 0.75, S.coherence)))),
];
export const THEME_DONE = 0.75;
