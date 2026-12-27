"""Подготовка текстур: python -I tools/textures/prepare.py <папка с исходниками> <assets/textures>
На каждый набор — два webp:
  <имя>_a — альбедо, приведённое к серому среднему 0.40 (линейно): цвет задаёт src/art/materials.ts;
  <имя>_n — R,G нормаль (OpenGL), B шероховатость.
Картинки заранее перевёрнуты по вертикали: в three.js flipY = false (ImageBitmap в Safari)."""
import os, site, sys
sys.path.append(site.getusersitepackages())
import numpy as np
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
MEAN = 0.40
lin = lambda s: np.where(s <= 0.04045, s / 12.92, ((s + 0.055) / 1.055) ** 2.4)
srgb = lambda l: np.where(l <= 0.0031308, l * 12.92, 1.055 * np.clip(l, 0, None) ** (1 / 2.4) - 0.055)
load = lambda p, mode='RGB': np.asarray(Image.open(p).convert(mode), np.float32) / 255
rng = np.random.default_rng(7)

def blur(a, sigma):
    """Периодическое гауссово размытие (FFT) — швов не создаёт."""
    h, w = a.shape[:2]
    g = np.exp(-2 * (np.pi * sigma) ** 2 * (np.fft.fftfreq(h)[:, None] ** 2 + np.fft.fftfreq(w)[None] ** 2))
    f = lambda c: np.fft.ifft2(np.fft.fft2(c) * g).real
    return f(a) if a.ndim == 2 else np.stack([f(a[..., i]) for i in range(a.shape[2])], -1)

def aniso(h, w, su, sv, seed):
    """Бесшовный шум с разной длиной по U и V, −1…1."""
    n = np.random.default_rng(seed).normal(size=(h, w))
    g = np.exp(-2 * np.pi ** 2 * ((sv * np.fft.fftfreq(h)[:, None]) ** 2 + (su * np.fft.fftfreq(w)[None]) ** 2))
    n = np.fft.ifft2(np.fft.fft2(n) * g).real
    return np.clip(n / (n.std() * 2.5), -1, 1)

def normals(h, k):
    """Нормаль из высоты; h[0] — верх картинки."""
    nx = -(np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k
    ny = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    z = np.ones_like(h); l = np.sqrt(nx * nx + ny * ny + 1)
    return np.stack([nx / l, ny / l, z / l], -1)

def save(name, alb, nrm, rough, size, nsize=512, q=78, nq=84):
    """size/nsize — ширина или (ширина, высота)."""
    wh = lambda s: s if isinstance(s, tuple) else (s, s)
    alb = alb * (MEAN / alb.reshape(-1, 3).mean(0))
    im = Image.fromarray((np.clip(srgb(np.clip(alb, 0, 1)), 0, 1) * 255 + 0.5).astype(np.uint8))
    im.resize(wh(size), Image.LANCZOS).transpose(Image.FLIP_TOP_BOTTOM).save(f'{OUT}/{name}_a.webp', quality=q, method=6)
    pk = np.stack([nrm[..., 0] * 0.5 + 0.5, nrm[..., 1] * 0.5 + 0.5, rough], -1)
    im = Image.fromarray((np.clip(pk, 0, 1) * 255 + 0.5).astype(np.uint8))
    im.resize(wh(nsize), Image.LANCZOS).transpose(Image.FLIP_TOP_BOTTOM).save(f'{OUT}/{name}_n.webp', quality=nq, method=6)
    print(name, *(os.path.getsize(f'{OUT}/{name}_{s}.webp') // 1024 for s in 'an'), 'КБ')

def photo(name, src, size=512, chroma=1.0, contrast=1.0, flat=0.6, ao=0.6, rot=False, q=78, bump=1.0):
    """flat — доля убранных крупных пятен (их вернёт макровариация шейдера, без видимого повтора)."""
    if '*' in src:
        f = lambda s: f'{SRC}/acg/' + src.replace('*', s)
        a, n, r, o = load(f('Color')), load(f('NormalGL')), load(f('Roughness'), 'L'), load(f('AmbientOcclusion'), 'L')
    else:
        a, n, r, o = load(f'{SRC}/{src}_d.jpg'), load(f'{SRC}/{src}_n.jpg'), load(f'{SRC}/{src}_r.jpg', 'L'), load(f'{SRC}/{src}_a.jpg', 'L')
    a, n = lin(a), n * 2 - 1
    if rot:
        a, r, o, n = (np.rot90(x) for x in (a, r, o, n)); n = np.stack([-n[..., 1], n[..., 0], n[..., 2]], -1)
    low = blur(a, a.shape[0] / 9)
    a = a / (low / low.reshape(-1, 3).mean(0)) ** flat
    a = a / a.reshape(-1, 3).mean(0)                         # отношение к среднему
    l = a.mean(-1, keepdims=True)
    a = np.clip(l, 1e-3, None) ** contrast * (1 + (a / np.clip(l, 1e-3, None) - 1) * chroma)
    a = a * (1 - ao * (1 - o[..., None]))
    n = n * np.array([bump, bump, 1]); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    save(name, a, n, r, size, q=q)

photo('rock', 'rock_boulder_dry', 1024, chroma=0.55, contrast=1.05, flat=0.35, bump=1.15, q=76)
photo('rockdark', 'seaside_rock', 512, chroma=0.8, contrast=1.2, bump=1.4)
photo('moss', 'Moss002/Moss002_1K-JPG_*.jpg', 512, chroma=0.7, contrast=1.0, flat=0.8)
photo('grass', 'Grass001/Grass001_1K-JPG_*.jpg', 1024, chroma=0.9, contrast=0.95, flat=0.8, q=66)
photo('gravel', 'clean_pebbles', 512, chroma=0.7, contrast=1.25, flat=0.7)
photo('wood', 'teak_veneer', 512, chroma=0.7, contrast=1.15, flat=0.5, rot=True, q=84, bump=1.5)
photo('woodold', 'rough_wood', 1024, chroma=0.8, contrast=0.95, flat=0.5, q=72)
photo('plaster', 'patterned_clay_plaster', 512, chroma=0.6, contrast=0.8, flat=0.9)
photo('bark', 'pine_bark', 512, chroma=0.6, contrast=1.05, flat=0.7)
photo('soil', 'brown_mud', 512, chroma=0.8, flat=0.8)
photo('bed', 'river_small_rocks', 512, chroma=0.8, contrast=1.2, flat=0.8)
photo('tatami', 'tatami_mat_borderless', 512, chroma=0.8, contrast=1.3, flat=0.8)

def bamboo():
    """0.28 м по U × 1.12 м по V: четыре междоузлия."""
    w, h, seg = 512, 2048, 512
    fib = aniso(h, w, 1.2, 160, 1) * 0.6 + aniso(h, w, 4, 420, 2) * 0.5
    spot = aniso(h, w, 14, 30, 3)
    y = (h - 1 - np.arange(h)) % seg / seg * 0.28            # метры над ближайшим узлом снизу
    d = np.minimum(y, 0.28 - y); up = y < 0.14
    ring = np.exp(-(d / 0.0024) ** 2)[:, None]               # тёмная щель узла
    wax = (np.where(up, 0, np.exp(-((d - 0.008) / 0.006) ** 2)))[:, None]  # светлый налёт под узлом
    lip = np.where(up, np.exp(-((d - 0.006) / 0.004) ** 2), 0.75 * np.exp(-((d - 0.005) / 0.004) ** 2))[:, None]
    tone = np.array([1.0, 0.9, 1.07, 0.95])[((h - 1 - np.arange(h)) // seg)][:, None]
    grad = (1 + 0.10 * np.cos(y / 0.28 * 2 * np.pi))[:, None]
    L = tone * grad * (1 + 0.13 * fib + 0.10 * spot) * (1 - 0.62 * ring) * (1 + 0.28 * wax)
    speck = np.clip(aniso(h, w, 2.2, 5, 4) - 0.62, 0, 1) * 1.6
    L = L * (1 - np.clip(speck, 0, 0.5))
    a = np.stack([L, L * (1 + 0.05 * spot), L * (1 - 0.08 * fib - 0.25 * ring + 0.2 * wax)], -1)
    hgt = lip * 9 - ring * 8 + fib * 0.35
    save('bamboo', a, normals(hgt * np.ones((1, w)), 0.55), np.clip(0.42 + 0.12 * spot + 0.35 * ring + 0.2 * wax, 0, 1), (256, 1024), (256, 1024), q=80)

def weave():
    """Полотно 0.08 м: 32 нити. Для ткани и подушек."""
    n = 256; y, x = np.mgrid[0:n, 0:n] / 8.0
    over = (np.floor(x) + np.floor(y)) % 2
    fx, fy = np.abs(np.sin(np.pi * x)), np.abs(np.sin(np.pi * y))
    hgt = np.where(over > 0, fx ** 0.6 * (0.6 + 0.4 * fy), fy ** 0.6 * (0.6 + 0.4 * fx))
    slub = aniso(n, n, 1, 30, 5) * 0.5 + aniso(n, n, 30, 1, 6) * 0.5
    L = 0.62 + 0.38 * hgt + 0.16 * slub
    save('weave', np.repeat(L[..., None], 3, -1), normals(hgt, 1.1), 0.86 + 0.1 * slub, 256, 256)

def rope():
    """Витая верёвка: 0.10 × 0.10 м, пряди по диагонали."""
    n = 256; y, x = np.mgrid[0:n, 0:n] / n
    p = (x * 4 + y * 4) % 1
    hgt = np.sin(np.pi * p) ** 0.55
    t = (x * 4 - y * 1.0)
    fib = np.sin(2 * np.pi * np.round(6) * (x * 4 - y * 2)) * 0.12 + aniso(n, n, 2, 7, 8) * 0.35
    L = (0.38 + 0.62 * hgt) * (1 + 0.22 * fib)
    save('rope', np.stack([L, L * 0.99, L * (0.94 + 0.05 * fib)], -1), normals(hgt * 2.2 + fib * 0.4, 1.6), np.full((n, n), 0.93), 256, 256)

def washi():
    """Бумага васи 0.6 м: длинные волокна и облачность. Она же — мелкая фактура листвы, глазури, меха."""
    n = 512; f = np.zeros((n, n)); r = np.random.default_rng(11)
    for _ in range(520):                                     # волокна — кривые с заворотом по краям
        px, py, a, c = r.random() * n, r.random() * n, r.random() * 6.283, r.normal() * 0.025
        s = r.uniform(0.25, 1)
        for _ in range(int(r.uniform(30, 120))):
            f[int(py) % n, int(px) % n] = max(f[int(py) % n, int(px) % n], s); px += np.cos(a); py += np.sin(a); a += c
    f = blur(f, 0.8); cloud = aniso(n, n, 26, 26, 12) * 0.5 + aniso(n, n, 9, 9, 13) * 0.4 + aniso(n, n, 1, 1, 14) * 0.25
    L = 1 + 0.055 * cloud + 0.16 * f
    save('washi', np.stack([L, L * 0.997, L * (0.985 + 0.02 * cloud)], -1), normals(f * 1.2 + cloud * 0.5, 0.5), 0.85 + 0.08 * cloud, 512, 256)

def noise():
    """Общий бесшовный шум: R крупный, G средний, B мелкий (FBM)."""
    n = 256; ch = []
    for k, s in enumerate((26, 11, 4)):
        v = sum(aniso(n, n, s / 2 ** o, s / 2 ** o, 40 + k * 7 + o) * 0.55 ** o for o in range(4))
        v = np.argsort(np.argsort(v.ravel())).reshape(n, n) / (n * n - 1)   # ровная гистограмма
        ch.append(v)
    Image.fromarray((np.stack(ch, -1) * 255).astype(np.uint8)).save(f'{OUT}/noise.webp', quality=92, method=6)
    print('noise', os.path.getsize(f'{OUT}/noise.webp') // 1024, 'КБ')

bamboo(); weave(); rope(); washi(); noise()
print('всего', sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT)) // 1024, 'КБ')
