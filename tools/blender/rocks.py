# rocks.py — садовые камни: объём → плоские сколы → слоистость → трещины → выветривание → decimate + запекание полостей.
# half — полуоси (x, y, z), k — «квадратность», cuts/chips — крупные/мелкие сколы, strata — глубина слоёв, tilt — наклон пластов.
def R(seed, size, half, tris, mat='stone', **k): return dict(seed=seed, size=size, half=half, tris=tris, mat=mat, **k)
ROCKS = {
    'rock_tall_1': R(11, (.60, .50, 1.02), (.30, .25, .62), 980, k=3.2, cuts=11, strata=.05, tilt=(1.25, .3), taper=.38, lean=.08),
    'rock_tall_2': R(27, (.56, .60, .96), (.28, .30, .58), 980, 'stoneMoss', k=2.8, cuts=12, strata=.045, tilt=(1.05, 2.2), taper=.5, lean=-.12),
    'rock_low_1': R(35, (1.06, .74, .46), (.52, .36, .32), 940, k=3.0, cuts=11, strata=.055, tilt=(.22, .5), taper=.18),
    'rock_low_2': R(42, (1.0, .70, .43), (.50, .35, .30), 940, 'stoneMoss', k=2.6, cuts=10, strata=.04, tilt=(.35, 3.0), taper=.25),
    'rock_low_3': R(58, (.94, .80, .47), (.47, .40, .33), 940, k=3.4, cuts=13, strata=.05, tilt=(.5, 1.4), taper=.3, lean=.15),
    'rock_flat_1': R(63, (.94, .72, .25), (.47, .36, .20), 800, k=3.6, cuts=9, strata=.05, tilt=(.08, .5), taper=.1, top=.8),
    'rock_flat_2': R(77, (.88, .66, .24), (.44, .33, .19), 800, 'stoneMoss', k=3.0, cuts=9, strata=.04, tilt=(.14, 4.0), taper=.14, top=.78),
    'rock_arch_1': R(84, (.80, .50, .72), (.34, .25, .44), 940, k=3.4, cuts=9, strata=.04, tilt=(.95, 0.1), taper=.12, lean=.55),
    'pebble_1': R(91, (.21, .16, .10), (.10, .08, .07), 110, k=2.2, cuts=3, strata=0, tilt=(0, 0), smooth=1),
    'pebble_2': R(92, (.18, .17, .09), (.09, .08, .06), 110, k=2.4, cuts=4, strata=0, tilt=(0, 0), smooth=1),
    'pebble_3': R(93, (.23, .14, .11), (.11, .07, .07), 110, k=2.3, cuts=4, strata=0, tilt=(0, 0), smooth=1),
    'pebble_4': R(94, (.19, .15, .13), (.09, .07, .08), 110, k=2.5, cuts=5, strata=0, tilt=(0, 0), smooth=1),
    'step_1': R(101, (.64, .58, .10), (.32, .29, .08), 290, k=2.9, cuts=7, strata=.018, tilt=(.02, 0), top=.62, side=1, smooth=.5),
    'step_2': R(102, (.60, .62, .10), (.30, .31, .08), 290, k=3.4, cuts=8, strata=.018, tilt=(.02, 1), top=.62, side=1, smooth=.5),
    'step_3': R(103, (.66, .56, .09), (.33, .28, .08), 290, k=2.6, cuts=7, strata=.018, tilt=(.02, 2), top=.62, side=1, smooth=.5),
    'shore_1': R(111, (.56, .42, .30), (.28, .21, .22), 290, 'stoneMoss', k=2.7, cuts=8, strata=.02, tilt=(.3, 1), smooth=.4),
    'shore_2': R(112, (.50, .46, .25), (.25, .23, .19), 290, 'stoneMoss', k=2.5, cuts=8, strata=.02, tilt=(.15, 2), smooth=.4),
    'shore_3': R(113, (.62, .40, .34), (.30, .20, .24), 290, 'stoneMoss', k=3.0, cuts=9, strata=.025, tilt=(.5, 4), smooth=.4),
}
NAMES = list(ROCKS)

def vnormals(V, F):
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N = np.zeros_like(V)
    for i in range(3): np.add.at(N, F[:, i], fn)
    return unit(N)

def sculpt(c, sub):
    g = np.random.default_rng(c['seed']); sd = c['seed'] * .37; soft = c.get('smooth', 0)
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
    D = np.array([v.co for v in bm.verts]); F = np.array([[v.index for v in f.verts] for f in bm.faces]); bm.free()
    h = np.array(c['half']); S = float(h.mean())
    P = D * (np.abs(D) ** c['k']).sum(1, keepdims=True) ** (-1 / c['k'])       # скруглённый брус
    P = P * (1 + .20 * fbm(D, 1.1, 2, sd)[:, None]) * h
    t = np.clip(P[:, 2] / h[2] * .5 + .5, 0, 1)
    P[:, :2] *= (1 + c.get('taper', 0) * (.45 - t))[:, None]                    # кверху уже
    P[:, 0] += c.get('lean', 0) * P[:, 2]
    # крупные сколы — плоскости; кромки рвём шумом, чтобы грани не были «шлифованными»
    rough = fbm(P / S, 1.6, 3, sd + 3) * .035 * S
    for i in range(c['cuts']):
        n = g.normal(size=3); n[2] = n[2] * (.12 if c.get('side') else .55) + (.1 if not c.get('side') else 0); n /= np.linalg.norm(n)
        q = P @ n; off = np.quantile(q, g.uniform(.86, .95) if not soft else g.uniform(.9, .97)); over = q - off - rough
        P -= n * np.maximum(over, 0)[:, None] * (.96 - .35 * soft)
    if c.get('top'):                                                          # ровная верхняя площадка
        lim = c['top'] * h[2] + rough * .35 + P[:, 0] * .03; P[:, 2] = np.where(P[:, 2] > lim, lim + (P[:, 2] - lim) * .06, P[:, 2])
    # пласты: ступени вдоль оси напластования с щелями между слоями
    if c['strata']:
        a, b = c['tilt']; ax = np.array((math.sin(a) * math.cos(b), math.sin(a) * math.sin(b), math.cos(a))); N = vnormals(P, F)
        q = P @ ax + fbm(P / S, .9, 2, sd + 7) * .10 * S; lo, hi = q.min(), q.max(); edges = [lo]
        while edges[-1] < hi: edges.append(edges[-1] + (hi - lo) * g.uniform(.07, .24))
        E = np.array(edges); id = np.clip(np.searchsorted(E, q) - 1, 0, len(E) - 2); out = g.uniform(-1, .15, len(E)); w = (q - E[id]) / (E[id + 1] - E[id])
        lat = N - ax * (N @ ax)[:, None]; patch = smooth(-.25, .3, fbm(P / S, .8, 2, sd + 9))  # местами слои сглажены
        near = np.minimum(q - E[id], E[id + 1] - q) / S
        d = out[id] * c['strata'] * patch - .5 * c['strata'] * np.exp(-(near / .035) ** 2) * (.4 + .6 * patch) - .25 * c['strata'] * w * patch
        P += lat * d[:, None]
    N = vnormals(P, F)
    # трещины: 2 блуждающие поверхности, узкий клин внутрь (на пересечении — максимум, не сумма)
    if not soft:
        cr = np.zeros(len(P))
        for i in range(2):
            n = g.normal(size=3); n[2] *= .5; n /= np.linalg.norm(n); q = np.abs(P @ n - g.uniform(-.45, .45) * S + fbm(P / S, 1.3, 3, sd + 20 + i) * .16 * S) / S
            m = smooth(-.05, .3, fbm(P / S, .7, 1, sd + 30 + i)); cr = np.maximum(cr, np.clip(1 - q / .045, 0, 1) ** .7 * m)
        P -= N * (cr * .07 * S)[:, None]
    # мелкие сколы кромок
    for i in range(0 if soft == 1 else 16):
        n = g.normal(size=3); n[2] = abs(n[2]) * .6; n /= np.linalg.norm(n); q = P @ n; off = np.quantile(q, g.uniform(.985, .997)); P -= n * np.maximum(q - off, 0)[:, None]
    # выветривание
    N = vnormals(P, F); e = fbm(P / S, 3.2, 5, sd + 40, .7); P += N * (e * (.028 - .018 * soft) * S)[:, None]
    # посадка: срез низа, расширение у земли, точный размер
    z0 = P[:, 2].min() + np.ptp(P[:, 2]) * (.2 if not c.get('side') else .42); P[:, 2] -= z0; H = P[:, 2].max()
    P[:, :2] *= (1 + .10 * (1 - soft * .5) * smooth(.30 * H, 0, P[:, 2]) ** 1.5)[:, None]; P[:, 2] = np.maximum(P[:, 2], 0)
    base = P[P[:, 2] < H * .3]; P[:, :2] -= (base[:, :2].min(0) + base[:, :2].max(0)) / 2; P *= np.array(c['size']) / np.ptp(P, axis=0)
    return P, F

def rock_uv(V, T):
    """Кубическая проекция; ось выбираем сглаженно по соседям — меньше швов и дублей вершин."""
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); W = fn.copy()
    for _ in range(3):
        A = np.zeros_like(V)
        for k in range(3): np.add.at(A, T[:, k], W)
        W = .5 * W + .5 * A[T].mean(1) / 3
    ax = np.argmax(np.where(np.abs(unit(fn)) > .30, np.abs(unit(W)), 0), axis=1); sel = {0: lambda p: (-p[1], p[2]), 1: lambda p: (p[0], p[2]), 2: lambda p: (p[0], -p[1])}
    return [[sel[a](V[i]) for i in t] for a, t in zip(ax, T)]

def build(name):
    c = ROCKS[name]; P, F = sculpt(c, 6 if c['tris'] < 200 else 7); S = float(np.mean(c['size'])); N = vnormals(P, F)
    # полости на высоком разрешении: разность с размытым соседством
    E = np.vstack([F[:, :2], F[:, 1:], F[:, ::2]]); cav = np.zeros(len(P)); L = P.copy()
    for it in range(24):
        A = np.zeros_like(L); n = np.zeros(len(L)); np.add.at(A, E[:, 0], L[E[:, 1]]); np.add.at(A, E[:, 1], L[E[:, 0]]); np.add.at(n, E[:, 0], 1); np.add.at(n, E[:, 1], 1); L = A / n[:, None]
        if it in (3, 11, 23): cav += ((P - L) * N).sum(1) / (S * (.006 if it == 3 else .010 if it == 11 else .016))
    V, T = decimate(P, F, c['tris'])
    ang = 42 if not c.get('smooth') else 50 if c['smooth'] < 1 else 70
    Nl = corner_normals(V, T, ang).reshape(-1, 3); Q = V[T].reshape(-1, 3)
    # нормаль = сколы + крупная форма сглаженного камня: узкие подрезы не превращаются в чёрные «дыры»
    Hn = vnormals(L, F); fn = np.repeat(unit(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])), 3, axis=0)
    kd = KDTree(len(P)); [kd.insert(p, i) for i, p in enumerate(P)]; kd.balance(); memo = {}
    def cv(v):
        k = tuple(v)
        if k not in memo: memo[k] = np.mean([cav[i] for _, i, _ in kd.find_n(v, 14)])
        return memo[k]
    near = np.array([Hn[kd.find(v)[1]] for v in Q]); d = (fn * near).sum(1); flat = Q[:, 2] < 1e-4
    k = np.where(flat, 0, .45 + 1.4 * smooth(.35, -.3, d))[:, None]; Ns = unit(Nl + near * k)
    cavity = np.array([cv(v) for v in Q]); ao = occlusion(Q, Nl, BVHTree.FromPolygons(P.tolist(), F.tolist()), S * .7, True, S * .02)
    g = .44 + .50 * ao + .13 * np.clip(cavity, -2.2, 1.2); g *= .86 + .14 * smooth(0, .22 * c['size'][2], Q[:, 2])   # к земле темнее
    g = np.clip(g, .42, 1); warm = fbm(Q / S, 1.4, 2, c['seed'])[:, None] * np.array((.05, .02, -.03)); C = np.clip(g[:, None] * (1 + warm), 0, 1)
    UV = rock_uv(V, T)
    make_object(name, V, T, UV, [c['mat']] * len(T), C, {'angle': ang}, Ns)
    print(name, 'tris', len(T), 'size', np.round(np.ptp(V, axis=0), 2), 'c', round(float(g.min()), 2), round(float(g.mean()), 2), round(float(g.max()), 2))

def export(): write_glb(ROOT + '/assets/models/rocks.glb', NAMES)
