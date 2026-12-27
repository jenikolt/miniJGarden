"""Атласы пейзажей: слои-картинки с альфой → assets/textures/land_*.webp + src/art/landscape/atlas.ts.
Запуск: python tools/textures/landscapes.py <папка с fuji.png shore.png peaks.png valley.png sprites.png>
Нужны numpy, scipy, Pillow. Источники картинок и промпты — docs/ART.md."""
import sys, os, json
import numpy as np
from PIL import Image
from scipy import ndimage as nd

SRC = sys.argv[1]
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
W, H = 2048, 1024


def load(name):
    return np.asarray(Image.open(os.path.join(SRC, name + '.png')).convert('RGBA')).astype(np.float32) / 255


def key_magenta(a):
    """Пурпурный фон → альфа, без пурпурной каймы."""
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    k = np.clip((np.minimum(r, b) - g - 0.12) / 0.5, 0, 1)
    out = a.copy()
    out[..., 3] = 1 - k
    spill = np.clip(np.minimum(r, b) - g, 0, 1) * (nd.maximum_filter(k, 5) > 0.05)
    out[..., 0] -= spill * 0.6; out[..., 2] -= spill
    return np.clip(out, 0, 1)


def clean(a):
    """Убрать почти прозрачную грязь и растянуть цвет под прозрачность: на краях нет каймы."""
    al = np.clip((a[..., 3] - 0.06) / 0.88, 0, 1)
    lab, n = nd.label(al > 0.3)
    size = nd.sum(al > 0.3, lab, range(1, n + 1))
    keep = np.isin(lab, 1 + np.flatnonzero(size > 400))
    al *= nd.binary_dilation(keep, iterations=2)
    solid = al > 0.85
    idx = nd.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    rgb = a[..., :3][idx[0], idx[1]]
    rgb = np.where(solid[..., None], a[..., :3], rgb)
    return np.dstack([rgb, al])


def resize(a, k):
    if k == 1: return a
    size = (round(a.shape[1] * k), round(a.shape[0] * k))
    im = [Image.fromarray(a[..., i]).resize(size, Image.LANCZOS) for i in range(4)]
    return np.clip(np.dstack([np.asarray(i) for i in im]), 0, 1)


def windows(a, boxes, thr, sat):
    """Бумажные окна домов: тёплые светлые малонасыщенные пятна внутри заданных прямоугольников (px вырезки)."""
    mx, mn = a[..., :3].max(2), a[..., :3].min(2)
    m = (mx > thr) & (mx - mn < sat) & (a[..., 0] - a[..., 2] > 0.04) & (a[..., 3] > 0.9)
    out = []
    for x0, y0, x1, y1 in boxes:
        raw = m[y0:y1, x0:x1]; lab, n = nd.label(nd.binary_closing(raw, np.ones((5, 5))))
        for i, s in enumerate(nd.find_objects(lab)):
            h, w = s[0].stop - s[0].start, s[1].stop - s[1].start
            if h >= 8 and w >= 8 and w < 100 and h < 60 and (lab[s] == i + 1).mean() > 0.62: out.append([x0 + s[1].start - 1, y0 + s[0].start - 1, w + 2, h + 2])
    return out


spr = clean(load('sprites'))
# золотой герб на тории закрываем простой тёмной доской
t = spr[178:234, 178:212]; t[..., :3] = t[..., :3].mean(2, keepdims=True) * 0.25 + np.array([0.10, 0.10, 0.09])
cells = {k: (i % 4, i // 4) for i, k in enumerate(['torii', 'boat', 'islet', 'house', 'maple', 'cedar', 'beech', 'pine'])}
def sprite(name, k=1.0):
    cx, cy = cells[name]
    c = spr[cy * 512:(cy + 1) * 512, cx * 384:(cx + 1) * 384]
    # спрайт может заходить за клетку: берём связные пятна, чей центр в клетке
    lab, n = nd.label(spr[..., 3] > 0.15); com = nd.center_of_mass(spr[..., 3], lab, range(1, n + 1))
    ids = [i + 1 for i, (y, x) in enumerate(com) if cx * 384 <= x < (cx + 1) * 384 and cy * 512 <= y < (cy + 1) * 512]
    m = nd.binary_dilation(np.isin(lab, ids), iterations=2); s = nd.find_objects(m.astype(int))[0]
    out = spr[s].copy(); out[..., 3] *= m[s]
    return resize(out, k)


def crop(a, y0): return a[y0:, :, :]

fuji = crop(clean(load('fuji')), 500); shore = crop(clean(load('shore')), 530)
peaks = crop(clean(load('peaks')), 26); valley = crop(clean(key_magenta(load('valley'))), 172)
def taper(a, run=210):
    """Берег сходит к воде у обоих краёв неровной линией крон, а не обрывается."""
    h, w = a.shape[:2]; r = np.random.default_rng(5); d = np.minimum(np.arange(w), w - 1 - np.arange(w)).astype(np.float32)
    n = nd.gaussian_filter1d(r.normal(size=w), 7) * 45 + nd.gaussian_filter1d(r.normal(size=w), 2.5) * 12
    top = 16 + 330 * np.clip(d / run, 0, 1) ** 0.75 + n * np.clip(d / 30, 0, 1)
    y = (h - np.arange(h))[:, None]; m = np.where(d[None] < run, np.clip((top[None] - y) / 2.5, 0, 1), 1)
    out = a.copy(); out[..., 3] *= m; return out


shore = taper(shore)

RC = 1544  # правая колонка для отдельных предметов
SETS = {
    'lake': [('fuji', fuji, 0, 0), ('shore', shore, 0, 530), ('torii', sprite('torii', 1.0), RC, 0), ('islet', sprite('islet', 1.0), RC, 312), ('boat', sprite('boat', 0.95), RC, 612), ('pine', sprite('pine', 0.62), RC, 790), ('cedar', sprite('cedar', 0.55), RC + 240, 790)],
    'valley': [('valley', valley, 0, 0), ('maple', sprite('maple', 0.98), RC, 0), ('beech', sprite('beech', 0.8), RC, 350), ('cedar', sprite('cedar', 0.72), RC + 276, 350), ('house', sprite('house', 0.9), RC, 680)],
    'mist': [('peaks', peaks, 0, 0), ('pine', sprite('pine', 1.0), RC, 0), ('islet', sprite('islet', 1.0), RC, 360), ('cedar', sprite('cedar', 0.85), RC, 660)],
}
WIN = {  # окна: рамки домов в px вырезки (после crop)
    'shore': [[52, 410, 59, 30], [194, 351, 30, 25], [161, 419, 27, 17], [334, 331, 47, 30], [586, 379, 62, 36], [614, 308, 32, 30], [1013, 329, 35, 25], [1011, 403, 57, 27], [1158, 400, 37, 25], [1245, 336, 30, 25], [1259, 400, 55, 30], [1400, 361, 57, 27], [1406, 410, 50, 27]],  # тёмная картинка: окна отмечены руками
    'valley': ([(370, 320, 1320, 575)], 0.74, 0.24),
    'house': ([(120, 70, 330, 300)], 0.70, 0.27),
}
info = {}
for name, items in SETS.items():
    at = np.zeros((H, W, 4), np.float32); rects = {}
    for key, im, x, y in items:
        h, w = im.shape[:2]
        assert x + w <= W and y + h <= H, (name, key, x + w, y + h)
        at[y:y + h, x:x + w] = im
        rects[key] = {'uv': [x, y, w, h]}
        if key in WIN: rects[key]['win'] = WIN[key] if isinstance(WIN[key], list) else windows(im, *WIN[key])
        print(name, key, x, y, w, h, 'окон', len(rects[key].get('win', [])))
    rgb, al = at[..., :3], at[..., 3]
    idx = nd.distance_transform_edt(al < 0.02, return_distances=False, return_indices=True)
    at[..., :3] = rgb[idx[0], idx[1]]
    im = Image.fromarray((at * 255 + 0.5).astype(np.uint8), 'RGBA')
    p = os.path.join(ROOT, 'assets', 'textures', f'land_{name}.webp')
    im.save(p, 'WEBP', quality=86, alpha_quality=88, method=6, exact=True)
    print(p, os.path.getsize(p) // 1024, 'КБ'); info[name] = rects
out = os.path.join(ROOT, 'src', 'art', 'landscape', 'atlas.ts'); os.makedirs(os.path.dirname(out), exist_ok=True)
rows = '\n'.join(f'  {n}: {{\n' + '\n'.join(f'    {k}: {json.dumps(v)},' for k, v in r.items()) + '\n  },' for n, r in info.items())
open(out, 'w', encoding='utf-8', newline='\n').write(f'''// art/landscape/atlas.ts — места картинок в атласах land_*.webp. Создаёт tools/textures/landscapes.py, руками не править.
/** uv: x, y, ширина, высота в px от левого верха атласа; win — окна домов в px от угла картинки. */
export interface Rect {{ uv: number[]; win?: number[][] }}
export const ATLAS_W = {W}, ATLAS_H = {H};
export const ATLAS: Record<'lake' | 'valley' | 'mist', Record<string, Rect>> = {{
{rows}
}};
''')
