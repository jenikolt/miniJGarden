// app/panels.ts — боковые листы: гармония и путь, меню сада, помощь.
import type { App, PageName } from './types.ts';
import type { Ctx, Volumes } from '../core/types.ts';
import { content } from '../game/content.ts';
import { $, h, VIEWS, LANDSCAPES } from './hud.ts';
import { icon } from './icons.ts';

/** Все громкости, кроме признаков вида «включён». */
export const VOLUMES: (keyof Volumes)[] = ['master', 'music', 'wind', 'water', 'shishi', 'plaques', 'chimes', 'life', 'hands'];
type Page = [title: string, body: HTMLElement[]];
export type Panels = ReturnType<typeof createPanels>;

export function createPanels(ctx: Ctx, app: App) {
  let open: PageName | null = null, timer = 0, opener: Element | null = null, drawn = ''; const unfolded = new Set<string>(); // раскрытые советы не схлопываются при обновлении
  const G = () => ctx.parts.game!, C = () => content, click = () => ctx.bus.emit('ui:click');
  const btn = (text: string, fn: () => void, cls = '') => h('button', { type: 'button', class: 'big ' + cls, text, onclick: () => { click(); fn(); } });
  const sw = (title: string, sub: string, on: boolean, fn: (on: boolean) => void) => { const b = h('button', { type: 'button', class: 'row', role: 'switch', 'aria-checked': String(on), onclick: () => { click(); on = !on; b.setAttribute('aria-checked', String(on)); fn(on); } }, h('div', {}, h('b', { text: title }), sub ? h('small', { text: sub }) : null), h('span', { class: 'sw' })); return b; };
  const range = (label: string, key: keyof Volumes) => h('label', { class: 'row' }, h('span', { text: label }), h('input', { type: 'range', min: 0, max: 100, value: Math.round(app.settings[key] * 100), 'aria-label': label, oninput: (e: Event) => { app.settings[key] = +(e.target as HTMLInputElement).value / 100; app.applyVolumes(); }, onchange: () => { app.saveSettings(); ctx.parts.audio?.preview(key); } }));

  const landscapes = () => [h('h3', { text: 'Пейзаж за оградой' }), h('div', { class: 'grid3' }, ...LANDSCAPES.map(([id, title]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(app.settings.landscape === id), text: title, onclick: () => { click(); app.setLandscape(id); render(); } })))];

  const pages: Record<PageName, () => Page> = {
    harmony() {
      const g = G(), e = g.evaluate(), c = C(), j = g.journey, out: HTMLElement[] = [];
      out.push(h('p', { text: `${Math.round(e.harmony)} из 100. ${e.level}. ${c.harmony.text}` }));
      if (e.hint?.text) out.push(h('h3', { text: 'Что попробовать' }), h('p', { text: e.hint.text }));
      if (!j.hidden) {
        out.push(h('h3', { text: c.journey.title }), h('p', { text: j.complete ? c.journey.complete : c.journey.text }));
        out.push(...j.steps.map((s) => h('div', { class: 'step' + (s.done ? ' done' : ''), html: icon(s.done ? 'check' : 'circle') + `<div>${s.title}<small>${s.done ? '' : s.text}</small></div>` })));
        out.push(btn(c.journey.hide, () => { j.hide(); render(); }, 'line'));
      } else out.push(btn(c.journey.show, () => { j.show(); render(); }, 'line'));
      const th = g.themes, t = th.current;
      out.push(h('h3', { text: c.themesTitle }), h('p', { text: t ? '' : c.themesText }));
      if (t) { const v = th.progress(); out.push(h('div', { class: 'pr' + (v >= 0.75 ? ' on' : '') }, h('div', { class: 'pr-t', html: `<b>${t.title}</b><i lang="ja">${t.jp}</i><em>${Math.round(v * 100)}%</em>` }), h('div', { class: 'bar', html: `<i style="width:${v * 100}%"></i>` }), h('p', { text: t.text + ' ' + t.hint }))); }
      out.push(btn(t ? c.themesNext : 'Взять тему', () => { if (t) th.next(); else th.choose(th.ofDay().id); render(); }, 'line'));
      out.push(h('h3', { text: 'Старые советы' }));
      out.push(...e.principles.map((p) => h('button', { type: 'button', class: 'pr' + (p.on ? ' on' : ''), 'aria-expanded': String(unfolded.has(p.id)), onclick: (ev: MouseEvent) => { const on = !unfolded.delete(p.id); if (on) unfolded.add(p.id); (ev.currentTarget as HTMLElement).setAttribute('aria-expanded', String(on)); } },
        h('div', { class: 'pr-t', html: `<b>${p.title}</b><i lang="ja">${p.jp}</i><em>${p.relevant === false ? 'позже' : Math.round(p.score * 100) + '%'}</em>` }), h('div', { class: 'bar', html: `<i style="width:${p.relevant === false ? 0 : p.score * 100}%"></i>` }), h('p', { text: p.short }), h('p', { class: 'long', text: p.long }))));
      return [c.harmony.title, out];
    },
    views() {
      return ['Откуда смотреть', [
        ...VIEWS.filter((v) => v[2]).map(([id, title, sub]) => h('button', { type: 'button', class: 'big view', onclick: () => { click(); close(); app.visit(id); } }, h('b', { text: title }), h('small', { text: sub }))),
        h('h3', { text: 'Ракурсы сада' }), h('div', { class: 'grid2' }, ...VIEWS.filter((v) => !v[2]).map(([id, title]) => btn(title, () => { close(); app.visit(id); }, 'line'))),
        ...landscapes(),
      ]];
    },
    sound() {
      const s = app.settings;
      return ['Звуки', [
        sw('Звук', '', s.sound, () => app.toggleSound()), range('Общая громкость', 'master'), range('Музыка', 'music'),
        h('h3', { text: 'Сад' }), range('Ветер и листва', 'wind'), range('Журчание воды', 'water'), range('Стук бамбука', 'shishi'), range('Стук дощечек', 'plaques'), range('Колокольчики', 'chimes'), range('Птицы, сверчки, кот', 'life'),
        h('h3', { text: 'Под рукой' }), range('Песок, камни, чай', 'hands'),
        btn('Вернуть как было задумано', () => { for (const k of VOLUMES) s[k] = 0.75; app.applyVolumes(); app.saveSettings(); render(); }, 'line'),
      ]];
    },
    menu() {
      const c = C(), s = app.settings;
      return ['Сад', [
        h('div', { class: 'grid2' }, btn('Созерцать', () => { close(); app.watch(true); }), btn('Чай в домике', () => { close(); app.visit('tea'); }), btn('На мостике', () => { close(); app.visit('bridge'); }), btn('Ракурсы', () => show('views'), 'line')),
        ...landscapes(),
        h('h3', { text: c.presetsTitle }), h('p', { text: c.presetsText }), h('div', { class: 'grid2' }, ...c.presets.map((p) => btn(p.title, () => { close(); app.preset(p); }, 'line'))),
        h('h3', { text: 'Настройки' }),
        sw('Подсказки мест', 'Кружки на песке, когда камень в руке', s.hints, (v) => { s.hints = v; app.saveSettings(); app.refreshHints(); }),
        sw('Число гармонии', 'Без него в круге останется только линия', s.number, (v) => app.showNumber(v)),
        sw('Время идёт само', 'Полные сутки за 14 минут', ctx.env.auto, (v) => { ctx.env.auto = v; s.auto = v; app.saveSettings(); }),
        range('Громкость', 'master'), btn('Настроить звуки', () => show('sound'), 'line'),
        h('h3', { text: 'Ещё' }),
        h('div', { class: 'grid2' }, btn('Снимок сада', () => { close(); app.photo(); }, 'line'), btn('Трёхстишие', () => { close(); ctx.bus.emit('game:koan', { text: G().koan() }); }, 'line'), btn('Как играть', () => show('help'), 'line'), btn(c.about.title, () => show('about'), 'line')),
        btn('Начать с начала', () => show('reset'), 'red'),
      ]];
    },
    reset() { const r = C().reset; return [r.title, [h('p', { text: r.text }), btn(r.confirm, () => { close(); app.reset(); }, 'red'), btn(r.sandOnly, () => { close(); app.whole('none'); }, 'line'), btn(r.cancel, close, 'line')]]; },
    help() {
      const c = C().help, touch = matchMedia('(pointer: coarse)').matches, tab = (t: string, a: string[][]) => [h('h3', { text: t }), ...a.map(([k, v]) => h('div', { class: 'row' }, h('div', { html: `<b>${k}</b><small>${v}</small>` })))];
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) && !('standalone' in navigator && navigator.standalone) ? [h('h3', { text: 'На экран «Домой»' }), h('p', { text: 'В Safari: «Поделиться», затем «На экран „Домой“». Сад откроется на весь экран и будет работать без сети.' })] : [];
      return [c.title, [h('p', { text: c.note }), ...(touch ? tab('Касания', c.touch) : [...tab('Мышь', c.mouse), ...tab('Клавиатура', c.keyboard)]), ...ios]];
    },
    about() { const a = C().about; return [a.title, [...a.text.map((t) => h('p', { text: t })), h('p', { text: a.credits })]]; },
  };
  const focusable = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('button, input')];
  /** onlyChanged — не трогать лист, если на нём ничего не изменилось. Фокус клавиатуры переживает обновление. */
  function render(onlyChanged = false) {
    if (!open) return; const body = $('sheetBody'), top = body.scrollTop; let page: Page; try { page = pages[open](); } catch (e) { console.error(e); page = ['Сад', [h('p', { text: 'Раздел не открылся. Закройте лист и попробуйте ещё раз.' })]]; }
    const back = ['help', 'about', 'reset', 'sound'].includes(open);
    const next = h('div', {}, h('div', { class: 'sh-head' }, h('h2', { text: page[0] }), h('button', { type: 'button', class: 'ib', 'aria-label': back ? 'Назад' : 'Закрыть', html: icon(back ? 'undo' : 'close'), onclick: () => { click(); if (back) show('menu'); else close(); } })), ...page[1]);
    const html = next.innerHTML; if (onlyChanged && html === drawn) return; drawn = html;
    const at = focusable(body).indexOf(document.activeElement as HTMLElement); body.replaceChildren(...next.childNodes); body.scrollTop = top; if (at >= 0) focusable(body)[at]?.focus({ preventScroll: true });
  }
  function show(name: PageName) { if (!open) { opener = document.activeElement; unfolded.clear(); } open = name; render(); $('sheetBody').scrollTop = 0; const s = $('sheet'); document.body.classList.add('reading'); s.classList.add('on'); s.inert = false; s.setAttribute('aria-hidden', 'false'); ctx.bus.emit('ui:open'); }
  function close() { if (!open) return; const s = $('sheet'), inside = s.contains(document.activeElement); open = null; document.body.classList.remove('reading'); s.classList.remove('on'); s.inert = true; s.setAttribute('aria-hidden', 'true'); if (inside) (opener as HTMLElement | null)?.focus({ preventScroll: true }); ctx.bus.emit('ui:close'); }
  return { show, close, toggle: (n: PageName) => (open === n ? close() : show(n)), get open() { return open; }, 
    /** Гармония пересчитана: лист показывает то же, что и круг. */
    refresh() { if (open === 'harmony') render(true); },
    update(dt: number) { if (open === 'harmony' && (timer -= dt) < 0) { timer = 2; render(true); } },
  };
}
