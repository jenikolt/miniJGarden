// world/interior-art.ts — живопись комнаты на одном холсте: четыре фусума, свиток, табличка, дверцы шкафчика.
import * as THREE from 'three';
import { rng, type Rng } from '../core/kit.ts';

type G = CanvasRenderingContext2D;
const W = 2048, H = 1024;
/** Области холста: x, y, ширина, высота. */
export const ART = { fusuma: [0, 0, 1536, 796], tablet: [0, 802, 700, 214], doors: [708, 802, 824, 214], scroll: [1544, 0, 504, 1024] } as const;
export type ArtName = keyof typeof ART;

/** Плоскость с куском холста; u0..u1 — доля области по ширине. Лицом к +Z. */
export function artPlane(name: ArtName, w: number, h: number, u0 = 0, u1 = 1) {
  const [x, y, rw, rh] = ART[name], g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + rw * (u0 + (u1 - u0) * uv.getX(i))) / W, 1 - (y + rh * (1 - uv.getY(i))) / H);
  return g;
}

/** Мягкая гряда гор: тушь стекает в туман. */
function ridge(g: G, r: Rng, w: number, base: number, high: number, ink: string, alpha: number, fade: number, freq: number) {
  const s = r() * 90, y = (x: number) => { const t = x / w; let v = 0; for (let k = 1; k < 6; k++) v += Math.sin(t * freq * k * 1.9 + s * k) / (k * 1.35); return base - high * (0.55 + 0.42 * v); };
  const p = new Path2D(); p.moveTo(0, base + fade); for (let x = 0; x <= w; x += 4) p.lineTo(x, y(x) + 1.2 * Math.sin(x * 0.07 + s) + r.range(-0.7, 0.7)); p.lineTo(w, base + fade); p.closePath();
  const q = g.createLinearGradient(0, base - high * 1.2, 0, base + fade); q.addColorStop(0, `rgba(${ink},${alpha})`); q.addColorStop(0.45, `rgba(${ink},${alpha * 0.55})`); q.addColorStop(1, `rgba(${ink},0)`);
  g.fillStyle = q; g.fill(p);
}
/** Мазок кистью: ломаная с переменной толщиной и сухими краями. */
function brush(g: G, r: Rng, pts: [number, number, number][], ink: string, alpha = 0.8) {
  g.fillStyle = `rgba(${ink},${alpha})`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0, w0] = pts[i - 1]!, [x1, y1, w1] = pts[i]!, n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 1.6);
    for (let k = 0; k < n; k++) { const t = k / n, w = w0 + (w1 - w0) * t, a = r() * 6.3; g.beginPath(); g.ellipse(x0 + (x1 - x0) * t + Math.cos(a) * w * 0.14, y0 + (y1 - y0) * t + Math.sin(a) * w * 0.14, w * r.range(0.36, 0.54), w * r.range(0.3, 0.5), a, 0, 7); g.fill(); }
  }
}
/** Лапа сосны: веер тонких игл. */
function needles(g: G, r: Rng, x: number, y: number, s: number, ink: string) {
  g.lineCap = 'round';
  for (let i = 0; i < 54; i++) { const a = -Math.PI * (0.02 + 0.96 * r()), l = s * r.range(0.55, 1) * (0.72 + 0.4 * Math.abs(Math.cos(a))), ox = r.range(-0.75, 0.75) * s; g.strokeStyle = `rgba(${ink},${r.range(0.25, 0.75)})`; g.lineWidth = r.range(0.8, 1.9); g.beginPath(); g.moveTo(x + ox, y + r.range(-2, 3)); g.lineTo(x + ox + Math.cos(a) * l * 0.62, y + Math.sin(a) * l * 0.5); g.stroke(); }
}
/** Журавль в полёте. */
function crane(g: G, x: number, y: number, s: number, dir: number) {
  g.save(); g.translate(x, y); g.scale(s * dir, s); g.fillStyle = 'rgba(250,247,238,.96)'; g.strokeStyle = 'rgba(58,54,50,.8)'; g.lineWidth = 0.7;
  const wing = (a: number, b: number) => { g.beginPath(); g.moveTo(-6, 0); g.quadraticCurveTo(-8, a * 0.6, -16, a); g.quadraticCurveTo(-2, a * 0.75, 8, b); g.closePath(); g.fill(); g.stroke(); g.save(); g.fillStyle = 'rgba(46,44,44,.88)'; g.beginPath(); g.moveTo(-16, a); g.lineTo(-9, a * 0.62); g.lineTo(-1, a * 0.66); g.closePath(); g.fill(); g.restore(); };
  wing(-22, 0); g.beginPath(); g.ellipse(0, 1, 11, 3.6, -0.06, 0, 7); g.fill(); g.stroke(); wing(-15, 1);
  g.beginPath(); g.moveTo(9, 0); g.quadraticCurveTo(17, -5, 25, -4); g.lineWidth = 2; g.strokeStyle = 'rgba(60,56,52,.9)'; g.stroke();
  g.fillStyle = 'rgba(178,58,42,.95)'; g.beginPath(); g.arc(25, -4.6, 1.5, 0, 7); g.fill();
  g.lineWidth = 0.9; g.beginPath(); g.moveTo(-10, 2); g.lineTo(-25, 5); g.moveTo(-10, 1.4); g.lineTo(-24, 3); g.stroke(); g.restore();
}
/** Облако гэндзи: полосы с круглыми концами, сусальное золото. */
function goldCloud(g: G, r: Rng, x: number, y: number, w: number, h: number) {
  g.save(); g.beginPath();
  for (let i = 0; i < 4; i++) { const ww = w * r.range(0.5, 1), hh = h * r.range(0.3, 0.5), xx = x + (w - ww) * r(), yy = y + i * h * 0.27; g.roundRect(xx, yy, ww, hh, hh / 2); }
  g.shadowColor = 'rgba(150,110,50,.35)'; g.shadowBlur = 12; g.fillStyle = '#cfae69'; g.fill(); g.shadowBlur = 0; g.clip();
  for (let i = 0; i < 260; i++) { g.fillStyle = r() < 0.5 ? `rgba(236,208,138,${r() * 0.28})` : `rgba(140,104,48,${r() * 0.16})`; const s = r.range(4, 34); g.fillRect(x + r() * w, y + r() * h * 1.3, s, s * 0.7); }
  g.restore();
}
function paper(g: G, r: Rng, w: number, h: number, base: string) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < (w * h) / 900; i++) { g.fillStyle = r() < 0.5 ? `rgba(255,250,235,${r() * 0.12})` : `rgba(120,96,60,${r() * 0.06})`; g.fillRect(r() * w, r() * h, r.range(4, 26), 1); }
}

function fusuma(g: G, w: number, h: number) {
  const r = rng(815); paper(g, r, w, h, '#ddd0b2');
  const v = g.createLinearGradient(0, 0, 0, h); v.addColorStop(0, 'rgba(196,164,104,.35)'); v.addColorStop(0.35, 'rgba(196,164,104,0)'); v.addColorStop(1, 'rgba(150,140,110,.22)'); g.fillStyle = v; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(188,82,52,.62)'; g.beginPath(); g.arc(w * 0.655, h * 0.27, 45, 0, 7); g.fill();
  ridge(g, r, w, h * 0.56, 190, '96,112,112', 0.3, 130, 3.2); ridge(g, r, w, h * 0.68, 150, '70,88,90', 0.42, 130, 4.4); ridge(g, r, w, h * 0.83, 110, '48,64,64', 0.55, 120, 6.1);
  goldCloud(g, r, w * 0.3, h * 0.08, w * 0.3, 88); goldCloud(g, r, w * 0.62, h * 0.55, w * 0.36, 92); goldCloud(g, r, -60, h * 0.7, w * 0.4, 110); goldCloud(g, r, w * 0.44, h * 0.87, w * 0.5, 110);
  // старая сосна справа: ствол уходит за край, ветви тянутся к середине
  const ink = '44,38,32', leaf = '46,62,44', X = w * 0.93;
  brush(g, r, [[X + 60, h + 20, 74], [X + 8, h * 0.8, 60], [X + 30, h * 0.6, 50], [X - 26, h * 0.42, 40], [X + 10, h * 0.24, 28], [X - 30, h * 0.12, 15]], ink, 0.5);
  for (const [y, L, up, wd] of [[0.6, 0.25, -30, 24], [0.4, 0.32, 26, 22], [0.25, 0.2, -18, 15], [0.14, 0.12, 12, 9]] as const) {
    const y0 = h * y, x1 = X - w * L; brush(g, r, [[X, y0, wd], [X - w * L * 0.4, y0 + up, wd * 0.62], [X - w * L * 0.72, y0 + up * 0.2, wd * 0.42], [x1, y0 + up * 0.7, 3]], ink, 0.55);
    for (let i = 0; i < 9; i++) { const t = 0.18 + i * 0.1; needles(g, r, X - w * L * t, y0 + up * (0.9 - Math.abs(t - 0.5)) - 6 + r.range(-12, 8), r.range(34, 54), leaf); }
  }
  for (let i = 0; i < 5; i++) needles(g, r, X + r.range(-60, 90), h * r.range(0.06, 0.36), 50, leaf);
  for (const [x, y, s, d] of [[0.17, 0.3, 2.1, 1], [0.245, 0.24, 1.7, 1], [0.115, 0.42, 1.8, 1], [0.41, 0.4, 1.35, 1], [0.5, 0.33, 1.1, 1]] as const) crane(g, w * x, h * y, s, d);
  for (let i = 0; i < 26; i++) { const x = r() * w * 0.3, y = h * r.range(0.93, 1), l = r.range(40, 120); g.strokeStyle = `rgba(66,72,50,${r.range(0.3, 0.6)})`; g.lineWidth = r.range(1, 2.4); g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + 6, y - l * 0.6, x + r.range(-30, 50), y - l); g.stroke(); }
}

function scroll(g: G, w: number, h: number) {
  const r = rng(77); g.fillStyle = '#6e6a52'; g.fillRect(0, 0, w, h); // ткань с вытканными ромбами
  g.strokeStyle = 'rgba(176,164,120,.34)'; g.lineWidth = 1.4;
  for (let y = 0; y < h; y += 28) for (let x = (y / 28) % 2 ? 14 : 0; x < w; x += 28) { g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x + 9, y); g.lineTo(x, y + 9); g.lineTo(x - 9, y); g.closePath(); g.stroke(); }
  g.fillStyle = 'rgba(214,190,134,.8)'; for (const x of [w * 0.3, w * 0.7]) g.fillRect(x - 8, 0, 16, 176); // ленты футай
  const X = 52, Y = 190, ww = w - X * 2, hh = h - Y - 128;
  g.fillStyle = '#b08f4e'; g.fillRect(X, Y - 24, ww, hh + 40); g.strokeStyle = 'rgba(70,48,24,.5)'; for (let x = X + 6; x < X + ww; x += 14) { g.strokeRect(x, Y - 19, 8, 13); g.strokeRect(x, Y + hh + 2, 8, 9); }
  g.save(); g.translate(X, Y); g.beginPath(); g.rect(0, 0, ww, hh); g.clip(); paper(g, r, ww, hh, '#e9dfc6');
  // энсо — круг одним мазком, кисть к концу сухая
  const cx = ww * 0.5, cy = hh * 0.41, R = ww * 0.335;
  for (let s = 0; s < 60; s++) {
    const o = (s / 60 - 0.5) * 46, end = 5.75 - r() * r() * 2.4 * (0.35 + Math.abs(o) / 30), start = r() * 0.1; g.strokeStyle = `rgba(26,24,24,${r.range(0.45, 0.8)})`; g.lineWidth = r.range(0.7, 1.7);
    g.beginPath(); for (let a = start; a < end; a += 0.05) { const k = R + o * (0.8 + 0.28 * Math.sin(a * 0.9 + 0.4)) + 4 * Math.sin(a * 1.4), q = a + 1.9, px = cx + Math.cos(q) * k, py = cy + Math.sin(q) * k * 1.02; if (a === start) g.moveTo(px, py); else g.lineTo(px, py); } g.stroke();
  }
  g.fillStyle = 'rgba(30,27,26,.88)'; g.font = '46px "Yu Mincho","MS Mincho","Hiragino Mincho ProN","Noto Serif CJK JP",serif'; g.textAlign = 'center'; g.fillText('静', cx, hh * 0.79); g.fillText('寂', cx, hh * 0.87);
  g.fillStyle = 'rgba(172,46,34,.92)'; g.fillRect(cx + 62, hh * 0.885, 30, 30); g.strokeStyle = 'rgba(236,222,196,.9)'; g.lineWidth = 2.4; g.strokeRect(cx + 68, hh * 0.885 + 6, 18, 18); g.beginPath(); g.moveTo(cx + 77, hh * 0.885 + 6); g.lineTo(cx + 77, hh * 0.885 + 24); g.stroke();
  g.restore();
}

function tablet(g: G, w: number, h: number) {
  const r = rng(9); g.fillStyle = '#5a4128'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 160; i++) { g.fillStyle = r() < 0.5 ? 'rgba(30,18,8,.12)' : 'rgba(150,110,66,.09)'; g.fillRect(0, r() * h, w, r.range(1, 5)); }
  g.fillStyle = '#d9b566'; g.font = '132px "Yu Mincho","MS Mincho","Hiragino Mincho ProN","Noto Serif CJK JP",serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('風', w * 0.24, h * 0.54); g.fillText('清', w * 0.72, h * 0.54); g.textBaseline = 'alphabetic';
}

function doors(g: G, w: number, h: number) { // дверцы: серебристые волны сэйгайха
  const r = rng(31); paper(g, r, w, h, '#a9ad9a'); g.lineWidth = 1.6;
  const R = 34; for (let y = h + R; y > -R; y -= R * 0.5) for (let x = (Math.round(y / (R * 0.5)) % 2 ? R : 0) - R; x < w + R; x += R * 2) { g.fillStyle = '#a9ad9a'; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); g.strokeStyle = 'rgba(74,92,92,.5)'; for (const k of [1, 0.72, 0.44]) { g.beginPath(); g.arc(x, y, R * k, Math.PI, 0); g.stroke(); } }
}

export function artTexture(mobile: boolean) {
  const c = document.createElement('canvas'), k = mobile ? 0.5 : 1; c.width = W * k; c.height = H * k; const g = c.getContext('2d')!; g.scale(k, k);
  const draw = { fusuma, scroll, tablet, doors };
  for (const name of Object.keys(ART) as ArtName[]) { const [x, y, w, h] = ART[name]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); draw[name](g, w, h); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
