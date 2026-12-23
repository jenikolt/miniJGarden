# trees.py — скелеты деревьев. Хвою и листву сажает флора в точки tip_* (scale — радиус облака).
NAMES = ['pine_trunk', 'maple_trunk']

def limb(g, P, R, seg, seed, bump=.07, ridge=0.0, root=None, cap=True):
    """Ветвь: кольца с неровной корой; root=(лепестков, сила, высота) — корневые наплывы у земли."""
    P = np.asarray(P, float); T = unit(np.gradient(P, axis=0)); n = np.cross(T[0], (0, 1, 0)); n = unit(n if np.linalg.norm(n) > .1 else np.cross(T[0], (1, 0, 0))); rings = []; a = np.arange(seg) * 2 * math.pi / seg
    if root: T[0] = (0, 0, 1)
    for p, t, r in zip(P, T, R):
        n = unit(n - t * n.dot(t)); b = np.cross(t, n); q = np.full(seg, float(r))
        for i in range(seg):
            d = math.cos(a[i]) * n + math.sin(a[i]) * b; s = Vector(p * 5 + d * 1.3) + Vector((seed, seed * .7, 0))
            q[i] *= 1 + bump * 1.6 * noise.noise(s) + ridge * (abs(noise.noise(Vector((d[0] * 2.4 + seed, d[1] * 2.4, p[2] * 1.1)))) - .25)
            if root:
                k = min(1, max(0, 1 - p[2] / root[2])) ** 1.6; ph = a[i] * root[0] + seed; q[i] *= 1 + k * root[1] * (.35 + .65 * (.5 + .5 * math.cos(ph + .8 * math.sin(a[i] * 2))) ** 1.5)
        rings.append(p + q[:, None] * (np.cos(a)[:, None] * n + np.sin(a)[:, None] * b))
    g.loft(rings, 'bark', cap1=cap)

def pine_trunk():
    g = Geo(); rnd = random.Random(12); tips = []
    key = [(-.02, 0, -.10), (.10, .03, .32), (.36, .05, .74), (.48, -.02, 1.12), (.30, -.10, 1.50), (-.02, -.08, 1.82), (-.12, .02, 2.14), (.02, .08, 2.42), (.10, .05, 2.64)]
    P, Rr = spline(key, 28, [.158, .142, .128, .118, .102, .086, .068, .050, .032]); limb(g, P, Rr, 13, 3.1, .10, .22, root=(5, 1.25, .42))
    # (доля ствола, азимут°, длина, прогиб, радиус облака)
    B = [(.36, -12, 1.18, -.10, .46), (.42, 168, 1.30, -.16, .48), (.50, 62, .98, -.08, .42), (.55, 248, 1.02, -.10, .42), (.64, 188, .92, -.05, .38), (.70, 5, .92, -.04, .40), (.77, 112, .72, .0, .34), (.82, 292, .70, .02, .33), (.90, 25, .50, .06, .29), (.93, 205, .48, .06, .28)]
    for j, (u, az, ln, sag, cr) in enumerate(B):
        i = u * (len(P) - 1); k = int(i); o = P[k] + (P[min(k + 1, len(P) - 1)] - P[k]) * (i - k); r = Rr[k]; d = np.array((math.cos(math.radians(az)), math.sin(math.radians(az)), 0)); s = np.array((-d[1], d[0], 0)); w = rnd.choice((-1, 1))
        pt = lambda f, side, z: o + d * ln * f + s * ln * side * w + np.array((0, 0, z))
        Q, q = spline([o, pt(.20, .05, .06), pt(.42, .13, sag * .6 + .01), pt(.64, .02, sag), pt(.84, -.08, sag + .05), pt(1.0, -.02, sag + .13)], 12, [r * .62, r * .46, r * .38, r * .30, r * .21, r * .12]); limb(g, Q, np.maximum(q, .0085), 7, j * 2.3, .11, .1)
        tips.append((*(Q[-1] + (0, 0, .05)), cr))
        for f, side, up in ((5, 1, .13), (7, -1, .14), (9, 1, .12), (10, -1, .11)):          # веточки держат площадку
            l = ln * (.36 - f * .012); a = Q[f]; e = a + s * side * l * .85 + d * l * .55 + np.array((0, 0, up)); m = (a + e) / 2 + s * side * .03 + np.array((0, 0, -.015))
            limb(g, spline([a, m, e], 4), np.linspace(q[f] * .62, .006, 4), 5, j + f, .08)
            if f == 5 or (f == 7 and ln > .9): tips.append((*(e + np.array((0, 0, .03))), cr * (.74 if f == 5 else .68)))
    tips.append((*(P[-1] + (0, 0, .10)), .36)); tips.append((*(P[-3] + (-.16, .12, .10)), .27))
    for e in ((.20, .1, .10), (-.16, .1, .08), (.02, -.2, .09)): limb(g, spline([P[-3], P[-3] + np.array(e) * .5 + (0, 0, .02), P[-3] + np.array(e) + (0, 0, .06)], 4), [.024, .015, .008, .006], 5, 9)
    finish('pine_trunk', g, 100, ao=.22, floor=.45, tone=lambda P, N, m: 1 + .12 * fbm(P, 6, 2, 2), props={'tips': json.dumps([[round(float(x), 3) for x in t] for t in tips])}); print(len(tips), 'tips')

def maple_trunk():
    g = Geo(); rnd = random.Random(31); tips = []; Z = np.array((0, 0, 1.))
    def grow(o, d, ln, r0, r1, depth, seed):
        """Дуга: выходит по направлению d, выпрямляется к свету и чуть опадает к концу."""
        s = unit(np.cross(d, Z) + 1e-6); b = rnd.uniform(-.10, .10) if depth else rnd.choice((-.30, .30)); K = [o]; v = unit(d); n = 5
        for i in range(n):
            f = (i + 1) / n; v = unit(v + Z * ((.10 if depth < 2 else .02) - .16 * f * (depth > 0)) + s * b * math.cos(f * 5) + np.array([rnd.uniform(-.09, .09) for _ in range(3)])); K.append(K[-1] + v * ln / n)
        m, seg = ((13, 10), (8, 7), (5, 5))[depth]; Q, q = spline(K, m, [r0, (r0 * 1.2 + r1 * .8) / 2, (r0 + r1) / 2 * .95, r1]); limb(g, Q, q, seg, seed, .06, .08 if depth == 0 else 0, root=(4, 1.0, .30) if depth == 0 else None); return Q, q
    stems = [(20, .30, 2.10, .085), (150, .42, 1.90, .074), (268, .36, 2.0, .078)]
    for a, (az, tilt, ln, r) in enumerate(stems):
        A = math.radians(az); h = np.array((math.cos(A), math.sin(A), 0)); Q, q = grow(h * .055 - Z * .10, h * tilt + Z, ln + .1, r, r * .42, 0, a * 5.0)
        for b, (f, spread) in enumerate(((7, .95), (9, -1.0), (12, .35), (12, -.55))):
            B = A + spread + rnd.uniform(-.2, .2); hb = np.array((math.cos(B), math.sin(B), 0)); W, w = grow(Q[f], hb * (.95 if f < 12 else .75) + Z * (.62 if f < 12 else .75), 1.22 if f < 12 else 1.10, q[f] * .72, .011, 1, a * 5 + b + 1.0)
            tips.append((*(W[-1] + (0, 0, .02)), .42 if f < 12 else .46))
            for c, (k, e) in enumerate(((3, .8), (5, -.85), (6, .6))):
                E = B + e + rnd.uniform(-.2, .2); X, _ = grow(W[k], np.array((math.cos(E), math.sin(E), rnd.uniform(.25, .55))), .60 - c * .06, w[k] * .66, .005, 2, a + b + c + 9.0)
                if c == 1 or (c == 0 and b == 0): tips.append((*X[-1], .33))
    finish('maple_trunk', g, 100, ao=.20, floor=.5, tone=lambda P, N, m: 1 + .10 * fbm(P, 5, 2, 7), props={'tips': json.dumps([[round(float(x), 3) for x in t] for t in tips])}); print(len(tips), 'tips, верх', max(t[2] for t in tips))

def build(name): globals()[name]()
def export(): write_glb(ROOT + '/assets/models/trees.glb', NAMES)
