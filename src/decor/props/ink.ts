// decor/props/ink.ts — рисунки тушью на canvas: таблички эма и полоски тандзаку.
import type { Ctx } from '../../core/types.ts';
import * as THREE from 'three';
import { rng, type Rng } from '../../core/kit.ts';

const INK = '34,26,22', SEAL = '#b23a26';
const KANJI = '"Yu Mincho","Hiragino Mincho ProN","Noto Serif JP","Noto Serif CJK JP","MS Mincho","Songti SC",serif';

/** Мазок кистью: точки [x,y,толщина] по сплайну, с неровным краем и сухим хвостом. */
function brush(c: CanvasRenderingContext2D, R: Rng, pts: number[][], { rgb = INK, alpha = 0.85, dry = 0.25 } = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]))), n = Math.max(12, Math.ceil(curve.getLength() / 1.1));
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = curve.getPoint(t), w = Math.max(0.4, p.z * (0.88 + 0.2 * R()));
    if (t > 1 - dry && R() < (t - 1 + dry) / dry * 0.55) continue;
    c.fillStyle = `rgba(${rgb},${alpha * (0.65 + 0.35 * R())})`;
    c.beginPath(); c.ellipse(p.x + R.range(-0.4, 0.4), p.y + R.range(-0.4, 0.4), w * 0.5, w * R.range(0.4, 0.52), 0, 0, 7); c.fill();
  }
}
function wash(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rgb: string, a: number) { c.save(); c.translate(x, y); c.scale(rx, ry); const g = c.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.7, `rgba(${rgb},${a * 0.6})`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore(); }
function seal(c: CanvasRenderingContext2D, x: number, y: number, s: number) { c.fillStyle = SEAL; c.fillRect(x, y, s, s); c.strokeStyle = 'rgba(245,225,195,.85)'; c.lineWidth = s * 0.1; c.strokeRect(x + s * 0.2, y + s * 0.2, s * 0.6, s * 0.6); c.beginPath(); c.moveTo(x + s * 0.5, y + s * 0.2); c.lineTo(x + s * 0.5, y + s * 0.8); c.stroke(); }
function glyph(c: CanvasRenderingContext2D, R: Rng, ch: string, x: number, y: number, size: number) {
  c.font = `700 ${size}px ${KANJI}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = `rgba(${INK},.28)`; c.fillText(ch, x + 1.5, y + 1.5); c.fillStyle = `rgba(${INK},.9)`; c.fillText(ch, x, y);
}

const PICTURES: ((c: CanvasRenderingContext2D, R: Rng) => void)[] = [
  function koi(c, R) {
    wash(c, 128, 160, 80, 46, '196,74,40', 0.3);
    brush(c, R, [[64, 190, 5], [92, 168, 30], [134, 146, 37], [170, 128, 25], [194, 112, 12]], { rgb: '186,62,34', alpha: 0.5, dry: 0.02 });
    brush(c, R, [[60, 196, 3], [90, 180, 5], [134, 163, 5], [176, 138, 4], [200, 112, 5]]); brush(c, R, [[62, 186, 3], [92, 152, 5], [132, 128, 5], [174, 112, 4], [200, 108, 5]]);
    brush(c, R, [[64, 190, 8], [44, 198, 9], [32, 216, 3]]); brush(c, R, [[64, 190, 8], [42, 178, 9], [30, 166, 3]]);
    brush(c, R, [[126, 164, 7], [122, 184, 8], [108, 198, 2]]); brush(c, R, [[120, 128, 5], [112, 112, 8], [94, 108, 2]]);
    c.fillStyle = `rgb(${INK})`; c.beginPath(); c.arc(185, 120, 4, 0, 7); c.fill();
    brush(c, R, [[36, 226, 2], [90, 218, 4], [150, 226, 3], [214, 214, 1]], { alpha: 0.4 });
  },
  function mountain(c, R) {
    c.fillStyle = 'rgba(178,58,38,.85)'; c.beginPath(); c.arc(178, 108, 20, 0, 7); c.fill();
    wash(c, 128, 180, 100, 40, INK, 0.22);
    brush(c, R, [[28, 206, 4], [72, 172, 8], [106, 122, 11], [120, 108, 10]]); brush(c, R, [[120, 108, 9], [138, 112, 8], [168, 160, 12], [228, 206, 3]]);
    brush(c, R, [[106, 128, 3], [116, 140, 5], [124, 128, 4], [134, 144, 5], [144, 128, 2]], { alpha: 0.6 });
    brush(c, R, [[30, 220, 2], [100, 214, 6], [180, 222, 5], [226, 216, 1]], { alpha: 0.35 });
  },
  function enso(c, R) {
    const p = []; for (let i = 0; i <= 14; i++) { const a = -2.2 + (i / 14) * 5.75; p.push([128 + Math.cos(a) * 55 * (1 + i * 0.004), 156 + Math.sin(a) * 53, 19 - i * 0.75 + (i === 0 ? -5 : 0)]); }
    brush(c, R, p, { dry: 0.5 }); seal(c, 196, 206, 17);
  },
  function wave(c, R) {
    wash(c, 130, 190, 100, 40, '52,82,104', 0.42);
    brush(c, R, [[28, 206, 5], [66, 186, 12], [100, 132, 14], [142, 102, 12], [176, 116, 9], [186, 142, 6], [170, 150, 3]], { rgb: '38,62,86' });
    brush(c, R, [[60, 212, 4], [100, 176, 8], [134, 136, 8], [158, 134, 3]], { rgb: '38,62,86', alpha: 0.7 }); brush(c, R, [[100, 216, 4], [142, 188, 9], [190, 196, 9], [230, 180, 3]], { rgb: '38,62,86' });
    for (let i = 0; i < 16; i++) { c.fillStyle = 'rgba(240,232,214,.9)'; c.beginPath(); c.arc(160 + R.range(-20, 42), 118 + R.range(-24, 34), R.range(1.5, 4), 0, 7); c.fill(); }
  },
  function crane(c, R) {
    c.fillStyle = 'rgba(178,58,38,.75)'; c.beginPath(); c.arc(126, 142, 47, 0, 7); c.fill();
    brush(c, R, [[70, 200, 5], [104, 172, 22], [136, 156, 16], [150, 148, 7]], { rgb: '246,240,226', alpha: 0.95, dry: 0.02 });
    brush(c, R, [[104, 172, 14], [82, 134, 17], [46, 112, 4]], { rgb: '246,240,226', alpha: 0.95 }); brush(c, R, [[120, 162, 12], [128, 122, 15], [116, 84, 3]], { rgb: '246,240,226', alpha: 0.95 });
    brush(c, R, [[148, 150, 6], [172, 136, 5], [190, 116, 5], [204, 114, 3], [220, 120, 1]]); brush(c, R, [[46, 112, 3], [60, 128, 8], [78, 146, 3]]); brush(c, R, [[114, 84, 3], [122, 98, 7], [132, 124, 2]]);
    brush(c, R, [[72, 200, 6], [54, 210, 7], [38, 210, 2]]); brush(c, R, [[92, 186, 2], [58, 224, 2], [40, 232, 1]]);
    c.fillStyle = SEAL; c.beginPath(); c.arc(192, 111, 4, 0, 7); c.fill();
  },
  ...['静', '石', '風'].map((ch) => function kanji(c: CanvasRenderingContext2D, R: Rng) { glyph(c, R, ch, 128, 152, 118); seal(c, 198, 208, 17); }),
];

function woodCell(c: CanvasRenderingContext2D, R: Rng, S: number) {
  const base = R.pick(['#d3b081', '#cda676', '#d8b88c', '#c99f6c']); c.fillStyle = base; c.fillRect(0, 0, S, S);
  for (let i = 0; i < 46; i++) {
    const y = R() * S, a = R.range(2, 9), ph = R() * 6; c.strokeStyle = `rgba(${R() < 0.7 ? '122,78,40' : '238,210,164'},${R.range(0.05, 0.2)})`; c.lineWidth = R.range(0.6, 2.4);
    c.beginPath(); for (let x = 0; x <= S; x += 16) c.lineTo(x, y + Math.sin(x * 0.012 + ph) * a); c.stroke();
  }
  const g = c.createRadialGradient(S / 2, S * 0.55, S * 0.2, S / 2, S * 0.55, S * 0.75); g.addColorStop(0, 'rgba(90,50,20,0)'); g.addColorStop(1, 'rgba(90,50,20,.32)'); c.fillStyle = g; c.fillRect(0, 0, S, S);
}
function texture(cv: HTMLCanvasElement, ctx: Ctx) {
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy()); return t;
}

/** Атлас эма 4×2; в верхних углах каждой клетки — красный (шнур) и тёмный (кромка) образцы. */
export const EMA_COUNT = PICTURES.length;
export function emaAtlas(ctx: Ctx) {
  const S = 256, cv = document.createElement('canvas'); cv.width = S * 4; cv.height = S * 2; const c = cv.getContext('2d')!, R = rng(404);
  PICTURES.forEach((draw, i) => {
    c.save(); c.translate((i % 4) * S, Math.floor(i / 4) * S); c.beginPath(); c.rect(0, 0, S, S); c.clip();
    woodCell(c, R, S); draw(c, R); c.fillStyle = '#a02c1e'; c.fillRect(0, 0, 18, 18); c.fillStyle = '#54351f'; c.fillRect(S - 18, 0, 18, 18); c.restore();
  });
  return texture(cv, ctx);
}

/** Атлас тандзаку: 6 полосок 64×256, в нижней кромке — тёмный образец для нити и язычка. */
export function tanzakuAtlas(ctx: Ctx) {
  const W = 64, H = 256, cv = document.createElement('canvas'); cv.width = W * 8; cv.height = H; const c = cv.getContext('2d')!, R = rng(77);
  const papers = ['#efe3c8', '#e9d3c0', '#dfe2cf', '#d5dde2', '#f0dfae', '#efe6d6', '#ead9cf', '#e5e5d5'], words = ['涼風', '一期', '山水', '夕月', '無心', '静寂', '花鳥', '清流'];
  papers.forEach((col, i) => {
    c.save(); c.translate(i * W, 0); c.beginPath(); c.rect(0, 0, W, H); c.clip(); c.fillStyle = col; c.fillRect(0, 0, W, H);
    for (let k = 0; k < 60; k++) { c.fillStyle = `rgba(120,90,50,${R.range(0.03, 0.12)})`; c.fillRect(R() * W, R() * H, R.range(1, 9), 1); }
    c.fillStyle = i % 2 ? 'rgba(160,52,36,.8)' : 'rgba(52,70,107,.75)'; c.fillRect(0, 10, W, 5); c.fillRect(0, 19, W, 2);
    [...words[i]].forEach((ch, k) => glyph(c, R, ch, W / 2, 70 + k * 56, 44)); seal(c, 24, 190, 15);
    c.fillStyle = '#4b3a2c'; c.fillRect(0, H - 14, W, 14); c.restore();
  });
  return texture(cv, ctx);
}
