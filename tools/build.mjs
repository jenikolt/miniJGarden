// tools/build.mjs — релиз: бандл, service worker с версией по содержимому, автономный HTML, папка qa/site для gh-pages.
import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { bundle, ROOT } from './bundle.mjs';
const at = (p) => path.join(ROOT, p), mb = (n) => (n / 1048576).toFixed(2) + ' МБ';
await mkdir(at('dist'), { recursive: true });
await bundle({ minify: true, write: 'dist/garden.bundle.js' });
await cp(at('node_modules/three/LICENSE'), at('dist/LICENSE-three.txt'));
const css = await readFile(at('css/fonts.css'), 'utf8'), fonts = [...new Set([...css.matchAll(/assets\/fonts\/[\w-]+\.woff2/g)].map((m) => m[0]))];
const files = ['index.html', 'manifest.webmanifest', 'dist/garden.bundle.js', 'css/fonts.css', 'css/style.css', 'assets/icon-180.png', 'assets/icon-192.png', 'assets/icon-512.png', 'assets/icon-maskable.png', ...fonts];
const hash = createHash('sha256');
for (const f of files) { let b = await readFile(at(f)); if (/\.(html|css|js|webmanifest)$/.test(f)) b = Buffer.from(b.toString('utf8').replace(/\r\n/g, '\n')); hash.update(f).update(b); }
const version = hash.digest('hex').slice(0, 16);
await writeFile(at('sw.js'), `const version = '${version}';\nconst files = ${JSON.stringify(files, null, 2)};\n` + (await readFile(at('tools/service-worker.js'), 'utf8')));
// Один файл: шрифты, стили и код внутри
let style = css + (await readFile(at('css/style.css'), 'utf8'));
for (const f of fonts) style = style.replaceAll('../' + f, 'data:font/woff2;base64,' + (await readFile(at(f))).toString('base64'));
let html = await readFile(at('index.html'), 'utf8'); const js = await readFile(at('dist/garden.bundle.js'), 'utf8');
html = html.replace(/^.*<link rel="(?:apple-touch-icon|icon|manifest|stylesheet)".*\r?\n/gm, '').replace('</head>', () => `<style>${style}</style>\n</head>`).replace('<script src="./dist/garden.bundle.js"></script>', () => `<script>${js.replace(/<\/script/gi, '<\\/script')}</script>`);
await writeFile(at('dist/miniJGarden-standalone.html'), html);
// Публикуемый набор
await rm(at('qa/site'), { recursive: true, force: true });
for (const f of [...files, 'sw.js', '.nojekyll', 'dist/LICENSE-three.txt', 'assets/fonts/LICENSE-Manrope.txt', 'assets/fonts/LICENSE-Cormorant.txt']) await cp(at(f), at('qa/site/' + f));
console.log(`Сборка ${version}: бандл ${mb(js.length)}, автономный файл ${mb(html.length)}`);
