// tools/test-game.mjs — проверка игровой логики в node: `node tools/test-game.mjs [-v]`. Без браузера и three.
import assert from 'node:assert/strict';
import { SAND } from '../src/core/layout.ts';
import { createGame } from '../src/game/index.ts';
import { massOf, groupStones, normalize } from '../src/game/geometry.ts';
import { STONE_DIMS, KIND_SIZE } from '../src/core/stone-kinds.ts';
import { content } from '../src/game/content.ts';
import { KOANS } from '../src/game/koans.ts';
import { THEMES } from '../src/game/themes.ts';

const verbose = process.argv.includes('-v');
let failed = 0, passed = 0;
const test = (name, fn) => { try { const r = fn(); passed++; console.log('  ok   ' + name + (r ? '  — ' + r : '')); } catch (e) { failed++; console.error('  FAIL ' + name + '\n       ' + String(e.message).split('\n').slice(0, 4).join('\n       ')); } };
const bus = () => { const m = new Map(), log = []; return { log, on(t, f) { if (!m.has(t)) m.set(t, []); m.get(t).push(f); }, emit(t, d = {}) { log.push([t, d]); for (const f of m.get(t) || []) f(d); } }; };
let uid = 0;
const stone = (kind, x, z, scale = 1, rot = 0, bushes = []) => { const d = STONE_DIMS[kind], r = d.r * scale, h = d.h * scale; return { id: ++uid, kind, x, z, rot, scale, r, h, size: Math.min(1, massOf(r, h)), bushes }; };
const fromPreset = (p) => p.stones.map((s) => stone(s.kind, s.x, s.z, s.scale, s.rot, s.bushes));
const stats = (stones, raked, coherence, ring) => ({ raked, direction: { angle: 0, coherence }, rings: stones.map((s) => ({ id: s.id, coverage: ring })) });
function garden(stones = [], raked = 0, coherence = 0, ring = 0) {
  const b = bus(), sand = { stones, q: stats(stones, raked, coherence, ring), stats() { return this.q; } };
  const ctx = { bus: b, parts: { sand }, env: { lantern: 0, night: 0 } };
  return { game: createGame(ctx), b, sand, ctx };
}
const H = (stones, ...q) => garden(stones, ...q).game.evaluate().harmony;
const show = (label, stones, ...q) => { if (verbose) { const e = garden(stones, ...q).game.evaluate(); console.log(`    ${label}: ${e.harmony}  ` + e.principles.map((p) => p.id + (p.relevant ? '=' + p.score.toFixed(2) : '–')).join(' ') + '\n      → ' + (e.hint?.text ?? '—')); } };
const run = (g, sec, dt = 0.1) => { for (let t = 0; t < sec; t += dt) g.game.update(dt, t); };

const RAKED = [0.7, 0.7, 0], FULL = [0.8, 0.85, 0.85];
const trio = () => [stone('tall', -3.2, 2.2, 1.05, 0.2), stone('low', -2.6, 3.0, 0.75, 0.2), stone('flat', -3.9, 2.55, 0.65, 0.3)];
const rnd = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const kinds = Object.keys(STONE_DIMS);
const scatter = (n, r) => Array.from({ length: n }, () => stone(kinds[Math.floor(r() * 5)], SAND.x0 + 0.2 + r() * (SAND.w - 0.4), SAND.z0 + 0.2 + r() * (SAND.d - 0.4), 0.6 + r() * 0.7, r() * 6.28));

console.log('Композиции');
test('пустой сад без песка и с песком: нет исключений', () => {
  const g = createGame({ bus: bus(), parts: {} });
  const e = g.evaluate(); assert.equal(e.harmony, 0); assert.ok(e.hint.text); assert.ok(e.hint.spot);
  assert.ok(g.placementHints('tall', 0.8).length > 0); g.scoreAt('low', 0.4, 0, 3); g.update(0.1, 0.1);
  createGame({}).evaluate();
  assert.ok(H([], 0.9, 0.9) <= 30);
});
test('битые данные песка не роняют оценку', () => {
  const g = createGame({ bus: bus(), parts: { sand: { stones: [null, {}, { x: NaN, z: 1 }, { id: 1, x: 0, z: 2 }], stats: () => ({ rings: [null], direction: null }) } } });
  const e = g.evaluate(); assert.ok(Number.isFinite(e.harmony)); assert.ok(e.principles.every((p) => p.score >= 0 && p.score <= 1));
});
test('три хороших камня: с граблением ~70, с кольцами и мхом 85+', () => {
  const t = trio(), a = H(t, ...RAKED), dry = H(trio()), t2 = trio(); t2[0].bushes = [{ kind: 'moss' }]; const c = H(t2, ...FULL);
  show('трио', t, ...RAKED); show('трио полное', t2, ...FULL);
  assert.ok(a >= 66 && a <= 82, 'grabli ' + a); assert.ok(dry < a - 8, 'dry ' + dry); assert.ok(c >= 85, 'full ' + c);
  return `без узора ${dry}, волны ${a}, всё вместе ${c}`;
});
test('пресеты: внутри песка (отступ ≥ 0.45), без пересечений, гармония ≥ 70 с волнами', () => {
  const res = [];
  for (const p of content.presets) {
    const st = fromPreset(p);
    for (const s of st) {
      assert.ok(Math.min(s.x - SAND.x0, SAND.x1 - s.x, s.z - SAND.z0, SAND.z1 - s.z) - s.r >= 0.45 - 1e-9, `${p.id}: ${s.kind} ${s.x},${s.z} у края`);
      for (const o of st) if (o !== s) assert.ok(Math.hypot(o.x - s.x, o.z - s.z) >= o.r + s.r, `${p.id}: ${s.kind} ${s.x},${s.z} × ${o.kind} ${o.x},${o.z}`);
    }
    const a = H(st, ...RAKED), b = H(st, ...FULL); show(p.id, st, ...RAKED); res.push(`${p.id} ${a}/${b}`);
    assert.ok(a >= 70, `${p.id} ${a}`); assert.ok(b >= 85, `${p.id} full ${b}`);
  }
  assert.ok(content.presets.filter((p) => H(fromPreset(p), ...FULL) >= 95).length >= 3, 'до 95 доходят минимум три: ' + res.join(', '));
  return res.join(', ');
});
test('рёан-дзи: 15 камней, группы 5-2-3-2-3 слева направо с веранды', () => {
  const g = groupStones(normalize(fromPreset(content.presets.find((p) => p.id === 'ryoanji')))).sort((a, b) => b.x - a.x); // слева с веранды = +X
  assert.deepEqual(g.map((a) => a.stones.length), [5, 2, 3, 2, 3]);
});
test('куча, линия и симметрия заметно ниже', () => {
  const r = rnd(7), pile = Array.from({ length: 9 }, () => stone(kinds[Math.floor(r() * 4)], -1.5 + (r() - 0.5), 3 + (r() - 0.5), 0.9, r() * 6));
  const line = [-5, -3.25, -1.5, 0.25, 2].map((x) => stone('low', x, 3)), sym = [stone('tall', -1.5, 3), stone('low', -3.5, 3), stone('low', 0.5, 3), stone('low', -1.5, 4.7), stone('low', -1.5, 1.3)];
  const v = [pile, line, sym].map((s) => H(s, ...RAKED)); show('куча', pile, ...RAKED); show('линия', line, ...RAKED); show('крест', sym, ...RAKED);
  assert.ok(v[0] < 45, 'куча ' + v[0]); assert.ok(v[1] < 50, 'линия ' + v[1]); assert.ok(v[2] < 60, 'симметрия ' + v[2]);
  return `куча ${v[0]}, линия ${v[1]}, крест ${v[2]}`;
});
test('случайный разброс в среднем далёк от пресетов', () => {
  const r = rnd(42), v = Array.from({ length: 200 }, () => H(scatter(3 + Math.floor(r() * 14), r), ...RAKED)), avg = v.reduce((a, b) => a + b) / v.length;
  v.sort((a, b) => a - b); assert.ok(avg < 58, 'среднее ' + avg); return `среднее ${avg.toFixed(0)}, медиана ${v[100]}, p90 ${v[180]}, максимум ${v[199]}`;
});
test('оценка непрерывна: сдвиг на 2 см не меняет гармонию скачком', () => {
  let worst = 0; const t = trio();
  for (let i = 0; i < 80; i++) { const a = H(t, ...RAKED); t[1].x += 0.02; worst = Math.max(worst, Math.abs(H(t, ...RAKED) - a)); }
  assert.ok(worst <= 8, 'скачок ' + worst); return 'наибольший шаг ' + worst;
});

console.log('Подсказки');
test('первый камень — не в середине; места разнесены и внутри песка', () => {
  const p = garden().game.placementHints('tall', 0.8); assert.ok(p.length >= 3 && p.length <= 5);
  for (const a of p) { assert.ok(a.reason && a.score > 0 && a.score <= 1); assert.ok(Math.hypot((a.x - SAND.cx) / 4.5, (a.z - SAND.cz) / 2.7) > 0.25); for (const b of p) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.7); }
});
test('камни по первым подсказкам дают хороший сад', () => {
  const st = [], g = garden(st, ...RAKED), plan = [['tall', 1.1], ['low', 0.65], ['flat', 0.4], ['low', 0.75], ['flat', 0.36], ['arch', 0.7], ['pebble', 0.15]], got = [];
  for (const [k, s] of plan) { const p = g.game.placementHints(k, s)[0]; const q = stone(k, p.x, p.z, s / KIND_SIZE[k], 0.2); st.push(q); got.push(g.game.evaluate().harmony); if (verbose) console.log('    ', k, p.x.toFixed(2), p.z.toFixed(2), p.score.toFixed(2), p.reason, '→', got.at(-1)); }
  assert.ok(got[2] >= 62, 'после трёх ' + got[2]); assert.ok(got.at(-1) >= 70, 'после семи ' + got.at(-1)); return got.join(' → ');
});
test('scoreAt: занято, край, переносимый камень не мешает себе', () => {
  const t = trio(), g = garden(t).game;
  assert.equal(g.scoreAt('low', 0.5, t[0].x, t[0].z).score, 0); assert.equal(g.scoreAt('low', 0.5, SAND.x0, 3).score, 0);
  assert.ok(g.scoreAt('low', 0.5, t[1].x, t[1].z, t[1].id).score > 0.5);
  const before = [...t.map((s) => ({ ...s }))]; g.placementHints('low', 0.5, t[1].id); assert.deepEqual(t, before);
});
test('подсказка есть у слабых садов и называет причину', () => {
  const r = rnd(5); const seen = new Set();
  for (let i = 0; i < 300; i++) { const st = scatter(1 + Math.floor(r() * 18), r), e = garden(st, r(), r(), r()).game.evaluate(); if (e.harmony < 60) assert.ok(e.hint?.text, 'нет подсказки при ' + e.harmony); if (e.hint) { seen.add(e.hint.text); if (e.hint.spot) assert.ok([e.hint.spot.x, e.hint.spot.z, e.hint.spot.r].every(Number.isFinite)); } }
  return seen.size + ' разных подсказок';
});

console.log('Путь, темы, тексты');
test('путь первого вечера проходится до конца, события приходят по одному', () => {
  const t = trio(), g = garden([], 0, 0, 0), kinds = () => g.b.log.filter((l) => l[0] === 'game:milestone').map((l) => l[1].id);
  run(g, 1); assert.equal(kinds().length, 0);
  g.sand.stones.push(t[0]); g.b.emit('stone:place', { size: 0.8 }); run(g, 1); assert.equal(g.game.journey.isDone('first'), true);
  g.sand.stones.push(t[1], t[2]); g.b.emit('stone:place', { size: 0.4 }); run(g, 5);
  g.sand.q = stats(t, 0.9, 0.9, 0); for (const source of ['start', 'preset']) g.b.emit('sand:end', { tool: 'rake5', source }); g.b.emit('sand:end', { tool: 'rake5', source: 'hand', length: 0.02 }); run(g, 2); assert.equal(g.game.journey.isDone('rake'), false, 'стартовый узор, пресет и касание без штриха не в счёт');
  g.sand.q = stats(t, 0.8, 0.8, 0.8); g.b.emit('sand:end', { tool: 'rake5', source: 'hand', length: 2 }); run(g, 5);
  t[0].bushes.push({ kind: 'moss' }); g.b.emit('bush:place'); run(g, 5);
  g.b.emit('lanterns:on'); g.b.emit('pointer:tap', { x: 7.6, z: -4.2, object: { userData: {}, parent: { userData: { action: 'koi' } } } });
  run(g, 3); g.b.emit('shishi:knock'); assert.equal(g.game.journey.isDone('shishi'), false); run(g, 6); g.b.emit('shishi:knock');
  assert.equal(g.game.journey.isDone('shishi'), true); run(g, 100);
  assert.equal(g.game.journey.complete, true, 'остался ' + g.game.journey.current?.id); assert.ok(g.game.state.theme);
  assert.equal(kinds().filter((k) => k.startsWith('step:')).length, 9); assert.ok(g.b.log.some((l) => l[0] === 'game:koan')); assert.ok(g.b.log.some((l) => l[0] === 'game:principle' && l[1].on));
  const s = JSON.parse(JSON.stringify(g.game.serialize())), h = garden(t, 0.8, 0.8, 0.8); assert.ok(h.game.restore(s)); run(h, 20);
  assert.equal(h.game.journey.complete, true); assert.equal(h.b.log.length, 0, 'после загрузки тихо'); assert.deepEqual(h.game.serialize().themesDone, s.themesDone);
  h.game.restore(null); h.game.restore({ journey: 5, koansSeen: 'x' });
});
test('финал наступает после любого последнего шага и ровно один раз', () => {
  const last = { neighbors: (g) => g.b.emit('pointer:tap', { object: { userData: { action: 'cat' } } }), evening: (g) => g.b.emit('lanterns:on'), shishi: (g) => { run(g, 8); g.b.emit('shishi:knock'); } };
  for (const id in last) {
    const t = trio(); t[0].bushes = [{ kind: 'moss' }]; const g = garden(t, ...FULL), count = (k) => g.b.log.filter((l) => l[0] === 'game:milestone' && l[1].id === k).length;
    run(g, 1); g.b.emit('sand:end', { tool: 'rake5', source: 'hand', length: 2 }); run(g, 1);
    for (const o in last) if (o !== id) last[o](g); run(g, 2); assert.equal(g.game.journey.isDone(id), false, id); assert.equal(g.game.journey.isDone('finish'), false);
    const saves = g.b.log.filter((l) => l[0] === 'game:progress').length; last[id](g); run(g, 120); assert.equal(count('step:finish'), 1, id); assert.ok(g.b.log.filter((l) => l[0] === 'game:progress').length > saves, 'прогресс просит записи');
  }
});
test('финал ждёт гармонии; старое сохранение без финала его получает', () => {
  const t = trio(), all = ['first', 'three', 'rake', 'rings', 'bush', 'evening', 'shishi', 'neighbors'], g = garden(t, 0, 0, 0); g.game.restore({ journey: { done: all } }); run(g, 5); assert.ok(g.game.state.harmony < 65); assert.equal(g.game.journey.isDone('finish'), false);
  g.sand.q = stats(t, ...FULL); run(g, 5); assert.equal(g.game.journey.isDone('finish'), true);
  const h = garden(trio(), ...FULL); h.game.restore({ journey: { done: all } }); run(h, 5); assert.equal(h.game.journey.isDone('finish'), true);
});
test('трёхстишия редкие: за час покоя не больше 25', () => { const g = garden(trio(), 0.5, 0.5); run(g, 3600, 0.5); const n = g.b.log.filter((l) => l[0] === 'game:koan').length; assert.ok(n >= 8 && n <= 25, n); return n + ' за час'; });
test('темы: пустой сад безопасен, свой пример узнаётся, чужой нет', () => {
  const P = Object.fromEntries(content.presets.map((p) => [p.id, fromPreset(p)])), th = Object.fromEntries(THEMES.map((t) => [t.id, t]));
  const c = (id, st, q = FULL) => th[id].check(st, stats(st, ...q));
  const row = [-4, -2.7, -1.4, -0.1, 1.2].map((x) => stone('low', x, 3.6, 0.6)), one = [stone('low', -3.2, 2.2)], horai = [stone('tall', -3, 2, 1.1, 0, [{ kind: 'pine' }])];
  const boat = [...trio(), stone('low', 1, 4, 0.8)], mossy = trio(); mossy[0].bushes = [{ kind: 'moss' }]; mossy[1].bushes = [{ kind: 'moss' }];
  const cluster = (n, x, z) => Array.from({ length: n }, (_, i) => stone('low', x + (i % 3) * 0.55, z + Math.floor(i / 3) * 0.55, 0.45));
  const own = { islands: P.islands, tiger: P.tiger, waterfall: P.waterfall, crane: P.crane, triad: P.sanzon, boat, horai, moored: row, shichigosan: [...cluster(7, -5.2, 1), ...cluster(5, -1.8, 3.8), ...cluster(3, 1, 1.5)], moss: mossy, one, blank: [] };
  const res = []; for (const t of THEMES) { assert.ok(t.check([], undefined) <= 0.01, t.id); t.check(undefined, undefined); const v = c(t.id, own[t.id]); res.push(t.id + ' ' + v.toFixed(2)); assert.ok(v >= 0.78, t.id + ' ' + v); }
  assert.ok(c('moored', P.islands) < 0.78 && c('triad', P.ryoanji) < 0.3 && c('one', P.sanzon) < 0.3 && c('blank', one) === 0); return res.join(', ');
});
test('тексты: полнота, уникальность, без восклицаний', () => {
  assert.deepEqual(content.tools.map((t) => t.id).sort(), ['bush', 'hand', 'rake3', 'rake5', 'ring', 'smooth', 'stick', 'stone']);
  assert.deepEqual(content.stoneKinds.map((t) => t.id), kinds); assert.deepEqual(content.bushKinds.map((t) => t.id).sort(), ['azalea', 'fern', 'grass', 'moss', 'pine']);
  assert.ok(KOANS.length >= 24 && THEMES.length >= 8); assert.equal(new Set(KOANS.map((k) => k.text)).size, KOANS.length);
  const walk = (v, p) => { if (typeof v === 'string') { assert.ok(v.length, p); assert.ok(!v.includes('!'), p + ': ' + v); } else if (v && typeof v === 'object') for (const k in v) walk(v[k], p + '.' + k); }; walk(content, 'content');
  return KOANS.length + ' трёхстиший, ' + THEMES.length + ' тем';
});

console.log('Производительность');
test('placementHints ≤ 2 мс, scoreAt ≤ 0.05 мс, evaluate ≤ 2 мс (15 камней)', () => {
  const st = fromPreset(content.presets.find((p) => p.id === 'ryoanji')), { game } = garden(st, ...RAKED), med = (n, f) => { const a = []; for (let i = 0; i < n; i++) { const t = performance.now(); f(i); a.push(performance.now() - t); } a.sort((x, y) => x - y); return a[n >> 1]; };
  const a = med(60, (i) => { st[14].x += 0.0101; game.placementHints('low', 0.3 + i * 0.001); }), b = med(400, (i) => game.scoreAt('low', 0.4, -5 + i * 0.018, 3, st[3].id)), c = med(60, () => { st[14].x -= 0.0101; game.evaluate(); });
  assert.ok(a <= 2, 'hints ' + a); assert.ok(b <= 0.05, 'scoreAt ' + b); assert.ok(c <= 2, 'evaluate ' + c); return `${a.toFixed(2)} / ${b.toFixed(4)} / ${c.toFixed(2)} мс`;
});
console.log(`\n${passed} ok, ${failed} fail`); if (failed) process.exitCode = 1;
