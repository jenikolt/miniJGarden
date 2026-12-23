// sand/index.js — песчаный сад целиком: поле, камни, инструменты, отмена, сохранение.
import * as THREE from 'three';
import { SAND } from '../core/layout.js';
import { SandField } from './field.js';
import { createSurface, createDust } from './surface.js';
import { createStones, KIND_SIZE } from './stones.js';
import { createTools } from './tools.js';

const DB = 'miniJGarden', STORE = 'garden';
function idb(mode, fn) {
  return new Promise((ok, fail) => {
    const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onerror = () => fail(r.error);
    r.onsuccess = () => { const db = r.result, tx = db.transaction(STORE, mode), q = fn(tx.objectStore(STORE)); tx.oncomplete = () => { ok(q.result); db.close(); }; tx.onerror = tx.onabort = () => { fail(tx.error); db.close(); }; };
  });
}

export function createSand(ctx) {
  const group = new THREE.Group(); group.name = 'sand';
  const field = new SandField({ cellsPerMeter: ctx.quality.mobile ? 68 : 88 });
  const dust = createDust(ctx), mesh = createSurface(ctx, field), stones = createStones(ctx, field, dust), tools = createTools(ctx, field, stones, dust);
  group.add(mesh, stones.group, tools.group, dust.points);
  const undo = []; let saveT = -1, saving = false;

  const snap = () => ({ sand: field.snapshot(), stones: stones.save(), rings: stones.list.map((s) => [s.id, s.ringN || 0, s.ringX, s.ringZ]) });
  function put(s) {
    tools.cancel(); stones.clear(); s.stones.forEach((d) => stones.add(d)); field.restore(s.sand);
    for (const [id, n, x, z] of s.rings || []) { const st = stones.list.find((q) => q.id === id); if (st) Object.assign(st, { ringN: n, ringX: x, ringZ: z }); }
  }
  const api = {
    group, field, mesh, stones: stones.list, ops: stones, tools, KIND_SIZE,
    stats: () => field.stats(stones.list),
    /** Запомнить состояние перед действием. */
    checkpoint() { undo.push(snap()); if (undo.length > (ctx.quality.mobile ? 10 : 20)) undo.shift(); ctx.bus.emit('sand:history', { n: undo.length }); },
    undo() { const s = undo.pop(); if (!s) return false; put(s); api.touch(); ctx.bus.emit('sand:history', { n: undo.length }); return true; },
    get canUndo() { return undo.length > 0; },
    touch() { saveT = 1.5; },
    reset() { api.checkpoint(); tools.cancel(); stones.clear(); tools.whole('none', 0, false); ctx.bus.emit('garden:reset'); api.touch(); },
    /** Готовая композиция: камни опускаются по одному, затем узор. */
    preset(p) {
      api.checkpoint(); tools.cancel(); stones.clear(); field.flat(); api.queue = p.stones.map((s, i) => ({ s, t: 0.25 + i * 0.16 })); api.after = p.rake; api.touch();
    },
    async load() { try { const s = await idb('readonly', (o) => o.get('current')); if (s?.sand) { put(s); return s; } } catch (e) { console.warn('[save]', e?.message); } return null; },
    async save(extra) { if (saving) return; saving = true; try { const s = { ...snap(), ...(extra || api.extra?.()) }; await idb('readwrite', (o) => o.put(s, 'current')); } catch (e) { console.warn('[save]', e?.message); } saving = false; },
    get pendingSave() { return saveT > 0; },
    update(dt) {
      if (api.queue) {
        for (const q of api.queue) if ((q.t -= dt) <= 0 && !q.done) { q.done = true; const st = stones.add(q.s, true); if (st) { st.y = 0.5; stones.drop(st); } }
        if (api.queue.every((q) => q.done) && stones.list.every((s) => s.state === 'rest')) { api.queue = null; if (api.after && api.after.type !== 'none') tools.whole(api.after.type, api.after.angle || 0); }
      }
      const busy = tools.update(dt), moving = stones.update(dt);
      field.settle(ctx.quality.mobile ? 20000 : 45000); field.upload(); dust.update(dt);
      if (busy || moving || api.queue) ctx.poke?.(); // держим полный FPS, пока что-то движется
      if (saveT > 0 && !busy && !moving && !api.queue && (saveT -= dt) <= 0 && !ctx.QA) api.save();
    },
  };
  ctx.canvasSand = SAND;
  return api;
}
