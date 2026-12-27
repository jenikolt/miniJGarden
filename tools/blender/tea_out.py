# tea_out.py — запись tea.glb (дерево узлов с пустышками) и предпросмотр: листы и вид из глаз сидящего.
def write_tea(path, nodes):
    """glTF 2.0: +Y вверх, float32, uint16; материалы только по имени; начало узла — Node.at."""
    J = dict(asset=dict(version='2.0', generator='miniJGarden tools/blender'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[], accessors=[], bufferViews=[])
    B = bytearray(); mats = []; tris = 0; yup = lambda a: np.stack([a[..., 0], a[..., 2], -a[..., 1]], -1)
    trim = lambda a, b: np.round(a * 2.0 ** b) / 2.0 ** b + 0.0  # нулевые младшие биты лучше сжимаются
    def acc(a, typ, target, mm=False):
        a = np.ascontiguousarray(a); d = a.tobytes(); J['bufferViews'].append(dict(buffer=0, byteOffset=len(B), byteLength=len(d), target=target)); B.extend(d); B.extend(b'\0' * (-len(B) % 4))
        e = dict(bufferView=len(J['bufferViews']) - 1, componentType=5123 if a.dtype == np.uint16 else 5126, count=a.shape[0], type=typ)
        if mm: e.update(min=[float(x) for x in a.min(0)], max=[float(x) for x in a.max(0)])
        J['accessors'].append(e); return len(J['accessors']) - 1
    def put(n, base):
        nonlocal tris
        i = len(J['nodes']); nd = dict(name=n.name); J['nodes'].append(nd); t = yup(n.at - base)
        if np.abs(t).max() > 1e-7: nd['translation'] = [round(float(x), 5) for x in t]
        if n.mesh:
            o = n.out; tris += len(o['M']); full = np.hstack([trim(yup(o['P'] - n.at), 16), trim(yup(o['N']), 9), trim(o['UV'] * (1, -1), 13), trim(o['C'], 9)] + ([] if o['dP'] is None else [trim(yup(o['dP']), 15), trim(yup(o['dN']), 7)])).astype(np.float32); prims = []
            for m in dict.fromkeys(o['M'].tolist()):
                W = full[np.repeat(o['M'] == m, 3)]; _, first, inv = np.unique(np.round(W[:, :11] * QT), axis=0, return_index=True, return_inverse=True); W = W[first]
                if m not in mats: mats.append(m); J['materials'].append(dict(name=m))
                prims.append(dict(attributes=dict(POSITION=acc(W[:, :3], 'VEC3', 34962, True), NORMAL=acc(W[:, 3:6], 'VEC3', 34962), **({} if m == 'skin' else dict(TEXCOORD_0=acc(W[:, 6:8], 'VEC2', 34962))), COLOR_0=acc(W[:, 8:11], 'VEC3', 34962)),
                                  indices=acc(inv.ravel().astype(np.uint16), 'SCALAR', 34963), material=mats.index(m)))
                if o['dP'] is not None: prims[-1]['targets'] = [dict(POSITION=acc(W[:, 11:14], 'VEC3', 34962, True), NORMAL=acc(W[:, 14:17], 'VEC3', 34962))]
            J['meshes'].append(dict(name=n.name, primitives=prims, **({} if o['dP'] is None else dict(weights=[0], extras=dict(targetNames=['open']))))); nd['mesh'] = len(J['meshes']) - 1
        ch = [put(k, n.at) for k in n.kids]
        for name, p, r in n.empties: J['nodes'].append(dict(name=name, translation=[round(float(x), 5) for x in yup(p - n.at)], scale=[round(r, 5)] * 3)); ch.append(len(J['nodes']) - 1)
        if ch: nd['children'] = ch
        return i
    for n in nodes: J['scenes'][0]['nodes'].append(put(n, n.at))
    J['buffers'] = [dict(byteLength=len(B))]; js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4); size = 28 + len(js) + len(B)
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, size) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(B), b'BIN\0') + bytes(B))
    print(path, f'{size / 1024:.0f} КБ, {len(nodes)} моделей, {tris} треугольников')
QT = np.array((2e5,) * 3 + (90,) * 3 + (5e3,) * 2 + (128,) * 3)

# ---------- предпросмотр: Cycles, цвет вершин × средний цвет материала игры ----------
LOOK = dict(ceramic=('d6cfbe', .28, 0), metal=('7d8a80', .5, .8), gold=('d8ac4e', .38, .95), wood=('966b43', .66, 0), woodDark=('4b3424', .6, 0), bamboo=('b29552', .62, 0),
            cloth=('3a4b6e', .95, 0), plain=('ffffff', .85, 0), rope=('a98f60', .95, 0), red=('a03a28', .5, 0), skin=('d6a184', .55, 0), tatami=('b5ab72', .9, 0), tea=('7f8a2c', .06, 0))
def look(name):
    m = bpy.data.materials.get(PRE + 'v_' + name)
    if m: return m
    m = bpy.data.materials.new(PRE + 'v_' + name); m.use_nodes = True; T = m.node_tree; b = T.nodes['Principled BSDF']; c, r, k = LOOK[name]
    b.inputs['Roughness'].default_value, b.inputs['Metallic'].default_value = r, k; v = T.nodes.new('ShaderNodeVertexColor'); v.layer_name = 'Color'
    x = T.nodes.new('ShaderNodeVectorMath'); x.operation = 'MULTIPLY'; x.inputs[1].default_value = lin(c); T.links.new(v.outputs['Color'], x.inputs[0]); T.links.new(x.outputs[0], b.inputs['Base Color'])
    if name == 'skin': b.inputs['Subsurface Weight'].default_value = .12; b.inputs['Subsurface Radius'].default_value = (.008, .003, .0015); b.inputs['Subsurface Scale'].default_value = 1
    return m

def spawn(n, M=Matrix(), hide=(), wide=False):
    """Узел с детьми → объекты сцены предпросмотра."""
    out = []
    for q in [n, *n.kids]:
        if not q.mesh or q.name in hide: continue
        o = q.out; P = o['P'] + (o['dP'] if wide and o['dP'] is not None else 0); k = len(P); me = bpy.data.meshes.new(PRE + 'v'); me.from_pydata([tuple(v) for v in P], [], [(i, i + 1, i + 2) for i in range(0, k, 3)])
        names = list(dict.fromkeys(o['M'].tolist())); [me.materials.append(look(m)) for m in names]; me.polygons.foreach_set('material_index', [names.index(m) for m in o['M']])
        me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', np.hstack([o['C'], np.ones((k, 1))]).ravel())
        me.polygons.foreach_set('use_smooth', [True] * (k // 3)); me.normals_split_custom_set([tuple(v) for v in o['N'] + (o['dN'] if wide and o['dP'] is not None else 0)]); me.update()
        ob = bpy.data.objects.new(PRE + 'v', me); scene().collection.objects.link(ob); ob.matrix_world = M; out.append(ob)
    return out

def plate(size, at, mat, c):
    g = Node('plate', ground=False); g.geo.box(size, mat, at, .002); g.mesh = flat(g.geo); V, T, UV, M = g.mesh; k = len(T) * 3
    g.out = dict(P=V[T].reshape(-1, 3), N=corner_normals(V, T, 30).reshape(-1, 3), UV=UV.reshape(-1, 2), C=np.ones((k, 3)) * c, M=M, dP=None); return spawn(g)

def shoot(path, cam, w, h, samples=40, sun=(-.5, .55, .75), power=2.6):
    s = scene(); s.render.engine = 'CYCLES'; s.cycles.samples = samples; s.cycles.use_denoising = True; s.cycles.device = 'CPU'; s.view_settings.view_transform = 'AgX'
    W = bpy.data.worlds.new(PRE + 'w'); W.use_nodes = True; W.node_tree.nodes['Background'].inputs[0].default_value = (.72, .80, .92, 1); W.node_tree.nodes['Background'].inputs[1].default_value = .75; s.world = W
    if not bpy.data.objects.get(PRE + 'sun'):
        l = bpy.data.lights.new(PRE + 'sun', 'SUN'); l.energy = power; l.angle = .12; l.color = (1, .9, .76); o = bpy.data.objects.new(PRE + 'sun', l); o.rotation_euler = Vector(sun).to_track_quat('Z', 'Y').to_euler(); s.collection.objects.link(o)
    s.camera = cam; r = s.render; r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, 100; r.image_settings.file_format = 'PNG'; r.filepath = path
    bpy.ops.render.render(write_still=True, scene=s.name); print('снимок', path)

def camera(loc, target, fov=None, ortho=None):
    c = bpy.data.cameras.new(PRE + 'cam'); o = bpy.data.objects.new(PRE + 'cam', c); scene().collection.objects.link(o); c.clip_start = .01; c.sensor_fit = 'VERTICAL'
    if ortho: c.type = 'ORTHO'; c.ortho_scale = ortho
    else: c.angle_y = math.radians(fov)
    o.location = loc; o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); scene().view_layers[0].update(); return o

def sheet(path, nodes, yaws, pitch, px):
    """Строка — модель, столбец — поворот; размер приведён к клетке."""
    cols, rows = len(yaws), len(nodes); p = math.radians(pitch); tilt = Matrix.Rotation(p, 4, 'X')
    for i, n in enumerate(nodes):
        A = np.vstack([q.out['P'] for q in [n, *n.kids] if q.mesh]); c = (A.min(0) + A.max(0)) / 2; k = .86 / max(np.linalg.norm(A - c, axis=1).max() * 2, 1e-6) * 1.12
        for j, y in enumerate(yaws): spawn(n, Matrix.Translation((j, 0, -i)) @ Matrix.Scale(k, 4) @ tilt @ Matrix.Rotation(math.radians(-y), 4, 'Z') @ Matrix.Translation(-Vector(c)))
    plate((cols * 3, .1, rows * 3), (cols / 2 - .5, 1.2, 0), 'plain', .16)
    c = ((cols - 1) / 2, 0, -(rows - 1) / 2); cam = camera((c[0], -10, c[2]), c, ortho=rows); shoot(path, cam, cols * px, rows * px, sun=(-.5, -.75, .8))

# ---------- из глаз сидящего ----------
def W3(x, y, z): return Vector((x, -z, y))
def eye_view(path, kind, done):
    """Столик как в layout.TEA. pot — рука на ручке, pour — наливает, cup — берёт чашку, sip — чашка у рта."""
    for o in list(scene().objects): bpy.data.objects.remove(o)
    if kind in ('close', 'open'):  # хваты вблизи, с двух сторон
        for i, (o, hs) in enumerate([('tea_pot', ['hand_r_pot']), ('tea_cup', ['hand_r_cup']), ('tea_cup', ['hand_l_cup'])]):
            for j, y in enumerate((-20, 90, 200)):
                M = Matrix.Translation((j * .30, 0, -i * .26)) @ Matrix.Rotation(math.radians(24), 4, 'X') @ Matrix.Rotation(math.radians(-y), 4, 'Z')
                for n in [o, *hs]: spawn(done[n], M, hide=('sleeve',), wide=kind == 'open')
        c = (.30, 0, -.24); return shoot(path, camera((.3, -5, -.24), c, ortho=.84), 1500, 1300, sun=(-.5, -.75, .8))
    pot, cup = W3(-6.36, .81, -4.92), W3(-5.98, .81, -5.12); eye = W3(-6.1, 1.28, -5.72)
    c = W3(-6.1, .79, -4.98); plate((1, .62, .04), c, 'woodDark', 1.3); plate((8, 8, .02), W3(-6, .5, -5), 'tatami', .8); rz = lambda d: Matrix.Rotation(math.radians(d), 4, 'Z'); rx = lambda d: Matrix.Rotation(math.radians(d), 4, 'X')
    look_at, fov, tilt = W3(-6.12, .86, -4.95), 50, None
    MP, MC = Matrix.Translation(pot) @ rz(90), Matrix.Translation(cup) @ rz(180); hands = {}
    if kind == 'pour':
        g = Vector((.108, 0, .0595)); tip = Vector((0, -.112, .092)); R = rz(138) @ rx(48); MP = Matrix.Translation(cup + Vector((-.004, 0, .125)) - R @ tip) @ R; hands['hand_r_pot'] = MP
    if kind == 'pot': hands['hand_r_pot'] = MP
    if kind == 'cup': hands['hand_r_cup'] = MC
    if kind == 'sip': MC = Matrix.Translation(eye + Vector((0, -.19, -.125))) @ rz(180) @ rx(30); hands['hand_r_cup'] = hands['hand_l_cup'] = MC; look_at = eye + Vector((0, -1, -.35)); fov = 60
    for n, M in [('tea_pot', MP), ('tea_cup', MC)] + list(hands.items()):
        if n in done: spawn(done[n], M)
    for n, (x, z, r) in dict(tea_tray=(-5.86, -4.80, 8), tea_sweets=(-5.92, -4.80, 20), tea_caddy=(-5.79, -4.76, 0), tea_whisk=(-5.80, -4.84, 0), tea_cloth=(-6.2, -5.14, -12)).items():
        if n in done: spawn(done[n], Matrix.Translation(W3(x, .81 + (.0075 if n in ('tea_sweets', 'tea_caddy', 'tea_whisk') else 0), z)) @ rz(180 + r))
    shoot(path, camera(eye, look_at, fov), 1100, 700, sun=(.5, -.9, .6))

def weigh(nodes):
    """Расход байтов по моделям."""
    for n in nodes:
        k = 0
        for q in [n, *n.kids]:
            if q.mesh: o = q.out; k += len(np.unique(np.round(np.hstack([o['P'], o['N'], o['UV'], o['C']]) * QT), axis=0)) * (44 if o['dP'] is None else 68) + len(o['M']) * 6
        print(f'   {n.name} {k / 1024:.0f} КБ')
