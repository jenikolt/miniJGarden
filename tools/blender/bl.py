"""Клиент Blender MCP (TCP 127.0.0.1:9876). Каждый вызов — отдельная короткая задача.
  python tools/blender/bl.py snapshot before      список чужих датаблоков → qa/blender/before.json
  python tools/blender/bl.py run rocks "build('rock_tall_1')"
  python tools/blender/bl.py build [rocks|props|trees]   собрать модели по одной и записать GLB
  python tools/blender/bl.py clean                удалить только mjg_* и сцену MiniJGarden
"""
import json, os, socket, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)).replace('\\', '/')
ROOT = os.path.dirname(os.path.dirname(HERE)).replace('\\', '/')
QA = ROOT + '/qa/blender'
OUT = QA + '/out.txt'
os.makedirs(QA, exist_ok=True)

def call(code, timeout=60):
    """Выполнить код в Blender; stdout и traceback приходят через файл."""
    if os.path.exists(OUT): os.remove(OUT)
    body = '\n'.join('        ' + l for l in code.splitlines())
    wrap = f'''
def _mjg_task():
    import io, traceback, contextlib
    buf = io.StringIO()
    try:
      with contextlib.redirect_stdout(buf):
        ns = {{'__name__': 'mjg', 'HERE': {HERE!r}, 'ROOT': {ROOT!r}}}
{body}
        buf.write('\\nOK')
    except BaseException:
        buf.write('\\nFAIL\\n' + traceback.format_exc())
    open({OUT!r}, 'w', encoding='utf-8').write(buf.getvalue())
_mjg_task()
'''
    with socket.create_connection(('127.0.0.1', 9876), timeout=timeout) as s:
        s.sendall(json.dumps({'type': 'execute_code', 'params': {'code': wrap}}).encode())
        data = b''
        while True:
            part = s.recv(65536)
            if not part: break
            data += part
            try: reply = json.loads(data); break
            except ValueError: continue
    if not os.path.exists(OUT): raise SystemExit(f'нет ответа из Blender: {data[:800]}')
    text = open(OUT, encoding='utf-8').read()
    if not text.endswith('OK'): print(text); raise SystemExit(1)
    return text[:-3].strip()

def load(*mods):
    return '\n'.join(f"exec(compile(open(ns['HERE'] + '/{m}.py', encoding='utf-8').read(), '{m}.py', 'exec'), ns)" for m in mods)

def run(mod, expr):
    t = time.time(); r = call(load('common', mod) + f"\nexec({expr!r}, ns)")
    print(f'{mod}: {expr} [{time.time() - t:.1f} c] {r}'); return r

SNAP = '''
import bpy, json
d = {}
for k in ('scenes','objects','meshes','materials','collections','images','node_groups','curves','armatures','actions','worlds','lights','cameras','texts'):
    d[k] = sorted((x.name, x.users) for x in getattr(bpy.data, k) if not (x.name.startswith('mjg_') or x.name == 'MiniJGarden'))
d['geo'] = sorted((m.name, len(m.vertices), len(m.polygons)) for m in bpy.data.meshes if not m.name.startswith('mjg_'))
d['xf'] = sorted((o.name, [round(v, 5) for r in o.matrix_world for v in r]) for o in bpy.data.objects if not o.name.startswith('mjg_'))
d['window'] = [w.scene.name for w in bpy.context.window_manager.windows]
d['file'] = bpy.data.filepath
json.dump(d, open(ROOTQ + '/NAME.json', 'w', encoding='utf-8'), ensure_ascii=False)
print({k: len(v) for k, v in d.items()}, d['window'], bpy.app.version_string)
'''

if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'snapshot': print(call(SNAP.replace('ROOTQ', repr(QA)).replace('NAME', sys.argv[2])))
    elif cmd == 'run': run(sys.argv[2], sys.argv[3])
    elif cmd == 'clean': print(call(load('common') + "\nns['clean']()"))
    elif cmd == 'build':
        for mod in sys.argv[2:] or ['rocks', 'props', 'trees']:
            for n in run(mod, "print(' '.join(NAMES))").split(): run(mod, f'build({n!r})')
            run(mod, 'export()')
