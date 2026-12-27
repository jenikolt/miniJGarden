// audio/fx.ts — отклик на события шины. Все уровни — здесь, одной таблицей на глаз режиссёра.
import { PLACES, SAND } from '../core/layout.ts';
import { clamp, midi } from './dsp.ts';
import type { Bus, BusEvent, BusEvents, PointXYZ, PointXZ } from '../core/types.ts';
import type { Engine, PlayOpts } from './engine.ts';
import type { Nature } from './nature.ts';
import type { Music } from './music.ts';
import type { SandVoice } from './sandfx.ts';
import type { TeaVoice } from './tea.ts';

export interface FxDeps { bus: Bus; engine: Engine; nature: Nature; music: Music; sand: SandVoice; tea: TeaVoice; live: () => boolean }

const CHIMES = [81, 86, 79, 91, 84, 93, 74, 88]; // ля5 ре6 соль5 соль6 до6 ля6 ре5 ми6
const CHIME0 = midi(86), num = (v: unknown, d: number) => (Number.isFinite(v) ? (v as number) : d);

export function bindFx({ bus, engine: e, nature, music, sand, tea, live }: FxDeps) {
  const R = e.rand, last = new Map<string, number>(), offs: (() => void)[] = [];
  // ограничитель частоты: одинаковые события не сыплются пулемётом
  const free = (key: string, gap: number) => { const n = e.now; if (n - (last.get(key) ?? -9) < gap) return false; last.set(key, n); return true; };
  const on = <K extends BusEvent>(type: K, fn: (d: BusEvents[K]) => void) => offs.push(bus.on(type, (d) => { if (live()) fn(d || ({} as BusEvents[K])); }));
  const at = (d: Partial<PointXYZ>, dx = 0, dz = 3) => ({ x: num(d.x, dx), y: num(d.y, 0.1), z: num(d.z, dz) });
  const flip = (a: string, b: string) => (R() < 0.5 ? a : b);

  // --- сад ---
  on('shishi:knock', (d) => {
    if (!free('knock', 0.25)) return;
    const o: PlayOpts & PointXYZ = { bus: 'shishi', ...at(d, PLACES.shishi.x, PLACES.shishi.z), gain: 0.29 * R.range(0.92, 1.05), rate: R.range(0.985, 1.015), send: 0.42, prio: 3 };
    const name = flip('knock1', 'knock2'); e.play(name, o); e.echo(name, o); music.onKnock();
  });
  on('shishi:pour', (d) => { if (free('pour', 0.5)) e.play('pour', { bus: 'shishi', ...at(d, PLACES.shishi.x, PLACES.shishi.z), gain: 0.13, rate: R.range(0.93, 1.06), send: 0.25 }); });
  on('chime:ring', (d) => {
    const i = Math.abs(Math.round(num(d.index, 0))), p = clamp(num(d.power, 0.5)); if (!free('chime' + i, 0.12)) return;
    e.play('furin', { bus: 'chimes', ...at(d, -3, -1.8), gain: 0.012 + 0.036 * p, rate: (midi(CHIMES[i % CHIMES.length]) / CHIME0) * R.range(0.998, 1.002), lp: 3200 + 5000 * p, send: 0.6 });
  });
  on('ema:clack', (d) => {
    const p = clamp(num(d.power, 0.5)); if (!free('ema', 0.045)) return;
    e.play(flip('ema1', 'ema2'), { bus: 'plaques', ...at(d, -6, -1.8), gain: 0.025 + 0.075 * p, rate: R.range(0.86, 1.16), lp: 2600 + 4500 * p, send: 0.28, prio: 0 });
  });
  on('lantern:lit', (d) => { if (free('flame', 0.08)) e.play('flame', { bus: 'hands', ...at(d), gain: 0.075, rate: R.range(0.88, 1.15), send: 0.3, prio: 0 }); });

  // --- вода и живность ---
  on('koi:splash', (d) => {
    const p = clamp(num(d.power, 0.5)); if (!free('splash', 0.12)) return;
    e.play(p > 0.55 ? 'splash2' : 'splash1', { bus: 'life', ...at(d, 7.6, -1), gain: 0.05 + 0.13 * p, rate: R.range(0.9, 1.15) * (1.12 - 0.2 * p), lp: 3500 + 6000 * p, send: 0.3 });
  });
  on('frog:plop', (d) => { if (free('plop', 0.2)) e.play('plop', { bus: 'life', ...at(d, 7.6, 2), gain: 0.1 + 0.1 * clamp(num(d.power, 0.6)), rate: R.range(0.92, 1.1), send: 0.38, prio: 2 }); });
  on('cat:purr', (d) => { if (free('purr', 3.2)) e.play('purr', { bus: 'life', ...at(d, PLACES.catBed.x, PLACES.catBed.z), gain: 0.16, rate: R.range(0.96, 1.04), prio: 2 }); });
  on('cat:meow', (d) => { if (free('meow', 0.7)) e.play('meow', { bus: 'life', ...at(d, PLACES.catBed.x, PLACES.catBed.z), gain: 0.085, rate: R.range(0.93, 1.1), send: 0.22, prio: 2 }); });
  on('bird:sing', (d) => { const p = at(d, -14, -14); nature.bird(p.x, num(d.y, 4), p.z); });
  on('cricket:chirp', (d) => nature.cricket(d));

  // --- песок и камни ---
  on('sand:rake', (d) => sand.rake(d));
  on('sand:end', () => sand.end());
  const stone = (d: Partial<PointXZ>) => ({ x: num(d.x, SAND.cx), y: 0, z: num(d.z, SAND.cz) });
  on('stone:lift', (d) => { if (free('lift', 0.1)) e.play('lift', { ...stone(d), gain: 0.16, rate: R.range(0.92, 1.1), send: 0.12, prio: 2 }); });
  on('stone:place', (d) => { const s = clamp(num(d.size, 0.5)); if (free('place', 0.08)) e.play('place', { ...stone(d), gain: 0.27 + 0.07 * s, rate: (1.5 - 0.72 * s) * R.range(0.97, 1.03), send: 0.16, prio: 3 }); });
  on('stone:bump', (d) => { const p = clamp(num(d.power, 0.5)); if (free('bump', 0.07)) e.play(flip('clack1', 'clack2'), { ...stone(d), gain: 0.06 + 0.17 * p, rate: R.range(0.8, 1.02), lp: 3000 + 5500 * p, send: 0.24, prio: 2 }); });
  on('stone:select', () => { if (free('select', 0.08)) e.play('clack2', { gain: 0.055, rate: R.range(1.3, 1.45), lp: 4200, send: 0.1 }); });
  on('bush:place', (d) => { if (free('bush', 0.1)) e.play('bush', { ...stone(d), gain: 0.2, rate: R.range(0.92, 1.1), send: 0.14, prio: 2 }); });
  on('garden:reset', () => { if (!free('reset', 1.5)) return; e.play('reset', { gain: 0.2, send: 0.2, prio: 3 }); e.play('bowl', { gain: 0.05, when: e.now + 2.3, rate: 0.75, send: 0.6, prio: 2 }); });

  // --- комната ---
  on('tea:pour', (d) => { if (d.on) tea.pour(d); });
  offs.push(bus.on('tea:pour', (d) => { if (d && !d.on) tea.pour(d); })); // конец струи нельзя пропустить и при выключенном звуке
  on('tea:sip', (d) => { if (free('sip', 0.5)) tea.sip(d); });
  on('tea:ware', (d) => { if (free('ware' + d.what + d.move, 0.12)) tea.ware(d); });
  on('shoji:slide', (d) => { if (free('shoji', 0.3)) tea.slide(d); });

  // --- интерфейс: дерево и бумага ---
  on('ui:click', () => { if (free('ui', 0.05)) e.play('tick', { gain: 0.085, rate: R.range(0.95, 1.07), send: 0.05, prio: 1 }); });
  on('ui:open', () => { if (free('ui', 0.05)) { e.play('paper', { gain: 0.085, rate: 1, send: 0.08 }); e.play('tick', { gain: 0.045, rate: 0.8, when: e.now + 0.24, send: 0.08 }); } });
  on('ui:close', () => { if (free('ui', 0.05)) { e.play('paper', { gain: 0.07, rate: 1.18, send: 0.08 }); e.play('tick', { gain: 0.055, rate: 0.66, when: e.now + 0.2, send: 0.08 }); } });

  // --- игра: чаши настроены по текущему ладу музыки ---
  let step = 0;
  on('game:principle', (d) => {
    if (!free('principle', 0.18)) return; const ok = d.on !== false; if (ok) step = (step + 1) % 5;
    e.play('bowl', { gain: ok ? 0.13 : 0.05, rate: midi(music.note(ok ? 5 + step : 0)) / midi(62), lp: ok ? 6000 : 1100, send: 0.5, prio: 2 });
  });
  on('game:milestone', () => { if (free('milestone', 2)) { if (e.level('hands')) music.duck(7); e.play('rin', { gain: 0.17, send: 0.6, prio: 3 }); e.play('rin', { gain: 0.05, rate: 1.5, when: e.now + 1.5, send: 0.7, prio: 2 }); } });
  on('game:koan', () => { if (free('koan', 2)) e.play('bowl', { gain: 0.09, rate: 0.75, lp: 2200, send: 0.6, prio: 2 }); });
  return () => offs.forEach((f) => f());
}
