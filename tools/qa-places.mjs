// tools/qa-places.mjs — места от первого лица: чай в домике, мостик, пейзажи, раздельная громкость. Мышь и касания.
export async function places({ browser, base, watch, ready, step, check, SHOTS }) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } }); watch(p, 'places');
  await p.addInitScript(() => { if (!localStorage.getItem('miniJGarden:settings')) localStorage.setItem('miniJGarden:settings', JSON.stringify({ master: 0.6, music: 0.5, nature: 0.2 })); });
  await p.goto(base + '?qa'); await ready(p); await p.click('#enter'); await p.waitForTimeout(800); await step(p, 260);
  const look = () => p.evaluate(() => { const c = window.__garden.ctx, d = c.camera.getWorldDirection(new window.__garden.THREE.Vector3()); return { place: c.app.rig.place, d: d.toArray().map((v) => +v.toFixed(3)), at: c.camera.position.toArray().map((v) => +v.toFixed(2)), fov: +c.camera.fov.toFixed(1) }; });
  const tea = () => p.evaluate(() => { const t = window.__garden.ctx.parts.tea; return { phase: t.phase, level: +t.level.toFixed(2) }; });
  const until = async (phase, max = 400) => { for (let i = 0; i < max / 10; i++) { if ((await tea()).phase === phase) return true; await step(p, 10); } return false; };
  const garden = () => p.evaluate(() => { const s = window.__garden.ctx.parts.sand; let h = 0; for (const v of s.field.H) h = (Math.imul(h, 31) + Math.round(v / 0.0005)) | 0; return h + ':' + s.stones.length; });
  const sand0 = await garden();

  const old = await p.evaluate(() => { const s = window.__garden.ctx.app.settings; return [s.master, s.music, s.wind, s.plaques, s.hands]; });
  check('прежние громкости перенесены', JSON.stringify(old) === '[0.6,0.5,0.2,0.2,0.75]', old);

  // За столик — через меню ракурсов
  await p.click('button[aria-label="Сменить ракурс"]'); await p.waitForTimeout(500); await p.click('.big.view:has-text("Чай в домике")'); await p.waitForTimeout(500); await step(p, 60);
  const a = await look(); check('место за столиком', a.place === 'tea' && a.at[2] < -5 && (await p.isHidden('#tools')), a); await p.screenshot({ path: SHOTS + '/20-tea.png' });
  check('створки раздвинуты, сад виден', await p.evaluate(() => { const G = window.__garden, c = G.ctx, r = new G.THREE.Raycaster(); r.layers.enableAll(); let clear = 0; for (const x of [-6.9, -6.4, -5.9, -5.3]) { r.set(c.camera.position, new G.THREE.Vector3(x, 1.5, -3.6).sub(c.camera.position).normalize()); r.far = 3; if (!r.intersectObject(c.parts.world.group, true).length) clear++; } return clear === 4; }));

  // Осмотреться: полный круг, без завала и ухода с места; песок не тронут
  const drag = async (dx, dy) => { await p.mouse.move(640, 300); await p.mouse.down(); await step(p, 1); for (let i = 1; i <= 8; i++) { await p.mouse.move(640 + (dx * i) / 8, 300 + (dy * i) / 8); await step(p, 2); } await p.mouse.up(); await step(p, 30); };
  await drag(500, 0); const b = await look(); check('взгляд идёт за рукой', b.d[0] > a.d[0] + 0.3 && b.at.join() === a.at.join(), { a: a.d, b: b.d });
  for (let i = 0; i < 5; i++) await drag(-500, 0); await drag(0, 900); const c = await look(); check('вверх — не дальше предела', c.d[1] < 0.75 && c.d[1] > 0.4, c.d);
  await p.evaluate(() => window.__garden.ctx.app.rig.face(-0.03, -0.13, 54)); await p.mouse.move(640, 300); await p.mouse.wheel(0, -500); await step(p, 40); check('колесо приближает', (await look()).fov < 50, (await look()).fov); await p.evaluate(() => window.__garden.ctx.app.rig.face(-0.03, -0.2, 54)); await step(p, 3);

  // Чай: кнопкой, касанием чашки, пробелом
  const main = '#placebar .main'; check('кнопка зовёт налить', /Налить/.test(await p.textContent(main))); await p.click(main); await step(p, 5);
  check('пока льётся, кнопка ждёт', (await tea()).phase === 'pouring' && (await p.isDisabled(main))); await step(p, 75); await p.screenshot({ path: SHOTS + '/21-pour.png' });
  check('чай налит', await until('full') && (await tea()).level > 0.95, await tea()); await p.screenshot({ path: SHOTS + '/22-full.png' });
  const cup = await p.evaluate(() => { const G = window.__garden, c = G.ctx; let o = null; c.parts.tea.group.traverse((q) => { if (!o && q.userData.action === 'cup') o = q; }); if (!o) return null; const v = new G.THREE.Box3().setFromObject(o).getCenter(new G.THREE.Vector3()).project(c.camera); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; });
  if (cup) await p.mouse.click(...cup); await step(p, 5); check('касание чашки — глоток', !!cup && (await tea()).phase === 'sipping', { cup, t: await tea() }); await step(p, 50); await p.screenshot({ path: SHOTS + '/23-sip.png' });
  await until('full'); const l1 = (await tea()).level; check('осталось две трети', Math.abs(l1 - 0.667) < 0.05, l1);
  await p.mouse.move(640, 300); await p.keyboard.press('Space'); await step(p, 3); check('пробел — глоток', (await tea()).phase === 'sipping'); await until('full'); await p.keyboard.press('Space'); await step(p, 3); check('чашка выпита', await until('empty') && (await tea()).level === 0, await tea());
  await step(p, 60); check('трёхстишие после чая', await p.evaluate(() => /koan/.test(document.getElementById('toast').className)));
  await p.click(main); await step(p, 40); await p.keyboard.press('Escape'); await step(p, 60); const t = await tea(); check('ушли, пока лился чай: сад на месте, чай в покое', (await look()).place === 'garden' && ['empty', 'full'].includes(t.phase) && (await p.isVisible('#tools')), t);
  check('песок не тронут', (await garden()) === sand0);

  // Мостик
  await p.evaluate(() => window.__garden.ctx.app.visit('bridge')); await step(p, 90); const g = await look(); check('на мостике', g.place === 'bridge' && g.at[1] > 1.8 && g.d[1] < -0.4, g); await p.screenshot({ path: SHOTS + '/24-bridge.png' });
  await p.click(main); await step(p, 260); const fed = await p.evaluate(() => window.__garden.ctx.parts.life.koi?.fish?.filter((f) => f.mode === 'feed' || f.bite > -8).length ?? -1); check('карпы плывут к корму', fed > 1, fed); await p.screenshot({ path: SHOTS + '/25-feed.png' });

  // Пейзажи: каждый отличается, выбор переживает перезагрузку
  await p.evaluate(() => { const r = window.__garden.ctx.app.rig; r.go('tea'); r.face(-0.03, 0.02, 54); });
  const sum = async () => p.evaluate(() => { const G = window.__garden; G.step(1 / 30, 1); const s = document.getElementById('stage'), c = document.createElement('canvas'); c.width = 64; c.height = 40; const x = c.getContext('2d'); x.drawImage(s, 0, 0, 64, 40); return [...x.getImageData(24, 6, 16, 14).data]; });
  const seen = []; for (const id of ['mist', 'lake', 'valley']) { await p.evaluate((id) => window.__garden.ctx.app.setLandscape(id), id); await step(p, 120); seen.push(await sum()); await p.screenshot({ path: SHOTS + `/26-${id}.png` }); }
  const gap = (u, v) => u.reduce((s, x, i) => s + Math.abs(x - v[i]), 0) / u.length; const gaps = [gap(seen[0], seen[1]), gap(seen[1], seen[2]), gap(seen[0], seen[2])].map((v) => +v.toFixed(1)); check('три разных пейзажа', gaps.every((v) => v > 2), gaps);

  // Звуки: свой ползунок у каждой группы
  await p.keyboard.press('Escape'); await step(p, 30); await p.click('button[aria-label="Меню сада"]'); await p.waitForTimeout(500); await p.click('.big:has-text("Настроить звуки")'); await p.waitForTimeout(100);
  const names = await p.$$eval('#sheet input[type=range]', (e) => e.map((x) => x.getAttribute('aria-label'))); check('ползунки звуков', ['Музыка', 'Ветер и листва', 'Журчание воды', 'Стук дощечек'].every((n) => names.includes(n)), names); await p.screenshot({ path: SHOTS + '/27-sounds.png' });
  await p.$eval('input[aria-label="Стук дощечек"]', (e) => { e.value = 0; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); });
  const s1 = await p.evaluate(() => { const s = window.__garden.ctx.app.settings; return [s.plaques, s.wind, s.landscape]; }); await p.reload(); await ready(p); const s2 = await p.evaluate(() => { const c = window.__garden.ctx, s = c.app.settings; return [s.plaques, s.wind, s.landscape]; });
  check('настройки сохраняются', s1.join() === '0,0.2,valley' && s1.join() === s2.join(), { s1, s2 }); await p.close();

  // Телефон: кнопки помещаются, палец поворачивает голову
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), m = await ctx.newPage(); watch(m, 'places-m'); await m.goto(base + '?qa&mobile'); await ready(m); await m.tap('#enter'); await m.waitForTimeout(800); await step(m, 30);
  const cdp = await ctx.newCDPSession(m), send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const yaw = () => m.evaluate(() => { const c = window.__garden.ctx; return Math.atan2(...(({ x, z }) => [x, z])(c.camera.getWorldDirection(new window.__garden.THREE.Vector3()))); });
  for (const [w, h] of [[390, 844], [844, 390]]) for (const place of ['tea', 'bridge']) {
    await m.setViewportSize({ width: w, height: h }); await m.waitForTimeout(200); await m.evaluate((v) => window.__garden.ctx.app.visit(v), place); await step(m, 60);
    const out = await m.evaluate(() => [...document.querySelectorAll('#placebar button,#topRight button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < 0 || r.right > innerWidth || r.bottom > innerHeight); }).length);
    const y0 = await yaw(); await send('touchStart', [[w / 2, h / 2]]); for (let i = 1; i <= 6; i++) { await send('touchMove', [[w / 2 + i * 15, h / 2]]); await step(m, 2); } await send('touchEnd', []); await step(m, 20);
    check(`телефон ${w}×${h}, ${place}`, out === 0 && Math.abs((await yaw()) - y0) > 0.1, { out, y0, y1: await yaw() }); await m.screenshot({ path: SHOTS + `/28-${place}-${w}.png` });
  }
  await ctx.close();
}
