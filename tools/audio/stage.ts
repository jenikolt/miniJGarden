// tools/audio/stage.ts — стенд звука: мир без картинки, рендер по сценарию, события.
import * as THREE from 'three';
import { createBus, createEnv } from '../../src/core/env.ts';
import { BRIDGE_EYE, TEA } from '../../src/core/layout.ts';
import { createSoundscape } from '../../src/audio/soundscape.ts';
import { makeRand } from '../../src/audio/dsp.ts';
import type { Soundscape } from '../../src/audio/soundscape.ts';
import type { BusEvent, HandTool, Place, Volumes } from '../../src/core/types.ts';

/** Стенд шлёт и неполные данные: звук обязан их пережить. */
export type Emit = (type: BusEvent, d?: object) => void;
type World = ReturnType<typeof world>;
export type Script = (t: number, emit: Emit, w: World) => void;
/** Часть сценария, которой мир не нужен. */
type Play = (t: number, emit: Emit) => void;
export type Cue = [at: number, type: BusEvent, d: object];
export interface RenderOpts { sec: number; hour?: number; script?: Script; fxOnly?: boolean; vol?: Partial<Volumes>; seed?: number; view?: Place; /** Снять сумму до компрессора. */ raw?: boolean; tick?: (sc: Soundscape, t: number) => void; /** Другая сборка звука — для сверки с прежней версией. */ make?: typeof createSoundscape }

export const SR = 44100, STEP = 0.04;
export const AT = { knock: { x: 4.35, y: 0.5, z: -2.6 }, eave: { x: -4, y: 2.6, z: -1.8 }, sand: { x: -1.5, z: 3 }, pond: { x: 7.6, y: 0, z: -3 }, cat: { x: -4, y: 0.5, z: -2.9 }, lamp: { x: 3.7, y: 1, z: 0.35 }, tree: { x: -14, y: 4, z: -12 }, cup: { x: TEA.cup.x, y: 0.86, z: TEA.cup.z }, shoji: { x: TEA.table.x, y: 1.5, z: -3.6 }, feet: { x: 7.8, y: -0.12, z: 0.2 } };
export function world(hour: number, view: Place = 'garden') {
  const bus = createBus(), env = createEnv(bus), camera = new THREE.PerspectiveCamera(32, 1.6, 0.5, 220);
  camera.position.set(8.5, 9.5, 18.5); camera.lookAt(-0.5, 0.2, 0);
  if (view !== 'garden') { const e = view === 'tea' ? TEA.eye : BRIDGE_EYE; camera.position.set(e.x, e.y, e.z); camera.lookAt(e.x, e.y - 0.5, e.z + 4); }
  camera.updateMatrixWorld(); env.jump(hour); env.update(0, 0);
  return { bus, env, camera };
}
/** Случайность ядра (порывы ветра) в стенде повторяема: два рендера с одним зерном совпадают. */
export async function render({ sec, hour = 16.2, script, fxOnly = false, vol, seed = 7, view = 'garden', raw = false, tick, make = createSoundscape }: RenderOpts) {
  const oc = new OfflineAudioContext(2, Math.round(sec * SR), SR), rnd = Math.random, R = makeRand(seed + 1);
  Math.random = R; const w = world(hour, view), sc = make(oc, w, { seed, view });
  if (fxOnly) { sc.nature.update = () => {}; sc.music.update = () => {}; }
  if (vol) sc.setVolumes(vol, true);
  if (raw) { sc.engine.sum.disconnect(); sc.engine.sum.connect(oc.destination); }
  sc.fadeTo(1, fxOnly ? 0.001 : 3);
  let cost = 0, n = 0, worst = 0;
  const step = (t: number) => { w.env.update(STEP, t); script?.(t, (type, d) => (w.bus.emit as Emit)(type, d), w); tick?.(sc, t); const c = performance.now(); sc.update(STEP, t); const e = performance.now() - c; cost += e; worst = Math.max(worst, e); n++; };
  for (let k = 1; k * STEP < sec; k++) { const t = k * STEP; oc.suspend(t).then(() => { step(t); oc.resume(); }); }
  const t0 = performance.now(); let buf: AudioBuffer; try { buf = await oc.startRendering(); } finally { Math.random = rnd; }
  return { buf, info: { voices: sc.engine.maxSeen, dropped: sc.engine.dropped, updMs: +(cost / n).toFixed(4), worstMs: +worst.toFixed(2), renderX: +((sec * 1000) / (performance.now() - t0)).toFixed(0) } };
}
export const once = (list: Cue[]): Play => { const q = [...list].sort((a, b) => a[0] - b[0]); return (t, emit) => { while (q.length && q[0][0] <= t) { const [, type, d] = q.shift()!; emit(type, d); } }; };
export const strokes = (tool: HandTool | 'ring', from: number, to: number, speed = 1.6): Play => (t, emit) => { if (t >= from && t < to) { const u = (t - from) / (to - from); emit('sand:rake', { tool, speed: speed * Math.sin(Math.PI * u) ** 0.6, x: -5 + 7 * u, z: 3 }); } else if (t >= to && t < to + 0.05) emit('sand:end', {}); };
