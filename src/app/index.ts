// app/index.ts — связывает ввод, камеру, интерфейс, звук, сохранение и установку PWA.
import type { App, AppCommands, Settings } from './types.ts';
import type { BusEvent, Ctx, LandscapeName, Stone, TimeOfDay } from '../core/types.ts';
import { POND, BRIDGE_EYE } from '../core/layout.ts';
import { TIMES, periodOf } from '../core/env.ts';
import { KIND_SIZE } from '../core/stone-kinds.ts';
import { createCameraRig } from './camera.ts';
import { createInput } from './input.ts';
import { createHud, $, LANDSCAPES, TOOLS } from './hud.ts';
import { createPanels } from './panels.ts';
import { createGuides } from './guides.ts';
import { createThumbs } from './thumbs.ts';

import * as THREE from 'three';

const KEY = 'miniJGarden:settings';
export function createApp(ctx: Ctx): App {
  const settings: Settings = { master: 0.75, music: 0.75, wind: 0.75, water: 0.75, shishi: 0.75, plaques: 0.75, chimes: 0.75, life: 0.75, hands: 0.75, sound: true, hints: true, number: true, auto: false, time: null, landscape: 'mist' };
  try { // прежний общий ползунок «Природа» раскладывается по новым
    const saved: Partial<Settings> & { nature?: unknown } = JSON.parse(localStorage.getItem(KEY) || '{}'), { nature, ...rest } = saved;
    if (typeof nature === 'number') for (const k of ['wind', 'water', 'shishi', 'plaques', 'chimes', 'life'] as const) settings[k] = nature;
    Object.assign(settings, rest); if (!LANDSCAPES.some((l) => l[0] === settings.landscape)) settings.landscape = 'mist';
  } catch { /* приватный режим */ }
  const rig = createCameraRig(ctx);
  const app = { settings, rig } as App; // остальное собирается ниже, до первого кадра
  let selected: Stone | null = null, held: Stone | null = null, hintT = 0, shownHarmony = -1, watching = false, wakeT = 0, entered = false, scoreT = 0, restored = false;
  const feedDir = new THREE.Vector3(), feedAt = new THREE.Vector3();
  const S = () => ctx.parts.sand!, G = () => ctx.parts.game;

  ctx.bus.on('boot:progress', ({ value, label }) => { const b = $('bootBar'); if (b) { b.style.width = value * 100 + '%'; $('bootLabel').textContent = label; } });

  const commands: Omit<AppCommands, 'start' | 'update'> = {
    saveSettings() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* нет хранилища */ } },
    applyVolumes() { ctx.parts.audio?.setVolumes(settings); },
    toggleSound() { settings.sound = !settings.sound; if (settings.sound) ctx.parts.audio?.unlock(); ctx.parts.audio?.setEnabled(settings.sound); app.hud.setSoundIcon(settings.sound); app.saveSettings(); },
    setTime(t) { ctx.env.setTime(t); settings.time = t; settings.auto = false; app.saveSettings(); app.hud.setTimeIcon(t); },
    visit(view) { app.input.cancel(); app.select(null); app.hud.hideNote(); app.guides.show([]); rig.go(view); if (view !== 'tea' && view !== 'bridge') app.refreshHints(); },
    setLandscape(name: LandscapeName) { settings.landscape = name; app.saveSettings(); ctx.parts.sky?.setLandscape(name); app.hud.placebar(); },
    act() {
      if (rig.place === 'tea') ctx.parts.tea?.next();
      if (rig.place === 'bridge') { // горсть корма туда, куда смотрят, но не дальше вытянутой руки
        const d = ctx.camera.getWorldDirection(feedDir), side = d.z < 0 ? POND.a : POND.b, r = 1.9 + Math.random() * 0.5, l = Math.hypot(d.x, d.z) || 1, x = BRIDGE_EYE.x + (d.x / l) * r, z = BRIDGE_EYE.z + (d.z / l) * r;
        feedAt.set(x + (side.x - x) * 0.25, POND.waterY, z + (side.z - z) * 0.25); ctx.bus.emit('pointer:tap', { point: feedAt.clone(), x: feedAt.x, z: feedAt.z, object: null });
      }
    },
    /** Камень в руке сначала возвращается на место — это и есть отмена; иначе отменяется последнее действие. */
    undo() { app.select(null); if (app.input.cancel() || S().undo()) app.refreshHints(); },
    reset() { app.input.cancel(); app.select(null); S().reset(); app.hud.note(G()?.content.reset?.done, 3); app.refreshHints(); },
    preset(p) { app.input.cancel(); app.select(null); app.hud.setTool('hand', true); rig.go('sand'); S().preset(p); app.hud.note(p.text, 7); },
    whole(type) { app.input.cancel(); app.select(null); S().rakeAll(type); },
    showNumber(on) { settings.number = on; document.body.classList.toggle('no-number', !on); app.saveSettings(); },
    select(st) { selected = st && S().stones.includes(st) ? st : null; app.hud?.stonebar(selected); if (selected) ctx.bus.emit('stone:select', { id: selected.id, size: selected.size }); },
    onHeld(st) { held = st; app.select(null); app.guides.hold(st, 0.5); if (!st) app.hud.hideNote(); hintT = 0; },
    onHeldMove(st, out) { if (out) app.hud.note('Отпустите здесь, чтобы убрать камень.', 1); },
    note: (t) => app.hud.note(t),
    /** Кружки с лучшими местами: при инструменте «камень» или камне в руке. */
    refreshHints() {
      const g = G(); if (!g?.placementHints || !settings.hints || !entered || rig.place !== 'garden') return app.guides.show([]);
      const kind = held?.kind || app.input.stoneKind; if (!held && app.hud.tool !== 'stone') return app.guides.show([]);
      const list = g.placementHints(kind, held?.size ?? KIND_SIZE[kind], held?.id); app.guides.show(list);
      if (!held && list.length === 0) app.hud.note(g.content.empty?.noSpots);
    },
    /** Созерцание: двор можно разглядывать, но не менять. Начатый жест прерывается. */
    watch(on) { if (on) { app.input.cancel(); app.select(null); } app.input.viewOnly = watching = on; document.body.classList.toggle('watching', on); rig.setDrift(on); $('wake').hidden = !on; if (on) { app.guides.show([]); app.showWake(); } else { rig.go('overview'); app.refreshHints(); } },
    showWake() { $('wake').classList.add('on'); wakeT = 3; },
    async photo() {
      app.guides.group.visible = false; ctx.shadowsDirty = true; ctx.renderer.render(ctx.scene, ctx.camera);
      const blob = await new Promise<Blob | null>((r) => ctx.canvas.toBlob(r, 'image/jpeg', 0.93)); app.guides.group.visible = true; if (!blob) return;
      const file = new File([blob], 'sekitei.jpg', { type: 'image/jpeg' });
      try { if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; } } catch (e) { if (e instanceof Error && e.name === 'AbortError') return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    },
    resize: (w, h) => rig.resize(w, h),
  };
  Object.assign(app, commands);
  app.guides = createGuides(ctx); app.thumbs = createThumbs(ctx); app.input = createInput(ctx, rig, app); app.hud = createHud(ctx, app); app.panels = createPanels(ctx, app);

  function nextTime() { const o = Object.keys(TIMES) as TimeOfDay[]; app.setTime(o[(o.indexOf(app.hud.time) + 1) % o.length]!); }
  function keys(e: KeyboardEvent) {
    if (!entered || (e.target instanceof Element && e.target.matches('input'))) return; const k = e.code, st = held || selected;
    if (watching) { if (k === 'Escape') app.watch(false); return; }
    if ((e.ctrlKey || e.metaKey) && k === 'KeyZ') { e.preventDefault(); app.undo(); return; } if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (rig.place !== 'garden') { if (k === 'Escape') { if (app.panels.open) app.panels.close(); else app.visit('overview'); } else if (k === 'Space' && !e.repeat) { e.preventDefault(); app.act(); } else if (k === 'KeyM') app.toggleSound(); else if (k === 'KeyT') nextTime(); return; }
    if (/^Digit[1-8]$/.test(k)) { const t = TOOLS[+k.slice(5) - 1]; if (t) app.hud.setTool(t.id); }
    else if (st && (k === 'KeyQ' || k === 'KeyE')) S().turnStone(st, k === 'KeyQ' ? 0.13 : -0.13, e.repeat);
    else if (selected && (k === 'Delete' || k === 'Backspace')) { const gone = selected; app.select(null); S().removeStone(gone); }
    else if (k === 'KeyT') nextTime();
    else if (k === 'KeyH') { settings.hints = !settings.hints; app.saveSettings(); app.refreshHints(); app.hud.note(settings.hints ? 'Подсказки мест включены.' : 'Подсказки мест выключены.', 2); }
    else if (k === 'KeyM') app.toggleSound();
    else if (k === 'Escape') { if (app.panels.open) app.panels.close(); else if (selected) app.select(null); else app.hud.setTool('hand'); }
  }

  app.start = async () => {
    const env = ctx.env; app.hud.build(); app.hud.setSoundIcon(settings.sound); rig.go('overview', true); app.applyVolumes();
    if (!ctx.QA) {
      if (settings.time && TIMES[settings.time]) env.jump(TIMES[settings.time]); env.auto = !!settings.auto;
      const saved = await S().load(); restored = saved.status === 'ok';
      if (saved.status === 'ok' && saved.data.game) G()?.restore(saved.data.game);
      if (saved.status === 'error') app.saveTrouble = 'Сохранённый сад прочитать не удалось. Копия записи останется в браузере.';
      if (saved.status === 'empty') S().welcome(); // новый двор; пустой, но сохранённый песок не трогаем
    } else S().welcome();
    S().extra = () => ({ game: G()?.serialize?.() });
    app.hud.setTimeIcon(settings.time || 'day'); app.showNumber(settings.number); addEventListener('keydown', keys);
    ctx.canvas.addEventListener('wheel', (e) => { if (held) { e.stopImmediatePropagation(); e.preventDefault(); S().turnStone(held, Math.sign(e.deltaY) * 0.13); } }, { passive: false, capture: true });
    ctx.bus.on('game:milestone', (m) => { if (entered) app.hud.toast(m.title, m.text); }); ctx.bus.on('game:koan', (m) => { if (entered) app.hud.toast('', m.text, 'koan', 9); });
    ctx.bus.on('lanterns:on', () => document.body.classList.add('night')); ctx.bus.on('lanterns:off', () => document.body.classList.remove('night')); document.body.classList.toggle('night', env.lantern > 0.3);
    ctx.parts.sky?.setLandscape(settings.landscape, true);
    ctx.bus.on('view:change', ({ view }) => {
      ctx.parts.world?.setShoji(view === 'tea'); ctx.parts.tea?.setActive(view === 'tea'); app.hud.placebar();
      if (view !== 'garden') app.hud.note(G()?.content.places[view], 6);
    });
    ctx.bus.on('tea:state', ({ phase }) => { app.hud.placebar(); if (phase === 'empty' && rig.place === 'tea') ctx.bus.emit('game:koan', { text: G()!.koan('tea') }); });
    ctx.bus.on('game:progress', () => S().touch());
    ctx.bus.on('part:broken', () => app.hud.note('Что-то в саду сломалось. Лучше перезагрузить страницу: сохранённое останется.', 12));
    ctx.bus.on('save:error', () => app.hud.note('Сад не сохраняется: браузер не даёт места или закрыл хранилище. Не закрывайте вкладку.', 8)); ctx.bus.on('save:ok', () => app.hud.note('Сад снова сохраняется.', 3));
    for (const e of ['stone:place', 'garden:reset', 'stone:remove', 'sand:history'] satisfies BusEvent[]) ctx.bus.on(e, () => { hintT = Math.max(hintT, 0.35); });
    $('wake').addEventListener('click', () => app.watch(false)); $('stage').addEventListener('pointerdown', () => { if (watching) app.showWake(); }, true); addEventListener('pointermove', () => { if (watching) app.showWake(); });
    // Звук разрешён только из жеста (iOS); повторяем на каждом касании, если контекст уснул
    for (const t of ['pointerup', 'touchend', 'click']) addEventListener(t, () => { if (entered && settings.sound) ctx.parts.audio?.unlock(); }, { passive: true });
    addEventListener('pagehide', () => S().saveNow()); document.addEventListener('visibilitychange', () => { if (document.hidden) S().saveNow(); });
  };
  ctx.bus.on('boot:ready', () => {
    const boot = $('boot') as HTMLElement | null, b = $('enter') as HTMLButtonElement; if (!boot) return; $('ui').hidden = false; $('ui').style.opacity = '0'; boot.classList.add('ready'); b.hidden = false; $('bootNote').hidden = false;
    if (restored) b.textContent = 'Вернуться в сад';
    b.addEventListener('click', () => {
      if (entered) return; entered = true; app.input.enabled = true; boot.classList.add('gone'); $('ui').style.opacity = '1'; setTimeout(() => boot.remove(), 1600);
      if (settings.sound) ctx.parts.audio?.unlock(); ctx.parts.audio?.setEnabled(settings.sound); app.applyVolumes(); ctx.bus.emit('ui:click');
      const c = G()?.content; let acted = false; ctx.bus.on('pointer:first', () => { acted = true; });
      setTimeout(() => {
        if (app.saveTrouble) { app.hud.note(app.saveTrouble, 9); return; }
        if (acted || app.panels.open || app.hud.tool !== 'hand') return; // игрок уже занялся своим
        if (!restored && !S().stones.length) { rig.go('sand'); app.hud.setTool('stone', true); app.hud.note(c?.first?.stone || '', 9); app.refreshHints(); } else app.hud.note(c?.first?.back || c?.first?.welcome, 4); }, 900);
    });
  });
  // Service worker: на https всегда, на localhost только с ?sw (иначе кэш мешает разработке)
  if ('serviceWorker' in navigator && !ctx.QA && (location.protocol === 'https:' || new URLSearchParams(location.search).has('sw'))) navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('[sw]', e.message));

  app.update = (dt) => {
    rig.update(dt); app.guides.update(dt); app.hud.update(dt); app.panels.update(dt); if (rig.isMoving() || held) ctx.poke?.();
    if (hintT > 0 && (hintT -= dt) <= 0) app.refreshHints();
    if (held && (scoreT -= dt) <= 0) { scoreT = 0.08; const r = G()?.scoreAt?.(held.kind, held.size, held.x, held.z, held.id); if (r) { app.guides.hold(held, r.score); if (settings.hints && r.reason) app.hud.note(r.reason, 1); } }
    if (held && !app.guides.shownFor) { app.guides.shownFor = held; app.refreshHints(); } else if (!held && app.guides.shownFor) { app.guides.shownFor = null; hintT = 0.5; }
    const g = G(); if (g?.state && !held && g.state.harmony !== shownHarmony) { shownHarmony = g.state.harmony; app.hud.setHarmony(shownHarmony); app.panels.refresh(); } // одно число и в круге, и в листе
    if (ctx.env.auto && periodOf(ctx.env.hour) !== app.hud.time) app.hud.setTimeIcon(periodOf(ctx.env.hour));
    if (wakeT > 0 && (wakeT -= dt) <= 0) $('wake').classList.remove('on');
  };
  return app;
}
