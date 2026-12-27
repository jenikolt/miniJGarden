# tea_build.py — фоновая сборка assets/models/tea.glb (через run.sh, Blender без окна).
#   sh tools/blender/run.sh tea                                           собрать всё и записать GLB
#   sh tools/blender/run.sh tea --only=tea_pot --sheet=pot --yaw=20,160   лист qa/tmp/model/pot.png, GLB не пишется
#   --view=pot|cup|sip — вид из глаз сидящего с руками; --pitch=20 --px=520 — вид листа; --yaw 0 — в лицо (+Z)
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__)).replace('\\', '/')
ROOT = os.path.dirname(os.path.dirname(HERE)).replace('\\', '/')
FILES = ['common', 'tea_kit', 'tea_out', 'tea_ware', 'tea_table', 'tea_hands']


def main(argv):
    sys.stdout.reconfigure(encoding='utf-8')
    opt = dict(a[2:].split('=', 1) if '=' in a else (a[2:], '1') for a in argv if a.startswith('--'))
    g = {'__name__': 'mjg', 'HERE': HERE, 'ROOT': ROOT}
    t = time.time()
    for f in FILES:
        path = f'{HERE}/{f}.py'
        if os.path.exists(path):
            exec(compile(open(path, encoding='utf-8').read(), f + '.py', 'exec'), g)
    only = opt['only'].split(',') if 'only' in opt else None
    names = [n for n in g['REG'] if not only or n in only]
    done = {n: g['bake_all'](g['REG'][n]()) for n in names}
    out = ROOT + '/qa/tmp/model'
    os.makedirs(out, exist_ok=True)
    if 'sheet' in opt and 'view' not in opt:
        yaws = [float(y) for y in opt.get('yaw', '30,200').split(',')]
        g['sheet'](f"{out}/{opt['sheet']}.png", list(done.values()), yaws, float(opt.get('pitch', 22)), int(opt.get('px', 520)))
    if 'view' in opt:
        for v in opt['view'].split(','):
            g['eye_view'](f"{out}/{opt.get('sheet', 'eye')}_{v}.png", v, done)
    if not only:
        g['weigh'](done.values())
        g['write_tea'](ROOT + '/assets/models/tea.glb', list(done.values()))
    print(f'готово за {time.time() - t:.1f} с')


main(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
