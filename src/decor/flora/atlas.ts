// decor/flora/atlas.ts — единый атлас растений (рисуется на canvas): все листья в одном материале.
import * as THREE from 'three';
import { rng, type Rng } from '../../core/kit.ts';
import type { Vec2 } from '../../core/types.ts';

export const GRID = 4;
export const TILE = {
  needleFan: 0, needleStar: 1, needleDense: 2, mapleSpray: 3,
  mapleLeaf: 4, bambooSpray: 5, azalea: 6, leafDense: 7,
  flowers: 8, fern: 9, grass: 10, hosta: 11,
  mossDense: 12, mossFuzz: 13, solid: 14, lily: 15,
};
const PAD = 0.012; // поле тайла от протекания mip-уровней
/** UV тайла → UV атласа; v вверх. */
export function tileUV(tile: number, u: number, v: number): Vec2 {
  const c = tile % GRID, r = Math.floor(tile / GRID);
  return [(c + PAD + u * (1 - 2 * PAD)) / GRID, 1 - (r + 1 - PAD - v * (1 - 2 * PAD)) / GRID];
}

const grey = (l: number, warm = 0, a = 1) => `rgba(${Math.round(255 * Math.min(1, l * (1 + warm)))},${Math.round(255 * Math.min(1, l))},${Math.round(255 * Math.min(1, l * (1 - Math.abs(warm) * 1.2)))},${a})`;

type Brush = CanvasRenderingContext2D;
function blade(g: Brush, x0: number, y0: number, ang: number, len: number, w: number, bend = 0) { // изогнутый клинок: основание, угол от вертикали
  const dx = Math.sin(ang), dy = Math.cos(ang), nx = dy, ny = -dx;
  const mx = x0 + dx * len * 0.5 + nx * bend * len * 0.5, my = y0 + dy * len * 0.5 + ny * bend * len * 0.5;
  const ex = x0 + dx * len + nx * bend * len * 1.6, ey = y0 + dy * len + ny * bend * len * 1.6;
  g.beginPath(); g.moveTo(x0 - nx * w * 0.35, y0 - ny * w * 0.35);
  g.quadraticCurveTo(mx - nx * w, my - ny * w, ex, ey);
  g.quadraticCurveTo(mx + nx * w, my + ny * w, x0 + nx * w * 0.35, y0 + ny * w * 0.35);
  g.closePath(); g.fill();
}
function leafShape(g: Brush, x: number, y: number, ang: number, len: number, w: number, l: number, warm = 0, rib = true) { // эллиптический лист с жилкой
  g.save(); g.translate(x, y); g.rotate(-ang);
  g.beginPath(); g.moveTo(0, 0);
  g.bezierCurveTo(-w * 0.95, len * 0.25, -w * 0.75, len * 0.8, 0, len);
  g.bezierCurveTo(w * 0.75, len * 0.8, w * 0.95, len * 0.25, 0, 0);
  const gr = g.createLinearGradient(-w, 0, w, 0);
  gr.addColorStop(0, grey(l * 0.82, warm)); gr.addColorStop(0.49, grey(l * 1.02, warm)); gr.addColorStop(0.52, grey(l * 0.8, warm)); gr.addColorStop(1, grey(l * 0.98, warm));
  g.fillStyle = gr; g.fill();
  if (rib) { g.strokeStyle = grey(Math.min(1, l * 1.16), warm, 0.8); g.lineWidth = Math.max(0.0035, w * 0.09); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, len * 0.9); g.stroke(); }
  g.restore();
}
/** Лист момидзи: семь острых долей. */
function momiji(g: Brush, x: number, y: number, ang: number, size: number, l: number) {
  const A = [-2.15, -1.42, -0.72, 0, 0.72, 1.42, 2.15], L = [0.42, 0.74, 0.94, 1, 0.94, 0.74, 0.42];
  g.save(); g.translate(x, y); g.rotate(-ang); g.scale(size, size);
  g.strokeStyle = grey(l * 0.72, 0.1); g.lineWidth = 0.035; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(0.04, -0.3, -0.03, -0.55); g.stroke();
  const pt = (a: number, r: number): Vec2 => [Math.sin(a) * r, Math.cos(a) * r];
  g.beginPath(); g.moveTo(...pt(-2.6, 0.12));
  for (let i = 0; i < 7; i++) {
    const a = A[i], r = L[i], w = 0.2;
    const [b1x, b1y] = pt(a - w * 1.25, r * 0.56), [tx, ty] = pt(a, r), [b2x, b2y] = pt(a + w * 1.25, r * 0.56);
    g.quadraticCurveTo(b1x, b1y, tx, ty); // к острию
    const na = i < 6 ? (a + A[i + 1]) / 2 : 2.6, nr = i < 6 ? 0.25 : 0.12;
    g.quadraticCurveTo(b2x, b2y, ...pt(na, nr));
  }
  g.closePath();
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  gr.addColorStop(0, grey(l * 1.08, 0.12)); gr.addColorStop(0.5, grey(l, 0)); gr.addColorStop(1, grey(l * 0.8, -0.02));
  g.fillStyle = gr; g.fill();
  g.strokeStyle = grey(Math.min(1, l * 1.25), 0.1, 0.75); g.lineWidth = 0.02;
  for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(0, 0); g.lineTo(...pt(A[i], L[i] * 0.86)); g.stroke(); }
  g.restore();
}

type TileName = keyof typeof TILE;
const PAINT: Record<TileName, (g: Brush, R: Rng) => void> = {
  needleFan(g, R) { // молодой побег: иглы веером от стебля
    for (const [oy, n, len, spread] of [[0.02, 46, 0.66, 1.5], [0.16, 40, 0.62, 1.15], [0.32, 34, 0.6, 0.8]]) for (let i = 0; i < n; i++) {
      const a = R.range(-spread, spread); g.fillStyle = grey(R.range(0.5, 1) * (0.72 + oy), R.range(-0.04, 0.08));
      const L = Math.min(len * R.range(0.72, 1.02), (0.49 / Math.max(0.05, Math.abs(Math.sin(a)))) * 0.98);
      blade(g, 0.5, oy, a, L, R.range(0.006, 0.0095), R.range(-0.07, 0.07));
    }
    g.fillStyle = 'rgb(196,166,120)'; g.beginPath(); g.ellipse(0.5, 0.36, 0.013, 0.05, 0, 0, 7); g.fill();
  },
  needleStar(g, R) {
    for (let k = 0; k < 3; k++) for (let i = 0; i < 58; i++) { g.fillStyle = grey(R.range(0.45, 0.8) + k * 0.1, R.range(-0.04, 0.08)); blade(g, 0.5 + R.range(-0.02, 0.02), 0.5 + R.range(-0.02, 0.02), R.range(0, 6.283), R.range(0.3, 0.485) * (1 - k * 0.13), R.range(0.006, 0.0095), R.range(-0.08, 0.08)); }
    g.fillStyle = 'rgb(206,178,130)'; g.beginPath(); g.arc(0.5, 0.5, 0.022, 0, 7); g.fill();
  },
  needleDense(g, R) {
    g.fillStyle = grey(0.24); g.fillRect(0, 0, 1, 1);
    for (let i = 0; i < 130; i++) { const x = R(), y = R(), l = 0.36 + 0.5 * (i / 130); for (let k = 0; k < 15; k++) { g.fillStyle = grey(l * R.range(0.75, 1.15), R.range(-0.04, 0.08)); blade(g, x, y, R.range(0, 6.283), R.range(0.08, 0.17), 0.0055, R.range(-0.1, 0.1)); } }
  },
  mapleSpray(g, R) {
    g.strokeStyle = 'rgb(120,84,76)'; g.lineWidth = 0.011;
    g.beginPath(); g.moveTo(0.5, 0.0); g.quadraticCurveTo(0.47, 0.4, 0.53, 0.72); g.stroke();
    for (const [x, y] of [[0.24, 0.42], [0.77, 0.36], [0.27, 0.68], [0.76, 0.64]]) { g.beginPath(); g.moveTo(0.49, y - 0.17); g.quadraticCurveTo(0.5, y - 0.05, x, y); g.stroke(); }
    const S = [[0.2, 0.36, -1.3, 0.155], [0.8, 0.3, 1.3, 0.16], [0.42, 0.24, -0.6, 0.12], [0.2, 0.68, -0.8, 0.17], [0.81, 0.62, 0.9, 0.17], [0.6, 0.46, 0.5, 0.14], [0.4, 0.52, -0.4, 0.15], [0.52, 0.78, 0.05, 0.19], [0.32, 0.88, -0.5, 0.1], [0.74, 0.86, 0.6, 0.115]];
    for (const [x, y, a, s] of S) momiji(g, x, y, a + R.range(-0.25, 0.25), s, R.range(0.66, 0.95));
  },
  mapleLeaf(g) { momiji(g, 0.5, 0.42, 0, 0.5, 0.92); },
  bambooSpray(g, R) {
    g.strokeStyle = 'rgb(170,176,120)'; g.lineWidth = 0.01; g.beginPath(); g.moveTo(0.5, 0); g.quadraticCurveTo(0.52, 0.3, 0.5, 0.56); g.stroke();
    const S = [[0.12, -1.25, 0.42], [0.17, 1.2, 0.43], [0.27, -0.95, 0.5], [0.33, 0.95, 0.5], [0.42, -0.62, 0.52], [0.46, 0.6, 0.53], [0.53, -0.25, 0.46], [0.55, 0.22, 0.44]];
    for (const [y, a, L] of S) leafShape(g, 0.505, y, a + R.range(-0.12, 0.12), L * 0.97, 0.05, R.range(0.68, 0.98), 0.03);
  },
  azalea(g, R) { // розетки мелких листьев
    for (const [n, r0, len, l] of [[15, 0.16, 0.32, 0.55], [12, 0.09, 0.3, 0.74], [8, 0.02, 0.26, 0.95]]) for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + R.range(-0.2, 0.2); leafShape(g, 0.5 + Math.sin(a) * r0, 0.5 + Math.cos(a) * r0, a + R.range(-0.25, 0.25), len * R.range(0.8, 1), 0.075, l * R.range(0.85, 1.08), 0.03); }
  },
  leafDense(g, R) {
    g.fillStyle = grey(0.2); g.fillRect(0, 0, 1, 1);
    for (let i = 0; i < 520; i++) leafShape(g, R.range(-0.05, 1.05), R.range(-0.05, 1.05), R.range(0, 6.283), R.range(0.09, 0.14), 0.034, (0.3 + 0.55 * (i / 520)) * R.range(0.85, 1.12), 0.03);
  },
  flowers(g, R) { // цветки азалии: пять лепестков
    for (const [x, y, s] of [[0.3, 0.32, 0.26], [0.7, 0.36, 0.25], [0.48, 0.71, 0.27]]) {
      const rot = R.range(0, 6);
      for (let i = 0; i < 5; i++) { const a = rot + (i / 5) * 6.283; g.save(); g.translate(x, y); g.rotate(-a); const gr = g.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, 'rgb(214,150,170)'); gr.addColorStop(0.45, 'rgb(246,226,232)'); gr.addColorStop(1, 'rgb(255,250,250)'); g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-s * 0.62, s * 0.4, -s * 0.42, s * 1.02, 0, s * 0.95); g.bezierCurveTo(s * 0.42, s * 1.02, s * 0.62, s * 0.4, 0, 0); g.fill(); g.strokeStyle = 'rgba(200,140,160,.45)'; g.lineWidth = 0.004; g.beginPath(); g.moveTo(0, s * 0.1); g.lineTo(0, s * 0.8); g.stroke(); g.restore(); }
      g.fillStyle = 'rgb(236,206,120)'; for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(x + R.range(-0.035, 0.035), y + R.range(-0.035, 0.035), 0.009, 0, 7); g.fill(); }
    }
  },
  fern(g, R) { // вайя: ось вдоль v
    g.strokeStyle = 'rgb(170,150,96)'; g.lineWidth = 0.014; g.beginPath(); g.moveTo(0.5, 0); g.lineTo(0.5, 0.97); g.stroke();
    const N = 18;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), y = 0.07 + t * 0.88, w = 0.485 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.8)), 0.8) * (1 - t * 0.35) + 0.015;
      for (const s of [-1, 1]) {
        const l = R.range(0.7, 0.98), up = 0.42; g.fillStyle = grey(l, 0.02); blade(g, 0.5, y, s * 1.34, w * 1.02, 0.02);
        for (let k = 0; k < 9; k++) { const q = (k + 0.4) / 9, px = 0.5 + s * w * q, py = y + w * q * up * 0.55; const r = 0.036 * (1 - q * 0.72) * (0.55 + w * 1.1); g.beginPath(); g.ellipse(px, py + r * 0.7, r * 0.75, r * 1.35, -s * 0.5, 0, 7); g.ellipse(px, py - r * 0.7, r * 0.75, r * 1.35, s * 0.9, 0, 7); g.fill(); }
        g.strokeStyle = grey(l * 1.1, 0.05); g.lineWidth = 0.006; g.beginPath(); g.moveTo(0.5, y); g.lineTo(0.5 + s * w, y + w * up * 0.55); g.stroke();
      }
    }
  },
  grass(g, R) {
    for (let i = 0; i < 30; i++) { const x = R.range(0.12, 0.88), a = (x - 0.5) * 0.7 + R.range(-0.22, 0.22), L = R.range(0.42, 0.95) * (1 - Math.abs(x - 0.5) * 0.5), gr = g.createLinearGradient(0, 0, 0, L); const l = R.range(0.72, 1), w = R.range(-0.02, 0.12); gr.addColorStop(0, grey(l * 0.55, w)); gr.addColorStop(1, grey(l, w)); g.fillStyle = gr; blade(g, x, 0, a, L, R.range(0.013, 0.021), R.range(-0.12, 0.12)); }
  },
  hosta(g) {
    const path = () => { g.beginPath(); g.moveTo(0.5, 0.01); g.bezierCurveTo(0.1, 0.02, -0.08, 0.5, 0.5, 0.99); g.bezierCurveTo(1.08, 0.5, 0.9, 0.02, 0.5, 0.01); g.closePath(); };
    path(); g.fillStyle = 'rgb(206,214,164)'; g.fill();
    g.save(); g.translate(0.5, 0.48); g.scale(0.83, 0.9); g.translate(-0.5, -0.5); path(); g.fillStyle = grey(0.66); g.fill(); g.clip();
    for (let i = -7; i <= 7; i++) { const q = i / 7; for (const [d, l] of [[0, 0.5], [0.018, 0.84]]) { g.strokeStyle = grey(l); g.lineWidth = 0.012; g.beginPath(); g.moveTo(0.5, 0); g.bezierCurveTo(0.5 + q * 0.5 + d, 0.2, 0.5 + q * 0.52 + d, 0.6, 0.5, 1); g.stroke(); } }
    g.restore();
  },
  mossDense(g, R) {
    g.fillStyle = grey(0.36); g.fillRect(0, 0, 1, 1);
    for (let i = 0; i < 1500; i++) { const t = i / 1500, x = R(), y = R(), l = (0.38 + 0.55 * t) * R.range(0.8, 1.15), s = R.range(0.012, 0.022); g.fillStyle = grey(l, R.range(0, 0.1)); for (let k = 0; k < 6; k++) blade(g, x, y, k * 1.047 + t * 40, s, 0.0045); }
  },
  mossFuzz(g, R) {
    for (let i = 0; i < 80; i++) { const x = R.range(0.03, 0.97), L = R.range(0.3, 0.9); const l = R.range(0.62, 1); g.fillStyle = grey(l, R.range(0, 0.1)); const a = R.range(-0.25, 0.25); blade(g, x, 0, a, L, 0.012, R.range(-0.1, 0.1)); for (let k = 1; k < 6; k++) { const q = k / 6, px = x + Math.sin(a) * L * q, py = L * q * Math.cos(a); blade(g, px, py, a - 0.8, 0.075, 0.009); blade(g, px, py, a + 0.8, 0.075, 0.009); } }
  },
  solid(g) { g.fillStyle = '#fff'; g.fillRect(0, 0, 1, 1); },
  lily(g) {
    g.save(); g.beginPath(); g.moveTo(0.5, 0.5); g.arc(0.5, 0.5, 0.485, -Math.PI / 2 + 0.13, Math.PI * 1.5 - 0.13); g.closePath();
    const gr = g.createRadialGradient(0.5, 0.5, 0, 0.5, 0.5, 0.49); gr.addColorStop(0, grey(1, 0.05)); gr.addColorStop(0.2, grey(0.76)); gr.addColorStop(0.86, grey(0.84)); gr.addColorStop(0.95, 'rgb(214,150,120)'); gr.addColorStop(1, 'rgb(176,104,88)');
    g.fillStyle = gr; g.fill(); g.clip();
    for (let i = 0; i < 17; i++) { const a = -Math.PI / 2 + 0.2 + (i / 16) * (Math.PI * 2 - 0.4); g.strokeStyle = grey(0.98, 0.04, 0.7); g.lineWidth = 0.007; g.beginPath(); g.moveTo(0.5, 0.5); const c = Math.cos(a), s = Math.sin(a); g.lineTo(0.5 + c * 0.32, 0.5 + s * 0.32); g.stroke(); for (const d of [-0.09, 0.09]) { g.beginPath(); g.moveTo(0.5 + c * 0.3, 0.5 + s * 0.3); g.lineTo(0.5 + Math.cos(a + d) * 0.46, 0.5 + Math.sin(a + d) * 0.46); g.stroke(); } }
    g.restore();
  },
};

/** Атлас как DataTexture: цвет под прозрачностью залит средним цветом тайла (нет тёмной каймы). */
export function createAtlas({ mobile = false, anisotropy = 4 } = {}) {
  const S = mobile ? 256 : 512, W = S * GRID, cv = document.createElement('canvas'); cv.width = cv.height = W;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  for (const [name, i] of Object.entries(TILE) as [TileName, number][]) {
    g.save(); g.translate((i % GRID) * S, Math.floor(i / GRID) * S); g.beginPath(); g.rect(0, 0, S, S); g.clip();
    if (/Dense|solid/.test(name)) { g.translate(0, S); g.scale(S, -S); } else { g.translate(S * PAD, S * (1 - PAD)); g.scale(S * (1 - 2 * PAD), -S * (1 - 2 * PAD)); }
    PAINT[name](g, rng(101 + i * 17)); g.restore();
  }
  const src = new Uint32Array(g.getImageData(0, 0, W, W).data.buffer), out = new Uint32Array(W * W);
  for (let t = 0; t < GRID * GRID; t++) {
    const x0 = (t % GRID) * S, y0 = Math.floor(t / GRID) * S; let r = 0, gg = 0, b = 0, n = 0;
    for (let y = 0; y < S; y += 3) for (let x = 0; x < S; x += 3) { const v = src[(y0 + y) * W + x0 + x]; if (v >>> 24 > 200) { r += v & 255; gg += (v >> 8) & 255; b += (v >> 16) & 255; n++; } }
    n = n || 1; const avg = (Math.round(r / n) | (Math.round(gg / n) << 8) | (Math.round(b / n) << 16)) >>> 0;
    for (let y = 0; y < S; y++) { const a = (y0 + y) * W + x0, o = (W - 1 - y0 - y) * W + x0; for (let x = 0; x < S; x++) { const v = src[a + x], al = v >>> 24; out[o + x] = al < 60 ? (avg | (al << 24)) >>> 0 : v; } }
  }
  cv.width = cv.height = 1;
  const tex = new THREE.DataTexture(new Uint8Array(out.buffer), W, W, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = anisotropy; tex.needsUpdate = true; tex.name = 'flora-atlas';
  return tex;
}
