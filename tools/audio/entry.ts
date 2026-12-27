// tools/audio/entry.ts — страница офлайн-рендера звука: тот же движок на OfflineAudioContext.
import { createAudio } from '../../src/audio/index.ts';
import type { BusEvent } from '../../src/core/types.ts';
import { AT, SR, once, render, strokes, world } from './stage.ts';
import type { Cue, Emit, RenderOpts, Script } from './stage.ts';
import { groupTest, viewTest, previewTest } from './checks.ts';

type Job = Omit<RenderOpts, 'script'> & { script: () => Script };
declare global { interface Window { jobs: string[]; runJob(name: string): Promise<unknown>; liveTest(): Promise<unknown>; checks: Record<string, () => Promise<unknown>> } }

const FX: Record<string, Cue[]> = {
  knock: [[0.2, 'shishi:knock', AT.knock]], pour: [[0.2, 'shishi:pour', AT.knock]],
  chime: [0, 1, 2, 3, 4].map((i) => [0.2 + i * 0.5, 'chime:ring', { ...AT.eave, power: 0.7, index: i }]),
  ema: [0, 0.13, 0.31, 0.6].map((d, i) => [0.2 + d, 'ema:clack', { ...AT.eave, power: 0.9 - i * 0.2 }]),
  lantern: [[0.2, 'lantern:lit', AT.lamp]], splash: [[0.2, 'koi:splash', { ...AT.pond, power: 0.9 }], [1.8, 'koi:splash', { ...AT.pond, power: 0.3 }]], plop: [[0.2, 'frog:plop', { ...AT.pond, power: 0.7 }]],
  purr: [[0.2, 'cat:purr', AT.cat]], meow: [[0.2, 'cat:meow', AT.cat]], bird: [[0.2, 'bird:sing', AT.tree]],
  lift: [[0.2, 'stone:lift', AT.sand]], placeSmall: [[0.2, 'stone:place', { size: 0.1, ...AT.sand }]], placeBig: [[0.2, 'stone:place', { size: 1, ...AT.sand }]],
  bump: [[0.2, 'stone:bump', { power: 0.8 }], [0.8, 'stone:bump', { power: 0.3 }]], select: [[0.2, 'stone:select', {}]], bush: [[0.2, 'bush:place', AT.sand]], reset: [[0.2, 'garden:reset', {}]],
  uiClick: [[0.2, 'ui:click', {}]], uiOpen: [[0.2, 'ui:open', {}]], uiClose: [[0.2, 'ui:close', {}]],
  principle: [[0.2, 'game:principle', { id: 'a', on: true }]], milestone: [[0.2, 'game:milestone', { id: 'm' }]], koan: [[0.2, 'game:koan', { text: '' }]],
  teaPour: [[0.2, 'tea:pour', { ...AT.cup, on: true }], [2.9, 'tea:pour', { ...AT.cup, on: false }]],
  teaSip: [[0.2, 'tea:sip', { ...AT.cup, left: 0.67 }], [2, 'tea:sip', { ...AT.cup, left: 0.33 }], [3.8, 'tea:sip', { ...AT.cup, left: 0 }]],
  teaWare: [[0.2, 'tea:ware', { ...AT.cup, what: 'pot', move: 'lift' }], [1, 'tea:ware', { ...AT.cup, what: 'pot', move: 'set' }], [1.8, 'tea:ware', { ...AT.cup, what: 'cup', move: 'lift' }], [2.6, 'tea:ware', { ...AT.cup, what: 'cup', move: 'set' }]],
  shojiOpen: [[0.2, 'shoji:slide', { ...AT.shoji, open: true }]], shojiClose: [[0.2, 'shoji:slide', { ...AT.shoji, open: false }]],
  storm: Array.from({ length: 90 }, (_, i): Cue => [0.2 + i * 0.02, (['shishi:knock', 'stone:place', 'koi:splash', 'game:milestone', 'chime:ring', 'ema:clack', 'stone:bump'] as const)[i % 7], { ...AT.sand, size: 1, power: 1, index: i }]),
};
const TAIL: Record<string, number> = { purr: 5, milestone: 9, principle: 7, koan: 7, reset: 6, bird: 4, storm: 6, chime: 5, teaPour: 4.5, teaSip: 6.5, teaWare: 3.5 };

function mixScript(withPlay: boolean): Script {
  const list: Cue[] = []; for (let t = 5; t < 200; t += 13.5) list.push([t, 'shishi:knock', AT.knock], [t + 0.5, 'shishi:pour', AT.knock]);
  if (withPlay) list.push([20, 'stone:select', {}], [20.6, 'stone:lift', AT.sand], [23, 'stone:place', { size: 0.8, ...AT.sand }], [26, 'stone:lift', AT.sand], [27.6, 'stone:place', { size: 0.2, ...AT.sand }], [27.7, 'stone:bump', { power: 0.5, ...AT.sand }], [31, 'bush:place', AT.sand], [32, 'game:principle', { id: 'x', on: true }], [44, 'koi:splash', { ...AT.pond, power: 0.7 }], [52, 'frog:plop', AT.pond], [60, 'game:milestone', {}], [70, 'cat:meow', AT.cat], [72, 'cat:purr', AT.cat], [76, 'ui:open', {}], [79, 'ui:close', {}], [83, 'garden:reset', {}]);
  const run = once(list), rakes = withPlay ? [strokes('rake5', 9, 12), strokes('rake5', 12.6, 15.6), strokes('stick', 36, 38.5, 0.9), strokes('ring', 39.2, 41.6, 1), strokes('smooth', 47, 50, 1.4)] : [];
  let nextC = 0;
  return (t, emit, w) => { run(t, emit); for (const r of rakes) r(t, emit); if (w.env.wind.gust > 0.15 && t > nextC) { nextC = t + 0.25 + Math.random() * 0.9; const i = Math.floor(Math.random() * 5); emit(i > 2 ? 'ema:clack' : 'chime:ring', { ...AT.eave, x: -9 + i * 2, power: w.env.wind.gust * (0.4 + Math.random() * 0.6), index: i }); } };
}
const JOBS: Record<string, Job> = {
  mixEvening: { sec: 90, hour: 18.6, script: () => mixScript(true) }, mixNight: { sec: 60, hour: 22, script: () => mixScript(false) }, mixDay: { sec: 60, hour: 11, script: () => mixScript(false) },
  music: { sec: 150, hour: 18.6, script: () => mixScript(false), vol: { wind: 0, water: 0, shishi: 0, plaques: 0, chimes: 0, life: 0 } }, nature: { sec: 60, hour: 21, script: () => mixScript(false), vol: { music: 0 } },
  rake5: { sec: 5, fxOnly: true, script: () => strokes('rake5', 0.3, 3.8) }, rake3: { sec: 5, fxOnly: true, script: () => strokes('rake3', 0.3, 3.8) }, stick: { sec: 5, fxOnly: true, script: () => strokes('stick', 0.3, 3.8, 1) }, smooth: { sec: 5, fxOnly: true, script: () => strokes('smooth', 0.3, 3.8) }, ring: { sec: 5, fxOnly: true, script: () => strokes('ring', 0.3, 3.8, 1) },
};
for (const [k, l] of Object.entries(FX)) JOBS[k] = { sec: TAIL[k] || 3, fxOnly: true, view: /^(tea|shoji)/.test(k) ? 'tea' : 'garden', script: () => once(l) };
JOBS.owl = { sec: 4, hour: 22, fxOnly: true, script: () => once(FX.bird) }; JOBS.cricket = { sec: 3, hour: 22, fxOnly: true, script: () => once([[0.2, 'cricket:chirp', { x: 4, y: 0, z: 5 }]]) };

JOBS.stormBridge = { ...JOBS.storm, view: 'bridge', script: () => once(FX.storm.map(([t, k, d]) => [t, k, { ...d, ...(k === 'koi:splash' ? AT.feet : k === 'chime:ring' ? AT.eave : {}) }])) };
JOBS.stormTea = { ...JOBS.stormBridge, view: 'tea' };
JOBS.mixTea = { sec: 60, hour: 18.6, view: 'tea', script: () => mixScript(false) }; JOBS.mixBridge = { sec: 60, hour: 18.6, view: 'bridge', script: () => mixScript(false) };
window.checks = { groups: groupTest, views: viewTest, preview: previewTest };
window.jobs = Object.keys(JOBS);
window.runJob = async (name) => {
  const J = JOBS[name], { buf, info } = await render({ ...J, script: J.script() }), n = buf.length, L = buf.getChannelData(0), R = buf.getChannelData(1), i16 = new Int16Array(n * 2);
  let pk = 0, dl = 0, dr = 0, jump = 0, jumpAt = 0, best = 0, acc = 0; const W = Math.round(SR * 0.1);
  for (let i = 0; i < n; i++) {
    const a = L[i], b = R[i]; pk = Math.max(pk, Math.abs(a), Math.abs(b)); dl += a; dr += b; acc += a * a + b * b; if (i % W === W - 1) { best = Math.max(best, acc / W / 2); acc = 0; }
    if (i > 1) { const j = Math.abs(a - 2 * L[i - 1] + L[i - 2]); if (j > jump) { jump = j; jumpAt = i / SR; } }
    i16[i * 2] = Math.max(-32768, Math.min(32767, Math.round(a * 32767))); i16[i * 2 + 1] = Math.max(-32768, Math.min(32767, Math.round(b * 32767)));
  }
  const u8 = new Uint8Array(i16.buffer); let s = ''; for (let i = 0; i < u8.length; i += 32768) s += (String.fromCharCode as { apply(self: null, codes: ArrayLike<number>): string }).apply(null, u8.subarray(i, i + 32768));
  const db = (v: number) => +(20 * Math.log10(v + 1e-9)).toFixed(1);
  return { pcm: btoa(s), m: { peak: db(pk), rms100: db(Math.sqrt(best)), dc: +(Math.max(Math.abs(dl), Math.abs(dr)) / n).toExponential(1), curv: +jump.toFixed(3), curvAt: +jumpAt.toFixed(3), end: +Math.abs(L[n - 1]).toFixed(5), ...info } };
};
// Живая проверка жизненного цикла createAudio (настоящий AudioContext после клика)
window.liveTest = () => new Promise((done) => {
  const w = world(18.6), a = createAudio({ ...w, quality: { mobile: false } }), out: Record<string, unknown> = { before: a.context === null }, nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
  w.bus.emit('ui:click'); a.update(0.03, 0);
  document.body.addEventListener('pointerup', async () => {
    const c0 = performance.now(); a.unlock(); out.unlockMs = +(performance.now() - c0).toFixed(1);
    let worst = 0, sum = 0; const N = 90; for (let i = 0; i < N; i++) { await nap(33); w.env.update(0.033, i / 30); if (i % 30 === 5) (w.bus.emit as Emit)('shishi:knock', AT.knock); const c = performance.now(); a.update(0.033, i / 30); const e = performance.now() - c; sum += e; worst = Math.max(worst, e); }
    out.state = a.context!.state; out.updMs = +(sum / N).toFixed(3); out.worstMs = +worst.toFixed(2);
    a.setEnabled(false); await nap(1000); out.off = a.context!.state; w.bus.emit('ui:click'); out.voicesOff = a.scape!.engine.voices.length;
    a.setEnabled(true); await nap(300); out.on = a.context!.state;
    Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); await nap(500); out.hidden = a.context!.state;
    Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); await nap(400); out.back = a.context!.state;
    a.setVolumes({ master: 0.5 }); a.setEnabled(false); done(out);
  }, { once: true });
});
document.body.dataset.ready = 'true';
