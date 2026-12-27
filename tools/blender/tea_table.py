# tea_table.py — украшение стола: поднос, венчик тясэн, чайница нацумэ, сладости на блюдце, сложенная салфетка.
def rrect2(w, d, r, seg=5):
    """Скруглённый прямоугольник против часовой, центр в нуле."""
    out = []
    for cx, cy, a0 in ((w / 2 - r, d / 2 - r, 0), (-w / 2 + r, d / 2 - r, 90), (-w / 2 + r, -d / 2 + r, 180), (w / 2 - r, -d / 2 + r, 270)):
        out += [(cx + r * math.cos(math.radians(a0 + 90 * i / seg)), cy + r * math.sin(math.radians(a0 + 90 * i / seg))) for i in range(seg + 1)]
    return np.array(out)

COLORS['tray'] = lambda P, N: (.85 + .12 * np.clip(fbm(P * (1, 6, 1), 14, 3, 2), -1, 1) + .5 * smooth(.015, .0175, P[:, 2]))[:, None] * np.array((1.25, 1.1, 1.0))
@model
def tea_tray():
    """Долблёный поднос: дно 7 мм, борт с мягкой фаской."""
    n = Node('tea_tray', angle=36, ao=.05); g = n.geo; L = lambda w, d, r, z: np.column_stack([rrect2(w, d, r), np.full(24, z)])
    g.loft([L(.272, .182, .020, 0), L(.280, .190, .024, .0008), L(.290, .200, .029, .0060), L(.298, .208, .033, .0150), L(.299, .209, .0335, .0166), L(.297, .207, .0325, .0178), L(.2935, .2035, .031, .0181), L(.2905, .2005, .0295, .0172), L(.2885, .1985, .0285, .0155),
            L(.281, .191, .025, .0082), L(.277, .187, .023, .0068), L(.271, .181, .020, .0064)], 'woodDark#tray', cap0=True, cap1=True, uvs=False)
    return n

COLORS['stem'] = lambda P, N: (1.0 + .18 * np.clip(fbm(P * (1, 1, .1), 160, 2, 1), -1, 1) - .30 * np.exp(-((P[:, 2] - .021) / .0012) ** 2))[:, None] * np.array((1.0, .97, .86))
COLORS['tine'] = lambda P, N: np.array((1.25, 1.2, 1.05)) * (.8 + .2 * smooth(.04, .09, P[:, 2]))[:, None]
COLORS['thread'] = lin('2c2420') * 2.2
@model
def tea_whisk():
    """Тясэн: стоит на ручке, усики раскрыты вверх и загнуты внутрь."""
    n = Node('tea_whisk', angle=125, ao=.03, floor=.4); g = n.geo
    g.lathe([(.0003, .0012), (.0092, .0010), (.0098, 0), (.0112, 0), (.0117, .0008), (.0116, .0195), (.0121, .0210), (.0116, .0226), (.0114, .0440), (.0122, .0485)], 18, 'bamboo#stem')
    for i in range(3): z = .0462 + i * .0017; g.lathe([(.0116, z - .0009), (.0130, z - .0004), (.0132, z), (.0116, z + .0009)], 14, 'rope#thread')
    def tines(k, prof, w, off, jit):
        q = random.Random(k)
        for i in range(k):
            a = (i + off) * PI2 / k + q.uniform(-1, 1) * jit; e = np.array((math.cos(a), math.sin(a), 0)); s = np.array((-e[1], e[0], 0)); dr = q.uniform(-.0005, .0005); R = []
            for j, (r, z, t) in enumerate(prof): c = e * (r + dr * j) + (0, 0, z + (q.uniform(-.001, .001) if j == len(prof) - 1 else 0)); R.append([c + s * w * t, c + e * .0008 * t, c - s * w * t])
            g.loft(R, 'bamboo#tine', cap1=True)
    tines(40, [(.0119, .048, 1.1), (.0190, .062, 1.05), (.0262, .083, .85), (.0262, .0995, .6), (.0225, .1065, .4)], .00095, 0, .02)
    tines(16, [(.0100, .049, 1.3), (.0094, .070, 1.1), (.0060, .094, .6)], .00095, .5, .06); return n

LACQ, LACR = lin('1d1512') * 1.1, lin('5a1f17') * 1.3
COLORS['lacquer'] = lambda P, N: LACQ + (LACR - LACQ) * np.clip(.12 + .5 * smooth(.6, .98, np.abs(N[:, 2])) * smooth(.05, .06, P[:, 2]) + .2 * fbm(P, 30, 2, 6), 0, 1)[:, None]
@model
def tea_caddy():
    """Нацумэ: лаковая чайница с притёртой крышкой, по крышке — золотая ветка."""
    n = Node('tea_caddy', angle=72, ao=.06); g = n.geo
    body = curve([(.0225, .0012), (.0262, .0060), (.0300, .0180), (.0322, .0330), (.0328, .0440)], 7); lid = curve([(.0331, .0452), (.0332, .0520), (.0322, .0600), (.0285, .0662), (.0200, .0696), (.0100, .0707), (.0003, .0710)], 10)
    g.lathe([(.0003, .0018), (.0170, .0018), (.0178, 0), (.0205, 0)] + body + [(.0326, .0444), (.0318, .0446), (.0318, .0450), (.0329, .0448)] + lid, 36, 'ceramic#lacquer')
    top = lambda x, y: float(np.interp(math.hypot(x, y), [0, .010, .020, .0285, .0322], [.0710, .0707, .0696, .0662, .0600]))
    def leaf(x, y, a, s):  # лист клёна — плоская звезда на лаке
        ring = [(x + s * (1 if j % 2 == 0 else .42) * (1 - .25 * abs(j - 5) / 5) * math.cos(a + (j - 5) * .5), y + s * (1 if j % 2 == 0 else .42) * (1 - .25 * abs(j - 5) / 5) * math.sin(a + (j - 5) * .5)) for j in range(11)]
        V = [(p, q, top(p, q) + .00025) for p, q in [(x, y)] + ring]; g.add(V, [(0, j, j + 1) for j in range(1, 11)], 'gold')
    for x, y, a, s in ((-.010, .006, 2.4, .0072), (.004, -.002, 1.2, .0088), (.014, -.012, -.4, .0066), (.002, .014, 1.9, .0050)): leaf(x, y, a, s)
    P = [(-.019, .014), (-.010, .0065), (.003, -.002), (.012, -.0105), (.019, -.017)]; g.tube([(x, y, top(x, y) + .0001) for x, y in P], [.0004, .0005, .0005, .0004, .0003], 3, 'gold'); return n

ROSE, ROSE2, LEAFG, BEAN = lin('e9a9a6'), lin('fbe6dc'), lin('93a866'), lin('6b3b34')
COLORS['petal'] = lambda P, N: ROSE + (ROSE2 - ROSE) * np.clip(smooth(.012, .023, np.hypot(P[:, 0] - .019, P[:, 1] - .003)) + .5 * smooth(.03, .012, P[:, 2]), 0, 1)[:, None]
COLORS['pollen'] = lin('e8c25a')
COLORS['mochi'] = lambda P, N: LEAFG * (1.1 + .3 * np.clip(fbm(P, 180, 3, 8), -1, 1))[:, None] + .10 * np.clip(fbm(P, 420, 2, 3), 0, 1)[:, None]
COLORS['dish'] = lambda P, N: (lin('5d6f78') * 1.2) * (1 - (s := smooth(.0122, .0136, P[:, 2]))[:, None]) + lin('a98a68') * s[:, None]
@model
def tea_sweets():
    """Вагаси: нерикири-хризантема и зелёный кусамоти на блюдце, рядом бамбуковая шпажка."""
    n = Node('tea_sweets', angle=80, ao=.05); g = n.geo
    p = [(.0003, .0030), (.0300, .0030), (.0308, 0), (.0335, 0), (.0345, .0024)] + curve([(.0345, .0024), (.0480, .0060), (.0570, .0118)], 6)[1:] + [(.0577, .0132), (.0572, .0140), (.0560, .0136)] + curve([(.0560, .0136), (.0470, .0086), (.0330, .0056), (.0003, .0052)], 7)[1:]
    g.lathe(p, 36, 'ceramic#dish'); warp(g, lambda P: thrown(P, .010, 2.2, 0, .01, .0006, .014))
    c = np.array((.019, .003, .0050)); k = 12; S = k * 4; a = np.arange(S) * PI2 / S; w = np.abs(np.cos(a * k / 2)) ** .55; rings = []  # хризантема
    for r, z, d in ((.0150, 0, .05), (.0200, .0022, .12), (.0222, .0080, .17), (.0212, .0140, .20), (.0170, .0190, .24), (.0110, .0212, .26), (.0055, .0208, .15), (.0004, .0202, 0)):
        q = r * (1 - d * (1 - w)); t = a + .10 * z / .02; rings.append(np.stack([c[0] + q * np.cos(t), c[1] + q * np.sin(t), c[2] + z - .0025 * (1 - w) * (d > .18)], 1))
    g.loft(rings, 'plain#petal')
    for i in range(7): t = i * PI2 / 6; r = .0026 if i < 6 else 0; o = c + (r * math.cos(t), r * math.sin(t), .0212); g.lathe([(.0014, -.0004), (.0011, .0009), (.0002, .0014)], 6, 'plain#pollen', M=Matrix.Translation(o))
    m = Geo(); m.lathe(curve([(.0110, .0002), (.0165, .0020), (.0188, .0075), (.0165, .0130), (.0100, .0162), (.0003, .0170)], 9), 20, 'plain#mochi')  # кусамоти
    warp(m, lambda P: (P * (1.05, .95, 1)) + unit(P - (0, 0, .007)) * (.0009 * fbm(P, 70, 3, 4))[:, None] + (-.022, .010, .0050)); g.v += m.v; g.f += [[i + g.n for i in f] for f in m.f]; g.m += m.m; g.uv += m.uv; g.n += m.n
    A, B = Vector((-.040, -.0255, .0128)), Vector((.036, -.0365, .0128)); q = (B - A).to_track_quat('X', 'Z').to_matrix().to_4x4()
    g.loft([[(x, -b, -h), (x, b, -h), (x, b, h), (x, -b, h)] for x, b, h in ((0, .0026, .0011), (.030, .0025, .0011), (.060, .0020, .0010), (.0768, .0003, .0003))], 'bamboo#tine', cap0=True, cap1=True, M=Matrix.Translation(A) @ q); return n

COLORS['linen'] = lambda P, N: np.array((5.2, 4.3, 2.9)) * (1 + .10 * np.clip(fbm(P, 30, 2, 1), -1, 1) - .35 * np.exp(-((np.abs(P[:, 1] + .002) - .036) / .0011) ** 2))[:, None]
@model
def tea_cloth():
    """Льняная салфетка, сложенная вчетверо: мягкие сгибы, слои чуть сдвинуты."""
    n = Node('tea_cloth', angle=70, ao=.03, floor=.4); g = n.geo; h = .0019; half = .062; mid = []
    for i in range(4):  # змейка слоёв в плоскости XZ
        z = h * .55 + i * (h + .0010); e = half - .0016 * i - (.003 if i == 3 else 0); xs = np.linspace(-e, e, 6); xs = xs if i % 2 == 0 else xs[::-1]; mid += [(x, z) for x in xs]
        if i < 3: s = 1 if i % 2 == 0 else -1; mid += [(s * (e + .0013), z + .0006), (s * (e + .0017), z + .00145), (s * (e + .0011), z + .0023)]
    M = np.array(mid); T = unit(np.gradient(M, axis=0)); Nn = np.stack([-T[:, 1], T[:, 0]], 1); t = np.full(len(M), h / 2 * .92); prof = np.vstack([M - Nn * t[:, None], (M + Nn * t[:, None])[::-1]]); R = []
    ys = np.concatenate([[-.0462, -.0450], np.linspace(-.036, .036, 5), [.0450, .0462]])
    for y in ys:
        k = .35 if abs(y) > .046 else .8 if abs(y) > .045 else 1; q = np.vstack([M - Nn * t[:, None] * k, (M + Nn * t[:, None] * k)[::-1]]); x, z = q[:, 0], q[:, 1]; lay = z / .012
        R.append(np.stack([x + .0012 * lay * math.sin(y * 60), np.full(len(q), y) * (1 - .015 * lay) + .0010 * np.sin(x * 55) * lay, z * (1 + .22 * np.sin(x * 48 + y * 30) * np.sin(y * 34 + 1) + .15 * smooth(.03, .06, np.abs(x)))], 1))
    g.loft(R[::-1], 'cloth#linen', cap0=True, cap1=True); V = np.vstack(g.v); lo = V[:, 2].min(); g.v = [v - (0, 0, lo) for v in g.v]; return n
