// game/journey.ts — мягкий путь первого вечера. Шаги выполняются в любом порядке, ничего не блокируют.
import type { GameSave, Milestone } from '../core/types.ts';
import { triangle, type Composition } from './geometry.ts';

/** Чему игрок научился сам: did.raked — провёл граблями. */
export interface Deeds { raked: boolean }
export type StepId = 'first' | 'three' | 'rake' | 'rings' | 'bush' | 'evening' | 'shishi' | 'neighbors' | 'finish';
interface StepInfo { id: StepId; title: string; text: string; after: string; done?(S: Composition, did: Deeds): boolean }

// done(S, did) проверяется после пересчёта сада (did.raked — игрок сам провёл граблями или попросил расчесать весь сад; стартовый узор и пресет не в счёт); остальные шаги закрываются событиями (см. index.js)
export const STEPS: StepInfo[] = [
  { id: 'first', title: 'Первый камень', text: 'Взять камень и поставить на песок, чуть в стороне от середины.', done: (S) => S.n >= 1, after: 'Камень на месте. Остальные подстроятся под него. Круг вверху показывает гармонию, в нём же советы.' },
  { id: 'three', title: 'Ещё двое', text: 'Добавить два камня пониже, чтобы стороны треугольника вышли разными.', done: (S) => S.n >= 3 && (S.groups.some((g) => g.stones.length >= 3 && triangle(...g.stones) > 0.4) || triangle(...S.byMass) > 0.4), after: 'Трое нашли общий язык. Углы у них разные.' },
  { id: 'rake', title: 'Волны', text: 'Провести граблями длинные ровные линии.', done: (S, did) => did.raked && S.raked >= 0.3, after: 'Песок стал водой.' },
  { id: 'rings', title: 'Кольца', text: 'Обвести камень кольцами: волны у берега острова.', done: (S) => { for (const v of S.rings.values()) if (v >= 0.5) return true; return false; }, after: 'Волна дошла до камня и обошла его.' },
  { id: 'bush', title: 'Немного зелени', text: 'Посадить мох или кустик у подножия камня.', done: (S) => S.bushes > 0, after: 'Камень выглядит так, будто был здесь всегда.' },
  { id: 'evening', title: 'Вечер', text: 'Сменить время суток и дождаться фонарей.', after: 'Фонари зажглись. Тени легли по-другому.' },
  { id: 'shishi', title: 'Стук бамбука', text: 'Ничего не делать несколько секунд и услышать сиси-одоси. Можно и дотронуться до него.', after: 'Бамбук поклонился и стукнул. Так когда-то отпугивали оленей.' },
  { id: 'neighbors', title: 'Соседи', text: 'Покормить карпов или погладить кота на веранде.', after: 'Соседи довольны. По карпам это видно хуже.' },
  { id: 'finish', title: 'Сад завершён', text: 'Дать саду сложиться: гармония от 65. Потом просто посмотреть с веранды.', after: 'Сад завершён. Его можно оставить, продолжить или разровнять.' },
];
export const FINISH_HARMONY = 65;

/** onChange — изменилось то, что стоит сохранить. */
export function createJourney(onDone: (m: Milestone) => void, onChange: () => void = () => {}) {
  const steps = STEPS.map((s) => ({ id: s.id, title: s.title, text: s.text, done: false }));
  const find = (id: StepId) => steps.find((s) => s.id === id)!;
  const J = {
    steps, hidden: false,
    get current() { return steps.find((s) => !s.done) || null; },
    get progress() { let n = 0; for (const s of steps) if (s.done) n++; return n / steps.length; },
    get complete() { return steps.every((s) => s.done); },
    hide() { J.hidden = true; onChange(); }, show() { J.hidden = false; onChange(); },
    restart() { for (const s of steps) s.done = false; J.hidden = false; },
    /** Закрыть шаг; повторно ничего не происходит. */
    mark(id: StepId): boolean { const s = find(id); if (!s || s.done) return false; s.done = true; const src = STEPS.find((a) => a.id === id)!; onDone({ id: 'step:' + id, title: src.title, text: src.after }); onChange(); return true; },
    /** Всё сделано, осталось дождаться гармонии. */
    get awaitsFinish(): boolean { return !find('finish').done && steps.every((s) => s.done || s.id === 'finish'); },
    isDone: (id: StepId): boolean => !!find(id)?.done,
    observe(S: Composition, harmony: number, did: Deeds) {
      for (const s of STEPS) if (s.done && !find(s.id).done && s.done(S, did)) J.mark(s.id);
      if (J.awaitsFinish && harmony >= FINISH_HARMONY) J.mark('finish');
    },
    save: () => ({ done: steps.filter((s) => s.done).map((s) => s.id), hidden: J.hidden }),
    load(o: GameSave['journey']) { const d: string[] = Array.isArray(o?.done) ? o.done : []; for (const s of steps) s.done = d.includes(s.id); J.hidden = !!o?.hidden; },
  };
  return J;
}
