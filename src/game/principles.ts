// game/principles.ts — принципы сада камней: тексты и мягкие оценки 0..1, сводная гармония.
import { smooth, bell, clamp, triangle, symmetry, offCenter, overlap, voidScore, VIEW, type Composition } from './geometry.ts';

/** Принцип: тексты и мера. null — говорить об этом ещё рано. */
export interface Principle { id: PrincipleId; title: string; jp: string; weight: number; short: string; long: string; measure(S: Composition): number | null }
export type PrincipleId = 'odd' | 'triangle' | 'asymmetry' | 'emptiness' | 'lead' | 'place' | 'depth' | 'heights' | 'kinship' | 'samon' | 'kanso' | 'green';
export interface Measured { harmony: number; scores: Record<PrincipleId, { score: number; relevant: boolean }> }

const odd = (n: number) => n % 2 === 1;
const heaviest = <T>(list: T[]): [T, T, T] => [list[0]!, list[1]!, list[2]!];

// measure(S) → 0..1 или null, если говорить об этом ещё рано (тогда принцип не влияет на гармонию)
export const PRINCIPLES: Principle[] = [
  {
    id: 'odd', title: 'Нечётность', jp: '奇数 · кисуу', weight: 1.0,
    short: 'Камней — три, пять, семь: чётное легко распадается на пары.',
    long: 'Нечётное число труднее разделить поровну, поэтому взгляд не останавливается и ходит между камнями. В Рёан-дзи камней пятнадцать, стоят они группами по пять, два, три, два и три: чётная группа не ошибка, если в целом счёт остался нечётным.',
    measure: (S) => { if (!S.n) return null; const g = S.groups; return (odd(S.n) ? 0.8 : 0.12) + 0.2 * Math.max(odd(g.length) ? 1 : 0, g.filter((a) => odd(a.stones.length)).length / g.length); },
  },
  {
    id: 'triangle', title: 'Неравный треугольник', jp: '三尊石 · сандзон', weight: 1.3,
    short: 'Три камня — вершины треугольника с разными сторонами.',
    long: 'Самая известная группа — сандзон-сэки: высокий камень посередине и два пониже по бокам, как в буддийской триаде. Стороны делают разными: равносторонний треугольник застывает, вытянутый в линию исчезает. Так же можно смотреть и на три группы сразу. В икебане эту тройку высот называют «небо, земля, человек» — тэн-ти-дзин.',
    measure: (S) => {
      if (S.n < 3) return null;
      let sum = 0, w = 0;
      for (const g of S.groups) if (g.stones.length >= 3) { sum += triangle(...heaviest(g.stones)) * g.m; w += g.m; }
      if (S.groups.length >= 3) { const c = heaviest(S.groups), m = (c[0].m + c[1].m + c[2].m) * (w ? 0.4 : 1); sum += triangle(...c) * m; w += m; }
      return w ? sum / w : triangle(...heaviest(S.byMass));
    },
  },
  {
    id: 'asymmetry', title: 'Асимметрия', jp: '不均斉 · фукинсэй', weight: 1.1,
    short: 'Равновесие без зеркала и без строя.',
    long: 'Ось симметрии сообщает всё сразу, и смотреть дальше незачем. Поэтому тяжёлый камень уравновешивают не таким же напротив, а малым поодаль или пустым местом. Ровный ряд — тоже симметрия, только вытянутая.',
    measure: (S) => (S.n < 3 ? null : 1 - symmetry(S.st)),
  },
  {
    id: 'emptiness', title: 'Пустота', jp: '余白の美 · ёхаку-но би', weight: 1.1,
    short: 'Незанятый песок — часть картины, а не остаток.',
    long: 'Ёхаку-но би — красота оставленного белым поля, понятие из живописи тушью. Промежуток между вещами называют ма. Хорошо, когда на песке есть большое спокойное место, а камни внутри группы стоят близко, но не громоздятся.',
    measure: (S) => (S.n ? voidScore(S.empty.r) * (1 - 0.7 * smooth(0.16, 0.34, S.cover)) * (1 - 0.75 * S.tight) : null),
  },
  {
    id: 'lead', title: 'Главный и спутники', jp: '主石・添石 · сюсэки, соэиси', weight: 1.1,
    short: 'Один камень ведёт, остальные отзываются.',
    long: 'Сначала ставят главный камень, сюсэки, потом подбирают к нему спутников, соэиси. «Сакутэйки», трактат о садах XI века, советует ставить следующие камни так, как просит первый. Ведущий заметно крупнее остальных, спутники держатся рядом.',
    measure: (S) => {
      if (S.n < 2) return null;
      const lead = smooth(0.95, 1.55, S.byMass[0].m / S.byMass[1].m);
      let inner = 0, k = 0, together = 0;
      for (const g of S.groups) if (g.stones.length > 1) { inner += smooth(0.95, 1.4, g.stones[0].m / g.stones[1].m); k++; together += g.stones.length; }
      const near = smooth(0.15, 0.7, together / S.n);
      // несколько хороших групп могут спорить между собой, если внутри каждой есть старший
      return 0.45 * Math.max(lead, k > 1 ? 0.75 * (inner / k) : 0) + 0.25 * (k ? inner / k : lead * 0.5) + 0.3 * near;
    },
  },
  {
    id: 'place', title: 'В стороне от середины', jp: '中心を外す · тюсин-о хадзусу', weight: 0.9,
    short: 'Не в самом центре и не вплотную к краю.',
    long: 'Камень в середине прямоугольника превращает сад в мишень, а камень у самой каймы будто собрался уйти. Главному удобно примерно на трети длины и ширины. Песку между камнем и краем тоже нужно место, чтобы прошли грабли.',
    measure: (S) => { if (!S.n) return null; const far = offCenter(S.cx, S.cz); return smooth(0.06, 0.3, offCenter(S.lead.x, S.lead.z)) * (0.25 + 0.75 * S.edge) * (1 - 0.45 * smooth(0.6, 1.0, far)); },
  },
  {
    id: 'depth', title: 'Глубина', jp: '奥行き · окуюки', weight: 0.8,
    short: 'С веранды видно ближнее, дальнее и то, что за ним.',
    long: 'Сад рассчитан на взгляд с веранды. Камни ставят на разном удалении и дают ближнему немного прикрыть дальний: недосказанное кажется больше. Приём «то видно, то скрыто» называется миэ-гакурэ. В Рёан-дзи, где ни сядь на веранде, хотя бы одного из пятнадцати камней обычно не видно.',
    measure: (S) => {
      if (S.n < 2) return null;
      let a = 99, b = 0, ov = 0;
      for (let i = 0; i < S.n; i++) {
        const p = S.st[i], d = p.z - VIEW.z; a = Math.min(a, d); b = Math.max(b, d);
        for (let j = 0; j < i; j++) ov = Math.max(ov, bell(0, 0.2, 0.8, 1.05, overlap(p, S.st[j])) * smooth(0.1, 0.5, Math.abs(p.z - S.st[j].z)));
      }
      return 0.65 * smooth(0.2, 1.1, b - a) + 0.35 * ov;
    },
  },
  {
    id: 'heights', title: 'Разная высота', jp: '高低 · котэй', weight: 0.9,
    short: 'Высокое, среднее и низкое — хотя бы по одному.',
    long: 'Стоячие камни тянут взгляд вверх, лежачие успокаивают, плоские почти уходят в песок. Когда высоты разные, даже три камня выглядят как даль с горами. Когда одинаковые — как забор.',
    measure: (S) => {
      if (S.n < 2) return null;
      let lo = 99, hi = 0; for (const s of S.st) { lo = Math.min(lo, s.h); hi = Math.max(hi, s.h); }
      const range = smooth(0.15, 0.55, (hi - lo) / hi);
      if (S.n < 3) return range;
      let mid = 0; for (const s of S.st) mid = Math.max(mid, smooth(0.04, 0.16, (hi - s.h) / hi) * smooth(0.04, 0.16, (s.h - lo) / hi)); // есть ли промежуточная ступень
      return 0.6 * range + 0.4 * mid;
    },
  },
  {
    id: 'kinship', title: 'Общее движение', jp: '気勢 · кисэй', weight: 0.5,
    short: 'Лежачие и наклонные камни смотрят в одну сторону.',
    long: 'У камня есть кисэй — направление, в котором он будто движется. В «Сакутэйки» сказано просто: если есть убегающие камни, нужны и догоняющие; если есть наклонившиеся — нужны поддерживающие. Согласие направлений собирает группу лучше, чем одинаковый цвет.',
    measure: (S) => {
      let c = 0, s = 0, w = 0, k = 0;
      for (const p of S.st) if (p.kind === 'low' || p.kind === 'flat' || p.kind === 'arch') { c += Math.cos(2 * p.rot) * p.r; s += Math.sin(2 * p.rot) * p.r; w += p.r; k++; }
      return k < 2 ? null : 0.25 + 0.75 * smooth(0.15, 0.75, Math.hypot(c, s) / w);
    },
  },
  {
    id: 'samon', title: 'Узор на песке', jp: '砂紋 · самон', weight: 1.7,
    short: 'Ровные волны вдоль и кольца вокруг камней.',
    long: 'Песок здесь — вода. Параллельные борозды читаются как спокойная гладь, кольца вокруг камней — как волны у берегов острова. Сначала обводят камни, потом ведут длинные прямые и подводят их к кольцам. Узор недолговечен, в храмах его обновляют регулярно, и это тоже часть сада.',
    measure: (S) => {
      const waves = smooth(0.08, 0.6, S.raked) * (0.5 + 0.5 * smooth(0.15, 0.75, S.coherence));
      return S.n ? 0.68 * waves + 0.32 * smooth(0.08, 0.7, S.ring) : waves;
    },
  },
  {
    id: 'kanso', title: 'Простота', jp: '簡素 · кансо', weight: 0.6,
    short: 'Не больше пятнадцати камней, и каждый нужен.',
    long: 'Кансо — простота, из которой убрано лишнее. Проверка несложная: мысленно убрать камень. Если ничего не изменилось, он был не нужен. Пятнадцати хватило на весь сад Рёан-дзи, а он в пять раз больше этого.',
    measure: (S) => (S.n ? (1 - 0.9 * smooth(13, 24, S.n)) * (1 - 0.6 * smooth(0.2, 0.4, S.cover)) * (1 - 0.7 * S.tight) : null),
  },
  {
    id: 'green', title: 'Немного зелени', jp: '苔 · кокэ', weight: 0.5,
    short: 'Мох или кустик у некоторых камней, не у всех.',
    long: 'В сухом саду зелени мало: полоска мха у подножия, иногда стриженая азалия. Она показывает возраст камня и смягчает границу с песком. Можно обойтись совсем без неё. А если озеленить каждый камень, получится клумба, тоже хорошая вещь, но другая.',
    measure: (S) => {
      if (!S.n) return null;
      if (!S.bushes) return 0.45;
      const share = S.green / S.n, small = S.n <= 2 ? 1 : 1 - 0.55 * smooth(0.6, 1, share);
      return Math.max(0.1, (0.45 + 0.55 * smooth(0, 0.2, share)) * small * (1 - 0.35 * smooth(2, 4.5, S.bushKinds.size)) * (1 - 0.6 * smooth(1.8, 4, S.bushes / S.green)));
    },
  },
];
export const PRINCIPLE_BY_ID = Object.fromEntries(PRINCIPLES.map((p) => [p.id, p]));
export const ON_AT = 0.66, OFF_AT = 0.56; // гистерезис «принцип соблюдён»

const COMPLETE = [0, 0.36, 0.62, 0.77, 0.86, 0.94, 0.97, 1]; // мало камней — картина ещё не закончена

export function measureAll(S: Composition): Measured {
  const scores = {} as Measured['scores']; let sum = 0, w = 0;
  for (const p of PRINCIPLES) {
    const v = p.measure(S);
    scores[p.id] = { score: v === null ? 0 : clamp(v), relevant: v !== null };
    if (v !== null) { sum += clamp(v) * p.weight; w += p.weight; }
  }
  const samon = scores.samon.score;
  if (!S.n) return { harmony: Math.round(30 * samon), scores }; // пустой расчёсанный песок — уже начало
  let full = COMPLETE[Math.min(S.n, 7)];
  if (S.n >= 3) full += (1 - full) * 0.7 * samon * samon; // законченный узор завершает и малую композицию
  const mean = sum / w;
  // S-кривая: случайный разброс даёт ~0.75 среднего, продуманная композиция — от 0.85; растягиваем именно этот участок
  const curve = 0.7 / (1 + Math.exp(-13 * (mean - 0.77))) / 0.93 + 0.3 * mean;
  return { harmony: Math.round(100 * clamp(curve * full * (1 - 0.35 * S.tight))), scores };
}
