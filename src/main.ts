// main.ts — сборка сцены, цикл кадра, бюджет CPU/GPU.
import * as THREE from 'three';
import type { Ctx, PartKey, Part, Parts } from './core/types.ts';
import * as layout from './core/layout.ts';
import { createBus, createEnv } from './core/env.ts';
import { loadModels } from './core/models.ts';
import { createMaterials } from './art/materials.ts';
import { createSky } from './art/sky.ts';
import { createWorld } from './world/index.ts';
import { createFlora } from './decor/flora/index.ts';
import { createProps } from './decor/props/index.ts';
import { createLife } from './life/index.ts';
import { createTea } from './tea/index.ts';
import { createSand } from './sand/index.ts';
import { createAudio } from './audio/index.ts';
import { createGame } from './game/index.ts';
import { createApp } from './app/index.ts';

const params = new URLSearchParams(location.search);
const QA = params.has('qa'); // без rAF: кадры двигает тест
const mobile = matchMedia('(pointer: coarse)').matches || params.has('mobile');
const tick = () => new Promise((r) => setTimeout(r, 0));

async function boot() {
  const canvas = document.getElementById('stage') as HTMLCanvasElement;
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: !(mobile && devicePixelRatio > 2.5), powerPreference: 'high-performance', preserveDrawingBuffer: QA }); } catch (e) { throw new Error('Не удалось запустить WebGL: ' + (e instanceof Error ? e.message : e)); }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // тени обновляются по расписанию, см. frame()
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.4, 700);
  camera.position.set(8.5, 9.5, 18.5); camera.lookAt(-0.5, 0.2, 0);

  const bus = createBus();
  const ctx = { // краски, модели и приложение добавляются ниже, до первой части, которой они нужны
    THREE, scene, camera, renderer, canvas, bus, layout, env: createEnv(bus), QA,
    quality: { mobile, tier: +(params.get('tier') ?? (mobile ? 1 : 2)), shadowSize: mobile ? 1024 : 2048, density: mobile ? 0.6 : 1 },
    shadowsDirty: true, parts: {},
  } as Partial<Ctx> as Ctx;
  const progress = (v: number, label: string) => bus.emit('boot:progress', { value: v, label });
  if (params.has('hour')) ctx.env.jump(Number(params.get('hour')));
  ctx.env.update(0, 0);

  const parts: { key: PartKey; p: Part; fails: number; told?: boolean }[] = [], timing: Partial<Record<PartKey, number>> = {};
  // Без песка и правил игры нет; растения, реквизит, живность и звук — украшение: их сбой не мешает войти
  const REQUIRED = new Set<PartKey>(['mats', 'sky', 'world', 'sand', 'game']), FAILS_MAX = 5;
  const add = async <K extends PartKey>(key: K, make: (c: Ctx) => Parts[K] & Part, v: number, label: string) => {
    progress(v, label); await tick();
    const t0 = performance.now();
    try { const p = make(ctx); ctx.parts[key] = p; parts.push({ key, p, fails: 0 }); if (p.group) scene.add(p.group); } catch (e) { console.error('[' + key + ']', e); if (REQUIRED.has(key)) throw e; }
    timing[key] = Math.round(performance.now() - t0);
  };
  const app = createApp(ctx); ctx.app = app; // интерфейс загрузки виден сразу
  await add('mats', (c) => (c.mats = createMaterials(c)), 0.05, 'Готовим краски');
  await ctx.mats?.ready;
  try { ctx.models = await loadModels(ctx.mats); } catch (e) { console.error(e); ctx.models = { has: () => false, get: () => null, names: () => [] }; }
  await add('sky', createSky, 0.2, 'Открываем небо');
  await add('world', createWorld, 0.3, 'Ставим дом и ограду');
  await add('sand', createSand, 0.5, 'Просеиваем песок');
  await add('flora', createFlora, 0.6, 'Сажаем сосну и мох');
  await add('props', createProps, 0.75, 'Развешиваем фонарики');
  await add('life', createLife, 0.85, 'Выпускаем карпов');
  await add('tea', createTea, 0.88, 'Греем чайник');
  await add('audio', createAudio, 0.92, 'Слушаем воду');
  await add('game', createGame, 0.95, 'Вспоминаем правила');
  await app.start?.(); // сохранённый сад должен быть на месте до «Готово»

  // ---- размер и адаптивное разрешение ----
  let dpr = Math.min(devicePixelRatio || 1, mobile ? 1.75 : 2), scale = 1;
  const resize = () => { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(dpr * scale); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); app.resize?.(w, h); };
  addEventListener('resize', resize); resize();

  // ---- кадр ----
  let time = 0, shadowT = 0, lastHour = -1;
  const stats = { cpu: 0, frames: 0 };
  function frame(dt: number) {
    time += dt;
    const c0 = performance.now();
    ctx.env.update(dt, time);
    app.update?.(dt, time);
    for (const part of parts) {
      if (part.fails >= FAILS_MAX && !REQUIRED.has(part.key)) continue; // необязательная часть сломалась насовсем: замирает
      try { part.p.update?.(dt, time); part.fails = 0; } catch (e) {
        if (!part.fails++ && !part.told) { part.told = true; console.error('[update ' + part.key + ']', e); }
        if (part.fails === FAILS_MAX && REQUIRED.has(part.key)) bus.emit('part:broken', { key: part.key });
      }
    }
    shadowT -= dt;
    if (ctx.shadowsDirty || shadowT <= 0 || Math.abs(ctx.env.hour - lastHour) > 0.05) { renderer.shadowMap.needsUpdate = true; ctx.shadowsDirty = false; shadowT = ctx.env.wind.gust > 0.1 && !mobile ? 0.1 : 0.4; lastHour = ctx.env.hour; }
    renderer.render(scene, camera);
    stats.cpu = stats.cpu * 0.95 + (performance.now() - c0) * 0.05; stats.frames++;
  }
  let last = 0, slow = 0, fast = 0, activeUntil = 0;
  const poke = () => { activeUntil = performance.now() + 2500; };
  for (const e of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchmove']) addEventListener(e, poke, { passive: true });
  ctx.poke = poke;
  function loop(now: number) {
    requestAnimationFrame(loop);
    if (document.hidden) { last = now; return; }
    const minStep = now < activeUntil ? 1000 / 62 : 1000 / 31; // покой — 30 к/с, действие — до 60
    if (now - last < minStep - 1.5) return;
    const raw = (now - last) / 1000; last = now;
    frame(Math.min(raw, 0.06));
    if (now < activeUntil && raw < 0.2) { // разрешение падает при просадке и возвращается
      if (raw > 0.026) { slow++; fast = 0; } else { fast++; slow = Math.max(0, slow - 1); }
      if (slow > 45 && scale > 0.6) { scale -= 0.15; slow = 0; resize(); }
      if (fast > 900 && scale < 1) { scale = Math.min(1, scale + 0.1); fast = 0; resize(); }
    }
  }
  Object.assign(window, { __garden: { ctx, THREE, stats, timing, step(dt = 1 / 30, n = 1) { for (let i = 0; i < n; i++) frame(dt); return { ...renderer.info.render, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries }; } } }); // окно для проверок
  frame(0.016);
  progress(1, 'Готово'); bus.emit('boot:ready');
  document.body.dataset.ready = 'true';
  if (!QA) requestAnimationFrame(loop);
}
boot().catch((e) => { console.error(e); document.body.dataset.ready = 'error'; const n = document.getElementById('bootLabel'); const why = e instanceof Error ? e.message : String(e); if (n) n.textContent = /WebGL/.test(why) ? why : 'Двор не открылся. Перезагрузите страницу. Причина: ' + why; });
