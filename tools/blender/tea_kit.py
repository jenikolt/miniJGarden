# tea_kit.py — узлы чайного набора: дерево Node, запекание AO и цвета в вершины. Ось Z вверх, лицо −Y (в three +Z).
# occ — имя модели, которая тоже затеняет узел (рука на чашке). Метка материала 'ceramic#rust' = материал ceramic, цвет вершин из COLORS['rust'].
PI2 = 2 * math.pi
REG = {}

def model(f):
    REG[f.__name__] = f
    return f

def lin(h):
    v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return np.array([x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in v])

class Node:
    """Узел: геометрия в координатах модели, at — его начало (ось вращения); empties — пустышки (имя, точка, масштаб)."""
    def __init__(s, name, at=(0, 0, 0), angle=40, ao=.12, ground=True, floor=.34, paint=None):
        s.name, s.at, s.angle, s.ao, s.ground, s.floor, s.paint = name, np.array(at, float), angle, ao, ground, floor, paint
        s.geo, s.kids, s.empties, s.occ, s.morph = Geo(), [], [], None, None
    def empty(s, name, p, scale=1.0): s.empties.append((name, np.array(p, float), scale)); return s
    def kid(s, *a, **k): n = Node(*a, **k); s.kids.append(n); return n

def warp(geo, fn):
    """Сдвинуть все вершины накопителя: fn(P) → P."""
    geo.v = [fn(v) for v in geo.v]

def flat(geo, weld=1e-6):
    """Накопитель → сваренные вершины, треугольники, UV, метки."""
    V = np.vstack(geo.v); _, first, inv = np.unique(np.round(V / weld).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel(); V = V[first]; T, UV, M = [], [], []
    for f, u, m in zip(geo.f, geo.uv, geo.m):
        for i in triangulate(V[[inv[a] for a in f]]):
            t = [inv[f[a]] for a in i]
            if len(set(t)) == 3: T.append(t); UV.append([u[a] for a in i]); M.append(m)
    T = np.array(T); a = np.linalg.norm(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), axis=1); ok = a > 1e-12
    return V, T[ok], np.array(UV)[ok], np.array(M)[ok]

def bake(n, others=()):
    """Готовые массивы узла: углы P, N, UV, C и материал треугольника. others — чужие (V, T), которые тоже затеняют."""
    V, T, UV, M = n.mesh; N = corner_normals(V, T, n.angle).reshape(-1, 3); P = V[T].reshape(-1, 3)
    VV, TT, k = [V], [T], len(V)
    for v, t in others: VV.append(v); TT.append(t + k); k += len(v)
    bvh = BVHTree.FromPolygons([tuple(v) for v in np.vstack(VV)], np.vstack(TT).tolist())
    A = occlusion(P, N, bvh, n.ao, n.ground, eps=.0006); C = (n.floor + (1 - n.floor) * np.clip(A * 1.08, 0, 1))[:, None] * np.ones(3)
    tags = np.repeat(M, 3); base = np.array([m.split('#')[0] for m in M])
    for tag in np.unique(tags):
        s = tags == tag; key = tag.split('#')[1] if '#' in tag else None
        if key is None: continue
        c = COLORS[key]; C[s] = C[s] * (c(P[s], N[s]) if callable(c) else c)
    n.out = dict(P=P, N=N, dP=None, UV=UV.reshape(-1, 2), C=np.clip(C, 0, 6), M=base)
    if n.morph is not None:  # ключ формы open: сдвиги вершин и нормалей
        src, d = n.morph; t = KDTree(len(src)); [t.insert(Vector(p), i) for i, p in enumerate(src)]; t.balance(); D = np.array([d[t.find(Vector(p))[1]] for p in V])
        n.out['dP'] = D[T].reshape(-1, 3); n.out['dN'] = corner_normals(V + D, T, n.angle).reshape(-1, 3) - N
    return n

def bake_all(n):
    """Узел с детьми; дети затеняются родителем, родитель детьми — нет (крышку можно снять)."""
    n.mesh = flat(n.geo) if n.geo.v else None
    if n.mesh: bake(n, [flat(REG[n.occ]().geo)[:2]] if n.occ else [])
    for k in n.kids: k.mesh = flat(k.geo); bake(k, [n.mesh[:2]] if n.mesh else [])
    q = [x for x in [n, *n.kids] if x.mesh]; A = np.vstack([x.out['P'] for x in q])
    print(f"{n.name:12s} {sum(len(x.out['M']) for x in q):5d} тр  x[{A[:,0].min():.3f} {A[:,0].max():.3f}] y[{A[:,2].min():.3f} {A[:,2].max():.3f}] z[{-A[:,1].max():.3f} {-A[:,1].min():.3f}]")
    return n

COLORS = {}

# ---------- ручная работа ----------
def polar(P): return np.arctan2(P[:, 1], P[:, 0]), np.hypot(P[:, 0], P[:, 1])

def thrown(P, wob=.006, seed=0.0, ring=.0002, pitch=.008, lift=.0006, h=.08):
    """Гончарный круг: лёгкая овальность, винтовые следы пальцев, неровный край."""
    a, r = polar(P); z = P[:, 2]; k = 1 + wob * np.sin(2 * a + 1 + seed) + wob * .55 * np.sin(3 * a + 2.2 * seed + z * 40)
    d = ring * np.sin(z * PI2 / pitch + a + seed) * smooth(.012, .02, r); q = r * k + d; s = np.where(r > 1e-6, q / np.maximum(r, 1e-6), 1)
    return np.stack([P[:, 0] * s, P[:, 1] * s, z + lift * np.sin(a * 2 + seed * 3) * smooth(h * .5, h, z)], 1)

def dense(prof, step):
    """Добавить точки в профиль так, чтобы шаг был не больше step."""
    out = [prof[0]]
    for a, b in zip(prof[:-1], prof[1:]):
        k = max(1, int(math.ceil(math.hypot(b[0] - a[0], b[1] - a[1]) / step)))
        out += [(a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k) for i in range(1, k + 1)]
    return out

def curve(pts, n):
    """Гладкий профиль через точки (r, z)."""
    return [(p[0], p[1]) for p in spline([(r, z, 0) for r, z in pts], n)]

def branch(g, mat, radius, path, rad, seg=20, flare=1.7, steps=5, n=14, squash=None):
    """Отросток из тела вращения radius(z) с плавным переходом в основании. path — осевая, rad — радиусы вдоль неё.
    Возвращает последнее кольцо и рамку (n, b, t)."""
    P, R = spline(path, n, rad); T = unit(np.gradient(P, axis=0)); a = np.arange(seg) * PI2 / seg; rings = []
    nn = unit(np.cross(T[0], (0, 0, 1))); fr = []
    for p, t, r in zip(P, T, R):
        nn = unit(nn - t * nn.dot(t)); b = np.cross(t, nn); fr.append((nn, b, t)); rings.append(p + r * (np.cos(a)[:, None] * nn + np.sin(a)[:, None] * b))
    def onto(Q):  # радиально на поверхность тела
        ang = np.arctan2(Q[:, 1], Q[:, 0]); rr = np.array([radius(z) for z in Q[:, 2]]); return np.stack([rr * np.cos(ang), rr * np.sin(ang), Q[:, 2]], 1)
    c = P[0]; A = onto(c + (rings[0] - c) * flare); B = onto(c + (rings[0] - c) * 1.06); first = 2; D = rings[first]; J = []
    for i in range(steps):
        t = i / steps; J.append(A * (1 - t) ** 2 + B * 2 * t * (1 - t) + D * t * t)
    J[0] = J[0] * (1, 1, 1) - unit(J[0] * (1, 1, 0)) * .0006  # край уходит под глазурь
    g.loft(J + rings[first:], mat); return rings[-1], fr[-1], P[-1], R[-1]
