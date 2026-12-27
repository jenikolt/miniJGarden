// tools/audio/entry.ts — страница офлайн-рендера звука: тот же движок на OfflineAudioContext.
import * as THREE from 'three';
import { createBus, createEnv } from '../../src/core/env.ts';
import { createSoundscape } from '../../src/audio/soundscape.ts';
import { createAudio } from '../../src/audio/index.ts';
import type { BusEvent, HandTool, Volumes } from '../../src/core/types.ts';

/** Стенд шлёт и неполные данные: звук обязан их пережить. */
type Emit = (type: BusEvent, d?: object) => void;
type World = ReturnType<typeof world>;
type Script = (t: number, emit: Emit, w: World) => void;
/** Часть сценария, которой мир не нужен. */
type Play = (t: number, emit: Emit) => void;
type Cue = [at: number, type: BusEvent, d: object];
interface RenderOpts { sec: number; hour?: number; script?: Script; fxOnly?: boolean; vol?: Partial<Volumes>; seed?: number }
type Job = Omit<RenderOpts, 'script'> & { script: () => Script };
declare global { interface Window { jobs: string[]; runJob(name: string): Promise<unknown>; liveTest(): Promise<unknown> } }

const SR = 44100, STEP = 0.04;
const AT = { knock: { x: 4.35, y: 0.5, z: -2.6 }, eave: { x: -4, y: 2.6, z: -1.8 }, sand: { x: -1.5, z: 3 }, pond: { x: 7.6, y: 0, z: -3 }, cat: { x: -4, y: 0.5, z: -2.9 }, lamp: { x: 3.7, y: 1, z: 0.35 }, tree: { x: -14, y: 4, z: -12 } };
function world(hour: number) {
  const bus = createBus(), env = createEnv(bus), camera = new THREE.PerspectiveCamera(32, 1.6, 0.5, 220);
  camera.position.set(8.5, 9.5, 18.5); camera.lookAt(-0.5, 0.2, 0); camera.updateMatrixWorld(); env.jump(hour); env.update(0, 0);
  return { bus, env, camera };
}
/** Сценарий: script(t, emit, w) вызывается каждый шаг. */
async function render({ sec, hour = 16.2, script, fxOnly = false, vol, seed = 7 }: RenderOpts) {
  const oc = new OfflineAudioContext(2, Math.round(sec * SR), SR), w = world(hour), sc = createSoundscape(oc, w, { seed });
  if (fxOnly) { sc.nature.update = () => {}; sc.music.update = () => {}; }
  if (vol) { sc.setVolumes(vol); for (const k of Object.values(sc.engine.buses)) { k.dry.gain.value = k.dryK.v; k.send.gain.value = k.sendK.v; } }
  sc.fadeTo(1, fxOnly ? 0.001 : 3);
  let cost = 0, n = 0, worst = 0;
  const step = (t: number) => { w.env.update(STEP, t); script?.(t, (type, d) => (w.bus.emit as Emit)(type, d), w); const c = performance.now(); sc.update(STEP, t); const e = performance.now() - c; cost += e; worst = Math.max(worst, e); n++; };
  for (let k = 1; k * STEP < sec; k++) { const t = k * STEP; oc.suspend(t).then(() => { step(t); oc.resume(); }); }
  const t0 = performance.now(), buf = await oc.startRendering();
  return { buf, info: { voices: sc.engine.maxSeen, dropped: sc.engine.dropped, updMs: +(cost / n).toFixed(4), worstMs: +worst.toFixed(2), renderX: +((sec * 1000) / (performance.now() - t0)).toFixed(0) } };
}
const once = (list: Cue[]): Play => { const q = [...list].sort((a, b) => a[0] - b[0]); return (t, emit) => { while (q.length && q[0][0] <= t) { const [, type, d] = q.shift()!; emit(type, d); } }; };
const strokes = (tool: HandTool | 'ring', from: number, to: number, speed = 1.6): Play => (t, emit) => { if (t >= from && t < to) { const u = (t - from) / (to - from); emit('sand:rake', { tool, speed: speed * Math.sin(Math.PI * u) ** 0.6, x: -5 + 7 * u, z: 3 }); } else if (t >= to && t < to + 0.05) emit('sand:end', {}); };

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
  storm: Array.from({ length: 90 }, (_, i): Cue => [0.2 + i * 0.02, (['shishi:knock', 'stone:place', 'koi:splash', 'game:milestone', 'chime:ring', 'ema:clack', 'stone:bump'] as const)[i % 7], { ...AT.sand, size: 1, power: 1, index: i }]),
};
const TAIL: Record<string, number> = { purr: 5, milestone: 9, principle: 7, koan: 7, reset: 6, bird: 4, storm: 6, chime: 5 };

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
for (const [k, l] of Object.entries(FX)) JOBS[k] = { sec: TAIL[k] || 3, fxOnly: true, script: () => once(l) };
JOBS.owl = { sec: 4, hour: 22, fxOnly: true, script: () => once(FX.bird) }; JOBS.cricket = { sec: 3, hour: 22, fxOnly: true, script: () => once([[0.2, 'cricket:chirp', { x: 4, y: 0, z: 5 }]]) };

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
