// tools/bundle.mjs — общая конфигурация esbuild. only: список частей, остальные заменяются пустышками.
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PARTS = { sky: 'js/art/sky.js', world: 'js/world/index.js', flora: 'js/decor/flora/index.js', props: 'js/decor/props/index.js', life: 'js/life/index.js', sand: 'js/sand/index.js', audio: 'js/audio/index.js', game: 'js/game/index.js', app: 'js/app/index.js' };
const EXPORT = { sky: 'createSky', world: 'createWorld', flora: 'createFlora', props: 'createProps', life: 'createLife', sand: 'createSand', audio: 'createAudio', game: 'createGame', app: 'createApp' };
export async function bundle({ only = null, minify = false, write } = {}) {
  const off = only ? Object.keys(PARTS).filter((k) => !only.includes(k)) : [];
  const files = new Map(off.map((k) => [path.join(ROOT, PARTS[k]), k]));
  const r = await build({
    absWorkingDir: ROOT, entryPoints: ['js/main.js'], bundle: true, format: 'iife', target: ['es2020', 'safari15'], minify, legalComments: 'none', logLevel: 'error',
    loader: { '.glb': 'binary', '.webp': 'binary', '.jpg': 'binary', '.png': 'binary' },
    outfile: write || 'dist/tmp.js', write: !!write,
    plugins: [{ name: 'only', setup(b) { b.onLoad({ filter: /\.js$/ }, (a) => { const k = files.get(path.normalize(a.path)); if (k) return { contents: `export function ${EXPORT[k]}(){return {update(){},start(){}}}`, loader: 'js' }; }); } }],
  });
  return write ? null : r.outputFiles[0].text;
}
