# common.py — помощники, исполняются ВНУТРИ Blender. Ось Z вверх; в glTF переводит exporter: (x, z, -y).
# Только своя сцена MiniJGarden и датаблоки mjg_*; операторы bpy.ops не используются (чужое окно не трогаем).
import bpy, bmesh, json, math, struct, random
import numpy as np
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
SCENE, PRE = 'MiniJGarden', 'mjg_'
PREVIEW = dict(stone=(.42, .42, .40), stoneMoss=(.36, .40, .30), stoneDark=(.2, .2, .2), wood=(.5, .33, .19), woodDark=(.16, .10, .07), bamboo=(.65, .55, .3), paper=(.95, .86, .66), metal=(.25, .24, .22), ceramic=(.5, .58, .5), rope=(.6, .48, .3), bark=(.24, .18, .14), gold=(.8, .6, .2), red=(.6, .12, .08))

def scene():
    s = bpy.data.scenes.get(SCENE)
    return s or bpy.data.scenes.new(SCENE)

def material(name):
    m = bpy.data.materials.get(PRE + name)
    if not m:
        m = bpy.data.materials.new(PRE + name); m.diffuse_color = (*PREVIEW.get(name, (.5, .5, .5)), 1)
    return m

def drop(prefix):
    """Удалить свои объекты и сетки по префиксу (чужое не попадает: префикс всегда начинается с mjg_)."""
    assert prefix.startswith(PRE)
    for o in [o for o in bpy.data.objects if o.name.startswith(prefix)]: bpy.data.objects.remove(o)
    for m in [m for m in bpy.data.meshes if m.name.startswith(prefix) and m.users == 0]: bpy.data.meshes.remove(m)

def clean():
    drop(PRE)
    for m in [m for m in bpy.data.materials if m.name.startswith(PRE)]: bpy.data.materials.remove(m)
    s = bpy.data.scenes.get(SCENE)
    if s: bpy.data.scenes.remove(s)
    print('свои датаблоки удалены')

# ---------- математика ----------
def unit(a): return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)
def smooth(a, b, v): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def fbm(P, freq, octaves=4, seed=0.0, H=0.9):
    o = Vector((seed * 7.13, seed * 3.7 + 11, seed * 5.9 - 4))
    return np.array([noise.fractal(Vector(p) * freq + o, H, 2.1, octaves) for p in P])
def spline(pts, n, vals=None):
    """Catmull-Rom через точки, n отсчётов; vals — величины (радиусы) вдоль неё."""
    P = np.array(pts, float); k = len(P); t = np.linspace(0, k - 1, n); i = np.minimum(t.astype(int), k - 2); f = (t - i)[:, None]
    g = lambda A, j: A[np.clip(j, 0, k - 1)]
    a = lambda j: np.where((i + j < 0)[:, None], 2 * P[0] - P[1], np.where((i + j > k - 1)[:, None], 2 * P[-1] - P[-2], g(P, i + j)))
    p0, p1, p2, p3 = a(-1), a(0), a(1), a(2)
    C = .5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f ** 2 + (3 * p1 - p0 - 3 * p2 + p3) * f ** 3)
    return C if vals is None else (C, np.interp(t, np.arange(len(vals)) * (k - 1) / (len(vals) - 1), vals))

# ---------- накопитель геометрии ----------
class Geo:
    """Грани с материалом и UV (метры) на угол. Рёбра острые по углу — считается в finish()."""
    def __init__(s): s.v, s.f, s.m, s.uv, s.n = [], [], [], [], 0
    def add(s, V, F, mat, UV=None, M=None):
        V = np.asarray(V, float)
        if UV is None: UV = [cube_uv(V[list(f)]) for f in F]
        if M is not None: V = V @ np.array(M.to_3x3()).T + np.array(M.translation)
        s.v.append(V); s.f += [[i + s.n for i in f] for f in F]; s.m += [mat] * len(F); s.uv += UV; s.n += len(V)
        return s
    def loft(s, rings, mat, cap0=False, cap1=False, wrap=False, M=None, uvs=True, closed=True):
        """Кольца точек против часовой (вид сверху) снизу вверх → наружная поверхность."""
        R = np.asarray(rings, float); k, n = R.shape[:2]; V = R.reshape(-1, 3); F, UV = [], []
        seg = np.linalg.norm(np.roll(R, -1, 1) - R, axis=2); per = seg.sum(1); big = per.max()
        U = np.concatenate([np.zeros((1,)), np.cumsum(seg[per.argmax()])]) if big > 0 else np.zeros(n + 1)
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(R, axis=0), axis=2).mean(1))])
        if wrap: L = np.append(L, L[-1] + np.linalg.norm(R[0] - R[-1], axis=1).mean())
        for i in range(k if wrap else k - 1):
            j = (i + 1) % k
            for a in range(n if closed else n - 1):
                b = (a + 1) % n
                F.append([i * n + a, i * n + b, j * n + b, j * n + a]); UV.append([(U[a], L[i]), (U[a + 1], L[i]), (U[a + 1], L[i + 1]), (U[a], L[i + 1])])
        if cap0: F.append(list(range(n))[::-1]); UV.append(None)
        if cap1: F.append([(k - 1) * n + a for a in range(n)]); UV.append(None)
        UV = [cube_uv(V[f]) if (u is None or not uvs) else u for f, u in zip(F, UV)]
        return s.add(V, F, mat, UV, M)
    def lathe(s, prof, seg, mat, **k):
        """Профиль [(r, z)…]: снаружи снизу вверх, затем можно внутрь вниз."""
        a = np.arange(seg) * 2 * math.pi / seg
        return s.loft([[(max(r, 1e-4) * math.cos(t), max(r, 1e-4) * math.sin(t), z) for t in a] for r, z in prof], mat, **k)
    def tube(s, P, R, seg, mat, cap=True, flat=1.0, M=None, up=(0, 0, 1)):
        """Труба по точкам с радиусами; flat — сплющивание по второй оси."""
        P = np.asarray(P, float); T = unit(np.gradient(P, axis=0)); R = np.broadcast_to(R, (len(P),)); rings = []
        n = np.cross(T[0], up); n = n if np.linalg.norm(n) > .1 else np.cross(T[0], (1, 0, 0)); n = unit(n)
        a = np.arange(seg) * 2 * math.pi / seg
        for p, t, r in zip(P, T, R):
            n = unit(n - t * n.dot(t)); b = np.cross(t, n)
            rings.append(p + r * (np.cos(a)[:, None] * n + np.sin(a)[:, None] * b * flat))
        return s.loft(rings, mat, cap0=cap, cap1=cap, M=M)
    def box(s, size, mat, at=(0, 0, 0), bevel=.004, M=None, rot=None):
        """Брусок с фаской, центр at; V развёртки идёт вдоль длинной стороны (волокна дерева)."""
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts: v.co = Vector([c * d for c, d in zip(v.co, size)])
        if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(size) * .45), segments=1, affect='EDGES')
        bm.normal_update(); V = np.array([v.co for v in bm.verts]); F = [[v.index for v in f.verts] for f in bm.faces]; L = int(np.argmax(size)); UV = []
        for f in bm.faces:
            ax = int(np.argmax(np.abs(f.normal))); o = [i for i in range(3) if i != ax]; vv = L if L in o else o[1]; uu = o[0] if o[1] == vv else o[1]
            UV.append([(v.co[uu], v.co[vv]) for v in f.verts])
        bm.free(); X = Matrix.Translation(at) @ (rot.to_4x4() if rot else Matrix())
        return s.add(V, F, mat, UV, (M @ X) if M else X)

def cube_uv(P):
    """Кубическая проекция грани, метры: x→u, вертикаль→v (как kit.boxUV)."""
    P = np.asarray(P); n = np.zeros(3)
    for i in range(1, len(P) - 1): n += np.cross(P[i] - P[0], P[i + 1] - P[0])
    a = np.abs(n)
    if a[2] >= a[0] and a[2] >= a[1]: return [(p[0], -p[1]) for p in P]
    return [(-p[1], p[2]) for p in P] if a[0] >= a[1] else [(p[0], p[2]) for p in P]

def ngon(r, z, sides=6, chamfer=0.0, phase=0.0):
    """Кольцо правильного многоугольника (r — до вершины); chamfer 0..0.5 — две точки на угол."""
    c = [np.array((math.cos(phase + i * 2 * math.pi / sides) * r, math.sin(phase + i * 2 * math.pi / sides) * r)) for i in range(sides)]; out = []
    for i in range(sides):
        if chamfer <= 0: out.append((*c[i], z)); continue
        out.append((*(c[i] + (c[i - 1] - c[i]) * chamfer), z)); out.append((*(c[i] + (c[(i + 1) % sides] - c[i]) * chamfer), z))
    return out

# ---------- готовый объект ----------
def corner_normals(V, T, angle):
    """Нормали углов треугольников: сглаживание, взвешенное площадью, внутри угла."""
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); un = unit(fn); c = math.cos(math.radians(angle))
    inc = [[] for _ in V]
    for i, t in enumerate(T):
        for a in t: inc[a].append(i)
    N = np.zeros((len(T), 3, 3))
    for i, t in enumerate(T):
        for k, a in enumerate(t):
            j = inc[a]; w = un[j] @ un[i] >= c; N[i, k] = fn[j][w].sum(0)
    return unit(N)

_g = random.Random(5); DIRS = []
for i in range(56):  # косинусная полусфера вокруг +Z
    u, a = (i + .5) / 56, i * 2.399963; DIRS.append((math.sqrt(u) * math.cos(a), math.sqrt(u) * math.sin(a), math.sqrt(1 - u)))
DIRS = np.array(DIRS)
def occlusion(P, N, bvh, dist, ground=True, eps=.002):
    """Доля открытого неба 0..1 для точек с нормалями."""
    out = np.ones(len(P)); cache = {}
    for i, (p, n) in enumerate(zip(P, N)):
        key = (*np.round(p, 4), *np.round(n, 2))
        if key in cache: out[i] = cache[key]; continue
        t = unit(np.cross(n, (0, 0, 1) if abs(n[2]) < .9 else (1, 0, 0))); D = DIRS @ np.array([t, np.cross(n, t), n]); o = Vector(p + n * eps); hit = 0.0
        for d in D:
            h = bvh.ray_cast(o, Vector(d), dist)[3]
            if ground and d[2] < -1e-3: g = max(0, o.z) / -d[2]; h = min(h, g) if h is not None else (g if g < dist else None)
            if h is not None: hit += (1 - h / dist) ** .6
        out[i] = cache[key] = 1 - hit / len(D)
    return out

def make_object(name, V, T, UV, mats, C, props=None, N=None):
    """Записать треугольники в свой меш: UV, цвет на угол, слоты материалов."""
    drop(PRE + name)
    me = bpy.data.meshes.new(PRE + name); me.from_pydata([tuple(v) for v in V], [], [tuple(int(a) for a in t) for t in T])
    names = list(dict.fromkeys(mats))
    for n in names: me.materials.append(material(n))
    me.polygons.foreach_set('material_index', [names.index(m) for m in mats])
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.asarray(UV, float).ravel())
    ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER'); C = np.asarray(C, float).reshape(-1, 3)
    ca.data.foreach_set('color', np.hstack([C, np.ones((len(C), 1))]).ravel()); me.update()
    if N is not None: me.attributes.new('mjg_n', 'FLOAT_VECTOR', 'CORNER').data.foreach_set('vector', np.asarray(N, float).ravel())
    o = bpy.data.objects.new(PRE + name, me); scene().collection.objects.link(o)
    for k, v in (props or {}).items(): o[k] = v
    return o

def finish(name, geo, angle=38, ao=.35, gamma=1.0, ground=True, floor=.42, tone=None, weld=1e-5, noao=('paper',), props=None):
    """Geo → треугольники, сварка, AO в цвет вершин."""
    V = np.vstack(geo.v); key = {}; idx = np.empty(len(V), int); keep = []
    for i, k in enumerate(map(tuple, np.round(V / weld).astype(np.int64))):
        if k not in key: key[k] = len(keep); keep.append(i)
        idx[i] = key[k]
    V = V[keep]; T, UV, M = [], [], []
    for f, u, m in zip(geo.f, geo.uv, geo.m):
        for i in triangulate(V[[idx[a] for a in f]]):
            t = [idx[f[a]] for a in i]
            if len(set(t)) == 3: T.append(t); UV.append([u[a] for a in i]); M.append(m)
    T = np.array(T); area = np.linalg.norm(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), axis=1); ok = area > 1e-10
    T, UV, M = T[ok], [u for u, k in zip(UV, ok) if k], [m for m, k in zip(M, ok) if k]
    N = corner_normals(V, T, angle).reshape(-1, 3); P = V[T].reshape(-1, 3)
    A = occlusion(P, N, BVHTree.FromPolygons([tuple(v) for v in V], T.tolist()), ao, ground)
    C = (floor + (1 - floor) * np.clip(A, 0, 1) ** gamma)[:, None] * np.ones(3)
    mm = np.repeat(np.array(M), 3); C[np.isin(mm, noao)] = 1
    if tone: C = C * tone(P, N, mm)[:, None]
    make_object(name, V, T, UV, M, np.clip(C, 0, 1), {'angle': angle, **(props or {})})
    print(name, 'tris', len(T), 'size', np.round(np.ptp(V, axis=0), 3), 'min', np.round(V.min(0), 3), 'ao', round(float(C.min()), 2), round(float(C.mean()), 2))

def triangulate(P):
    n = len(P)
    if n == 3: return [(0, 1, 2)]
    if n == 4:  # короче диагональ — меньше изломов
        return [(0, 1, 2), (0, 2, 3)] if np.linalg.norm(P[0] - P[2]) <= np.linalg.norm(P[1] - P[3]) + 1e-6 else [(0, 1, 3), (1, 2, 3)]
    from mathutils.geometry import tessellate_polygon
    nr = np.zeros(3)
    for i in range(1, n - 1): nr += np.cross(P[i] - P[0], P[i + 1] - P[0])
    out = []
    for t in tessellate_polygon([[Vector(p) for p in P]]):
        a = np.cross(P[t[1]] - P[t[0]], P[t[2]] - P[t[0]]); out.append(tuple(t) if a.dot(nr) >= 0 else tuple(t)[::-1])
    return out

def decimate(V, F, target):
    """Модификатор Decimate в своей сцене; результат забираем через её depsgraph."""
    drop(PRE + 'tmp'); s = scene(); me = bpy.data.meshes.new(PRE + 'tmp'); me.from_pydata(V.tolist(), [], F.tolist()); me.update()
    o = bpy.data.objects.new(PRE + 'tmp', me); s.collection.objects.link(o)
    m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = target / len(F); m.use_collapse_triangulate = True
    vl = s.view_layers[0]; vl.update(); ev = o.evaluated_get(vl.depsgraph); em = ev.to_mesh()
    v = np.empty(len(em.vertices) * 3); em.vertices.foreach_get('co', v); em.calc_loop_triangles(); t = np.empty(len(em.loop_triangles) * 3, np.int32); em.loop_triangles.foreach_get('vertices', t)
    ev.to_mesh_clear(); drop(PRE + 'tmp'); return v.reshape(-1, 3), t.reshape(-1, 3)

# ---------- GLB ----------
QUANT = np.array((1e4,) * 3 + (120,) * 3 + (2e3,) * 2 + (100,) * 3)  # точность слияния одинаковых вершин
def write_glb(path, names):
    """Минимальный glTF 2.0: +Y вверх, float32 атрибуты, uint16 индексы, материалы только по имени."""
    J = dict(asset=dict(version='2.0', generator='miniJGarden tools/blender'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[], accessors=[], bufferViews=[]); B = bytearray(); mats = []; report = []
    def acc(a, typ, target, mm=False):
        a = np.ascontiguousarray(a); d = a.tobytes(); J['bufferViews'].append(dict(buffer=0, byteOffset=len(B), byteLength=len(d), target=target)); B.extend(d); B.extend(b'\0' * (-len(B) % 4))
        e = dict(bufferView=len(J['bufferViews']) - 1, componentType=5123 if a.dtype == np.uint16 else 5126, count=a.shape[0], type=typ)
        if mm: e.update(min=[float(x) for x in a.min(0)], max=[float(x) for x in a.max(0)])
        J['accessors'].append(e); return len(J['accessors']) - 1
    yup = lambda a: np.stack([a[..., 0], a[..., 2], -a[..., 1]], -1)
    for name in names:
        o = bpy.data.objects[PRE + name]; me = o.data; nt = len(me.polygons)
        V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3); T = np.empty(nt * 3, np.int32); me.loops.foreach_get('vertex_index', T); T = T.reshape(-1, 3)
        UV = np.empty(nt * 6); me.uv_layers['UVMap'].data.foreach_get('uv', UV); C = np.empty(nt * 12); me.color_attributes['Color'].data.foreach_get('color', C); mi = np.empty(nt, np.int32); me.polygons.foreach_get('material_index', mi)
        N = corner_normals(V, T, o['angle'])
        if 'mjg_n' in me.attributes: N = np.empty(nt * 9); me.attributes['mjg_n'].data.foreach_get('vector', N); N = N.reshape(-1, 3, 3)
        full = np.hstack([yup(V[T].reshape(-1, 3)), yup(N.reshape(-1, 3)), UV.reshape(-1, 2) * (1, -1), C.reshape(-1, 4)[:, :3]]).astype(np.float32); prims = []
        for k, m in enumerate(me.materials):
            sel = np.repeat(mi == k, 3)
            if not sel.any(): continue
            _, first, inv = np.unique(np.round(full[sel] * QUANT), axis=0, return_index=True, return_inverse=True); W = full[sel][first]; n = m.name[len(PRE):]
            if n not in mats: mats.append(n); J['materials'].append(dict(name=n))
            prims.append(dict(attributes=dict(POSITION=acc(W[:, :3], 'VEC3', 34962, True), NORMAL=acc(W[:, 3:6], 'VEC3', 34962), TEXCOORD_0=acc(W[:, 6:8], 'VEC2', 34962), COLOR_0=acc(W[:, 8:11], 'VEC3', 34962)), indices=acc(inv.ravel().astype(np.uint16), 'SCALAR', 34963), material=mats.index(n)))
        J['meshes'].append(dict(name=name, primitives=prims)); node = dict(name=name, mesh=len(J['meshes']) - 1); J['nodes'].append(node); J['scenes'][0]['nodes'].append(len(J['nodes']) - 1); report.append(f'{name}:{nt}')
        for i, (x, y, z, r) in enumerate(json.loads(o.get('tips', '[]'))):
            J['nodes'].append(dict(name=f'tip_{name[:1]}{i + 1}', translation=[x, z, -y], scale=[r, r, r])); node.setdefault('children', []).append(len(J['nodes']) - 1)
    J['buffers'] = [dict(byteLength=len(B))]; js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(B)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(B), b'BIN\0') + bytes(B))
    print(path.split('/')[-1], 28 + len(js) + len(B), 'байт;', ' '.join(report))
