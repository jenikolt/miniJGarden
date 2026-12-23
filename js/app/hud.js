// app/hud.js — нижняя панель инструментов, лотки, строка подсказки, тосты, верхняя панель.
import { icon } from './icons.js';

export const $ = (id) => document.getElementById(id);
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k === 'html') e.innerHTML = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v); }
  for (const k of kids.flat()) if (k) e.append(k); return e;
}
export const TOOLS = [
  { id: 'hand', name: 'Рука' }, { id: 'stone', name: 'Камни' }, { id: 'rake', name: 'Грабли' }, { id: 'stick', name: 'Палочка' }, { id: 'ring', name: 'Кольца' }, { id: 'smooth', name: 'Разравниватель', short: 'Ровнять' }, { id: 'bush', name: 'Зелень' },
];
const TIMES = [['day', 'День'], ['evening', 'Вечер'], ['night', 'Ночь'], ['dawn', 'Рассвет']];
const KINDS = [['tall', 'Стоячий'], ['low', 'Лежачий'], ['arch', 'Наклонный'], ['flat', 'Плоский'], ['pebble', 'Малый']];
const GREENS = [['moss', 'Мох'], ['azalea', 'Азалия'], ['fern', 'Папоротник'], ['pine', 'Сосенка'], ['grass', 'Трава']];

export function createHud(ctx, app) {
  const { input, rig, thumbs } = app, content = () => ctx.parts.game?.content || {};
  let rake = 'rake5', tool = 'hand', time = 'day', viewI = 0, hintT = 0, toastT = 0; const toasts = [];
  const click = () => ctx.bus.emit('ui:click'), toolBtns = {}, top = {};

  const ib = (id, name, label, fn) => (top[id] = h('button', { type: 'button', class: 'ib', 'aria-label': label, title: label, html: icon(name), onclick: () => { click(); fn(); } }));
  const VIEWS = [['overview', 'Весь двор'], ['sand', 'Над песком'], ['veranda', 'С веранды'], ['pond', 'У пруда'], ['house', 'Домик'], ['chimes', 'Под свесом крыши']];
  function build() {
    $('tools').append(...TOOLS.map((t) => (toolBtns[t.id] = h('button', { type: 'button', class: 'tool', 'aria-pressed': 'false', 'aria-label': t.name, html: icon(t.id) + `<span>${t.short || t.name}</span>`, onclick: () => { click(); setTool(t.id); } }))));
    $('topRight').append(h('div', { class: 'pill' },
      ib('undo', 'undo', 'Отменить', app.undo), ib('time', 'day', 'Время суток', () => app.setTime(TIMES[(TIMES.findIndex((x) => x[0] === time) + 1) % 4][0])),
      ib('view', 'view', 'Сменить ракурс', () => { viewI = (VIEWS.findIndex((v) => v[0] === rig.view) + 1) % VIEWS.length; rig.go(VIEWS[viewI][0]); note(VIEWS[viewI][1], 1.6); }),
      ib('sound', 'sound', 'Звук', app.toggleSound), ib('menu', 'menu', 'Меню сада', () => app.panels.toggle('menu'))));
    $('harmonyBtn').addEventListener('click', () => { click(); app.panels.toggle('harmony'); });
    top.undo.disabled = true; top.undo.style.opacity = 0.35;
    ctx.bus.on('sand:history', ({ n }) => { top.undo.disabled = !n; top.undo.style.opacity = n ? 1 : 0.35; });
    setTool('hand', true);
  }
  const card = (on, img, label, fn) => h('button', { type: 'button', class: 'card', 'aria-pressed': String(on), onclick: () => { click(); fn(); } }, h('img', { src: img, alt: '' }), h('span', { text: label }));
  const chip = (label, on, fn, cls = '') => h('button', { type: 'button', class: 'chip ' + cls, 'aria-pressed': on === null ? undefined : String(on), text: label, onclick: () => { click(); fn(); } });

  function tray() {
    const t = $('tray'); t.replaceChildren(); let items = [];
    if (tool === 'stone') items = KINDS.map(([k, n]) => card(input.stoneKind === k, thumbs.get('s:' + k, () => ctx.parts.sand.ops.template(k, 0).obj.clone(true)), n, () => { input.stoneKind = k; input.variant = 0; tray(); app.refreshHints(); }));
    if (tool === 'bush') items = GREENS.map(([k, n]) => card(input.bushKind === k, thumbs.get('b:' + k, () => ctx.parts.flora?.makeBush?.(k, 3)), n, () => { input.bushKind = k; tray(); }));
    if (tool === 'rake') items = [chip('5 зубцов', rake === 'rake5', () => { rake = 'rake5'; input.tool = rake; tray(); }), chip('3 зубца', rake === 'rake3', () => { rake = 'rake3'; input.tool = rake; tray(); }), h('i', { class: 'sep' }), chip('Весь сад: линии', null, () => app.whole('straight')), chip('Весь сад: волны', null, () => app.whole('waves'))];
    if (tool === 'smooth') items = [chip('Разгладить всё', null, () => app.whole('none'))];
    t.append(...items); t.hidden = !items.length;
  }
  function setTool(id, silent) {
    tool = id; input.tool = id === 'rake' ? rake : id; document.body.dataset.tool = id;
    for (const [k, b] of Object.entries(toolBtns)) b.setAttribute('aria-pressed', String(k === id));
    app.select(null); tray(); if (silent) return;
    if (id !== 'hand' && ['overview', 'house', 'pond', 'chimes', 'veranda'].includes(rig.view)) rig.go('sand');
    const c = content().tools?.[input.tool] || (Array.isArray(content().tools) && content().tools.find((x) => x.id === input.tool)); if (c) note(c.hint || c.text || '', 5);
    app.refreshHints();
  }
  function note(text, sec = 3.5) { const n = $('hintline'); if (!text) return; n.textContent = text; n.classList.add('on'); hintT = sec; }
  function hideNote() { hintT = 0; $('hintline').classList.remove('on'); }
  function toast(title, text, cls = '', sec = 6) { toasts.push({ title, text, cls, sec }); if (toasts.length > 4) toasts.shift(); }

  /** Панель выбранного камня */
  function stonebar(st) {
    const b = $('stonebar'); b.replaceChildren(); b.hidden = !st; if (!st) return; const O = ctx.parts.sand.ops;
    const act = (fn) => () => { ctx.parts.sand.checkpoint(); fn(); ctx.parts.sand.touch(); ctx.shadowsDirty = true; ctx.bus.emit('stone:edit', { id: st.id }); };
    b.append(h('b', { text: KINDS.find((k) => k[0] === st.kind)?.[1] || 'Камень' }),
      chip('⟲', null, act(() => { st.rot += Math.PI / 12; O.pose(st); })), chip('⟳', null, act(() => { st.rot -= Math.PI / 12; O.pose(st); })),
      chip('Меньше', null, act(() => { st.scale = Math.max(0.55, st.scale * 0.9); O.resize(st); O.setBushes(st); })), chip('Больше', null, act(() => { st.scale = Math.min(1.6, st.scale * 1.1); O.resize(st); O.setBushes(st); })),
      st.bushes.length ? chip('Без зелени', null, act(() => { O.clearBushes(st); stonebar(st); })) : null, chip('Убрать', null, act(() => { O.remove(st); ctx.bus.emit('stone:remove', { id: st.id }); app.select(null); }), 'act'));
  }
  return {
    build, setTool, tray, note, hideNote, toast, stonebar, setSub: (t) => { if (t) $('subtitle').textContent = t; }, get tool() { return tool; },
    setTimeIcon(t) { time = t; top.time.innerHTML = icon(t); const n = TIMES.find((x) => x[0] === t)?.[1]; top.time.setAttribute('aria-label', 'Время суток: ' + n); },
    setSoundIcon(on) { top.sound.innerHTML = icon(on ? 'sound' : 'mute'); top.sound.setAttribute('aria-pressed', 'false'); top.sound.setAttribute('aria-label', on ? 'Выключить звук' : 'Включить звук'); },
    setHarmony(v) { $('harmonyNum').textContent = Math.round(v); $('enso').style.strokeDasharray = `${Math.max(0, v * 0.97)} 100`; $('harmonyBtn').setAttribute('aria-label', `Гармония сада: ${Math.round(v)} из 100`); },
    update(dt) {
      if (hintT > 0 && (hintT -= dt) <= 0) $('hintline').classList.remove('on');
      toastT -= dt; const n = $('toast');
      if (toastT < 0 && n.classList.contains('on')) { n.classList.remove('on'); toastT = 1.2; } else if (toastT < 0 && toasts.length && hintT <= 0) { // ждём, пока погаснет строка подсказки
        const t = toasts.shift(); n.className = 'toast ' + t.cls; n.replaceChildren(t.title ? h('b', { text: t.title }) : '', t.text ? h('p', { text: t.text }) : ''); void n.offsetWidth; n.classList.add('on'); toastT = t.sec; }
    },
  };
}
