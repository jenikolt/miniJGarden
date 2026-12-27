// tools/audio/checks.ts — измерения: независимость групп громкости, акустика мест, примеры ползунков.
import { BUSES } from '../../src/audio/engine.ts';
import type { BusName } from '../../src/audio/engine.ts';
import type { Volumes } from '../../src/core/types.ts';
import { AT, SR, once, render, strokes } from './stage.ts';
import type { Cue, RenderOpts } from './stage.ts';

interface Verdict { ok: boolean; lines: string[] }
export const db = (v: number) => (v <= 0 ? -Infinity : 20 * Math.log10(v)), f1 = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : '-inf');
const each = (b: AudioBuffer, from: number, fn: (v: number, c: number, i: number) => void) => { for (let c = 0; c < 2; c++) { const x = b.getChannelData(c); for (let i = Math.round(from * SR); i < x.length; i++) fn(x[i], c, i); } };
export const rms = (b: AudioBuffer, from = 0) => { let e = 0, n = 0; each(b, from, (v) => { e += v * v; n++; }); return Math.sqrt(e / n); };
const peak = (b: AudioBuffer) => { let p = 0; each(b, 0, (v) => { p = Math.max(p, Math.abs(v)); }); return p; };
/** Громкость остатка a − b − c. */
export const residual = (a: AudioBuffer, b: AudioBuffer, c?: AudioBuffer) => { let e = 0, n = 0; each(a, 0, (v, ch, i) => { const d = v - b.getChannelData(ch)[i] - (c ? c.getChannelData(ch)[i] : 0); e += d * d; n++; }); return Math.sqrt(e / n); };
/** Только верх, выше 3 кГц: мера «глухоты». */
const top = async (b: AudioBuffer) => { const oc = new OfflineAudioContext(2, b.length, SR), s = oc.createBufferSource(); s.buffer = b; let n: AudioNode = s; for (let i = 0; i < 3; i++) { const f = oc.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 3000; n = n.connect(f); } n.connect(oc.destination); s.start(); return oc.startRendering(); };
const vols = (def: number, over: Partial<Volumes> = {}) => ({ ...Object.fromEntries(BUSES.map((n) => [n, def])), ...over });

/** Все события шины со звуком и вся среда, реже лимита голосов. Нет только game:milestone: слышимая чаша нарочно приглушает музыку на 7 с. */
export const FULL: Cue[] = [
  [1, 'shishi:knock', AT.knock], [1.5, 'shishi:pour', AT.knock], [3, 'chime:ring', { ...AT.eave, power: 0.8, index: 1 }], [3.6, 'ema:clack', { ...AT.eave, power: 0.8 }], [4, 'koi:splash', { ...AT.pond, power: 0.8 }], [5, 'frog:plop', { ...AT.pond, power: 0.7 }],
  [6, 'cat:meow', AT.cat], [7, 'cat:purr', AT.cat], [8, 'lantern:lit', AT.lamp], [9, 'bird:sing', AT.tree], [10, 'cricket:chirp', AT.tree], [11, 'stone:lift', AT.sand], [11.6, 'stone:place', { ...AT.sand, size: 0.5 }], [12, 'stone:bump', { ...AT.sand, power: 0.6 }], [12.5, 'stone:select', {}], [13, 'bush:place', AT.sand],
  [14, 'ui:open', {}], [14.5, 'ui:close', {}], [15, 'ui:click', {}], [16, 'tea:ware', { ...AT.cup, what: 'pot', move: 'lift' }], [16.4, 'tea:pour', { ...AT.cup, on: true }], [19, 'tea:pour', { ...AT.cup, on: false }], [19.5, 'tea:ware', { ...AT.cup, what: 'cup', move: 'set' }], [20, 'tea:sip', { ...AT.cup, left: 0 }], [21, 'shoji:slide', { ...AT.shoji, open: true }],
  [23, 'game:principle', { id: 'x', on: true }], [24, 'game:koan', { text: '' }], [25, 'garden:reset', {}], [33, 'shishi:knock', AT.knock],
];
export const scene = (o: Partial<RenderOpts> = {}): RenderOpts => { const run = once(FULL), rake = strokes('rake5', 26, 28); return { sec: 40, hour: 20.4, raw: true, ...o, script: (t, emit) => { run(t, emit); rake(t, emit); } }; };

/** Сумма снята до общего компрессора: там группы обязаны складываться точно. */
export async function groupTest(): Promise<Verdict> {
  const lines: string[] = []; let ok = true;
  const full = (await render(scene())).buf, none = peak((await render(scene({ vol: vols(0) }))).buf);
  if (none > 0) ok = false; lines.push(`все группы на 0: пик ${f1(db(none))} дБ; всё на 0,75: rms ${f1(db(rms(full)))} дБ`);
  const out = (await render(scene({ raw: false }))).buf;
  for (const g of BUSES) {
    const solo = (await render(scene({ vol: vols(0, { [g]: 0.75 }) }))).buf, mute = (await render(scene({ vol: vols(0.75, { [g]: 0 }) }))).buf;
    const left = db(residual(full, mute, solo)), rest = (await render(scene({ raw: false, vol: vols(0.75, { [g]: 0 }) }))).buf;
    if (!(rms(solo) > 1e-5) || left > -90) ok = false;
    lines.push(`${g.padEnd(8)} соло ${f1(db(rms(solo)))} дБ, пик ${f1(db(peak(solo)))}; полная − без неё − соло = ${f1(left)} дБ; на выходе без неё ${f1(db(rms(rest)) - db(rms(out)))} дБ`);
  }
  // ползунок в движении: 0,75 → 0 на ходу, через две секунды группы нет
  for (const g of BUSES) {
    let set = false; const moved = (await render(scene({ sec: 26, vol: vols(0, { [g]: 0.75 }), tick: (sc, t) => { if (t > 4 && !set) { set = true; sc.setVolumes({ [g]: 0 }); } } }))).buf, p = db(rms(moved, 6.5));
    if (p > -100) { ok = false; lines.push(`${g}: через 2,5 с после нуля ещё ${f1(p)} дБ`); }
  }
  return { ok, lines };
}

/** Среда и события из трёх мест: громкость, яркость, запас до ограничителя. */
export async function viewTest(): Promise<Verdict> {
  const lines: string[] = []; let ok = true; const V = ['garden', 'tea', 'bridge'] as const, base: Partial<Record<BusName, [all: number, top: number]>> = {};
  for (const g of BUSES) {
    const row: string[] = [];
    for (const view of V) {
      const b = (await render(scene({ view, vol: vols(0, { [g]: 0.75 }) }))).buf, r = db(rms(b)), h = db(rms(await top(b))), at0 = (base[g] ??= [r, h]);
      row.push(view === 'garden' ? `сад ${f1(r)} дБ` : `${view} ${f1(r - at0[0])}, верх ${f1(h - at0[1])}`);
    }
    lines.push(g.padEnd(8) + row.join(' | '));
  }
  // худший случай: полный порыв, все колокольчики и таблички, кормёжка карпов под ногами
  for (const view of V) for (const raw of [true, false]) {
    const cues: Cue[] = [[0.6, 'shishi:knock', AT.knock]]; for (let i = 0; i < 60; i++) { const t = 0.5 + i * 0.07; cues.push([t, 'chime:ring', { ...AT.eave, x: -7.5 + (i % 6) * 0.55, power: 1, index: i % 6 }], [t + 0.02, 'ema:clack', { x: -3.1, y: 2.5, z: -1.8, power: 1 }], [t + 0.03, 'koi:splash', { ...AT.feet, power: 1 }], [t + 0.05, 'frog:plop', { ...AT.feet, power: 1 }]); }
    const { buf, info } = await render({ sec: 7, hour: 21, view, raw, script: once(cues) }), p = db(peak(buf)); if (!raw && p > -0.5) ok = false;
    lines.push(`${view} натиск ${raw ? 'до компрессора' : 'на выходе'}: пик ${f1(p)} дБ, rms ${f1(db(rms(buf)))} дБ, голосов ${info.voices}, отброшено ${info.dropped}`);
  }
  // переход туда и обратно без щелчка: наибольшая вторая разность не больше, чем без переходов
  const curv = (b: AudioBuffer) => { let j = 0; const x = b.getChannelData(0); for (let i = 2; i < x.length; i++) j = Math.max(j, Math.abs(x[i] - 2 * x[i - 1] + x[i - 2])); return j; };
  const quiet: Partial<RenderOpts> = { sec: 14, hour: 16, raw: true, script: undefined }, still = curv((await render({ ...quiet, sec: 14 })).buf);
  const moved = (await render({ ...quiet, sec: 14, script: once([[4, 'view:change', { view: 'tea' }], [7, 'view:change', { view: 'bridge' }], [10, 'view:change', { view: 'garden' }]]) })).buf;
  lines.push(`переходы: резкость ${curv(moved).toFixed(4)}, без них ${still.toFixed(4)}`); if (curv(moved) > still * 2) ok = false;
  return { ok, lines };
}

/** Пример группы: слышен, свой, не щёлкает; новый обрывает прежний; на нуле молчит. */
export async function previewTest(): Promise<Verdict> {
  const lines: string[] = []; let ok = true; const calm: RenderOpts = { sec: 7, hour: 16, raw: true };
  const run = (g: keyof Volumes, vol: Partial<Volumes>, times = [3]) => { const at = [...times]; return render({ ...calm, vol, tick: (sc, t) => { if (at.length && t >= at[0]) { at.shift(); sc.preview(g); } } }); };
  const part = (b: AudioBuffer, a: number, z: number) => { let e = 0, n = 0; each(b, a, (v, _c, i) => { if (i < z * SR) { e += v * v; n++; } }); return db(Math.sqrt(e / n)); };
  for (const g of BUSES) {
    const only = vols(0, { [g]: 0.75 }), still = (await render({ ...calm, vol: only })).buf, one = (await run(g, only)).buf, many = (await run(g, only, [3, 3.2, 3.4, 3.6])).buf, off = (await run(g, vols(0.75, { [g]: 0 }))).buf, offStill = (await render({ ...calm, vol: vols(0.75, { [g]: 0 }) })).buf;
    const a = part(one, 3.1, 4.8), s = part(still, 3.1, 4.8), leak = db(residual(off, offStill));
    if (!(a > s + 4) || leak > -90 || peak(many) > peak(one) * 1.45) ok = false;
    lines.push(`${g.padEnd(8)} пример ${f1(a)} дБ против ${f1(s)}; пик ${f1(db(peak(one)))}, четыре подряд ${f1(db(peak(many)))}; на нуле остаток ${f1(leak)}`);
  }
  const m = (await run('master', vols(0.75))).buf; lines.push(`master   пик ${f1(db(peak(m)))}`);
  return { ok, lines };
}
