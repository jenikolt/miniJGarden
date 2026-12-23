// audio/soundscape.js — сборка звука на любом BaseAudioContext (живой или OfflineAudioContext).
import { Engine } from './engine.js';
import { Nature } from './nature.js';
import { Music } from './music.js';
import { SandVoice } from './sandfx.js';
import { bindFx } from './fx.js';

const WARM = ['knock1', 'knock2', 'tick', 'paper', 'hiss', 'grit', 'lift', 'place', 'clack1', 'clack2', 'ema1', 'ema2', 'furin', 'drip', 'pour', 'bush', 'culm', 'splash1', 'splash2', 'plop', 'bowl', 'flame', 'breath', 'uguisu', 'tit', 'robin', 'dove', 'owl', 'suzumushi', 'korogi', 'meow', 'purr', 'reset', 'rin'];

/** opts: {mobile, seed, live(): играет ли контекст, defer(fn): отложить шаг прогрева (нет — сразу)} */
export function createSoundscape(actx, { bus, env, camera }, opts = {}) {
  const engine = new Engine(actx, opts), nature = new Nature(engine, env), music = new Music(engine, env), sand = new SandVoice(engine);
  const live = opts.live || (() => true);
  const unbind = bindFx({ bus, engine, nature, music, sand, live });
  // прогрев банка маленькими порциями: сначала то, что слышно первым
  const queue = [() => engine.buildReverb(), () => engine.bank.get('knock1'), ...nature.steps(), ...music.steps(), ...WARM.map((n) => () => engine.bank.get(n))];
  let dead = false;
  const pump = () => { if (dead) return; const f = queue.shift(); if (!f) return; try { f(); } catch (e) { console.warn('[audio]', e); } opts.defer(pump); };
  if (opts.defer) opts.defer(pump); else while (queue.length) queue.shift()();
  return {
    engine, music, nature,
    update(dt) { engine.setListener(camera); nature.update(dt); sand.update(dt); music.update(dt); },
    setVolumes: (v) => engine.setVolumes(v),
    fadeTo: (v, sec) => engine.fadeTo(v, sec),
    dispose() { dead = true; unbind(); },
  };
}
