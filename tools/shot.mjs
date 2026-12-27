// tools/shot.mjs — один щадящий рендер: один браузер на всю команду (блокировка), без rAF-цикла.
// node tools/shot.mjs --only=sky,world --hour=16 --cam=x,y,z,tx,ty,tz --fov=32 --size=1280x800 --steps=30 --eval="js" --out=qa/a.png
// --view=tea|bridge|sand… — ракурс игры; --look=yaw,pitch[,fov] — куда смотрит сидящий (рад); --land=mist|lake|valley; --ui — оставить кнопки.
// Несколько ракурсов за один запуск: --cam="…;…" → a-0.png, a-1.png. В --eval доступны G (window.__garden), ctx, THREE; результат печатается.
import { chromium } from 'playwright-core';
import { mkdir, rm, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { bundle, ROOT } from './bundle.mjs';
const arg = Object.fromEntries(process.argv.slice(2).map((a) => { const m = a.match(/^--([^=]+)(?:=([\s\S]*))?$/); return m ? [m[1], m[2] ?? true] : [a, true]; }));
const only = arg.only ? String(arg.only).split(',') : null;
if (only && !only.includes('sky')) only.push('sky');
const js = await bundle({ only });
const LOCK = path.join(ROOT, '.shot.lock');
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; ; i++) { try { await mkdir(LOCK); break; } catch { const s = await stat(LOCK).catch(() => null); if (s && Date.now() - s.mtimeMs > 150000) await rm(LOCK, { recursive: true, force: true }); if (i === 0) console.log('жду очередь к браузеру…'); await nap(700 + Math.random() * 600); } }
let browser, code = 0;
const server = http.createServer(async (q, s) => {
  const p = decodeURIComponent(q.url.split('?')[0]);
  if (p.endsWith('.bundle.js')) { s.setHeader('content-type', 'text/javascript; charset=utf-8'); return s.end(js); }
  try { const f = path.join(ROOT, p === '/' ? 'index.html' : p); s.setHeader('content-type', { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' }[path.extname(f)] || 'application/octet-stream'); s.end(await readFile(f)); } catch { s.statusCode = 404; s.end(); }
}).listen(0, '127.0.0.1');
try {
  await new Promise((r) => server.once('listening', r));
  const [w, h] = String(arg.size || '1280x800').split('x').map(Number);
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--force-color-profile=srgb'] });
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: +(arg.dpr || 1), hasTouch: !!arg.mobile, isMobile: !!arg.mobile });
  const seen = new Map(); // повторы печатаем один раз
  page.on('console', (m) => { const n = (seen.get(m.text()) || 0) + 1; seen.set(m.text(), n); if (n > 1) return; if (['error', 'warning'].includes(m.type()) && !/GPU stall|favicon|404/.test(m.text())) console.log(m.type() + ': ' + m.text().slice(0, 900)); });
  page.on('pageerror', (e) => { code = 1; console.log('PAGEERROR ' + e.message); });
  await page.goto(`http://127.0.0.1:${server.address().port}/?qa&hour=${arg.hour ?? 16}${arg.mobile ? '&mobile' : ''}${arg.query ? '&' + arg.query : ''}`);
  await page.waitForFunction(() => document.body.dataset.ready && document.body.dataset.ready !== 'false', null, { timeout: 60000 });
  const cams = arg.cam ? String(arg.cam).split(';') : [null];
  const out = path.resolve(ROOT, String(arg.out || 'qa/shot.png')); await mkdir(path.dirname(out), { recursive: true });
  for (let i = 0; i < cams.length; i++) {
    const info = await page.evaluate(async ({ cam, fov, steps, ev, first, view, look, land, ui }) => {
      const G = window.__garden, ctx = G.ctx; let result;
      if (cam) { ctx.freeCamera = true; const c = cam.split(',').map(Number); ctx.camera.position.set(c[0], c[1], c[2]); ctx.camera.lookAt(c[3], c[4], c[5]); }
      if (first) { document.getElementById('boot')?.remove(); { const u = document.getElementById('ui').style; if (ui) { u.transition = 'none'; u.opacity = 1; } else u.display = 'none'; } }
      if (first && land) ctx.parts.sky.setLandscape(land, true);
      if (first && view) { ctx.app.rig.go(view, true); if (look) ctx.app.rig.face(...look.split(',').map(Number)); }
      if (fov) { ctx.camera.fov = +fov; ctx.camera.updateProjectionMatrix(); }
      if (first) { G.step(1 / 30, steps); if (ev) { result = await (new Function('G', 'ctx', 'THREE', 'return (async()=>{' + (/\breturn\b/.test(ev) ? ev : 'return (' + ev + ')') + '})()'))(G, ctx, G.THREE); } }
      ctx.shadowsDirty = true;
      const r = G.step(1 / 30, 1), c0 = performance.now(); for (let k = 0; k < 10; k++) G.step(1 / 30, 1);
      return { calls: r.calls, tris: r.triangles, textures: r.textures, cpuMsPerFrame: +((performance.now() - c0) / 10).toFixed(2), timing: G.timing, result };
    }, { cam: cams[i], fov: arg.fov, steps: +(arg.steps || 10), ev: arg.eval, first: i === 0, view: arg.view, look: arg.look, land: arg.land, ui: arg.ui });
    const file = cams.length > 1 ? out.replace(/(\.\w+)$/, `-${i}$1`) : out;
    await page.screenshot({ path: file });
    console.log(file, i === 0 ? JSON.stringify(info) : `calls=${info.calls} tris=${info.tris}`);
  }
} catch (e) { code = 1; console.log('SHOT FAIL ' + e.message); } finally { await browser?.close().catch(() => {}); server.close(); await rm(LOCK, { recursive: true, force: true }); }
process.exit(code);
