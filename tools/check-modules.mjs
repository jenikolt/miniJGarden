// miniJGarden · tools/check-modules.mjs
// Проверка бюджета: каждый файл кода — семантический блок ≤ 800 строк и ≤ 30 000 токенов (байты/3.6).
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['node_modules', 'dist', 'screenshots', 'qa', 'assets', '.git']);
const targets = [];
async function walk(dir) {
  for (const name of await readdir(dir)) {
    if (SKIP.has(name) || name.startsWith('.')) continue;
    const full = path.join(dir, name);
    const st = await stat(full);
    if (st.isDirectory()) await walk(full);
    else if (/\.(?:m?js|ts|css|html)$/.test(name) && !name.includes('standalone')) targets.push(full);
  }
}
await walk(ROOT);
let bad = 0;
const rows = [];
for (const file of targets.sort()) {
  const text = await readFile(file, 'utf8');
  const lines = text.split(/\r?\n/).length;
  const bytes = Buffer.byteLength(text, 'utf8');
  const approxTokens = Math.round(bytes / 3.6);
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  rows.push({ rel, lines, bytes, approxTokens, js: /\.(?:m?js|ts)$/.test(file) });
  if (/\.(?:m?js|ts)$/.test(file) && (lines > 800 || approxTokens > 30000)) bad += 1;
}
const pad = (s, n) => String(s).padEnd(n);
console.log(pad('file', 44), pad('lines', 7), pad('КБ', 8), '~tokens');
for (const r of rows) {
  const over = r.js && (r.lines > 800 || r.approxTokens > 30000);
  if (r.js || r.lines > 500) console.log(pad(r.rel, 44), pad(r.lines, 7), pad((r.bytes / 1024).toFixed(1), 8), r.approxTokens + (over ? '  <-- OVER LIMIT' : ''));
}
const js = rows.filter((r) => r.js);
const totalLines = js.reduce((a, r) => a + r.lines, 0);
const large = js.filter((r) => r.lines >= 600 && r.lines <= 800);
console.log('\nFiles: ' + js.length + ' | total lines: ' + totalLines + ' | semantic blocks 600–800: ' + large.length + ' | limit: 800 lines / 30k tokens');
if (bad) { console.error('FAIL: ' + bad + ' file(s) exceed the semantic size limit.'); process.exitCode = 1; }
else console.log('OK: all modules are within the size limit.');
