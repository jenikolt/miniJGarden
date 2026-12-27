// audio/soundscape.ts — сборка звука на любом BaseAudioContext (живой или OfflineAudioContext).
import { Engine } from './engine.ts';
import { Nature } from './nature.ts';
import { Music } from './music.ts';
import { SandVoice } from './sandfx.ts';
import { TeaVoice } from './tea.ts';
import { createPreview } from './preview.ts';
import { bindFx } from './fx.ts';
import type { Ctx, Place, Volumes } from '../core/types.ts';
import type { EngineOpts } from './engine.ts';

/** Часть контекста сада, нужная звуку: офлайн-рендер собирает только её. */
export type SoundCtx = Pick<Ctx, 'bus' | 'env' | 'camera'> & Partial<Pick<Ctx, 'parts'>>;
export interface SoundscapeOpts extends EngineOpts { /** Где игрок к моменту запуска звука. */ view?: Place; live?: () => boolean; defer?: (fn: () => void) => void }
export interface Soundscape {
  engine: Engine; music: Music; nature: Nature;
  update(dt: number, t?: number): void; setVolumes(v?: Partial<Volumes>, instant?: boolean): void; preview(group: keyof Volumes): void; fadeTo(v: number, sec: number): void; dispose(): void;
}

const WARM = ['knock1', 'knock2', 'tick', 'paper', 'hiss', 'grit', 'lift', 'place', 'clack1', 'clack2', 'ema1', 'ema2', 'furin', 'drip', 'pour', 'bush', 'culm', 'splash1', 'splash2', 'plop', 'bowl', 'flame', 'breath', 'uguisu', 'tit', 'robin', 'dove', 'owl', 'suzumushi', 'korogi', 'meow', 'purr', 'reset', 'rin',
  'shojiOpen', 'teaStream', 'potLift', 'potSet1', 'teaDrop', 'cupLift', 'sip1', 'cupSet1', 'potSet2', 'cupSet2', 'sip2', 'sip3', 'sipLast', 'shojiClose'];

/** opts: {mobile, seed, live(): играет ли контекст, defer(fn): отложить шаг прогрева (нет — сразу)} */
export function createSoundscape(actx: BaseAudioContext, { bus, env, camera, parts }: SoundCtx, opts: SoundscapeOpts = {}): Soundscape {
  const engine = new Engine(actx, opts), nature = new Nature(engine, env), music = new Music(engine, env), sand = new SandVoice(engine), tea = new TeaVoice(engine, parts);
  const live = opts.live || (() => true);
  const unbind = bindFx({ bus, engine, nature, music, sand, tea, live }), preview = createPreview(engine, nature, music);
  engine.setView(opts.view ?? 'garden', true);
  const unview = bus.on('view:change', ({ view }) => { engine.setView(view); if (view !== 'tea') tea.end({}, false); }); // и при выключенном звуке
  // прогрев банка маленькими порциями: сначала то, что слышно первым
  const queue: (() => unknown)[] = [() => engine.buildReverb(), () => engine.bank.get('knock1'), ...nature.steps(), ...music.steps(), ...WARM.map((n) => () => engine.bank.get(n))];
  let dead = false;
  const pump = () => { if (dead) return; const f = queue.shift(); if (!f) return; try { f(); } catch (e) { console.warn('[audio]', e); } opts.defer!(pump); };
  if (opts.defer) opts.defer(pump); else while (queue.length) queue.shift()!();
  return {
    engine, music, nature,
    update(dt: number) { engine.setListener(camera); nature.update(dt); sand.update(dt); tea.update(); music.update(dt); },
    setVolumes: (v, instant) => engine.setVolumes(v, instant), preview,
    fadeTo: (v, sec) => engine.fadeTo(v, sec),
    dispose() { dead = true; unbind(); unview(); },
  };
}
