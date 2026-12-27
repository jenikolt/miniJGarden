// app/hud.ts — нижняя панель инструментов, лотки, строка подсказки, тосты, верхняя панель.
import type { App, ToolButton, ViewName } from './types.ts';
import type { Ctx, GreenKind, LandscapeName, HandTool, Stone, StoneKind, TimeOfDay, Tool } from '../core/types.ts';
import { icon } from './icons.ts';

/** Элемент из index.html: разметка постоянная, поэтому он есть (заставка — пока её не убрали). */
export const $ = (id: string) => document.getElementById(id) as HTMLElement;
type Attr = string | number | boolean | null | undefined | ((e: never) => void);
type Kid = Node | string | null;
/** html, text, обработчики on… и любые атрибуты; false и null атрибут не ставят. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, Attr> = {}, ...kids: (Kid | Kid[])[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (typeof v === 'function') e.addEventListener(k.slice(2), v as EventListener); else if (k === 'html') e.innerHTML = String(v); else if (k === 'text') e.textContent = String(v); else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : String(v)); }
  for (const k of kids.flat()) if (k) e.append(k); return e;
}
export const TOOLS: { id: ToolButton; name: string; short?: string }[] = [
  { id: 'hand', name: 'Рука' }, { id: 'stone', name: 'Камни' }, { id: 'rake', name: 'Грабли' }, { id: 'stick', name: 'Палочка' }, { id: 'ring', name: 'Кольца' }, { id: 'smooth', name: 'Разравниватель', short: 'Ровнять' }, { id: 'bush', name: 'Зелень' },
];
const TIMES: [TimeOfDay, string][] = [['day', 'День'], ['evening', 'Вечер'], ['night', 'Ночь'], ['dawn', 'Рассвет']];
export const VIEWS: [ViewName, string, string][] = [['tea', 'Чай в домике', 'Сесть за столик, осмотреться, выпить чаю'], ['bridge', 'На мостике', 'Постоять над карпами'], ['overview', 'Весь двор', ''], ['sand', 'Над песком', ''], ['veranda', 'С веранды', ''], ['pond', 'У пруда', ''], ['house', 'Домик', ''], ['chimes', 'Под свесом крыши', '']];
export const LANDSCAPES: [LandscapeName, string][] = [['mist', 'Горы в тумане'], ['lake', 'Озеро и Фудзи'], ['valley', 'Осенняя долина']];
const KINDS: [StoneKind, string][] = [['tall', 'Стоячий'], ['low', 'Лежачий'], ['arch', 'Наклонный'], ['flat', 'Плоский'], ['pebble', 'Малый']];
const GREENS: [GreenKind, string][] = [['moss', 'Мох'], ['azalea', 'Азалия'], ['fern', 'Папоротник'], ['pine', 'Сосенка'], ['grass', 'Трава']];

interface Toast { title: string; text: string; cls: string; sec: number }
export type Hud = ReturnType<typeof createHud>;

export function createHud(ctx: Ctx, app: App) {
  const { input, rig, thumbs } = app, toolHint = (id: Tool) => ctx.parts.game?.content.tools.find((x) => x.id === id)?.hint;
  let rake: HandTool = 'rake5', tool: ToolButton = 'hand', time: TimeOfDay = 'day', hintT = 0, toastT = 0, shown: Toast | null = null; const toasts: Toast[] = [];
  const click = () => ctx.bus.emit('ui:click'), toolBtns: Partial<Record<ToolButton, HTMLButtonElement>> = {}, top = {} as Record<'undo' | 'time' | 'view' | 'sound' | 'menu', HTMLButtonElement>;

  const ib = (id: keyof typeof top, name: string, label: string, fn: () => void) => (top[id] = h('button', { type: 'button', class: 'ib', 'aria-label': label, title: label, html: icon(name), onclick: () => { click(); fn(); } }));
  function build() {
    $('tools').append(...TOOLS.map((t) => (toolBtns[t.id] = h('button', { type: 'button', class: 'tool', 'aria-pressed': 'false', 'aria-label': t.name, html: icon(t.id) + `<span>${t.short || t.name}</span>`, onclick: () => { click(); setTool(t.id); } }))));
    $('topRight').append(h('div', { class: 'pill' },
      ib('undo', 'undo', 'Отменить', app.undo), ib('time', 'day', 'Время суток', () => app.setTime(TIMES[(TIMES.findIndex((x) => x[0] === time) + 1) % 4][0])),
      ib('view', 'view', 'Сменить ракурс', () => app.panels.toggle('views')),
      ib('sound', 'sound', 'Звук', app.toggleSound), ib('menu', 'menu', 'Меню сада', () => app.panels.toggle('menu'))));
    $('harmonyBtn').addEventListener('click', () => { click(); app.panels.toggle('harmony'); });
    top.undo.disabled = true; top.undo.style.opacity = '0.35';
    ctx.bus.on('sand:history', ({ n }) => { top.undo.disabled = !n; top.undo.style.opacity = n ? '1' : '0.35'; });
    setTool('hand', true);
  }
  const card = (on: boolean, img: string, label: string, fn: () => void) => h('button', { type: 'button', class: 'card', 'aria-pressed': String(on), onclick: () => { click(); fn(); } }, h('img', { src: img, alt: '' }), h('span', { text: label }));
  const chip = (label: string, on: boolean | null, fn: () => void, cls = '') => h('button', { type: 'button', class: 'chip ' + cls, 'aria-pressed': on === null ? undefined : String(on), text: label, onclick: () => { click(); fn(); } });

  function tray() {
    const t = $('tray'); t.replaceChildren(); let items: HTMLElement[] = [];
    if (tool === 'stone') items = KINDS.map(([k, n]) => card(input.stoneKind === k, thumbs.get('s:' + k, () => ctx.parts.sand?.ops.template(k, 0).obj.clone(true)), n, () => { input.stoneKind = k; input.variant = 0; tray(); app.refreshHints(); }));
    if (tool === 'bush') items = GREENS.map(([k, n]) => card(input.bushKind === k, thumbs.get('b:' + k, () => ctx.parts.flora?.makeBush?.(k, 3)), n, () => { input.bushKind = k; tray(); }));
    if (tool === 'rake') items = [chip('5 зубцов', rake === 'rake5', () => { rake = 'rake5'; input.tool = rake; tray(); }), chip('3 зубца', rake === 'rake3', () => { rake = 'rake3'; input.tool = rake; tray(); }), h('i', { class: 'sep' }), chip('Всё: линии', null, () => app.whole('straight')), chip('Всё: волны', null, () => app.whole('waves'))];
    if (tool === 'smooth') items = [chip('Разгладить всё', null, () => app.whole('none'))];
    t.append(...items); t.hidden = !items.length;
  }
  function setTool(id: ToolButton, silent = false) {
    tool = id; input.tool = id === 'rake' ? rake : id; document.body.dataset.tool = id;
    for (const [k, b] of Object.entries(toolBtns)) b.setAttribute('aria-pressed', String(k === id));
    app.select(null); tray(); if (silent) return;
    if (id !== 'hand' && ['overview', 'house', 'pond', 'chimes', 'veranda'].includes(rig.view)) rig.go('sand');
    note(toolHint(input.tool), 5);
    app.refreshHints();
  }
  function note(text: string | undefined, sec = 3.5) { const n = $('hintline'); if (!text) return; n.textContent = text; n.classList.add('on'); hintT = sec;
    if (shown && shown.sec - toastT < 1.5) toasts.unshift(shown); // прочитать не успели — покажем после подсказки
    if (shown) { $('toast').classList.remove('on'); shown = null; toastT = 0.6; }
  }
  function hideNote() { hintT = 0; $('hintline').classList.remove('on'); }
  function toast(title: string, text: string, cls = '', sec = 6) { toasts.push({ title, text, cls, sec }); if (toasts.length > 4) toasts.shift(); }

  /** Кнопки места от первого лица: главное действие, вид за оградой, выход. */
  function placebar() {
    const b = $('placebar'), place = rig.place; document.body.dataset.place = place; b.hidden = place === 'garden'; if (b.hidden) { b.replaceChildren(); return; }
    const tea = ctx.parts.tea, busy = tea?.phase === 'pouring' || tea?.phase === 'sipping';
    const main = place === 'bridge' ? chip('Покормить карпов', null, app.act, 'main') : tea ? chip(tea.phase === 'empty' || tea.phase === 'pouring' ? 'Налить чай' : 'Сделать глоток', null, app.act, 'main') : null;
    if (main && place === 'tea') main.disabled = busy;
    const i = LANDSCAPES.findIndex((l) => l[0] === app.settings.landscape), nextL = LANDSCAPES[(i + 1) % LANDSCAPES.length];
    b.replaceChildren(...[main, chip('Сменить пейзаж', null, () => { app.setLandscape(nextL[0]); note(nextL[1], 2); }), chip('В сад', null, () => app.visit('overview'))].filter((e) => e !== null));
  }

  /** Панель выбранного камня */
  function stonebar(st: Stone | null) {
    const b = $('stonebar'); b.replaceChildren(); b.hidden = !st; const S = ctx.parts.sand; if (!st || !S) return;
    b.append(...[h('b', { text: KINDS.find((k) => k[0] === st.kind)?.[1] || 'Камень' }),
      chip('⟲', null, () => S.turnStone(st, Math.PI / 12)), chip('⟳', null, () => S.turnStone(st, -Math.PI / 12)),
      chip('Меньше', null, () => S.scaleStone(st, 0.9)), chip('Больше', null, () => S.scaleStone(st, 1.1)),
      st.bushes.length ? chip('Без зелени', null, () => { S.clearGreens(st); stonebar(st); }) : null, chip('Убрать', null, () => { app.select(null); S.removeStone(st); }, 'act')].filter((e) => e !== null));
  }
  return {
    build, setTool, tray, placebar, note, hideNote, toast, stonebar, setSub: (t: string) => { if (t) $('subtitle').textContent = t; }, get tool() { return tool; }, get time() { return time; },
    setTimeIcon(t: TimeOfDay) { time = t; top.time.innerHTML = icon(t); const n = TIMES.find((x) => x[0] === t)?.[1]; top.time.setAttribute('aria-label', 'Время суток: ' + n); },
    setSoundIcon(on: boolean) { top.sound.innerHTML = icon(on ? 'sound' : 'mute'); top.sound.setAttribute('aria-pressed', 'false'); top.sound.setAttribute('aria-label', on ? 'Выключить звук' : 'Включить звук'); },
    setHarmony(v: number) { $('harmonyNum').textContent = String(Math.round(v)); $('enso').style.strokeDasharray = `${Math.max(0, v * 0.97)} 100`; $('harmonyBtn').setAttribute('aria-label', `Гармония сада: ${Math.round(v)} из 100`); },
    update(dt: number) {
      if (hintT > 0 && (hintT -= dt) <= 0) $('hintline').classList.remove('on');
      if (app.panels.open) return; // лист закрывает двор: сообщения ждут, их время не идёт
      toastT -= dt; const n = $('toast');
      if (toastT < 0 && shown) { n.classList.remove('on'); shown = null; toastT = 1.2; } else if (toastT < 0 && toasts.length && hintT <= 0) { // ждём, пока погаснет строка подсказки
        const t = toasts.shift()!; shown = t; n.className = 'toast ' + t.cls; n.replaceChildren(t.title ? h('b', { text: t.title }) : '', t.text ? h('p', { text: t.text }) : ''); void n.offsetWidth; n.classList.add('on'); toastT = t.sec; }
    },
  };
}
