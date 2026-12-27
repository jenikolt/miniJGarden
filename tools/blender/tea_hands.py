# tea_hands.py — кисти в хвате и рукава. Сетка и веса — MakeHuman (CC0), вырезка в tea_hand_src.json.
# Поза считается сама: ладонь придвигается к предмету, затем пальцы сгибаются до касания его поверхности.
# Оси кисти: X — к большому пальцу, Y — вдоль пальцев, Z — из ладони. Правая рука; левая — зеркало по x.
def ax_rot(axis, deg): return np.array(Matrix.Rotation(math.radians(deg), 3, Vector(axis)))

class Hand:
    def __init__(s, size=.84):
        J = json.load(open(HERE + '/tea_hand_src.json')); k = J['scale'] * size; s.B = list(J['bones']); b = J['bones']; s.F = J['f']
        H = {n: np.array(q['head']) for n, q in b.items()}; T = {n: np.array(q['tail']) for n, q in b.items()}; o = H['wrist.R']
        Y = unit(H['finger3-1.R'] - o); X = H['finger2-1.R'] - H['finger5-1.R']; X = unit(X - Y * X.dot(Y)); R = np.array([X, Y, np.cross(X, Y)])
        f = lambda p: (np.asarray(p) - o) @ R.T * k
        s.V = f(J['v']); s.H = {n: f(p) for n, p in H.items()}; s.T = {n: f(p) for n, p in T.items()}; s.parent = {n: q['parent'] for n, q in b.items()}
        s.W = np.zeros((len(s.V), len(s.B)))
        for i, w in enumerate(J['w']):
            for j, x in w.items(): s.W[i, int(j)] = x
        s.W /= s.W.sum(1, keepdims=True); full, W = KDTree(len(s.V)), s.W; [full.insert(Vector(p), i) for i, p in enumerate(s.V)]; full.balance()
        s.V, t = decimate(s.V, np.array([q for f in s.F for q in ([f[0], f[1], f[2]], [f[0], f[2], f[3]])[:len(f) - 2]]), 2360); s.F = [list(map(int, q)) for q in t]; s.W = np.zeros((len(s.V), len(s.B)))
        for i, p in enumerate(s.V):
            for _, j, d in full.find_n(Vector(p), 3): s.W[i] += W[j] / (d + 1e-5)
        s.W /= s.W.sum(1, keepdims=True); s.arm = unit(s.H['lowerarm02.R'] - s.H['wrist.R']); s.rot = {}; s.angle = {}
        L = s.V @ s.arm; ax = np.outer(L, s.arm); s.V = ax + (s.V - ax) * (1 - .5 * smooth(.055, .14, L))[:, None]  # под рукавом предплечье тоньше: рукав можно повернуть
        s.axis = {}
        for i in range(2, 6):
            for j in (1, 2, 3): n = f'finger{i}-{j}.R'; d = unit(s.T[n] - s.H[n]); a = np.array((1., 0, 0)); s.axis[n] = unit(a - d * a.dot(d))
        goal = s.H['finger5-1.R'] + (0, 0, .045)
        for j in (1, 2, 3): n = f'finger1-{j}.R'; d = s.T[n] - s.H[n]; s.axis[n] = unit(np.cross(d, goal - s.H[n]))
    def set(s, n, R): s.rot[n] = R
    def flex(s, i, a, spread=0):
        """Углы трёх суставов пальца от позы покоя; spread — отведение от среднего."""
        for j, d in enumerate(a, 1):
            n = f'finger{i}-{j}.R'; R = ax_rot(s.axis[n], d); s.rot[n] = s.pre.get(n, np.eye(3)) @ R if j == 1 else R
        s.angle[i] = list(a)
    pre = {}
    def pose(s):
        """Скиннинг: кости → вершины."""
        G = {}
        for n in ['wrist.R', 'lowerarm02.R'] + [b for b in s.B if b[:4] in ('meta', 'fing')]:
            p = s.parent[n] if n not in ('wrist.R', 'lowerarm02.R') else None; A, t = G[p] if p else (np.eye(3), np.zeros(3)); R = s.rot.get(n, np.eye(3))
            h = s.H['wrist.R'] if n == 'lowerarm02.R' else s.H[n]; G[n] = (A @ R, A @ (h - R @ h) + t)
        s.G = G; out = np.zeros_like(s.V)
        for j, n in enumerate(s.B): A, t = G[n]; out += s.W[:, j:j + 1] * (s.V @ A.T + t)
        return out
    def mask(s, *names): return s.W[:, [s.B.index(n) for n in names]].sum(1) > .35

def grasp(h, sdf, X, Y, at, hold, fingers, thumb, slide=True, skin=-.0011, elbow=(0, -1, 0), spread=(0, 0, 0, 0)):
    """X, Y — направления осей кисти в координатах предмета; at — точка предмета, куда приходит точка hold кисти.
    fingers — {палец: (начало, предел)}; elbow — куда идёт предплечье; thumb — (отведение, разворот, начало, предел). Возвращает вершины и направление предплечья."""
    Y = unit(np.array(Y, float)); X = np.array(X, float); X = unit(X - Y * X.dot(Y)); Z = np.cross(X, Y); R = np.array([X, Y, Z]).T; pos = np.array(at, float) - R @ np.array(hold, float)
    q = Vector(h.arm).rotation_difference(Vector(R.T @ unit(np.array(elbow, float)))); arm = np.array(q.to_matrix()); h.rot['lowerarm02.R'] = arm; h.pre = {}; print(f'   сгиб запястья {math.degrees(q.angle):.0f}°')
    for i, a in zip((2, 3, 4, 5), spread): h.pre[f'finger{i}-1.R'] = ax_rot((0, 0, 1), a)
    h.pre['finger1-1.R'] = ax_rot((0, 1, 0), thumb[1]) @ ax_rot((0, 0, 1), thumb[0])
    for i, (a, b) in fingers.items(): h.flex(i, a)
    h.flex(1, thumb[2]); put = lambda v: v @ R.T + pos
    if slide:  # придвинуть ладонь к поверхности
        m = h.mask('wrist.R', *[f'metacarpal{i}.R' for i in range(1, 5)]); v = put(h.pose())[m]; pos = pos - Z * .06
        for _ in range(240):
            if sdf(put(h.pose())[m]).min() < skin * .6: break
            pos = pos + Z * .0006
    for i, lim in [(i, b) for i, (a, b) in fingers.items()] + [(1, thumb[3])]:
        a = list(h.angle[i]); live = [k for k in range(3) if lim[k] > a[k]]; masks = [h.mask(*[f'finger{i}-{j}.R' for j in range(k + 1, 4)]) for k in range(3)]
        for _ in range(20):  # старт внутри предмета — сначала разогнуть
            if sdf(put(h.pose())[masks[0]]).min() >= skin: break
            a[0] -= 3; h.flex(i, a)
        while live:
            for k in list(live):
                old = a[k]; a[k] = min(lim[k], old + (2.4, 2.8, 2.0)[k]); h.flex(i, a)
                if sdf(put(h.pose())[masks[k]]).min() < skin: a[k] = old; h.flex(i, a); live.remove(k)
                elif a[k] >= lim[k]: live.remove(k)
    print('   углы', {i: [round(x) for x in a] for i, a in h.angle.items()}); v = put(h.pose()); least = sdf(v).min()
    for i in (2, 3, 4, 5): a = h.angle[i]; h.flex(i, (min(a[0] - 40, 2), a[1] * .4, a[2] * .4))  # раскрытая кисть для ключа open
    a = h.angle[1]; h.flex(1, (a[0] - 38, min(a[1], -8), min(a[2], -8))); return v, put(np.zeros((1, 3)))[0], R @ arm @ h.arm, least, put(h.pose())

# ---------- поверхности предметов ----------
def sd_turn(prof, lo, hi):
    """Тело вращения (залитое) по профилю [(r, z)]."""
    z, r = np.array([p[1] for p in prof]), np.array([p[0] for p in prof])
    return lambda P: np.maximum(np.hypot(P[:, 0], P[:, 1]) - np.interp(P[:, 2], z, r), np.maximum(P[:, 2] - hi, lo - P[:, 2]))
def sd_rod(path, rad):
    A = np.array(path, float)
    def f(P):
        out = np.full(len(P), 9.)
        for i in range(len(A) - 1):
            d = A[i + 1] - A[i]; t = np.clip((P - A[i]) @ d / d.dot(d), 0, 1); out = np.minimum(out, np.linalg.norm(P - A[i] - t[:, None] * d, axis=1) - (rad[i] + (rad[i + 1] - rad[i]) * t))
        return out
    return f
SD_CUP = sd_turn([(.0236, 0), (.0252, .005), (.0326, .014), (.0350, .026), (.0362, .042), (.0371, .058), (.0371, .075)], 0, .11)
_body = sd_turn([(.0405, 0), (.0560, .0135), (.0650, .029), (.0674, .043), (.0640, .057), (.0545, .069), (.0440, .078), (.0437, .081), (.0340, .086), (.0160, .0896), (.0098, .0945), (.0100, .1028)], 0, .1055)
_rod = sd_rod([(.0620, 0, .0500), (.0790, 0, .0532), (.0980, 0, .0572), (.1190, 0, .0620), (.1430, 0, .0681)], [.0150, .0113, .0109, .0123, .0152])
SD_POT = lambda P: np.minimum(_body(P), _rod(P))

# ---------- кожа ----------
def skin_paint(h, posed):
    """Оттенки относительно цвета кожи: ладонь светлее, суставы и подушечки розовее, ногти бледнее."""
    n = np.zeros_like(h.V)
    for f in h.F:
        p = h.V[f]; a = sum(np.cross(p[i] - p[0], p[i + 1] - p[0]) for i in range(1, len(f) - 1))
        for i in f: n[i] += a
    n = unit(n); palm = smooth(.1, .8, n[:, 2]); c = np.ones((len(h.V), 3)); mix = lambda c, q, k: c * (1 - k[:, None]) + np.array(q) * c * k[:, None]
    c = mix(c, (1.10, 1.02, 1.00), palm * .8); tip = np.zeros(len(h.V)); kn = np.zeros(len(h.V))
    for i in range(1, 6):
        e = h.T[f'finger{i}-3.R']; tip = np.maximum(tip, 1 - smooth(.006, .026, np.linalg.norm(h.V - e, axis=1)))
        for j in (1, 2, 3): kn = np.maximum(kn, 1 - smooth(.004, .015, np.linalg.norm(h.V - h.H[f'finger{i}-{j}.R'] - (0, 0, -.007), axis=1)))
    c = mix(c, (1.03, .84, .80), tip * .6); c = mix(c, (.98, .83, .78), kn * (1 - palm) * .75); c = c * (1 + .06 * np.clip(fbm(h.V, 70, 3, 5), -1, 1))[:, None]
    for i in range(1, 6):  # ноготь: тыльная сторона кончика
        q = f'finger{i}-3.R'; d = unit(h.T[q] - h.H[q]); up = -np.cross(h.axis[q], d) if i > 1 else -np.cross(h.axis[q], d); L = np.linalg.norm(h.T[q] - h.H[q]); v = h.V - h.H[q]
        k = smooth(.55, .7, n @ up) * smooth(L * .35, L * .5, v @ d) * (np.linalg.norm(v - np.outer(v @ d, d), axis=1) < .013) * (h.W[:, h.B.index(q)] > .5); c = mix(c, (1.22, 1.16, 1.14), k)
    t = KDTree(len(posed)); [t.insert(Vector(p), i) for i, p in enumerate(posed)]; t.balance(); return lambda P, N: np.array([c[t.find(Vector(p))[1]] for p in P])

def sleeve(n, wrist, d, start=.045, length=.34, mirror=False):
    """Рукав: узел sleeve с началом в запястье; d — направление к локтю. Край подшит, низ провисает, складки к локтю."""
    d = unit(d); k = n.kid('sleeve', at=wrist, angle=60, ao=.05, ground=False, floor=.4); down = np.array((0, 0, -1.)); down = unit(down - d * down.dot(d)); side = np.cross(d, down); S = 30; a = np.arange(S) * PI2 / S
    def ring(t, off=0.0):
        s = start + length * t; q = max(t, 0); w = .043 + .030 * q ** .8 - off; hh = .036 + .030 * q ** .7 - off; low = .5 - .5 * np.cos(a)  # a=π — низ
        f = (.0030 + .006 * t) * np.sin(a * 5 + 9 * t + 1) * (.35 + .65 * low) + (.002 + .004 * t) * np.sin(a * 3 - 21 * t) + .0025 * np.sin(38 * t + a * 2) * smooth(.08, .3, t); f = f * smooth(-.02, .2, t); crease = np.abs(np.sin(a * 1.5 + 34 * t + 1.2 * np.sin(a * 2 + 11 * t))); f = f + .0045 * (crease ** .6 - .7) * smooth(.05, .16, t) * (1 - .35 * smooth(.6, 1, t))
        u = -np.cos(a) * (hh + f) ; v = np.sin(a) * (w + f); sag = (.010 + .035 * t) * low ** 2
        return wrist + d * (s + .006 * low)[:, None] + (down * -1)[None] * 0 + down * (-0 + u * 1)[:, None] + down * sag[:, None] + side * v[:, None]
    T = [0, .012, .03, .034, .06, .10, .145, .19, .24, .30, .37, .45, .55, .67, .82, 1.0]; out = [ring(t, -.0012 if t < .032 else 0) for t in T]; c = lambda t, o: ring(t, o)
    lip = [ring(-.006, .0004), ring(-.008, .0016), ring(-.006, .0030)]; inn = [ring(t, o) for t, o in ((.012, .0042), (.06, .0080), (.22, .012))]
    R = (inn[::-1] + lip[::-1] + out); g = k.geo; test = np.einsum('ij,ij->i', np.cross(np.roll(out[5], -1, 0) - out[5], out[6] - out[5]), out[5] - wrist - d * (start + length * .09)).sum() > 0
    if not test: R = [r[::-1] for r in R]
    g.loft(R[:len(inn) + 1], 'cloth#lining'); g.loft(R[len(inn):], 'cloth#sleeve', cap1=True); return k
COLORS['sleeve'] = lambda P, N: (1.25 + .25 * np.clip(fbm(P, 22, 3, 3), -1, 1))[:, None] * np.array((1.0, .98, .95))
COLORS['lining'] = lambda P, N: np.ones((len(P), 1)) * np.array((2.6, 2.2, 1.6))

def hand_node(name, occ, res, h, at=(0, 0, 0), mirror=False, **k):
    v, wrist, d, depth, wide = res; print(f'   кисть по высоте {v[:, 2].min():.3f}…{v[:, 2].max():.3f}'); print(f'   {name}: заход в предмет {depth * 1000:.1f} мм; предплечье', np.round(d, 2)); F = h.F
    if mirror: m = np.array((-1, 1, 1)); v, wide, wrist, d, F = v * m, wide * m, wrist * m, d * m, [f[::-1] for f in F]
    n = Node(name, at=at, angle=180, ao=.05, ground=False, floor=.45); n.occ = occ; n.morph = (v, wide - v); COLORS[name] = skin_paint(h, v); n.geo.add(v, F, 'skin#' + name, [[tuple(h.V[i][:2]) for i in f] for f in F]); sleeve(n, wrist, d, **k); return n

@model
def hand_r_pot():
    h = Hand(); g = np.array((.1080, 0, .0595)); d = unit(np.array((1., 0, .19))); a, phi = 30, 62
    # ручка лежит наискось поперёк ладони, ладонь справа-снизу, большой палец сверху к крышке
    s = np.cross(d, (0, 0, 1)); s = unit(s if s[1] > 0 else -s); up = np.cross(s, d); up = up if up[2] > 0 else -up; c = lambda x: math.cos(math.radians(x)); q = lambda x: math.sin(math.radians(x))
    p = up * c(phi) + s * q(phi); X = -d * c(a) + p * q(a); Y = -d * q(a) - p * c(a)
    res = grasp(h, SD_POT, X, Y, g + d * .012, (.004, .066, .030), {2: ((0, 0, 0), (80, 90, 55)), 3: ((0, 0, 0), (85, 95, 60)), 4: ((0, 0, 0), (88, 95, 60)), 5: ((0, 0, 0), (90, 95, 60))},
                (-8, -35, (-15, -10, -8), (35, 45, 45)), elbow=(.92, .34, .17)); return hand_node('hand_r_pot', 'tea_pot', res, h, at=g)

@model
def hand_r_cup():
    h = Hand(); res = grasp(h, SD_CUP, (-.05, .12, 1), (-.25, .95, -.10), (0, 0, .040), (.012, .073, .060), {**{i: ((-5, 0, 0), (75, 80, 45)) for i in (2, 3, 4)}, 5: ((-5, 0, 0), (30, 38, 24))},
                            (-5, -104, (-20, -10, -10), (45, 50, 40)), elbow=(.60, -.78, -.12), spread=(5, 2, -1, -4)); return hand_node('hand_r_cup', 'tea_cup', res, h)

@model
def hand_l_cup():
    h = Hand(); res = grasp(h, SD_CUP, (.45, .85, .05), (-.85, .45, .10), (0, 0, 0), (.0, .086, .02), {i: ((4, 6, 4), (24, 24, 14)) for i in (2, 3, 4, 5)},
                            (12, 5, (-10, -8, -5), (10, 12, 15)), elbow=(.75, -.42, -.40), spread=(-1, 0, 1, 2)); return hand_node('hand_l_cup', 'tea_cup', res, h, mirror=True)
