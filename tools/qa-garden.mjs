// tools/qa-garden.mjs — регрессия сохранности работы игрока: отмена, прерванные жесты, просмотр, запись.
// Части edit (кадры двигает тест), touch (касания) и store (обычный режим: настоящее автосохранение). Запускает tools/qa.mjs.

const sandOf = (p) => p.evaluate(() => { const s = window.__garden.ctx.parts.sand; let h = 0; for (const v of s.field.H) h = (Math.imul(h, 31) + Math.round(v / 0.0005)) | 0; return { hash: h, stones: s.stones.map((q) => [q.kind, +q.x.toFixed(2), +q.z.toFixed(2), +q.rot.toFixed(2)]), raked: s.stats().raked }; });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const undoN = (p) => p.evaluate(() => { let n = 0; const s = window.__garden.ctx.parts.sand; const off = s.canUndo; if (off) n = 1; return n; });

export async function edit({ browser, base, watch, ready, step, at, check, SHOTS }) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } }); watch(p, 'edit'); await p.goto(base + '?qa'); await ready(p);
  await p.click('#enter'); await p.waitForTimeout(1000); await step(p, 160);
  const call = (name, ...a) => p.evaluate(([n, a]) => { const G = window.__garden, app = G.ctx.app; return n === 'preset' ? app.preset(G.ctx.parts.game.content.presets.find((q) => q.id === a[0])) : app[n](...a); }, [name, a]);
  const stones = async () => (await sandOf(p)).stones.length;
  await call('preset', 'sanzon'); await step(p, 420); check('пресет не засчитывает «Волны»', (await sandOf(p)).raked > 0.95 && !(await p.evaluate(() => window.__garden.ctx.parts.game.journey.isDone('rake')))); await call('undo');
  await call('whole', 'none'); await step(p, 60); await call('whole', 'waves'); await step(p, 120); const before = await sandOf(p);

  await call('preset', 'ryoanji'); await call('undo'); await step(p, 400); check('пресет отменён до первого камня', same(before, await sandOf(p)));
  await call('preset', 'ryoanji'); await step(p, 30); const mid = await stones(); await call('undo'); await step(p, 400); check('пресет отменён посреди расстановки', mid > 0 && mid < 15 && same(before, await sandOf(p)), { mid });
  await call('preset', 'ryoanji'); await step(p, 30); await call('reset'); await step(p, 400); const r = await sandOf(p); check('сброс посреди пресета оставляет сад пустым', r.stones.length === 0 && r.raked < 0.02, r.raked);
  await call('undo'); await step(p, 30); check('отмена сброса возвращает весь пресет', (await stones()) === 15, await stones()); await call('undo');
  await call('preset', 'ryoanji'); await step(p, 20); await call('preset', 'sanzon'); await step(p, 400); check('второй пресет без остатков первого', (await stones()) === 3, await stones());

  // Созерцание ничего не меняет
  const spot = await at(p, -5, 5), far = await at(p, 1, 5);
  for (const tool of ['Камни', 'Грабли', 'Зелень']) {
    await p.evaluate(() => window.__garden.ctx.app.panels.close()); await p.click(`button[aria-label="${tool}"]`); await step(p, 60); const a = await sandOf(p); await call('watch', true); await step(p, 5);
    await p.mouse.move(...spot); await p.mouse.down(); await step(p, 3); await p.mouse.move(...far, { steps: 5 }); await step(p, 10); await p.mouse.up(); await p.mouse.click(...far); await p.keyboard.press('Control+z'); await p.keyboard.press('Delete'); await step(p, 60);
    const b = await sandOf(p); await call('watch', false); await step(p, 90); check('созерцание не меняет сад: ' + tool, same(a, b));
  }
  // Отмена с камнем в руке
  await p.click('button[aria-label="Рука"]'); await p.evaluate(() => window.__garden.ctx.app.rig.go('sand')); await step(p, 120); const a0 = await sandOf(p), st = a0.stones[1], from = await at(p, st[1], st[2], 0.1), to = await at(p, 1, 4);
  await p.mouse.move(...from); await p.mouse.down(); await step(p, 2); await p.mouse.move(...to, { steps: 6 }); await step(p, 20); const inHand = (await sandOf(p)).stones[1][1]; await p.keyboard.press('Control+z'); await step(p, 10); await p.mouse.up(); await step(p, 40);
  check('отмена с камнем в руке возвращает его', Math.abs(inHand - st[1]) > 0.5 && same(a0.stones, (await sandOf(p)).stones), { inHand });
  await p.mouse.move(...from); await p.mouse.down(); await step(p, 2); await p.mouse.move(...to, { steps: 6 }); await step(p, 20); await p.evaluate(() => { const c = document.getElementById('stage'); c.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, pointerType: 'mouse' })); }); await p.mouse.up(); await step(p, 40);
  check('системная отмена жеста возвращает камень', same(a0.stones, (await sandOf(p)).stones));
  // Нулевой штрих, рука поверх автоматического узора
  await p.click('button[aria-label="Разравниватель"]'); await step(p, 60); await p.evaluate(() => { const s = window.__garden.ctx.parts.sand; while (s.undo()); }); await step(p, 5);
  await p.click('button[aria-label="Грабли"]'); await step(p, 90); await p.mouse.click(...far); await step(p, 5); check('касание без движения не занимает отмену', (await undoN(p)) === 0);
  await call('whole', 'straight'); await step(p, 10); await p.mouse.move(...(await at(p, -4, 2))); await p.mouse.down(); await step(p, 2); await p.mouse.move(...(await at(p, -4, 4.5)), { steps: 10 }); await step(p, 30); await p.mouse.up(); await step(p, 5);
  const both = await sandOf(p); await step(p, 200); check('ручной штрих не смешивается с узором', same(both, await sandOf(p)) && both.raked > 0.95, both.raked);
  await call('undo'); const one = await sandOf(p); await call('undo'); check('одно действие — одна отмена', one.raked > 0.95 && one.hash !== both.hash && (await undoN(p)) === 0);
  // Совпавшие центры
  const gap = await p.evaluate(() => { const G = window.__garden, s = G.ctx.parts.sand; s.reset(); G.step(1 / 30, 60); const a = s.ops.add({ kind: 'pebble', x: -2, z: 3 }), b = s.ops.add({ kind: 'pebble', x: -2, z: 3 }); G.step(1 / 30, 120); return { d: Math.hypot(a.x - b.x, a.z - b.z), need: (a.r + b.r) * 0.9 }; });
  check('камни с совпавшими центрами расходятся', gap.d >= gap.need && gap.d < 1, gap);
  // Одна гармония в круге и листе
  await call('preset', 'islands'); await step(p, 40); await p.click('#harmonyBtn'); const pairs = [];
  for (let i = 0; i < 8; i++) { await step(p, 25); pairs.push(await p.evaluate(() => [document.getElementById('harmonyNum').textContent, document.querySelector('#sheetBody p').textContent.split(' ')[0]])); }
  check('гармония в круге и в листе одна', pairs.every(([x, y]) => x === y), pairs);
  check('под листом нет уведомлений', await p.evaluate(() => getComputedStyle(document.getElementById('toast')).opacity < 0.5));
  await p.locator('#sheetBody .pr[aria-expanded]').first().focus(); await p.keyboard.press('Enter'); await step(p, 130); check('фокус и раскрытый совет переживают обновление листа', await p.evaluate(() => document.activeElement?.getAttribute('aria-expanded') === 'true'));
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  // Заполненный сад: бюджет
  await call('preset', 'ryoanji'); await step(p, 420); const full = await p.evaluate(() => { const G = window.__garden, s = G.ctx.parts.sand; ['azalea', 'fern', 'pine', 'grass', 'moss'].forEach((k, i) => { for (let n = 0; n < 3; n++) s.ops.addBush(s.stones[(i * 3 + n) % 15], k, {}); }); G.ctx.app.setTime('evening'); G.ctx.app.rig.go('overview'); G.step(1 / 30, 200); const r = Array.from({ length: 8 }, () => { const i = G.step(1 / 30, 1); return { calls: i.calls, triangles: i.triangles }; }).sort((a, b) => a.triangles - b.triangles); return { ...r[0], shadow: r[7] }; }); // лимит — для кадра без пересчёта теней
  await p.screenshot({ path: SHOTS + '/08-full.png' }); check('бюджет заполненного сада', full.calls <= 220 && full.triangles <= 650000, { calls: full.calls, tris: full.triangles, 'с тенями': full.shadow });
  await p.close();
}

export async function touch({ browser, base, watch, ready, step, at, check }) {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), m = await c.newPage(); watch(m, 'touch'); await m.goto(base + '?qa'); await ready(m); await m.tap('#enter'); await m.waitForTimeout(1000); await step(m, 160);
  const cdp = await c.newCDPSession(m), send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
  const view = () => m.evaluate(() => { const G = window.__garden; return { dist: G.ctx.app.rig.distance, tool: G.ctx.app.input.tool }; });
  await m.evaluate(() => { window.__ids = []; document.getElementById('stage').addEventListener('pointerdown', (e) => window.__ids.push(e.pointerId), true); });
  /** CDP не умеет поднять один палец из двух — событие подаём сами. */
  const liftLast = () => m.evaluate(() => { document.getElementById('stage').dispatchEvent(new PointerEvent('pointerup', { pointerId: window.__ids.at(-1), pointerType: 'touch' })); });
  // Щипок с инструментом «Камни»: пальцы ложатся по очереди
  const a = await at(m, -3, 2.5), s0 = await sandOf(m), v0 = await view(); await send('touchStart', [[...a, 0]]); await send('touchStart', [[...a, 0], [a[0] + 80, a[1], 1]]); await step(m, 2);
  for (let i = 1; i <= 8; i++) { await send('touchMove', [[a[0] - i * 6, a[1], 0], [a[0] + 80 + i * 6, a[1], 1]]); await step(m, 2); } await send('touchEnd', []); await step(m, 40);
  const v1 = await view(); check('щипок с инструментом «Камни» только приближает', v0.tool === 'stone' && v1.dist < v0.dist * 0.8 && same(s0, await sandOf(m)) && (await undoN(m)) === 0, { v0, v1, stones: (await sandOf(m)).stones });
  await m.evaluate(() => window.__garden.ctx.app.rig.go('sand')); await step(m, 120);
  // Поставить камень, взять, повернуть вторым пальцем, отпустить его и вести дальше одним
  const b = await at(m, -3, 2.5); await send('touchStart', [[...b, 0]]); await step(m, 30); await send('touchEnd', []); await step(m, 60); const st = (await sandOf(m)).stones[0]; check('касание ставит камень', !!st, st);
  const g = await at(m, st[1], st[2], 0.1); await send('touchStart', [[...g, 0]]); await step(m, 2); for (let i = 1; i <= 5; i++) { await send('touchMove', [[g[0] + i * 5, g[1], 0]]); await step(m, 3); } await step(m, 40);
  const x = g[0] + 25; await send('touchStart', [[x, g[1], 0], [x + 90, g[1], 1]]); await step(m, 2); for (let i = 1; i <= 6; i++) { await send('touchMove', [[x, g[1], 0], [x + 90 - i * 3, g[1] + i * 12, 1]]); await step(m, 2); } await step(m, 40);
  const tw = (await sandOf(m)).stones[0]; await liftLast(); await step(m, 40); const after = (await sandOf(m)).stones[0];
  for (let i = 1; i <= 6; i++) { await send('touchMove', [[x, g[1] + i * 15, 0], [x + 72, g[1] + 72, 1]]); await step(m, 4); } await step(m, 40); const moved = (await sandOf(m)).stones[0]; await send('touchEnd', []); await step(m, 60);
  check('второй палец поворачивает камень', Math.abs(tw[3] - st[3]) > 0.3, { was: st, tw }); check('подъём второго пальца не даёт скачка', Math.hypot(after[1] - tw[1], after[2] - tw[2]) < 0.05, { tw, after }); check('оставшийся палец ведёт камень дальше', Math.hypot(moved[1] - after[1], moved[2] - after[2]) > 0.5, { after, moved });
  await m.evaluate(() => window.__garden.ctx.app.undo()); await step(m, 5); const back = (await sandOf(m)).stones[0]; check('перенос с поворотом — одна отмена', !!back && [1, 2, 3].every((i) => Math.abs(back[i] - st[i]) < 0.02), { st, back }); // положение в записи округлено
  // Системная отмена нового камня
  const n0 = await sandOf(m), q = await at(m, 0, 4.5); await send('touchStart', [[...q, 0]]); await step(m, 20); await send('touchCancel', []); await step(m, 40); check('системная отмена не оставляет камня', same(n0, await sandOf(m)));
  // Рабочая область между панелями, поворот телефона
  const free = () => m.evaluate(() => { const G = window.__garden, y = (x, z) => { const v = new G.THREE.Vector3(x, 0.03, z).project(G.ctx.camera); return ((1 - v.y) / 2) * innerHeight; }, ys = [y(-6, 0.3), y(3, 0.3), y(-6, 5.7), y(3, 5.7)]; return { sand: [Math.min(...ys), Math.max(...ys)].map(Math.round), free: [Math.round(document.querySelector('.top').getBoundingClientRect().bottom), Math.round(document.getElementById('tray').getBoundingClientRect().top)] }; });
  for (const [w, h] of [[390, 844], [375, 667], [844, 390], [390, 844]]) { await m.setViewportSize({ width: w, height: h }); await m.waitForTimeout(150); await m.evaluate(() => window.__garden.ctx.app.rig.go('sand')); await step(m, 120); const f = await free(); if (h > w) check(`песок между панелями ${w}×${h}`, f.sand[0] >= f.free[0] && f.sand[1] <= f.free[1], f); else check(`поворот телефона: лоток на экране`, f.free[1] > 0 && f.free[1] < h, f); }
  await c.close();
}

export async function store({ browser, base, watch, ready, at, check }) {
  const c = await browser.newContext({ viewport: { width: 900, height: 600 } }), p = await c.newPage(); watch(p, 'store');
  const enter = async () => { await ready(p); await p.click('#enter'); await p.waitForTimeout(1500); };
  const saved = () => p.waitForFunction(() => !window.__garden.ctx.parts.sand.pendingSave, null, { timeout: 15000 });
  const settle = () => p.waitForFunction(() => !window.__garden.ctx.parts.sand.busy, null, { timeout: 15000 });
  const reload = async () => { await p.reload(); await enter(); await settle(); await p.waitForTimeout(1500); };
  const done = (id) => p.evaluate((id) => window.__garden.ctx.parts.game.journey.isDone(id), id);
  await p.goto(base); await enter(); await settle(); check('новый двор расчёсан', (await sandOf(p)).raked > 0.95);
  // Свой рисунок без единого камня, обычный ввод и обычное автосохранение
  await p.evaluate(() => { const a = window.__garden.ctx.app; a.whole('none'); a.rig.go('sand'); }); await settle(); await p.waitForTimeout(1500); await p.click('button[aria-label="Грабли"]'); await p.waitForTimeout(400);
  const a = await at(p, -5, 2), b = await at(p, 1, 3.5); await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(...b, { steps: 25 }); await p.waitForTimeout(600); await p.mouse.up(); await saved(); const drawn = await sandOf(p);
  await reload(); const back = await sandOf(p); check('рисунок без камней переживает перезагрузку', drawn.raked > 0.02 && drawn.raked < 0.5 && same(drawn, back), { drawn: drawn.raked, back: back.raked });
  // Прогресс без касаний песка
  await p.evaluate(() => window.__garden.ctx.bus.emit('pointer:tap', { x: -3.3, z: -2.9, point: { x: -3.3, y: 0.6, z: -2.9 }, object: { userData: { action: 'cat' } } })); await saved(); await reload(); check('шаг «Соседи» сохранён без правки песка', await done('neighbors'));
  const koans = await p.evaluate(() => { const G = window.__garden.ctx.parts.game; G.koan(); return G.state.koansSeen.length; }); await saved(); await reload(); check('прочитанное трёхстишие сохранено', (await p.evaluate(() => window.__garden.ctx.parts.game.state.koansSeen.length)) === koans, koans);
  // Изменение во время записи; закрытие сразу после действия
  await p.evaluate(() => { const s = window.__garden.ctx.parts.sand; s.ops.add({ kind: 'tall', x: -3, z: 2 }); s.touch(); s.save(); s.ops.add({ kind: 'low', x: 0, z: 4 }); s.touch(); }); await saved(); await reload(); check('изменение во время записи не теряется', (await sandOf(p)).stones.length === 2);
  await p.evaluate(() => { const s = window.__garden.ctx.parts.sand; s.removeStone(s.stones[1]); s.saveNow(); }); await reload(); check('запись при уходе со страницы', (await sandOf(p)).stones.length === 1);
  // Отказ хранилища
  await p.evaluate(() => { window.__open = IDBFactory.prototype.open; IDBFactory.prototype.open = () => { throw new Error('нет места'); }; window.__garden.ctx.app.panels.close(); window.__garden.ctx.parts.sand.touch(); });
  await p.waitForFunction(() => /не сохраняется/.test(document.getElementById('hintline').textContent), null, { timeout: 8000 }); check('отказ хранилища виден игроку', await p.evaluate(() => window.__garden.ctx.parts.sand.pendingSave));
  await p.evaluate(() => { IDBFactory.prototype.open = window.__open; window.__garden.ctx.parts.sand.touch(); }); await p.waitForFunction(() => !window.__garden.ctx.parts.sand.pendingSave, null, { timeout: 25000 }); check('после восстановления хранилища сад записан', true);
  // Нечитаемая запись не затирается молча
  const db = (mode, key, value) => p.evaluate(([mode, key, value]) => new Promise((ok, no) => { const r = indexedDB.open('miniJGarden', 1); r.onerror = no; r.onsuccess = () => { const tx = r.result.transaction('garden', mode), o = tx.objectStore('garden'), q = value ? o.put(value, key) : o.get(key); tx.oncomplete = () => { r.result.close(); ok(q.result); }; }; }), [mode, key, value]);
  await db('readwrite', 'current', { sand: null, mark: 7 }); await p.reload(); await enter(); check('о нечитаемой записи сказано', /прочитать не удалось/.test(await p.textContent('#hintline')));
  await p.evaluate(() => window.__garden.ctx.parts.sand.touch()); await saved(); check('копия нечитаемой записи отложена', (await db('readonly', 'unreadable'))?.mark === 7 && !!(await db('readonly', 'current'))?.sand);
  await c.close();
}
