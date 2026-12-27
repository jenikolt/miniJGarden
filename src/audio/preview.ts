// audio/preview.ts — короткий пример группы, когда отпустили её ползунок. Новый пример мягко обрывает прежний.
import { PLACES, SAND } from '../core/layout.ts';
import { midi } from './dsp.ts';
import type { Volumes } from '../core/types.ts';
import type { BusName, Engine, PlayOpts, Voice } from './engine.ts';
import type { Nature } from './nature.ts';
import type { Music } from './music.ts';

const EMA = { x: -3.1, y: 2.5, z: -1.8 }, BELL = { x: -5.1, y: 2.6, z: -1.8 }, SHORE = { x: 7.7, y: 0, z: -1.1 }, KNOCK = { ...PLACES.shishi, y: 0.5 };
const LEAD = 0.14; // с: ползунок успевает доехать до новой громкости

export function createPreview(e: Engine, nature: Nature, music: Music) {
  let mine: Voice[] = [];
  const say = (name: string, o: PlayOpts, at = 0) => { const v = e.play(name, { prio: 2, ...o, when: e.now + LEAD + at }); if (v) mine.push(v); };
  const koto = (deg: number, at: number, g: number) => { const m = music.note(deg), base = m < 58 ? 55 : m < 63 ? 60 : m < 68 ? 65 : 70; say('koto' + base, { bus: 'music', gain: 0.12 * g, rate: midi(m) / midi(base), lp: 3600, pan: -0.1, send: 0.55, dur: 3, fadeOut: 0.8 }, at); };
  const samples: Record<BusName, () => void> = {
    music() { koto(5, 0, 0.7); koto(7, 0.42, 0.75); koto(8, 0.84, 0.85); },
    wind() { nature.swell('wind', 2.2); },
    water() { nature.swell('water', 2); say('drip', { bus: 'water', ...SHORE, gain: 0.07, send: 0.3 }, 0.7); },
    shishi() { say('knock1', { bus: 'shishi', ...KNOCK, gain: 0.29, send: 0.42 }); },
    plaques() { [0.1, 0.055, 0.08].forEach((gain, i) => say(i % 2 ? 'ema2' : 'ema1', { bus: 'plaques', ...EMA, gain, rate: 1 - i * 0.05, lp: 6500, send: 0.28 }, [0, 0.13, 0.36][i])); },
    chimes() { say('furin', { bus: 'chimes', ...BELL, gain: 0.044, lp: 7500, send: 0.6, dur: 3, fadeOut: 1 }); say('furin', { bus: 'chimes', ...BELL, gain: 0.03, rate: midi(91) / midi(86), lp: 6500, send: 0.6, dur: 2.6, fadeOut: 1 }, 0.42); },
    life() { say('splash1', { bus: 'life', ...SHORE, gain: 0.11, send: 0.3 }); if (nature.env.night > 0.5) say('korogi', { bus: 'life', x: 4.6, y: 0.1, z: -6.9, gain: 0.03, send: 0.3 }, 0.7); else say('tit', { bus: 'life', x: 2, y: 5, z: -14, gain: 0.035, lp: 6500, send: 0.6 }, 0.6); },
    hands() { say('hiss', { bus: 'hands', near: true, gain: 0.1, lp: 1900, dur: 0.75, fadeIn: 0.2, fadeOut: 0.4 }); say('place', { bus: 'hands', near: true, x: SAND.cx, y: 0, z: SAND.cz, gain: 0.2, rate: 1.15, send: 0.14 }, 0.85); },
  };
  const ANY: BusName[] = ['shishi', 'music', 'chimes', 'water', 'hands', 'life', 'plaques', 'wind']; // общая громкость: самый узнаваемый из включённых
  return (group: keyof Volumes) => {
    for (const v of mine) if (e.voices.includes(v)) v.stop(0.04); mine = []; nature.calm();
    const g = group === 'master' ? ANY.find((n) => e.level(n) > 0) : group;
    if (g && e.level(g) > 0 && e.masterK.v > 0) samples[g]?.();
  };
}
