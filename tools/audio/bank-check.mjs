// tools/audio/bank-check.mjs — проверка банка без браузера: время синтеза, NaN, постоянная составляющая, стыки петель, строй кото.
import { createBank, KOTO_BASES } from '../../src/audio/bank.ts';
import { makeRand, midi } from '../../src/audio/dsp.ts';
const fake = { createBuffer: (n, len, sr) => { const c = Array.from({ length: n }, () => new Float32Array(len)); return { length: len, sampleRate: sr, duration: len / sr, getChannelData: (i) => c[i], copyToChannel: (x, i) => c[i].set(x) }; } };
const bank = createBank(fake, makeRand(3)), LOOPS = new Set(['brook', 'brook2', 'pondLoop', 'wind', 'leaves', 'grit', 'hiss', 'tone', 'breath', 'teaStream']);
let mem = 0, total = 0, bad = 0;
for (const n of bank.names) {
  const t = performance.now(), b = bank.get(n), ms = performance.now() - t, x = b.getChannelData(0), N = x.length; total += ms; mem += N * 4 * (n.startsWith('brook') || n === 'pondLoop' || n === 'wind' ? 2 : 1);
  let dc = 0, e = 0, nan = false; for (let i = 0; i < N; i++) { dc += x[i]; e += x[i] ** 2; if (!Number.isFinite(x[i])) nan = true; } dc /= N;
  let d = 0; for (let i = 1; i < N; i++) d += (x[i] - x[i - 1]) ** 2; const seam = Math.abs(x[0] - x[N - 1]) / Math.sqrt(d / N); // стык в долях типичного шага
  let note = '';
  const flag = nan || Math.abs(dc) > 0.01 || (LOOPS.has(n) ? seam > 5 && n !== 'breath' : Math.abs(x[0]) + Math.abs(x[N - 1]) > 0.002);
  if (/^koto/.test(n)) { // высота: фаза основного тона на двух окнах
    const f0 = midi(+n.slice(4)), W = 8192, ph = (s) => { let re = 0, im = 0; for (let i = 0; i < W; i++) { const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / W), a = (2 * Math.PI * f0 * (s + i)) / b.sampleRate; re += x[s + i] * w * Math.cos(a); im -= x[s + i] * w * Math.sin(a); } return Math.atan2(im, re); };
    const H = 2000; let dp = ph(9000 + H) - ph(9000); dp -= 2 * Math.PI * Math.round(dp / (2 * Math.PI)); const cents = 1200 * Math.log2(1 + (dp * b.sampleRate) / (2 * Math.PI * H) / f0); note = ` ${cents.toFixed(1)} центов`; if (Math.abs(cents) > 6) bad++;
  }
  if (flag) bad++;
  console.log(n.padEnd(10), `${ms.toFixed(1)} мс`.padEnd(9), `${b.duration.toFixed(2)} c`, `rms ${(10 * Math.log10(e / N)).toFixed(1)}`, `dc ${dc.toExponential(1)}`, LOOPS.has(n) ? `стык ${seam.toFixed(2)}` : '', note, flag ? '  <-- ПРОВЕРИТЬ' : '');
}
console.log(`итого ${total.toFixed(0)} мс, ${(mem / 1048576).toFixed(1)} МБ, замечаний ${bad}`); process.exitCode = bad ? 1 : 0;
