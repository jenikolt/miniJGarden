// tools/audio/render.mjs — офлайн-рендер звука в WAV под общей блокировкой браузера (.shot.lock).
// node tools/audio/render.mjs [--jobs=mixEvening,knock] [--spec] [--live] [--checks=groups,views,preview] [--jobs=none]  → qa/audio/*.wav (+ *.png)
import { chromium } from 'playwright-core';
import { build } from 'esbuild';
import { mkdir, rm, stat, writeFile, utimes } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import http from 'node:http';
import { ROOT } from '../bundle.mjs';
const arg = Object.fromEntries(process.argv.slice(2).map((a) => { const m = a.match(/^--([^=]+)(?:=(.*))?$/); return m ? [m[1], m[2] ?? true] : [a, true]; }));
const js = (await build({ absWorkingDir: ROOT, entryPoints: ['tools/audio/entry.ts'], bundle: true, format: 'iife', target: ['es2020', 'safari15'], write: false, logLevel: 'error' })).outputFiles[0].text;
const OUT = path.join(ROOT, 'qa/audio'), LOCK = path.join(ROOT, '.shot.lock'), nap = (ms) => new Promise((r) => setTimeout(r, ms));
await mkdir(OUT, { recursive: true });
for (let i = 0; ; i++) { try { await mkdir(LOCK); break; } catch { const s = await stat(LOCK).catch(() => null); if (s && Date.now() - s.mtimeMs > 150000) await rm(LOCK, { recursive: true, force: true }); if (i === 0) console.log('жду очередь к браузеру…'); await nap(700 + Math.random() * 600); } }
const beat = setInterval(() => { const d = new Date(); utimes(LOCK, d, d).catch(() => {}); }, 20000); // живой рендер не считается брошенным
const server = http.createServer((q, s) => { if (q.url === '/a.js') { s.setHeader('content-type', 'text/javascript; charset=utf-8'); return s.end(js); } s.setHeader('content-type', 'text/html; charset=utf-8'); s.end('<!doctype html><meta charset=utf-8><body style="height:200px">x<script src="/a.js"></script>'); }).listen(0, '127.0.0.1');
const wav = (pcm) => { const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(44100, 24); h.writeUInt32LE(176400, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40); return Buffer.concat([h, pcm]); };
let browser, code = 0; const made = [];
try {
  await new Promise((r) => (server.listening ? r() : server.once('listening', r)));
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });
  const page = await browser.newPage(); page.on('pageerror', (e) => { code = 1; console.log('PAGEERROR ' + e.message); });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/404/.test(m.text())) console.log(m.type() + ': ' + m.text().slice(0, 500)); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.waitForFunction(() => document.body.dataset.ready);
  if (arg.live) { const p = page.evaluate(() => window.liveTest()); await nap(200); await page.mouse.click(50, 50); console.log('live', JSON.stringify(await p)); }
  for (const c of arg.checks ? arg.checks.split(',') : []) { const r = await page.evaluate((n) => window.checks[n](), c); console.log(`— ${c}: ${r.ok ? 'верно' : 'ОШИБКА'}`); for (const l of r.lines) console.log('  ' + l); if (!r.ok) code = 1; }
  const all = await page.evaluate(() => window.jobs), jobs = arg.jobs ? (arg.jobs === 'none' ? [] : arg.jobs.split(',')) : all;
  for (const name of jobs) { const r = await page.evaluate((n) => window.runJob(n), name), file = path.join(OUT, name + '.wav'); await writeFile(file, wav(Buffer.from(r.pcm, 'base64'))); made.push(file); console.log(name.padEnd(11), JSON.stringify(r.m)); }
} catch (e) { code = 1; console.log('RENDER FAIL ' + e.message); } finally { clearInterval(beat); await browser?.close().catch(() => {}); server.close(); await rm(LOCK, { recursive: true, force: true }); }
for (const f of made) { // анализ уже без браузера и блокировки
  if (/mix|music|nature/.test(f)) { const e = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', f, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr; const g = (re) => (e.slice(e.lastIndexOf('Summary')).match(re) || [])[1]; console.log(path.basename(f), 'I', g(/I:\s+(-?[\d.]+)/), 'LUFS  LRA', g(/LRA:\s+([\d.]+)/), ' TP', g(/Peak:\s+(-?[\d.]+)/)); }
  if (arg.spec) spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', f, '-lavfi', 'showspectrumpic=s=1100x420:mode=combined:scale=log:fscale=log:drange=90', f.replace('.wav', '.png')]);
}
process.exit(code);
