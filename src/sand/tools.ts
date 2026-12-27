// sand/tools.ts — инструменты: ленивый ход грабель за рукой, обход камней, кольца, узор на весь сад.
import type { Ctx, HandTool, Pattern, RakeSource, Stone, Vec2 } from '../core/types.ts';
import * as THREE from 'three';
import { SAND } from '../core/layout.ts';
import { Batch, box, cyl, mat4, clamp, damp } from '../core/kit.ts';
import type { Dust } from './surface.ts';
import type { Stones } from './stones.ts';
import { SandField, TINE } from './field.ts';

/** Головка инструмента в руке игрока. hx, hz — куда тянет рука; len — путь штриха, м. */
interface Head { tool: HandTool; active: boolean; x: number; z: number; hx: number; hz: number; dir: Vec2 | null; yaw: number; speed: number; cap: number; len: number }
/** Анимированные узоры: весь сад полосой или кольца вокруг камня. */
interface WholeJob { type: 'whole'; source: RakeSource; pattern: Pattern; angle: number; x: number; rings: boolean; time: number }
interface RingJob { type: 'ring'; source: RakeSource; st: Stone; a: number; start: number; n: number; others: Stone[]; time: number }

export function createTools(ctx: Ctx, field: SandField, stones: Stones, dust: Dust) {
  const group = new THREE.Group(); group.name = 'tools';
  const heads: Partial<Record<HandTool, THREE.Group>> = {};
  function head(tool: HandTool): THREE.Group { // −Z — направление движения, ручка уходит назад и вверх к игроку
    const made = heads[tool]; if (made) return made;
    const b = new Batch(ctx.mats), long = 1.45;
    if (tool === 'stick') b.add(cyl(0.017, 0.007, 0.62, 8), 'bamboo', mat4(0, 0.27, 0.13, 0.45));
    else {
      const n = tool === 'rake3' ? 3 : 5, w = tool === 'smooth' ? 0.78 : n * TINE, y = tool === 'smooth' ? 0.05 : 0.085;
      b.add(box(w, tool === 'smooth' ? 0.1 : 0.055, 0.045, 0.008), 'wood', mat4(0, y, 0));
      if (tool !== 'smooth') for (let i = 0; i < n; i++) b.add(cyl(0.017, 0.006, 0.1, 6), 'woodDark', mat4((i - (n - 1) / 2) * TINE, 0.035, 0));
      b.add(cyl(0.016, 0.019, long, 8), 'bamboo', mat4(0, y + (long / 2) * Math.sin(0.62), (long / 2) * Math.cos(0.62), Math.PI / 2 - 0.62));
      b.add(cyl(0.024, 0.024, 0.07, 8), 'rope', mat4(0, y + 0.035, 0.05, Math.PI / 2 - 0.62));
    }
    const g = b.build({ name: 'head-' + tool }); g.visible = false; group.add(g); return (heads[tool] = g);
  }
  const s: Head = { tool: 'rake5', active: false, x: 0, z: 0, hx: 0, hz: 0, dir: null, yaw: 0, speed: 0, cap: 0, len: 0 };
  const auto: { x: number; z: number; dir: Vec2 | null } = { x: 0, z: 0, dir: null }; // положение граблей в автоматическом узоре: с рукой игрока не смешиваем
  const jobs: (WholeJob | RingJob)[] = []; // анимированные узоры

  function avoid(r: number) { // головка скользит вдоль камней, поэтому борозды сами огибают их
    for (const st of stones.list) {
      if (st.y > 0.1) continue; const need = st.r + r; let dx = s.x - st.x, dz = s.z - st.z; const d = Math.hypot(dx, dz);
      if (d < need) { if (d < 1e-3) { dx = 1; dz = 0; } const k = need / (d || 1); s.x = st.x + dx * k; s.z = st.z + dz * k; }
    }
  }
  const lead = (t: HandTool) => (t === 'stick' ? 0.045 : 0.2);
  const clampBed = (r: number) => { s.x = clamp(s.x, SAND.x0 + r, SAND.x1 - r); s.z = clamp(s.z, SAND.z0 + r, SAND.z1 - r); };

  function begin(tool: HandTool, x: number, z: number) { head(tool); Object.assign(s, { tool, active: true, x, z, hx: x, hz: z, dir: null, speed: 0, cap: 0, len: 0 }); avoid(tool === 'stick' ? 0.03 : SandField.halfWidth(tool) * 0.92); clampBed(0.05); }
  function move(x: number, z: number) { s.hx = x; s.hz = z; }
  /** Закончить штрих; возвращает пройденный путь, м. */
  function end() { if (!s.active) return 0; s.active = false; ctx.bus.emit('sand:end', { tool: s.tool, source: 'hand', length: s.len }); return s.len; }
  function abort() { if (s.active) { s.active = false; ctx.bus.emit('sand:end', { tool: s.tool, source: 'undo', length: 0 }); } }

  function advance(dt: number) {
    const L = lead(s.tool), r = s.tool === 'stick' ? 0.03 : SandField.halfWidth(s.tool) * 0.92; let moved = 0;
    for (let q = 0; q < 14; q++) { // мелкие шаги держат кривую гладкой при любом FPS
      const dx = s.hx - s.x, dz = s.hz - s.z, d = Math.hypot(dx, dz); if (d <= L + 0.004) break;
      const step = Math.min(d - L, 0.07), ox = s.x, oz = s.z; s.x += (dx / d) * step; s.z += (dz / d) * step; avoid(r); clampBed(0.05);
      const mx = s.x - ox, mz = s.z - oz, m = Math.hypot(mx, mz); if (m < 0.0025) break;
      field.stroke(s.tool, ox, oz, s.x, s.z, s.dir); s.dir = [mx / m, mz / m]; moved += m;
    }
    s.speed = damp(s.speed, moved / Math.max(dt, 0.001), 12, dt); s.cap += moved; s.len += moved;
    if (s.cap > 0.16) { s.cap = 0; dust.puff(s.x, s.z, 2, 0.14, r * 0.7); }
    if (s.speed > 0.02) ctx.bus.emit('sand:rake', { speed: s.speed, tool: s.tool, source: 'hand', x: s.x, z: s.z });
  }
  function ringOthers(st: Stone) { return stones.list.filter((o) => o !== st && o.ringN && o.y < 0.1 && Math.hypot(o.x - st.x, o.z - st.z) < o.r + st.r + 14 * TINE); }
  /** Кольца вокруг камня; каждый повтор добавляет два. */
  function ring(st: Stone, n?: number): number {
    const same = st.ringN && Math.hypot(st.x - (st.ringX ?? 99), st.z - (st.ringZ ?? 99)) < 0.03;
    st.ringN = n ?? (same ? Math.min(9, st.ringN + 2) : 3); st.ringX = st.x; st.ringZ = st.z;
    jobs.push({ type: 'ring', source: 'ring', st, a: 0, start: Math.random() * 6.28, n: st.ringN, others: ringOthers(st), time: 0.9 + st.ringN * 0.16 + st.r }); return st.ringN;
  }
  /** Узор на весь сад, затем кольца у камней. source — кто попросил: whole | preset | start | reset. */
  function whole(type: Pattern, angle = 0, { rings = true, source = 'whole' }: { rings?: boolean; source?: RakeSource } = {}) {
    jobs.length = 0; jobs.push({ type: 'whole', source, pattern: type, angle, x: SAND.x0, rings: rings && type !== 'none', time: type === 'none' ? 1.3 : 2.4 });
  }
  function runJobs(dt: number): boolean {
    const j = jobs[0]; if (!j) return false;
    if (j.type === 'whole') {
      const x0 = j.x, tool = j.pattern === 'none' ? 'smooth' : 'rake5', x1 = Math.min(SAND.x1, j.x + (SAND.w / j.time) * dt); field.pattern(j.pattern, j.angle, j.x - 0.02, x1); j.x = x1;
      ctx.bus.emit('sand:rake', { speed: 1.4, tool, source: j.source, x: x1, z: SAND.cz });
      for (const st of stones.list) if (st.x + st.r > x0 && st.x - st.r < x1) field.imprint(st, 0.05);
      if (x1 >= SAND.x1) {
        jobs.shift(); if (j.rings) { const big = stones.list.filter((q) => q.kind !== 'pebble'); big.forEach((st) => { st.ringN = 0; }); big.forEach((st) => { st.ringN = st.size > 0.7 ? 4 : 3; st.ringX = st.x; st.ringZ = st.z; }); big.forEach((st) => jobs.push({ type: 'ring', source: j.source, st, a: 0, start: 1, n: st.ringN, others: ringOthers(st), time: 0.55 })); } else stones.list.forEach((st) => { st.ringN = 0; });
        if (!jobs.length) ctx.bus.emit('sand:end', { tool, source: j.source });
      }
    } else {
      if (!stones.list.includes(j.st)) { jobs.shift(); if (!jobs.length) ctx.bus.emit('sand:end', { tool: 'ring', source: j.source }); return true; }
      const a = Math.min(Math.PI * 2, j.a + ((Math.PI * 2) / j.time) * dt); field.rings(j.st, j.n, j.start + j.a - 0.03, j.start + a, j.others); j.a = a;
      const q = j.start + a, r = j.st.r + (j.n * TINE) / 2; auto.x = j.st.x + Math.cos(q) * r; auto.z = j.st.z + Math.sin(q) * r; auto.dir = [-Math.sin(q), Math.cos(q)];
      ctx.bus.emit('sand:rake', { speed: 1, tool: 'ring', source: j.source, x: auto.x, z: auto.z });
      if (a >= Math.PI * 2) { jobs.shift(); if (!jobs.length) ctx.bus.emit('sand:end', { tool: 'ring', source: j.source }); }
    }
    return true;
  }
  /** Доиграть автоматический узор сразу. */
  function finish() { while (jobs.length) runJobs(1e3); }
  function update(dt: number) {
    if (s.active) advance(dt);
    const busy = runJobs(dt), show = s.active ? s.tool : jobs[0]?.type === 'ring' ? 'rake3' : null;
    const at = s.active || !jobs.length ? s : auto;
    if (show) head(show);
    for (const [k, g] of Object.entries(heads) as [HandTool, THREE.Group][]) {
      const on = k === show; if (!on && !g.visible) continue;
      g.userData.a = damp(g.userData.a || 0, on ? 1 : 0, 10, dt); g.visible = on || g.userData.a > 0.02;
      if (on) {
        // Ручка смотрит против хода; без хода — к камере
        const want = at.dir ? Math.atan2(-at.dir[0], -at.dir[1]) : Math.atan2(ctx.camera.position.x - at.x, ctx.camera.position.z - at.z);
        let d = want - s.yaw; d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2; s.yaw += d * (1 - Math.exp(-(k === 'stick' ? 5 : 16) * dt));
        g.position.x = at.x; g.position.z = at.z; g.rotation.y = s.yaw;
      }
      g.position.y = SAND.y - 0.012 + (1 - g.userData.a) * 0.25; g.scale.setScalar(0.6 + 0.4 * g.userData.a); ctx.shadowsDirty = true;
    }
    return s.active || busy;
  }
  return { group, begin, move, end, abort, finish, ring, whole, update, state: s, busy: () => jobs.length > 0, cancel: () => { jobs.length = 0; } };
}
