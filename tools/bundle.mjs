// tools/bundle.mjs — общая конфигурация esbuild. only: список частей, остальные заменяются пустышками.
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PARTS = { sky: 'src/art/sky.ts', world: 'src/world/index.ts', flora: 'src/decor/flora/index.ts', props: 'src/decor/props/index.ts', life: 'src/life/index.ts', tea: 'src/tea/index.ts', sand: 'src/sand/index.ts', audio: 'src/audio/index.ts', game: 'src/game/index.ts', app: 'src/app/index.ts' };
const EXPORT = { sky: 'createSky', world: 'createWorld', flora: 'createFlora', props: 'createProps', life: 'createLife', tea: 'createTea', sand: 'createSand', audio: 'createAudio', game: 'createGame', app: 'createApp' };
export async function bundle({ only = null, minify = false, write } = {}) {
  const off = only ? Object.keys(PARTS).filter((k) => !only.includes(k)) : [];
  const files = new Map(off.map((k) => [path.join(ROOT, PARTS[k]), k]));
  const r = await build({
    absWorkingDir: ROOT, entryPoints: ['src/main.ts'], bundle: true, format: 'iife', target: ['es2020', 'safari15'], minify, legalComments: 'none', logLevel: 'error',
    loader: { '.glb': 'binary', '.webp': 'binary', '.jpg': 'binary', '.png': 'binary' },
    outfile: write || 'dist/tmp.js', write: !!write,
    plugins: [{ name: 'only', setup(b) { b.onLoad({ filter: /\.ts$/ }, (a) => { const k = files.get(path.normalize(a.path)); if (k) return { contents: `export function ${EXPORT[k]}(){return {update(){},start(){}}}`, loader: 'js' }; }); } }],
  });
  return write ? null : r.outputFiles[0].text;
}
