# props.py — каменные фонари, чаша, бумажные светильники, посуда, грабли. Лицо модели — ось -Y (в three +Z).
NAMES = ['toro_kasuga', 'toro_yukimi', 'tsukubai', 'andon', 'chochin', 'furin', 'teapot', 'cup', 'rake']
PI2 = 2 * math.pi

def lotus(g, prof, petals, mat, depth=.07, sub=2):
    """Лотосовый пояс: радиус волной, у края лепестки глубже. prof: [(r, z, сила 0..1)]."""
    n = petals * sub; rings = []
    for r, z, w in prof:
        a = np.arange(n) * PI2 / n; k = np.abs(np.cos(a * petals / 2)); q = r * (1 - depth * w * (1 - k) * 2)
        rings.append(np.stack([q * np.cos(a), q * np.sin(a), np.full(n, z)], 1))
    g.loft(rings, mat)

def panel(g, i, r, z0, z1, thick, hole, mat, M=None, margin=.0):
    """Стенка шестигранной камеры с проёмом: hole = ('rect', ширина, низ, верх) | ('disc', радиус)."""
    a = PI2 / 6 * i + PI2 / 12; w = r / 2; d = r * math.cos(PI2 / 12); O = np.array((math.cos(a), math.sin(a), 0)); W = np.array((0, 0, 1.)); U = np.cross(W, O); c = (z0 + z1) / 2
    at = lambda u, z, e: U * u + W * z + O * e
    if hole[0] == 'rect':
        _, hw, b, t = hole; out = [(-w, z0), (w, z0), (w, z1), (-w, z1)]; inn = [(-hw, b), (hw, b), (hw, t), (-hw, t)]
    else:
        h = (z1 - z0) / 2; out = [(-w, -h), (-w * .4, -h), (w * .4, -h), (w, -h), (w, -h * .4), (w, h * .4), (w, h), (w * .4, h), (-w * .4, h), (-w, h), (-w, h * .4), (-w, -h * .4)]
        inn = [(math.cos(math.radians(-135 + 30 * k)) * hole[1], c + math.sin(math.radians(-135 + 30 * k)) * hole[1]) for k in range(12)]; out = [(u, c + v) for u, v in out]
    f = [at(u, z, d) for u, z in out]; hf = [at(u, z, d) for u, z in inn]; hb = [at(u, z, d - thick) for u, z in inn]
    g.loft([f, hf, hb], mat, uvs=False)   # тыл стенки закрыт бумагой

def hexroof(g, prof, mat, lift, seg=4, bow=.05, rnd=0.0):
    """Шатёр: prof [(r, z, доля подъёма угла)]; углы вздёрнуты, стороны слегка вогнуты в плане; rnd — скругление к кругу."""
    rings = []
    for r, z, k in prof:
        ring = []
        for i in range(6):
            A, B = [np.array((math.cos(i * PI2 / 6 + j * PI2 / 6), math.sin(i * PI2 / 6 + j * PI2 / 6))) for j in (0, 1)]
            for s in range(seg):
                t = s / seg; c = abs(2 * t - 1); p = A * (1 - t) + B * t; p = p * (1 - bow * k * (1 - c * c)); p = p * (1 - rnd) + unit(p) * rnd * .96
                ring.append((*(p * r), z + lift * k * c ** 3))
        rings.append(ring)
    g.loft(rings, mat)

def jewel(g, z, h, r, mat, seg=12):
    """Навершие ходзю на лотосовой чашечке; z — низ, h — вся высота."""
    lotus(g, [(r * .55, z - .01, 0), (r * .75, z + h * .06, .3), (r * 1.08, z + h * .24, 1), (r * .8, z + h * .27, .4)], 6, mat, .09)
    b = z + h * .24; H = h * .76
    g.lathe([(r * .62, b), (r * .93, b + H * .16), (r, b + H * .34), (r * .86, b + H * .54), (r * .52, b + H * .73), (r * .2, b + H * .87), (0, b + H)], seg, mat)

def stone_tone(seed, amp=.10):
    """Пятна и потёки: старый камень неоднороден; низ чуть темнее от сырости."""
    return lambda P, N, m: np.where(m == 'paper', 1, (1 + amp * fbm(P, 9, 3, seed)) * (.84 + .16 * smooth(0, .25, P[:, 2])))

def toro_kasuga():
    g = Geo(); S = 'stone'; X = lambda r, z, c=.09: ngon(r, z, 6, c)
    g.loft([X(.300, 0), X(.300, .060), X(.285, .078), X(.23, .084)], S, cap0=True)                        # кисо: шестигранная плита
    lotus(g, [(.245, .078, 1), (.243, .105, 1), (.205, .140, .8), (.10, .170, 0)], 12, S)     # опущенный лотос
    g.lathe([(.098, .165), (.112, .180), (.110, .198), (.088, .210), (.086, .445), (.108, .460), (.108, .490), (.086, .505), (.085, .70), (.104, .715), (.104, .738), (.09, .79)], 12, S)
    lotus(g, [(.095, .775, .1), (.15, .797, .6), (.212, .845, 1), (.222, .874, 1)], 12, S)       # тюдай: поднятый лотос
    g.loft([X(.16, .868), X(.246, .872), X(.258, .884), X(.258, .938), X(.246, .950), X(.10, .953)], S, cap1=True)
    for i in range(6):                                                                                     # хибукуро: спереди и сзади окна, по бокам «луна»
        panel(g, i, .172, .950, 1.215, .030, ('rect', .055, .985, 1.17) if i in (1, 4) else ('disc', .046), S)
    g.loft([X(.134, .955, 0), X(.134, 1.212, 0)], 'paper')
    hexroof(g, [(.10, 1.212, 0), (.335, 1.212, .8), (.362, 1.222, 1), (.362, 1.254, 1), (.27, 1.290, .55), (.17, 1.340, .2), (.075, 1.396, 0)], S, .035)
    for i in range(6):                                                                                     # варабидэ — завитки на рёбрах
        a = i * PI2 / 6; c, s = math.cos(a), math.sin(a)
        P, rr = spline([(.235, 1.312), (.315, 1.296), (.378, 1.300), (.402, 1.338), (.376, 1.368), (.350, 1.350), (.362, 1.334)], 7, [.012, .018, .019, .018, .016, .012, .008])
        g.tube([(r * c, r * s, z) for r, z in P], rr, 4, S, flat=1.35, up=(-s, c, 0))
    jewel(g, 1.39, .16, .066, S, 10)
    finish('toro_kasuga', g, 36, ao=.30, tone=stone_tone(3))

def toro_yukimi():
    g = Geo(); S = 'stoneMoss'; X = lambda r, z, c=.10: ngon(r, z, 6, c)
    for i in range(3):                                                                                     # гнутые ножки «кошачья лапа»
        a = PI2 / 3 * i + PI2 / 4; c, s = math.cos(a), math.sin(a)
        P, rr = spline([(.10, .385), (.205, .372), (.278, .315), (.292, .225), (.262, .125), (.268, .050), (.302, .004)], 10, [.050, .056, .056, .050, .045, .050, .058])
        n0 = len(g.v); g.tube([(r * c, r * s, z) for r, z in P], rr, 8, S, flat=1.25, up=(-s, c, 0)); g.v[n0][:, 2] = np.maximum(g.v[n0][:, 2], 0); g.v[n0][-8:, 2] = 0   # стопа плоско на земле
    lotus(g, [(.08, .345, 0), (.17, .352, .6), (.235, .385, 1), (.225, .395, .5)], 12, S)
    g.loft([X(.14, .386), X(.262, .388), X(.278, .400), X(.278, .438), X(.266, .450), X(.10, .453)], S, cap1=True)
    for i in range(6):
        panel(g, i, .205, .450, .628, .026, ('rect', .072, .476, .604), S)
        a = PI2 / 6 * i + PI2 / 12; M = Matrix.Rotation(a, 4, 'Z') @ Matrix.Translation((.205 * math.cos(PI2 / 12) - .017, 0, .54))   # решётка окна
        g.box((.010, .010, .13), 'woodDark', bevel=0, M=M); g.box((.010, .146, .010), 'woodDark', bevel=0, M=M)
    g.loft([X(.170, .452, 0), X(.170, .632, 0)], 'paper')
    hexroof(g, [(.12, .628, 0), (.24, .628, .1), (.40, .620, .8), (.462, .622, 1), (.470, .640, 1), (.455, .658, .9), (.36, .700, .5), (.24, .738, .2), (.12, .762, 0), (.07, .766, 0)], S, .016, seg=4, bow=0, rnd=.55)
    jewel(g, .760, .112, .062, S, 10)
    finish('toro_yukimi', g, 40, ao=.30, tone=stone_tone(8))

def tsukubai():
    g = Geo(); n = 32
    prof = [(.275, 0), (.318, .06), (.342, .16), (.350, .27), (.346, .37), (.334, .440), (.312, .482), (.286, .497), (.262, .492), (.249, .470), (.243, .40), (.215, .325), (.12, .295), (.0, .290)]; rings = []
    for j, (r, z) in enumerate(prof):
        ring = []
        for i in range(n):
            a = i * PI2 / n; p = Vector((math.cos(a) * r, math.sin(a) * r, z)); w = 1 if j < 6 else .5 if j < 8 else .12 if j < 11 else 0
            q = 1 + w * (.075 * noise.noise(p * 3.1 + Vector((4, 1, 0))) + .035 * noise.noise(p * 11)) + w * .03 * (abs(math.cos(a * 4 + z * 5)) - .6); ring.append((p.x * q, p.y * q, z + (w * .018 * noise.noise(p * 7) if j > 0 else 0)))
        rings.append(ring)
    g.loft(rings, 'stone', cap0=True)
    wet = lambda P, N, m: stone_tone(5, .14)(P, N, m) * np.where((np.hypot(P[:, 0], P[:, 1]) < .247) & (P[:, 2] > .2), .72, 1)
    finish('tsukubai', g, 30, ao=.32, tone=wet)

def andon():
    g = Geo(); W = 'woodDark'; a = .112
    for x in (-a, a):
        for y in (-a, a): g.box((.020, .020, .43), W, (x, y, .215), .003)
    g.box((.285, .285, .018), W, (0, 0, .052), .004)
    for z, t in ((.105, .016), (.405, .018)):
        for s in (-a, a): g.box((2 * a, .014, t), W, (0, s, z), .003); g.box((.014, 2 * a, t), W, (s, 0, z), .003)
    for s in (-a, a):                                                                                     # кумико: тонкая решётка
        for k in (-1, 1): g.box((.006, .006, .29), W, (k * a / 3, s, .255), 0); g.box((.006, .006, .29), W, (s, k * a / 3, .255), 0)
        for z in (.18, .33): g.box((2 * a, .005, .006), W, (0, s, z), 0); g.box((.005, 2 * a, .006), W, (s, 0, z), 0)
    q = a - .006; sq = lambda z, e=0: [(-q + e, -q + e, z), (q - e, -q + e, z), (q - e, q - e, z), (-q + e, q - e, z)]
    g.loft([sq(.108), sq(.402)], 'paper'); g.loft([sq(.402, .002), sq(.108, .002)], 'paper')
    P = spline([(-a, .42), (-a * .98, .462), (-a * .7, .49), (0, .494), (a * .7, .49), (a * .98, .462), (a, .42)], 13)
    g.tube([(x, 0, z) for x, z in P], .007, 6, W, up=(0, 1, 0)); g.box((.016, .014, .03), W, (-a, 0, .418), .003); g.box((.016, .014, .03), W, (a, 0, .418), .003)
    g.lathe([(.035, .06), (.038, .075), (.028, .078), (.012, .078), (.012, .15), (0, .152)], 10, 'ceramic')   # блюдце со свечой
    finish('andon', g, 35, ao=.12, floor=.5)

def chochin():
    g = Geo(); k = 8; z0, z1 = -.318, -.060; prof = []
    for i in range(2 * k + 1):
        t = i / (2 * k); r = .062 + .066 * (1 - abs(2 * t - 1) ** 2.6); prof.append((r - (.0055 if i % 2 == 0 else 0), z0 + (z1 - z0) * t))
    g.lathe(prof, 16, 'paper')
    g.lathe([(.045, z0 + .004), (.045, z0 - .024), (.064, z0 - .024), (.067, z0 - .019), (.067, z0 + .006), (.055, z0 + .008)], 16, 'woodDark')
    g.lathe([(.055, z1 - .008), (.067, z1 - .006), (.067, z1 + .019), (.063, z1 + .024), (.045, z1 + .024), (.045, z1 - .004)], 16, 'woodDark')
    P = spline([(-.056, z1 + .012), (-.040, -.022), (0, -.008), (.040, -.022), (.056, z1 + .012)], 9); g.tube([(x, 0, z) for x, z in P], .0028, 4, 'metal', up=(0, 1, 0))
    a = np.linspace(0, PI2, 9); g.tube([(0, .008 * math.sin(t), -.008 + .008 * math.cos(t)) for t in a], .0018, 4, 'metal', cap=False, up=(1, 0, 0))
    ribs = lambda P, N, m: np.where(m == 'paper', np.where(np.isin(np.round((P[:, 2] - z0) / (z1 - z0) * 2 * k).astype(int) % 2, 0), .62, 1.0), 1)
    finish('chochin', g, 80, ao=.06, ground=False, floor=.55, tone=ribs)

def furin():
    g = Geo(); M = 'metal'; n = 18
    g.lathe([(.0500, -.104), (.0555, -.105), (.0560, -.101), (.0520, -.090), (.0505, -.077), (.0522, -.074), (.0495, -.070), (.0465, -.052), (.0385, -.036), (.0260, -.026), (.0105, -.0205), (.0, -.0145)], n, M)
    g.lathe([(0, -.027), (.034, -.036), (.0455, -.066), (.0500, -.104)], n, M)
    a = np.linspace(0, PI2, 9); g.tube([(.0072 * math.sin(t), 0, -.0078 + .0072 * math.cos(t)) for t in a], .0018, 4, M, cap=False, up=(0, 1, 0))
    finish('furin', g, 40, ao=.05, ground=False, floor=.5)

def teapot():
    g = Geo(); C = 'ceramic'; n = 20
    g.lathe([(.030, 0), (.034, 0), (.0345, .004), (.044, .008), (.0585, .022), (.0630, .037), (.0590, .053), (.0460, .066), (.0365, .070), (.0365, .073), (.0335, .073), (.0330, .066)], n, C, cap0=True)
    g.lathe([(.0325, .0725), (.0345, .0738), (.0330, .0765), (.0200, .0815), (.0070, .0835), (.0055, .0865), (.0085, .0905), (.0080, .0945), (.0, .0960)], 16, C)
    P, r = spline([(0, -.050, .030), (0, -.072, .038), (0, -.086, .054), (0, -.098, .069)], 7, [.0150, .0115, .0085, .0068]); g.tube(P, r, 9, C, cap=False)   # носик к зрителю
    P2 = P[::-1][:3].copy(); g.tube(P2, [.0050, .0055, .006], 9, 'stoneDark')                                      # тёмное жерло
    Q, q = spline([(.052, 0, .036), (.078, 0, .046), (.106, 0, .058), (.128, 0, .067)], 7, [.0085, .0080, .0098, .0118]); g.tube(Q, q, 10, C)   # боковая ручка ёкодэ
    finish('teapot', g, 45, ao=.06, floor=.5)

def cup():
    g = Geo()
    g.lathe([(.0165, .002), (.0175, 0), (.0195, 0), (.0200, .005), (.0270, .010), (.0335, .024), (.0355, .042), (.0360, .058), (.0370, .066), (.0360, .0675), (.0345, .0660), (.0330, .050), (.0315, .028), (.0230, .014), (0, .012)], 20, 'ceramic', cap0=True)
    finish('cup', g, 50, ao=.05, floor=.5)

def rake():
    """Начало — под средним зубом, рукоять уходит к +Z three (−Y Blender). Зубья стоят на y=0."""
    g = Geo(); W = 'wood'; h = .098
    g.box((.46, .034, .046), W, (0, 0, h), .006)
    for i in range(5):
        x = (i - 2) * .098; ring = lambda w, d, z: [(x - w, -d, z), (x + w, -d, z), (x + w, d, z), (x - w, d, z)]
        g.loft([ring(.005, .004, 0), ring(.011, .008, .014), ring(.015, .011, .045), ring(.015, .011, .080)], W, cap0=True); g.box((.018, .014, .012), W, (x, 0, h + .026), .003)
    y0, y1 = .028, -1.472; z = lambda y: h + .002 + (y / y1) * (.018 - h) if y < 0 else h + .002   # рукоять опирается концом о землю
    rows = [(y0, .0135)]; nodes = [-.16, -.47, -.79, -1.12]
    for y in nodes: rows += [(y + .007, .0132), (y + .002, .0162), (y - .003, .0162), (y - .008, .0136)]
    rows += [(y1 + .006, .0132), (y1, .0115)]; a = np.arange(9) * PI2 / 9
    g.loft([[(r * math.cos(t), y, z(y) + r * math.sin(t)) for t in a] for y, r in rows], 'bamboo', cap0=True, cap1=True)
    for s in (-1, 1): g.tube([(s * .165, -.005, h), (s * .085, -.13, z(-.13)), (s * .006, -.262, z(-.262))], [.0085, .009, .0075], 6, W)   # раскосы
    for y in (-.232, -.245, -.258): g.tube([(.0185 * math.cos(t), y, z(y) + .0185 * math.sin(t)) for t in np.linspace(0, PI2, 9)], .0055, 4, 'rope', cap=False, up=(0, 1, 0))
    finish('rake', g, 40, ao=.10, floor=.5)

def build(name): globals()[name]()
def export(): write_glb(ROOT + '/assets/models/props.glb', NAMES)
