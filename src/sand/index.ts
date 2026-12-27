// sand/index.ts — песчаный сад целиком и единственный владелец действий игрока над ним.
// Правила: одно действие — одна отмена; новое действие сначала мгновенно доводит автоматический узор до конца;
// отмена и сброс останавливают всё, что ещё не доиграло.
import type { Ctx, GameSave, GreenData, GreenKind, HandTool, Pattern, Preset, SandSnapshot, Stone, StoneData } from '../core/types.ts';
import * as THREE from 'three';
import { SandField } from './field.ts';
import { createSurface, createDust } from './surface.ts';
import { createStones } from './stones.ts';
import { createTools } from './tools.ts';
import { readGarden, writeGarden, messageOf } from './storage.ts';

const SAVE_DELAY = 1.5, RETRY_DELAY = 15; // с: пауза перед записью; повтор после ошибки

export type SandPart = ReturnType<typeof createSand>;
/** Камень пресета, который ждёт своей очереди. */
interface Queued { s: StoneData; t: number; done: boolean }

export function createSand(ctx: Ctx) {
  const { bus } = ctx, group = new THREE.Group(); group.name = 'sand';
  const field = new SandField({ cellsPerMeter: ctx.quality.mobile ? 68 : 88 });
  const dust = createDust(ctx), mesh = createSurface(ctx, field), stones = createStones(ctx, field, dust), tools = createTools(ctx, field, stones, dust);
  group.add(mesh, stones.group, tools.group, dust.points);

  // ---- снимки и отмена ----
  const history: SandSnapshot[] = [], historyMax = ctx.quality.mobile ? 10 : 20;
  const historyChanged = () => bus.emit('sand:history', { n: history.length });
  const snap = (): SandSnapshot => ({ sand: field.snapshot(), stones: stones.save(), rings: stones.list.map((s) => [s.id, s.ringN || 0, s.ringX, s.ringZ]) });
  function put(s: SandSnapshot) {
    cancelAuto(); tools.abort(); stones.clear();
    s.stones.forEach((d) => stones.add(d)); field.restore(s.sand);
    for (const [id, n, x, z] of s.rings || []) { const st = stones.list.find((q) => q.id === id); if (st) Object.assign(st, { ringN: n, ringX: x, ringZ: z }); }
  }

  // ---- автоматическая работа: камни пресета опускаются по одному, затем узор ----
  let queue: Queued[] | null = null, after: Preset['rake'] | null = null;
  function cancelAuto() { queue = after = null; tools.cancel(); }
  function rakeAfter() { const p = after; queue = after = null; if (p && p.type !== 'none') tools.whole(p.type, p.angle || 0, { source: 'preset' }); }
  function finishAuto() {
    if (queue) { for (const q of queue) if (!q.done) { const st = stones.add(q.s); if (st) field.imprint(st, 0.25); } rakeAfter(); }
    tools.finish();
  }
  function runQueue(dt: number) {
    if (!queue) return;
    for (const q of queue) if (!q.done && (q.t -= dt) <= 0) { q.done = true; const st = stones.add(q.s, true); if (st) { st.y = 0.5; stones.drop(st); } }
    if (queue.every((q) => q.done) && stones.list.every((s) => s.state === 'rest')) rakeAfter();
  }

  // ---- сохранение: rev растёт с каждым изменением, savedRev — что точно лежит в базе ----
  let rev = 0, savedRev = 0, saveT = -1, writing = 0, unreadable = false, broken = false;
  async function save() {
    const r = rev; writing++;
    try {
      await writeGarden({ ...snap(), ...api.extra?.() }, unreadable);
      unreadable = false; savedRev = Math.max(savedRev, r);
      if (broken) { broken = false; bus.emit('save:ok'); }
    } catch (e) {
      console.warn('[save]', messageOf(e)); if (rev !== savedRev) saveT = Math.max(saveT, RETRY_DELAY);
      if (!broken) { broken = true; bus.emit('save:error'); }
    } finally { writing--; }
  }

  function checkpoint() { finishAuto(); history.push(snap()); if (history.length > historyMax) history.shift(); historyChanged(); }
  /** Изменить лежащий камень одной командой. */
  function edit(st: Stone, change: () => void) { checkpoint(); change(); ctx.shadowsDirty = true; bus.emit('stone:edit', { id: st.id }); api.touch(); }

  const api = {
    group, field, mesh, stones: stones.list, ops: stones, tools,
    stats: () => field.stats(stones.list),
    /** Есть ли ещё незаконченная автоматическая работа. */
    get busy() { return !!queue || tools.busy(); },

    /** Что добавить к записи сада: прогресс игрока. */
    extra: undefined as (() => { game?: GameSave }) | undefined,

    // ---- команды игрока ----
    beginStroke(tool: HandTool, x: number, z: number) { checkpoint(); tools.begin(tool, x, z); },
    /** Касание без движения песок не меняет, поэтому и точки отмены не оставляет. */
    endStroke() { if (tools.end() > 0) api.touch(); else { history.pop(); historyChanged(); } },
    liftStone(st: Stone) { checkpoint(); stones.lift(st); },
    /** Новый камень сразу в руке; null — места больше нет. */
    newStone(data: StoneData): Stone | null {
      if (stones.full) return null;
      checkpoint(); const st = stones.add(data, true); if (!st) return null; bus.emit('stone:lift', { size: st.size, x: st.x, z: st.z, id: st.id }); return st;
    },
    releaseStone(st: Stone, out = false) {
      if (out) { stones.remove(st); bus.emit('stone:remove', { id: st.id }); } else stones.drop(st);
      api.touch();
    },
    /** Прервать начатое действие: вернуть сад к его точке отмены. */
    rollback() { const s = history.pop(); if (!s) return; put(s); historyChanged(); },
    /** Камень в руке поворачивается в счёт переноса; join — продолжение того же поворота. */
    turnStone(st: Stone, angle: number, join = false) {
      if (st.state !== 'held' && !join) checkpoint();
      st.rot += angle; stones.pose(st); ctx.shadowsDirty = true; field.statsDirty = true; bus.emit('stone:edit', { id: st.id }); api.touch();
    },
    scaleStone(st: Stone, k: number) { edit(st, () => { st.scale = Math.min(1.6, Math.max(0.55, st.scale * k)); stones.resize(st); stones.setBushes(st); field.statsDirty = true; }); },
    clearGreens(st: Stone) { edit(st, () => stones.clearBushes(st)); },
    removeStone(st: Stone) { checkpoint(); stones.remove(st); bus.emit('stone:remove', { id: st.id }); api.touch(); },
    plant(st: Stone, kind: GreenKind, data: Partial<GreenData>) { checkpoint(); stones.addBush(st, kind, { ...data, fresh: true }); bus.emit('bush:place', { kind, x: st.x, z: st.z, stoneId: st.id }); api.touch(); },
    ringStone(st: Stone): number { checkpoint(); const n = tools.ring(st); api.touch(); return n; },
    rakeAll(type: Pattern) { checkpoint(); tools.whole(type, 0, { source: 'whole' }); api.touch(); },
    reset() { checkpoint(); stones.clear(); tools.whole('none', 0, { rings: false, source: 'reset' }); bus.emit('garden:reset'); api.touch(); },
    preset(p: Preset) {
      checkpoint(); stones.clear(); field.flat();
      queue = p.stones.map((s, i) => ({ s, t: 0.25 + i * 0.16, done: false })); after = p.rake; api.touch();
    },
    undo(): boolean { const s = history.pop(); if (!s) return false; put(s); api.touch(); historyChanged(); return true; },
    get canUndo() { return history.length > 0; },
    /** Стартовый узор нового двора: не действие игрока, не сохраняется и не отменяется. */
    welcome() { tools.whole('straight', 0, { rings: false, source: 'start' }); },

    // ---- запись ----
    /** Есть что сохранить: сад или прогресс изменились. */
    touch() { rev++; saveT = SAVE_DELAY; },
    async load() { const r = await readGarden(); if (r.status === 'ok') put(r.data); unreadable = r.status === 'error'; return r; },
    save,
    get pendingSave() { return rev !== savedRev; },
    /** Страница уходит: довести узор и записать, не дожидаясь паузы. */
    saveNow() { if (rev === savedRev) return; finishAuto(); saveT = -1; save(); },

    update(dt: number) {
      runQueue(dt);
      const raking = tools.update(dt), moving = stones.update(dt), busy = raking || moving || !!queue;
      field.settle(ctx.quality.mobile ? 20000 : 45000); field.upload(); dust.update(dt);
      if (busy) ctx.poke?.(); // держим полный FPS, пока что-то движется
      if (saveT > 0 && !busy && !ctx.QA && (saveT -= dt) <= 0) { if (writing) saveT = 0.3; else save(); }
    },
  };
  return api;
}
