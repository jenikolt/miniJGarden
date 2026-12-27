// game/index.ts — «игровой опыт»: гармония, подсказки, путь первого вечера, темы дня, трёхстишия.
// Чистая логика без three. Интерфейс и песок — у ведущего, связь через ctx.parts.sand и шину.
import { pondSDF } from '../core/layout.ts';
import { analyze, signature, type Composition, type RawStones, type RawStats } from './geometry.ts';
import { PRINCIPLES, type PrincipleId, measureAll, ON_AT, OFF_AT } from './principles.ts';
import { createHints, adviseOn, type Advice } from './hints.ts';
import { createJourney } from './journey.ts';
import { type Theme, THEMES, THEME_DONE } from './themes.ts';
import type { Bus, BusEvent, Env, GameSave, Milestone } from '../core/types.ts';
import { KOANS } from './koans.ts';
import { content, harmonyLevel } from './content.ts';

const SETTLE = 0.4, POLL = 2.5, IDLE_LISTEN = 7;  // с: пауза перед пересчётом; опрос; тишина для сиси-одоси
const KOAN_GAP = 150, KOAN_IDLE = 25, NOTE_GAP = 7.5, RAKE_MIN = 0.5; // с: между трёхстишиями; покой перед ними; между сообщениями; м граблями, чтобы это стало штрихом

/** Правилам хватает малого, поэтому они проверяются в node без сцены. */
export interface GameContext { bus?: Bus; env?: Pick<Env, 'lantern' | 'night'>; parts?: { sand?: { stones?: RawStones; stats?(): RawStats | undefined } } }
export type Game = ReturnType<typeof createGame>;
export interface PrincipleView { id: PrincipleId; title: string; jp: string; short: string; long: string; score: number; relevant: boolean; on: boolean }
export interface Evaluation { harmony: number; level: string; principles: PrincipleView[]; hint: Advice | null }
type HarmonyMark = 'harmony70' | 'harmony90';
interface GameState { harmony: number; level: string; bestHarmony: number; theme: string | null; themesDone: string[]; koansSeen: string[]; reached: string[]; hintsOn: boolean }

export function createGame(ctx: GameContext) {
  const bus: Bus = ctx.bus || { on: () => () => {}, emit() {} };
  const sandStones = () => ctx.parts?.sand?.stones;
  const sandStats = () => { try { return ctx.parts?.sand?.stats?.(); } catch { return undefined; } };
  const hints = createHints(sandStones);

  const state: GameState = { harmony: 0, level: harmonyLevel(0), bestHarmony: 0, theme: null, themesDone: [], koansSeen: [], reached: [], hintsOn: true };
  const on = {} as Record<PrincipleId, boolean>; for (const p of PRINCIPLES) on[p.id] = false;
  let time = 0, dirty = 0.1, poll = 0, idle = 0, sig: number | null = null, cached: Evaluation | null = null, S: Composition | null = null, quiet = true; // quiet — первый пересчёт без событий
  const did = { raked: false }; let rakeLen = 0;
  let koanWait = 60, context = 'any', koanDue: { tag: string; t: number } | null = null, noteWait = 0;
  const notes: Milestone[] = []; // очередь вех, чтобы не сыпались разом

  const note = (m: Milestone) => notes.push(m);
  const changed = () => bus.emit('game:progress'); // прогресс стоит записать, даже если песок не трогали
  // Последним шагом может оказаться событие (кот, фонари, бамбук): после любого шага финал проверяется заново
  const journey = createJourney((m) => { note(m); if (m.id !== 'step:finish') dirty = dirty || SETTLE; if (m.id === 'step:finish') { askKoan('done', 7); if (!state.theme) state.theme = themes.ofDay().id; } }, changed);

  const inHand = () => { const l = sandStones(); if (Array.isArray(l)) for (const s of l) if (s?.state === 'held') return true; return false; };

  // ---- темы дня ----
  const themes = {
    list: THEMES,
    /** Тема по календарному дню; ещё не сделанные — в первую очередь. */
    ofDay(date = new Date()) { const day = Math.floor((date.getTime() - date.getTimezoneOffset() * 60000) / 864e5), left = THEMES.filter((t) => !state.themesDone.includes(t.id)), pool = left.length ? left : THEMES; return pool[((day % pool.length) + pool.length) % pool.length]; },
    get current(): Theme | null { return THEMES.find((t) => t.id === state.theme) || null; },
    /** 0..1 — насколько читается выбранный замысел. */
    progress() { const t = themes.current; if (!t) return 0; evaluate(); return t.check(null, null, S); },
    next() { const i = THEMES.findIndex((t) => t.id === state.theme); state.theme = THEMES[(i + 1) % THEMES.length].id; dirty = SETTLE; changed(); return themes.current; },
    choose(id: string) { state.theme = THEMES.some((t) => t.id === id) ? id : null; dirty = SETTLE; changed(); return themes.current; },
  };

  // ---- гармония ----
  function evaluate(): Evaluation {
    const stones = sandStones(), stats = sandStats(), s = signature(stones, stats);
    if (cached && s === sig) return cached;
    sig = s; S = analyze(stones, stats);
    const m = measureAll(S);
    const principles = PRINCIPLES.map((p) => {
      const r = m.scores[p.id];
      on[p.id] = r.relevant && r.score >= (on[p.id] ? OFF_AT : ON_AT);
      return { id: p.id, title: p.title, jp: p.jp, short: p.short, long: p.long, score: r.score, relevant: r.relevant, on: on[p.id] };
    });
    cached = { harmony: m.harmony, level: harmonyLevel(m.harmony), principles, hint: adviseOn(S, m, hints) };
    state.harmony = m.harmony; state.level = cached.level; state.bestHarmony = Math.max(state.bestHarmony, m.harmony);
    return cached;
  }
  const told = {} as Record<PrincipleId, boolean>; for (const p of PRINCIPLES) told[p.id] = false; // о чём уже сообщили шине
  function settle() {
    const e = evaluate(); if (!S) return;
    for (const p of e.principles) if (told[p.id] !== p.on) { told[p.id] = p.on; if (!quiet) bus.emit('game:principle', { id: p.id, on: p.on, title: p.title }); }
    if (!quiet) {
      journey.observe(S, e.harmony, did);
      for (const [at, id] of [[70, 'harmony70'], [90, 'harmony90']] as [number, HarmonyMark][]) if (S.n && e.harmony >= at && !state.reached.includes(id)) { state.reached.push(id); changed(); note({ id, ...content.milestones[id] }); }
      const t = themes.current;
      if (t && !state.themesDone.includes(t.id) && t.check(null, null, S) >= THEME_DONE) { state.themesDone.push(t.id); changed(); note({ id: 'theme:' + t.id, title: t.title, text: content.themeDone + ' ' + t.text }); }
    } else if (journey.awaitsFinish) dirty = SETTLE; // загружен сад, где не хватало только финала
    quiet = false;
  }

  // ---- трёхстишия ----
  function pickKoan(tag: string): string {
    const fresh = (k: (typeof KOANS)[number]) => !state.koansSeen.includes(k.text);
    let pool = KOANS.filter((k) => k.when.includes(tag) && fresh(k));
    if (!pool.length) pool = KOANS.filter((k) => k.when.includes('any') && fresh(k));
    if (!pool.length) { state.koansSeen.length = 0; pool = KOANS.filter((k) => k.when.includes(tag)); if (!pool.length) pool = KOANS; }
    const k = pool[Math.floor(Math.random() * pool.length)];
    state.koansSeen.push(k.text); changed();
    return k.text;
  }
  function askKoan(tag: string, delay: number) { koanDue = { tag, t: delay }; }

  // ---- шина ----
  const act = (tag?: string) => () => { idle = 0; dirty = SETTLE; if (tag) context = tag; };
  bus.on('stone:lift', () => { idle = 0; });
  bus.on('stone:place', act('stone')); bus.on('bush:place', act('bush')); 
  bus.on('sand:end', (e) => { idle = 0; dirty = SETTLE; context = 'rake';
    if (e?.tool !== 'rake5' && e?.tool !== 'rake3') return;
    if (e.source === 'hand') { rakeLen += e.length || 0; if (rakeLen >= RAKE_MIN) did.raked = true; } else if (e.source === 'whole') did.raked = true; // «весь сад» по кнопке тоже считается
  });
  for (const t of ['stone:remove', 'stone:edit', 'sand:history'] satisfies BusEvent[]) bus.on(t, act());
  bus.on('stone:select', () => { idle = 0; }); bus.on('stone:bump', () => { idle = 0; });
  bus.on('sand:rake', () => { idle = 0; });
  bus.on('garden:reset', () => { idle = 0; dirty = SETTLE; context = 'reset'; for (const { id } of PRINCIPLES) { told[id] = false; on[id] = false; } if (time > 60) askKoan('reset', 4); });
  bus.on('lanterns:on', () => { if (!time) return; context = 'evening'; journey.mark('evening'); });
  bus.on('wind:gust', (e) => { if (e?.power > 0.8 && idle > 10) context = 'wind'; });
  bus.on('cat:purr', () => { context = 'cat'; });
  bus.on('shishi:knock', () => { if (idle >= IDLE_LISTEN && time > IDLE_LISTEN) { if (journey.isDone('first')) journey.mark('shishi'); context = 'water'; } });
  bus.on('pointer:tap', (e) => {
    idle = 0;
    let o = e?.object, a = null; while (o && !a) { a = o.userData?.action || null; o = o.parent; }
    const x = e?.x ?? e?.point?.x, z = e?.z ?? e?.point?.z;
    if (a === 'shishi') journey.mark('shishi');
    else if (a === 'cat' || a === 'koi' || (!a && Number.isFinite(x) && Number.isFinite(z) && pondSDF(x, z) < 0)) { journey.mark('neighbors'); context = a === 'cat' ? 'cat' : 'water'; }
  });

  return {
    evaluate, state, journey, themes, content,
    placementHints: hints.placementHints, scoreAt: hints.scoreAt,
    /** Трёхстишие по просьбе (кнопка); помечается как увиденное. */
    koan(tag = context) { koanWait = KOAN_GAP; return pickKoan(tag); },
    update(dt: number) {
      time += dt; idle += dt; poll += dt; koanWait -= dt; noteWait -= dt;
      if (poll >= POLL) { poll = 0; if (!dirty && signature(sandStones(), sandStats()) !== sig) dirty = SETTLE; } // отмена, загрузка и прочее без событий
      if (dirty > 0 && (dirty -= dt) <= 0) { if (inHand()) dirty = SETTLE; else { dirty = 0; settle(); } } // пока камень в руке, ничего не объявляем
      if ((ctx.env?.lantern ?? 0) > 0.5 && time > 2 && !journey.isDone('evening') && journey.isDone('first')) journey.mark('evening');
      if (noteWait <= 0) { const m = notes.shift(); if (m) { noteWait = NOTE_GAP; bus.emit('game:milestone', m); } }
      if (koanDue && (koanDue.t -= dt) <= 0) { bus.emit('game:koan', { text: pickKoan(koanDue.tag) }); koanDue = null; koanWait = KOAN_GAP; } else if (koanWait <= 0 && idle >= KOAN_IDLE && !notes.length) {
        const night = (ctx.env?.night ?? 0) > 0.7 && Math.random() < 0.5;
        bus.emit('game:koan', { text: pickKoan(night ? 'night' : S && !S.n ? 'empty' : context) }); koanWait = KOAN_GAP + Math.random() * 90; context = 'any';
      }
    },
    serialize: (): GameSave => ({ v: 1, journey: journey.save(), theme: state.theme, themesDone: [...state.themesDone], koansSeen: [...state.koansSeen], reached: [...state.reached], bestHarmony: state.bestHarmony, hintsOn: state.hintsOn }),
    restore(o: GameSave | null | undefined): boolean {
      if (!o || typeof o !== 'object') return false;
      const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
      journey.load(o.journey); state.theme = THEMES.some((t) => t.id === o.theme) ? o.theme ?? null : null;
      state.themesDone = list(o.themesDone); state.koansSeen = list(o.koansSeen); state.reached = list(o.reached);
      state.bestHarmony = typeof o.bestHarmony === 'number' && Number.isFinite(o.bestHarmony) ? o.bestHarmony : 0; state.hintsOn = o.hintsOn !== false;
      quiet = true; dirty = 0.1; notes.length = 0; koanDue = null; // загруженный сад не празднует заново
      return true;
    },
  };
}
