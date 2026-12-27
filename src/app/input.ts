// app/input.ts — указатель: рисование по песку, перенос камней, орбита, щипок, тапы по миру.
import type { InputHost } from './types.ts';
import type { Rig } from './camera.ts';
import type { Ctx, GreenKind, HandTool, PointXZ, Stone, StoneKind, Tool } from '../core/types.ts';
import * as THREE from 'three';
import { SAND, POND, heightAt, pondSDF, rectDist } from '../core/layout.ts';
import { clamp } from '../core/kit.ts';

const drawing = (t: Tool): t is HandTool => t === 'rake5' || t === 'rake3' || t === 'stick' || t === 'smooth';

/** Попадание луча в камень. */
interface StoneHit { st: Stone; point: THREE.Vector3; normal: THREE.Vector3 | null; dist: number }
/** Жест целиком: у каждого режима свои обязательные данные. done — жест отработал, ждём, пока поднимут палец. */
type Gesture =
  | { mode: 'idle' | 'done' | 'orbit' | 'pan' | 'draw' }
  | { mode: 'maybe'; st: Stone; p: PointXZ | null }
  | ({ mode: 'stone' } & Grab)
  | ({ mode: 'twist'; angle: number } & Grab)
  | { mode: 'pinch'; d: number; cx: number; cy: number; a: number };
/** Камень в руке: dx, dz — отступ от пальца; out — за каймой, отпустить значит убрать. */
interface Grab { st: Stone; isNew: boolean; touch: boolean; dx: number; dz: number; out: boolean }
interface Finger { x: number; y: number }
export type Input = ReturnType<typeof createInput>;

export function createInput(ctx: Ctx, rig: Rig, ui: InputHost) {
  const el = ctx.canvas, ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -SAND.y), pt = new THREE.Vector3();
  const ptrs = new Map<number, Finger>(); let gesture: Gesture = { mode: 'idle' }, downAt = 0, moved = 0, lastHover = 0;
  const TOUCH_LIFT = 34, PINCH_MS = 250, PINCH_PX = 14; // камень выше пальца; окно, в котором второй палец означает щипок
  const api = { tool: 'hand' as Tool, stoneKind: 'low' as StoneKind, variant: 0, bushKind: 'moss' as GreenKind, enabled: false, viewOnly: false, held: null as Stone | null, hover: null as PointXZ | null };
  const S = () => ctx.parts.sand!; // ввод включается, когда сад уже собран

  function aim(x: number, y: number) { ndc.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2); ray.setFromCamera(ndc, ctx.camera); }
  /** Точка на плоскости песка или null. */
  function onSand(x: number, y: number, margin = 0): PointXZ | null { aim(x, y); const p = ray.ray.intersectPlane(plane, pt); return p && rectDist(p.x, p.z, SAND) <= margin ? { x: p.x, z: p.z } : null; }
  function anyPlane(x: number, y: number) { aim(x, y); return ray.ray.intersectPlane(plane, pt); }
  /** Закрыта ли точка на расстоянии dist домом или крышей: скрытое от глаз не трогаем. Запас — чтобы не мешал бортик песка. */
  function covered(x: number, y: number, dist: number): boolean {
    const world = ctx.parts.world?.group; if (!world) return false;
    aim(x, y); ray.far = Math.max(0, dist - 0.6); const hit = ray.intersectObject(world, true)[0]; ray.far = Infinity; return !!hit;
  }
  function hitStone(x: number, y: number): StoneHit | null {
    aim(x, y); const h = ray.intersectObject(S().ops.group, true)[0]; if (!h) return null;
    let o: THREE.Object3D | null = h.object; while (o && !o.userData.stone) o = o.parent; return o ? { st: o.userData.stone, point: h.point, normal: h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : null, dist: h.distance } : null;
  }
  /** Что из живого и трогаемого под пальцем. */
  function touchable(x: number, y: number, parts: readonly ('life' | 'props' | 'world' | 'flora' | 'tea')[]) {
    aim(x, y); const targets: THREE.Object3D[] = [];
    for (const k of parts) ctx.parts[k]?.group?.traverse((o) => { if (o.userData.action && o.visible) targets.push(o); });
    return ray.intersectObjects(targets, true)[0];
  }
  function tapWorld(x: number, y: number) {
    const hit = touchable(x, y, ['life', 'props', 'world', 'flora', 'tea']); let object: THREE.Object3D | null = null, point: THREE.Vector3 | null = null;
    if (hit) { object = hit.object; while (object && !object.userData.action) object = object.parent; point = hit.point.clone(); }
    if (!point) { // шагаем лучом до рельефа или воды
      const o = ray.ray.origin, d = ray.ray.direction; let t = Math.max(0, (3 - o.y) / d.y); if (d.y >= -0.01) return;
      for (let i = 0; i < 160; i++, t += 0.12) { const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t; if (py <= (pondSDF(px, pz) < 0 ? POND.waterY : heightAt(px, pz))) { point = new THREE.Vector3(px, py, pz); break; } }
    }
    if (point) ctx.bus.emit('pointer:tap', { point, x: point.x, z: point.z, object });
  }

  /** Камень переходит в руку. p — точка захвата на песке. */
  function takeStone(st: Stone, p: PointXZ, isNew: boolean, touch: boolean) {
    const g: Extract<Gesture, { mode: 'stone' }> = { mode: 'stone', st, isNew, touch, dx: isNew ? 0 : st.x - p.x, dz: isNew ? 0 : st.z - p.z, out: false };
    api.held = st; if (!isNew) S().liftStone(st);
    ui.onHeld(st); gesture = g; return g;
  }
  /** Прервать жест: камень возвращается на место, штрих остаётся (его можно отменить). Возвращает, было ли что вернуть. */
  function cancel(): boolean {
    const was = gesture.mode; gesture = { mode: ptrs.size ? 'done' : 'idle' };
    if (was === 'draw') { S().endStroke(); return false; }
    if (was !== 'stone' && was !== 'twist') return false;
    api.held = null; S().rollback(); ui.onHeld(null); return true;
  }
  function plant(hit: StoneHit | null, p: PointXZ | null) {
    const st = hit?.st || (p && S().ops.near(p.x, p.z, 0.4)), q = hit?.point || (p && new THREE.Vector3(p.x, 0, p.z));
    if (!st || !q) { ui.note('Зелень садят у камня: коснитесь камня или песка рядом с ним.'); return; }
    if (st.bushes.length >= 4) { ui.note('На этом камне зелени уже достаточно.'); return; }
    const px = q.x - st.x, pz = q.z - st.z, c = Math.cos(st.rot), s = Math.sin(st.rot), lx = px * c - pz * s, lz = px * s + pz * c;
    const top = !!hit?.normal && hit.normal.y > 0.55 && q.y > SAND.y + 0.12, k = Math.hypot(lx / st.rx, lz / st.rz), angle = Math.atan2(lz / st.rz, lx / st.rx);
    S().plant(st, api.bushKind, top ? { angle, k: Math.min(k, 0.8), y: Math.max(0, q.y - st.obj.position.y - 0.03), s: 0.62 } : { angle, k: 1.03, y: 0.02 });
  }

  /** Два первых пальца: расстояние, середина, угол. */
  function twoFingers() {
    const [a, b] = [...ptrs.values()] as [Finger, Finger];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, a: Math.atan2(b.y - a.y, b.x - a.x) };
  }
  /** Поворот между двумя углами, −π…π. */
  const turned = (to: number, from: number) => { const da = to - from; return da - Math.round(da / 6.2832) * 6.2832; };

  /** Лёг второй палец: камень в руке поворачиваем, остальное — управление камерой. */
  function secondFinger(e: PointerEvent) {
    // Пальцы легли почти разом — это щипок: случайный штрих или только что созданный камень убираем
    const pinching = e.timeStamp - downAt < PINCH_MS && moved < PINCH_PX, two = twoFingers();
    if (gesture.mode === 'draw') { if (pinching) S().rollback(); else S().endStroke(); }
    if (gesture.mode === 'stone' && !(gesture.isNew && pinching)) { gesture = { ...gesture, mode: 'twist', angle: two.a }; return; }
    if (gesture.mode === 'stone') cancel();
    gesture = { mode: 'pinch', ...two };
  }
  function down(e: PointerEvent) {
    if (!api.enabled) return; ctx.bus.emit('pointer:first'); el.setPointerCapture?.(e.pointerId); e.preventDefault();
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) { secondFinger(e); return; }
    if (ptrs.size > 2) return;
    downAt = e.timeStamp; moved = 0; gesture = { mode: 'orbit' };
    if (e.button === 1 || e.button === 2) { gesture = { mode: e.button === 1 || e.shiftKey ? 'pan' : 'orbit' }; moved = 99; return; }
    if (api.viewOnly || rig.place !== 'garden') return; // созерцание, чай, мостик: только взгляд и касания двора
    const t = api.tool, touch = e.pointerType !== 'mouse'; let hit = hitStone(e.clientX, e.clientY), p = onSand(e.clientX, e.clientY, 0.12);
    if (hit && covered(e.clientX, e.clientY, hit.dist)) hit = null;
    if (p && covered(e.clientX, e.clientY, ctx.camera.position.distanceTo(new THREE.Vector3(p.x, SAND.y, p.z)))) p = null;
    if (hit && (t === 'hand' || t === 'stone')) { gesture = { mode: 'maybe', st: hit.st, p: anyPlane(e.clientX, e.clientY)?.clone() ?? null }; return; }
    if (t === 'bush' && (hit || p)) { gesture = { mode: 'done' }; plant(hit, p); return; }
    if (t === 'ring' && (hit || p)) {
      gesture = { mode: 'done' }; const st = hit?.st || (p && S().ops.near(p.x, p.z, 0.6)); if (!st) { ui.note('Кольца расходятся от камня. Коснитесь любого камня.'); return; }
      const n = S().ringStone(st); ui.note(n >= 9 ? 'Девять колец. Больше уже шторм.' : 'Коснитесь ещё раз, чтобы круги разошлись шире.'); return;
    }
    if (!p) return;
    if (t === 'stone') {
      const st = S().newStone({ kind: api.stoneKind, variant: api.variant, x: p.x, z: p.z, rot: api.stoneKind === 'pebble' || api.stoneKind === 'tall' ? Math.random() * 6.28 : Math.random() - 0.5, scale: 0.88 + Math.random() * 0.24 });
      if (!st) { ui.note('Сорок камней: саду нужен воздух.'); gesture = { mode: 'done' }; return; }
      const g = takeStone(st, p, true, touch); if (touch) moveStone(g, e.clientX, e.clientY); return;
    }
    if (drawing(t)) { S().beginStroke(t, p.x, p.z); gesture = { mode: 'draw' }; }
  }
  const underStone = (g: Grab, x: number, y: number) => anyPlane(x, y - (g.touch ? TOUCH_LIFT : 0));
  function moveStone(g: Grab, x: number, y: number) {
    const p = underStone(g, x, y); if (!p) return;
    g.st.tx = clamp(p.x + g.dx, SAND.x0, SAND.x1); g.st.tz = clamp(p.z + g.dz, SAND.z0, SAND.z1); g.out = rectDist(p.x, p.z, SAND) > 0.9; ui.onHeldMove(g.st, g.out);
  }
  function move(e: PointerEvent) {
    const q = ptrs.get(e.pointerId);
    if (!q) { if (e.pointerType === 'mouse' && e.target === el && performance.now() - lastHover > 60) { lastHover = performance.now(); hover(e.clientX, e.clientY); } return; }
    const dx = e.clientX - q.x, dy = e.clientY - q.y; q.x = e.clientX; q.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
    const g = gesture;
    switch (g.mode) {
      case 'twist': { if (ptrs.size < 2) return; const { a } = twoFingers(); S().turnStone(g.st, -turned(a, g.angle)); g.angle = a; return; }
      case 'pinch': {
        if (ptrs.size < 2) return; const two = twoFingers();
        rig.zoom(clamp(g.d / Math.max(two.d, 20), 0.8, 1.25)); rig.pan(two.cx - g.cx, two.cy - g.cy); rig.twist(turned(two.a, g.a)); Object.assign(g, two); return;
      }
      case 'draw': { const list = e.getCoalescedEvents?.() || [e]; for (const c of list.length ? list : [e]) { const p = anyPlane(c.clientX, c.clientY); if (p) S().tools.move(clamp(p.x, SAND.x0 - 0.3, SAND.x1 + 0.3), clamp(p.z, SAND.z0 - 0.3, SAND.z1 + 0.3)); } return; }
      case 'maybe': if (moved > 9 && g.p) moveStone(takeStone(g.st, g.p, false, false), e.clientX, e.clientY); return;
      case 'stone': moveStone(g, e.clientX, e.clientY); return;
      case 'orbit': if (moved > 5) rig.orbit(dx, dy); return;
      case 'pan': rig.pan(dx, dy); return;
    }
  }
  function up(e: PointerEvent) {
    if (!ptrs.delete(e.pointerId)) return;
    if (e.type === 'pointercancel') { cancel(); return; } // жест прервала система, а не игрок
    const g = gesture;
    if (g.mode === 'twist') { // остался один палец: камень снова тянется за ним, без скачка
      const [q] = ptrs.values(); if (!q) return; const { st, isNew, touch, out } = g, p = underStone(g, q.x, q.y);
      gesture = { mode: 'stone', st, isNew, touch, out, dx: p ? st.tx - p.x : g.dx, dz: p ? st.tz - p.z : g.dz }; return;
    }
    if (g.mode === 'pinch' && ptrs.size) return;
    gesture = { mode: ptrs.size ? 'done' : 'idle' };
    if (g.mode === 'draw') S().endStroke();
    else if (g.mode === 'stone') {
      api.held = null;
      if (g.out) ui.note('Камень вернулся на склад.'); else if (g.isNew) api.variant++;
      if (g.out && g.isNew) S().rollback(); else S().releaseStone(g.st, g.out); // не поставленный камень отменять нечего
      ui.onHeld(null);
    } else if (g.mode === 'maybe') ui.select(g.st);
    else if (g.mode === 'orbit' && moved < 7) { ui.select(null); tapWorld(e.clientX, e.clientY); }
  }
  function hover(x: number, y: number) {
    if (!api.enabled) return; if (api.viewOnly) { el.style.cursor = 'default'; return; } if (rig.place !== 'garden') { el.style.cursor = touchable(x, y, ['tea']) ? 'pointer' : 'grab'; return; } const p = onSand(x, y, 0.05), hit = p && ['hand', 'stone', 'ring', 'bush'].includes(api.tool) ? hitStone(x, y) : null;
    api.hover = p; el.style.cursor = hit ? (api.tool === 'hand' || api.tool === 'stone' ? 'grab' : 'pointer') : p && api.tool !== 'hand' ? 'crosshair' : 'default';
  }
  el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('wheel', (e) => { e.preventDefault(); if (api.enabled) rig.zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 20 : 1), -160, 160) * 0.0011)); }, { passive: false });
  for (const t of ['gesturestart', 'gesturechange']) addEventListener(t, (e) => e.preventDefault(), { passive: false }); // Safari
  return Object.assign(api, { onSand, cancel });
}
