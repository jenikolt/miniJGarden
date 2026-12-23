// app/index.js — связывает ввод, камеру, интерфейс, звук, сохранение и установку PWA.
import { TIMES } from '../core/env.js';
import { createCameraRig } from './camera.js';
import { createInput } from './input.js';
import { createHud, $, TOOLS } from './hud.js';
import { createPanels } from './panels.js';
import { createGuides } from './guides.js';
import { createThumbs } from './thumbs.js';

const KEY = 'miniJGarden:settings';
export function createApp(ctx) {
  const settings = { master: 0.75, music: 0.75, nature: 0.75, sound: true, hints: true, auto: false, time: null };
  try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* приватный режим */ }
  const app = { settings }; let selected = null, held = null, hintT = 0, harmT = 0, watching = false, wakeT = 0, entered = false, scoreT = 0;
  const rig = (app.rig = createCameraRig(ctx)), S = () => ctx.parts.sand, G = () => ctx.parts.game;

  ctx.bus.on('boot:progress', ({ value, label }) => { const b = $('bootBar'); if (b) { b.style.width = value * 100 + '%'; $('bootLabel').textContent = label; } });

  Object.assign(app, {
    saveSettings() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* нет хранилища */ } },
    save() { S()?.touch(); },
    applyVolumes() { ctx.parts.audio?.setVolumes({ master: settings.master, music: settings.music, nature: settings.nature }); },
    toggleSound() { settings.sound = !settings.sound; if (settings.sound) ctx.parts.audio?.unlock(); ctx.parts.audio?.setEnabled(settings.sound); app.hud.setSoundIcon(settings.sound); app.saveSettings(); },
    setTime(t) { ctx.env.setTime(t); settings.time = t; settings.auto = false; app.saveSettings(); app.hud.setTimeIcon(t); },
    undo() { app.select(null); if (S().undo()) app.refreshHints(); },
    reset() { app.select(null); S().reset(); app.hud.note(G()?.content.reset?.done, 3); app.refreshHints(); },
    preset(p) { app.select(null); app.hud.setTool('hand', true); rig.go('sand'); S().preset(p); app.hud.note(p.text, 7); },
    whole(type) { app.select(null); S().checkpoint(); S().tools.whole(type, 0); S().touch(); },
    select(st) { selected = st && S().stones.includes(st) ? st : null; app.hud?.stonebar(selected); if (selected) ctx.bus.emit('stone:select', { id: selected.id, size: selected.size }); },
    onHeld(st) { held = st; app.select(null); app.guides.hold(st, 0.5); if (!st) app.hud.hideNote(); hintT = 0; },
    onHeldMove(st, out) { if (out) app.hud.note('Отпустите здесь, чтобы убрать камень.', 1); },
    note: (t) => app.hud.note(t),
    /** Кружки с лучшими местами: при инструменте «камень» или камне в руке. */
    refreshHints() {
      const g = G(); if (!g?.placementHints || !settings.hints || !entered) return app.guides.show([]);
      const kind = held?.kind || app.input.stoneKind; if (!held && app.hud.tool !== 'stone') return app.guides.show([]);
      const list = g.placementHints(kind, held?.size ?? S().KIND_SIZE[kind], held?.id); app.guides.show(list);
      if (!held && list.length === 0) app.hud.note(g.content.empty?.noSpots);
    },
    watch(on) { watching = on; document.body.classList.toggle('watching', on); rig.setDrift(on); $('wake').hidden = !on; if (on) { app.guides.show([]); app.showWake(); } else { rig.go('overview'); app.refreshHints(); } },
    showWake() { $('wake').classList.add('on'); wakeT = 3; },
    async photo() {
      app.guides.group.visible = false; ctx.shadowsDirty = true; ctx.renderer.render(ctx.scene, ctx.camera);
      const blob = await new Promise((r) => ctx.canvas.toBlob(r, 'image/jpeg', 0.93)); app.guides.group.visible = true; if (!blob) return;
      const file = new File([blob], 'sekitei.jpg', { type: 'image/jpeg' });
      try { if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; } } catch (e) { if (e.name === 'AbortError') return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    },
    resize: (w, h) => rig.resize(w, h),
  });
  app.guides = createGuides(ctx); app.thumbs = createThumbs(ctx); app.input = createInput(ctx, rig, app); app.hud = createHud(ctx, app); app.panels = createPanels(ctx, app);

  function rotate(st, a) { st.rot += a; S().ops.pose(st); ctx.shadowsDirty = true; S().touch(); }
  function keys(e) {
    if (!entered || e.target.matches?.('input')) return; const k = e.code, st = held || selected;
    if ((e.ctrlKey || e.metaKey) && k === 'KeyZ') { e.preventDefault(); app.undo(); return; } if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (watching) { if (k === 'Escape') app.watch(false); return; }
    if (/^Digit[1-8]$/.test(k)) { const t = TOOLS[+k[5] - 1]; if (t) app.hud.setTool(t.id); }
    else if (st && (k === 'KeyQ' || k === 'KeyE')) { if (!held && !e.repeat) S().checkpoint(); rotate(st, k === 'KeyQ' ? 0.13 : -0.13); }
    else if (selected && (k === 'Delete' || k === 'Backspace')) { S().checkpoint(); S().ops.remove(selected); ctx.bus.emit('stone:remove', {}); app.select(null); S().touch(); }
    else if (k === 'KeyT') { const o = Object.keys(TIMES); app.setTime(o[(o.indexOf(settings.time || 'day') + 1) % o.length]); }
    else if (k === 'KeyH') { settings.hints = !settings.hints; app.saveSettings(); app.refreshHints(); app.hud.note(settings.hints ? 'Подсказки мест включены.' : 'Подсказки мест выключены.', 2); }
    else if (k === 'KeyM') app.toggleSound();
    else if (k === 'Escape') { if (app.panels.open) app.panels.close(); else if (selected) app.select(null); else app.hud.setTool('hand'); }
  }

  app.start = async () => {
    const env = ctx.env; app.hud.build(); app.hud.setSoundIcon(settings.sound); rig.go('overview', true); app.applyVolumes();
    if (!ctx.QA) {
      if (settings.time && TIMES[settings.time]) env.jump(TIMES[settings.time]); env.auto = !!settings.auto;
      const saved = await S().load(); if (saved?.game) G()?.restore?.(saved.game);
    }
    S().extra = () => ({ game: G()?.serialize?.() }); S().ops.list.length || S().tools.whole('straight', 0, false);
    app.hud.setTimeIcon(settings.time || 'day'); addEventListener('keydown', keys);
    ctx.canvas.addEventListener('wheel', (e) => { if (held) { e.stopImmediatePropagation(); e.preventDefault(); rotate(held, Math.sign(e.deltaY) * 0.13); } }, { passive: false, capture: true });
    ctx.bus.on('game:milestone', (m) => { if (entered) app.hud.toast(m.title, m.text); }); ctx.bus.on('game:koan', (m) => { if (entered) app.hud.toast('', m.text, 'koan', 9); });
    ctx.bus.on('lanterns:on', () => document.body.classList.add('night')); ctx.bus.on('lanterns:off', () => document.body.classList.remove('night')); document.body.classList.toggle('night', env.lantern > 0.3);
    for (const e of ['stone:place', 'garden:reset', 'stone:remove', 'sand:history']) ctx.bus.on(e, () => { hintT = Math.max(hintT, 0.35); });
    $('wake').addEventListener('click', () => app.watch(false)); $('stage').addEventListener('pointerdown', () => { if (watching) app.showWake(); }, true); addEventListener('pointermove', () => { if (watching) app.showWake(); });
    // Звук разрешён только из жеста (iOS); повторяем на каждом касании, если контекст уснул
    for (const t of ['pointerup', 'touchend', 'click']) addEventListener(t, () => { if (entered && settings.sound) ctx.parts.audio?.unlock(); }, { passive: true });
    addEventListener('pagehide', () => { if (S().pendingSave) S().save(); }); document.addEventListener('visibilitychange', () => { if (document.hidden && S().pendingSave) S().save(); });
  };
  ctx.bus.on('boot:ready', () => {
    const boot = $('boot'), b = $('enter'); if (!boot) return; $('ui').hidden = false; $('ui').style.opacity = 0; boot.classList.add('ready'); b.hidden = false; $('bootNote').hidden = false;
    if (S().stones.length) b.textContent = 'Вернуться в сад';
    b.addEventListener('click', () => {
      if (entered) return; entered = true; app.input.enabled = true; boot.classList.add('gone'); $('ui').style.opacity = 1; setTimeout(() => boot.remove(), 1600);
      if (settings.sound) ctx.parts.audio?.unlock(); ctx.parts.audio?.setEnabled(settings.sound); app.applyVolumes(); ctx.bus.emit('ui:click');
      const c = G()?.content; setTimeout(() => { if (!S().stones.length) { rig.go('sand'); app.hud.setTool('stone', true); app.hud.note(c?.first?.stone || '', 9); app.refreshHints(); } else app.hud.note(c?.first?.back || c?.first?.welcome, 4); }, 900);
    });
  });
  // Service worker: на https всегда, на localhost только с ?sw (иначе кэш мешает разработке)
  if ('serviceWorker' in navigator && !ctx.QA && (location.protocol === 'https:' || new URLSearchParams(location.search).has('sw'))) navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('[sw]', e.message));

  app.update = (dt) => {
    rig.update(dt); app.guides.update(dt); app.hud.update(dt); app.panels.update(dt); if (rig.isMoving() || held) ctx.poke?.();
    if (hintT > 0 && (hintT -= dt) <= 0) app.refreshHints();
    if (held && (scoreT -= dt) <= 0) { scoreT = 0.08; const r = G()?.scoreAt?.(held.kind, held.size, held.x, held.z, held.id); if (r) { app.guides.hold(held, r.score); if (settings.hints && r.reason) app.hud.note(r.reason, 1); } }
    if (held && !app.guides.shownFor) { app.guides.shownFor = held; app.refreshHints(); } else if (!held && app.guides.shownFor) { app.guides.shownFor = null; hintT = 0.5; }
    if ((harmT -= dt) <= 0) { harmT = 0.8; const g = G(); if (g?.state && !held) app.hud.setHarmony(g.state.harmony || 0); }
    if (wakeT > 0 && (wakeT -= dt) <= 0) $('wake').classList.remove('on');
  };
  return app;
}
