// app/input.js — указатель: рисование по песку, перенос камней, орбита, щипок, тапы по миру.
import * as THREE from 'three';
import { SAND, POND, heightAt, pondSDF, rectDist } from '../core/layout.js';
import { clamp } from '../core/kit.js';

const DRAW = new Set(['rake5', 'rake3', 'stick', 'smooth']);

export function createInput(ctx, rig, ui) {
  const el = ctx.canvas, ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -SAND.y), pt = new THREE.Vector3();
  const ptrs = new Map(); let mode = null, grab = null, downAt = 0, moved = 0, pinch = null, lastHover = 0;
  const api = { tool: 'hand', stoneKind: 'low', variant: 0, bushKind: 'moss', enabled: false, held: null, hover: null };
  const S = () => ctx.parts.sand;

  function aim(x, y) { ndc.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2); ray.setFromCamera(ndc, ctx.camera); }
  /** Точка на плоскости песка или null. */
  function onSand(x, y, margin = 0) { aim(x, y); const p = ray.ray.intersectPlane(plane, pt); return p && rectDist(p.x, p.z, SAND) <= margin ? { x: p.x, z: p.z } : null; }
  function anyPlane(x, y) { aim(x, y); return ray.ray.intersectPlane(plane, pt); }
  /** Первый видимый предмет перед песком: веранда или крыша не должны «просвечивать». */
  function hitStone(x, y) {
    aim(x, y); const h = ray.intersectObject(S().ops.group, true)[0]; if (!h) return null;
    let o = h.object; while (o && !o.userData.stone) o = o.parent; return o ? { st: o.userData.stone, point: h.point, normal: h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : null, dist: h.distance } : null;
  }
  function tapWorld(x, y) {
    aim(x, y); const targets = [];
    for (const k of ['life', 'props', 'world', 'flora']) ctx.parts[k]?.group?.traverse((o) => { if (o.userData.action && o.visible) targets.push(o); });
    const hit = ray.intersectObjects(targets, true)[0]; let object = null, point = null;
    if (hit) { object = hit.object; while (object && !object.userData.action) object = object.parent; point = hit.point.clone(); }
    if (!point) { // шагаем лучом до рельефа или воды
      const o = ray.ray.origin, d = ray.ray.direction; let t = Math.max(0, (3 - o.y) / d.y); if (d.y >= -0.01) return;
      for (let i = 0; i < 160; i++, t += 0.12) { const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t; if (py <= (pondSDF(px, pz) < 0 ? POND.waterY : heightAt(px, pz))) { point = new THREE.Vector3(px, py, pz); break; } }
    }
    if (point) ctx.bus.emit('pointer:tap', { point, x: point.x, z: point.z, object });
  }

  function startStone(st, p, isNew, id) {
    mode = 'stone'; grab = { st, isNew, dx: isNew ? 0 : st.x - p.x, dz: isNew ? 0 : st.z - p.z, id };
    api.held = st; if (!isNew) S().ops.lift(st); else ctx.bus.emit('stone:lift', { size: st.size, x: p.x, z: p.z, id: st.id }); ui.onHeld(st, isNew);
  }
  function plant(hit, p) {
    const st = hit?.st || (p && S().ops.near(p.x, p.z, 0.4)); if (!st) { ui.note('Зелень садят у камня: коснитесь камня или песка рядом с ним.'); return; }
    if (st.bushes.length >= 4) { ui.note('На этом камне зелени уже достаточно.'); return; }
    const q = hit?.point || new THREE.Vector3(p.x, 0, p.z), px = q.x - st.x, pz = q.z - st.z, c = Math.cos(st.rot), s = Math.sin(st.rot), lx = px * c - pz * s, lz = px * s + pz * c;
    const top = hit && hit.normal?.y > 0.55 && q.y > SAND.y + 0.12, k = Math.hypot(lx / st.rx, lz / st.rz), angle = Math.atan2(lz / st.rz, lx / st.rx);
    S().checkpoint(); S().ops.addBush(st, api.bushKind, top ? { angle, k: Math.min(k, 0.8), y: Math.max(0, q.y - st.obj.position.y - 0.03), s: 0.62, fresh: true } : { angle, k: 1.03, y: 0.02, fresh: true });
    S().touch(); ctx.bus.emit('bush:place', { kind: api.bushKind, x: q.x, z: q.z, stoneId: st.id });
  }

  function down(e) {
    if (!api.enabled) return; ctx.bus.emit('pointer:first'); el.setPointerCapture?.(e.pointerId); e.preventDefault();
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); ui.onPointer?.();
    if (ptrs.size === 2) { // второй палец: прервать действие, перейти к камере
      if (mode === 'draw') { S().tools.end(); if (performance.now() - downAt < 220) S().undo(); }
      const [a, b] = [...ptrs.values()]; const wasStone = mode === 'stone' || mode === 'twist'; mode = wasStone ? 'twist' : 'pinch'; // камень в руке: второй палец его поворачивает
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, a: Math.atan2(b.y - a.y, b.x - a.x) }; return;
    }
    if (ptrs.size > 2) return;
    downAt = performance.now(); moved = 0; mode = 'orbit'; grab = null;
    if (e.button === 1 || e.button === 2) { mode = e.button === 1 || e.shiftKey ? 'pan' : 'orbit'; moved = 99; return; }
    const t = api.tool, touch = e.pointerType !== 'mouse', hit = hitStone(e.clientX, e.clientY), p = onSand(e.clientX, e.clientY, 0.12);
    if (hit && (t === 'hand' || t === 'stone')) { mode = 'maybe'; grab = { st: hit.st, p: anyPlane(e.clientX, e.clientY)?.clone() }; return; }
    if (t === 'bush' && (hit || p)) { mode = 'done'; plant(hit, p); return; }
    if (t === 'ring' && (hit || p)) {
      mode = 'done'; const st = hit?.st || S().ops.near(p.x, p.z, 0.6); if (!st) { ui.note('Кольца расходятся от камня. Коснитесь любого камня.'); return; }
      S().checkpoint(); const n = S().tools.ring(st); S().touch(); ui.note(n >= 9 ? 'Девять колец. Больше уже шторм.' : 'Коснитесь ещё раз, чтобы круги разошлись шире.'); return;
    }
    if (!p) return;
    if (t === 'stone') {
      S().checkpoint(); const st = S().ops.add({ kind: api.stoneKind, variant: api.variant, x: p.x, z: p.z, rot: api.stoneKind === 'pebble' || api.stoneKind === 'tall' ? Math.random() * 6.28 : Math.random() - 0.5, scale: 0.88 + Math.random() * 0.24 }, true);
      if (!st) { ui.note('Сорок камней: саду нужен воздух.'); mode = 'done'; return; }
      startStone(st, p, true, e.pointerId); grab.touch = touch; if (touch) moveStone(e.clientX, e.clientY); return;
    }
    if (DRAW.has(t)) { S().checkpoint(); S().tools.begin(t, p.x, p.z); mode = 'draw'; }
  }
  function moveStone(x, y) { const p = anyPlane(x, y - (grab.touch ? 34 : 0)); if (!p) return; grab.st.tx = clamp(p.x + grab.dx, SAND.x0, SAND.x1); grab.st.tz = clamp(p.z + grab.dz, SAND.z0, SAND.z1); grab.out = rectDist(p.x, p.z, SAND) > 0.9; ui.onHeldMove(grab.st, grab.out); }
  function move(e) {
    const q = ptrs.get(e.pointerId);
    if (!q) { if (e.pointerType === 'mouse' && e.target === el && performance.now() - lastHover > 60) { lastHover = performance.now(); hover(e.clientX, e.clientY); } return; }
    const dx = e.clientX - q.x, dy = e.clientY - q.y; q.x = e.clientX; q.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
    if (mode === 'twist' && ptrs.size >= 2) { const [a, b] = [...ptrs.values()], an = Math.atan2(b.y - a.y, b.x - a.x); let da = an - pinch.a; da -= Math.round(da / 6.2832) * 6.2832; grab.st.rot -= da; pinch.a = an; return; }
    if (mode === 'pinch' && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, an = Math.atan2(b.y - a.y, b.x - a.x);
      rig.zoom(clamp(pinch.d / Math.max(d, 20), 0.8, 1.25)); rig.pan(cx - pinch.cx, cy - pinch.cy); let da = an - pinch.a; da -= Math.round(da / 6.2832) * 6.2832; rig.twist(da); pinch = { d, cx, cy, a: an }; return;
    }
    if (mode === 'draw') { const list = e.getCoalescedEvents?.() || [e]; for (const c of list.length ? list : [e]) { const p = anyPlane(c.clientX, c.clientY); if (p) S().tools.move(clamp(p.x, SAND.x0 - 0.3, SAND.x1 + 0.3), clamp(p.z, SAND.z0 - 0.3, SAND.z1 + 0.3)); } return; }
    if (mode === 'maybe' && moved > 9 && grab.p) { S().checkpoint(); const { st, p } = grab; startStone(st, p, false, e.pointerId); }
    if (mode === 'stone') moveStone(e.clientX, e.clientY);
    else if (mode === 'orbit' && moved > 5) rig.orbit(dx, dy); else if (mode === 'pan') rig.pan(dx, dy);
  }
  function up(e) {
    if (!ptrs.delete(e.pointerId)) return;
    if (mode === 'twist') { if (ptrs.size) return; mode = 'stone'; }
    if (mode === 'pinch') { if (ptrs.size === 0) mode = null; return; }
    if (mode === 'draw') { S().tools.end(); S().touch(); ui.onStroke?.(api.tool); }
    if (mode === 'stone') {
      if (grab.out) { S().ops.remove(grab.st); ctx.bus.emit('stone:remove', { id: grab.st.id }); ui.note('Камень вернулся на склад.'); } else { S().ops.drop(grab.st); if (grab.isNew) api.variant++; }
      api.held = null; ui.onHeld(null); S().touch();
    }
    if (mode === 'maybe') ui.select(grab.st);
    else if (mode === 'orbit' && moved < 7 && e.type !== 'pointercancel') { ui.select(null); tapWorld(e.clientX, e.clientY); }
    mode = null; grab = null;
  }
  function hover(x, y) {
    if (!api.enabled) return; const p = onSand(x, y, 0.05), hit = p && ['hand', 'stone', 'ring', 'bush'].includes(api.tool) ? hitStone(x, y) : null;
    api.hover = p; el.style.cursor = hit ? (api.tool === 'hand' || api.tool === 'stone' ? 'grab' : 'pointer') : p && api.tool !== 'hand' ? 'crosshair' : 'default';
  }
  el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('wheel', (e) => { e.preventDefault(); if (api.enabled) rig.zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 20 : 1), -160, 160) * 0.0011)); }, { passive: false });
  for (const t of ['gesturestart', 'gesturechange']) addEventListener(t, (e) => e.preventDefault(), { passive: false }); // Safari
  api.onSand = onSand; return api;
}
