// core/env.ts — шина событий, время суток, ветер. Все модули только читают env.
import * as THREE from 'three';
import type { Bus, BusEvent, Env, TimeOfDay } from './types.ts';
import { clamp, damp, smoothstep } from './kit.ts';

type Listener = (data: never) => void;
export function createBus(): Bus {
  const map = new Map<BusEvent, Set<Listener>>();
  return {
    on(type, fn) { let set = map.get(type); if (!set) map.set(type, (set = new Set())); set.add(fn); return () => { set.delete(fn); }; },
    emit(type, ...data) { for (const fn of map.get(type) || []) { try { (fn as (d: unknown) => void)(data[0]); } catch (e) { console.error('[bus ' + type + ']', e); } } },
  };
}

export const TIMES: Record<TimeOfDay, number> = { dawn: 6.6, day: 11, evening: 18.35, night: 22 };
/** Какое время суток показывает час. */
export const periodOf = (hour: number): TimeOfDay => (hour < 4.6 || hour >= 20.3 ? 'night' : hour < 9 ? 'dawn' : hour < 17.3 ? 'day' : 'evening');

export function createEnv(bus: Bus): Env {
  const env: Env = {
    hour: 16.2, targetHour: 16.2, auto: false, dayMinutes: 14, // auto: полный круг за 14 минут
    night: 0,        // 0 день … 1 ночь
    dusk: 0,         // 0…1 пик золотого/синего часа
    lantern: 0,      // 0…1 яркость фонарей (модули сами добавляют задержки по фонарям)
    sunDir: new THREE.Vector3(0.5, 0.7, 0.4), // К солнцу (днём) или к луне (ночью)
    wind: { x: 0.8, z: 0.3, strength: 0.35, gust: 0 }, // strength ~0.1…1; gust — текущий порыв 0…1
    // Общие uniforms для шейдеров листвы, воды, ткани
    uniforms: { uTime: { value: 0 }, uWind: { value: new THREE.Vector3(0.8, 0.3, 0.35) }, uNight: { value: 0 }, uLantern: { value: 0 } },
    setTime(name) { env.auto = false; env.targetHour = TIMES[name]; },
    jump(hour) { env.hour = env.targetHour = hour; },
    update,
  };
  let nextGust = 4, gustT = -1, gustLen = 3, gustPower = 0.6, wasLit = false;

  function update(dt: number, t: number) {
    if (env.auto) { env.hour = (env.hour + (dt * 24) / (env.dayMinutes * 60)) % 24; env.targetHour = env.hour; } else {
      let d = ((env.targetHour - env.hour + 36) % 24) - 12; // кратчайший путь по кругу
      const step = clamp(d * 1.6, -7, 7) * dt;
      env.hour = Math.abs(d) < 0.002 ? env.targetHour : (env.hour + step + 24) % 24;
    }
    const h = env.hour;
    env.night = Math.max(smoothstep(17.9, 20.3, h), 1 - smoothstep(4.6, 6.8, h));
    env.dusk = Math.max(0, 1 - Math.abs(h - 18.4) / 1.9, 1 - Math.abs(h - 6.2) / 1.6);
    env.lantern = Math.max(smoothstep(17.3, 18.25, h), 1 - smoothstep(5.4, 6.4, h));
    const lit = env.lantern > 0.3;
    if (lit !== wasLit) { wasLit = lit; bus.emit(lit ? 'lanterns:on' : 'lanterns:off'); }

    // Солнце идёт с востока (+X) через юг (+Z) на запад (−X); ночью — луна.
    const isSun = h > 5.6 && h < 19.2;
    const a = isSun ? ((h - 5.6) / 13.6) * Math.PI : ((((h - 19.2 + 24) % 24) / 10.4) * 0.6 + 0.2) * Math.PI;
    env.sunDir.set(Math.cos(a), Math.max(0.16, Math.sin(a) * (isSun ? 1.05 : 0.9)), 0.55).normalize();

    // Ветер: спокойный фон и редкие порывы
    nextGust -= dt;
    if (nextGust <= 0 && gustT < 0) { gustT = 0; gustLen = 2.5 + Math.random() * 3; gustPower = 0.35 + Math.random() * 0.65; bus.emit('wind:gust', { power: gustPower }); }
    if (gustT >= 0) { gustT += dt / gustLen; if (gustT >= 1) { gustT = -1; nextGust = 7 + Math.random() * 14; } }
    const g = gustT >= 0 ? Math.sin(gustT * Math.PI) ** 2 * gustPower : 0;
    env.wind.gust = damp(env.wind.gust, g, 4, dt);
    env.wind.strength = 0.22 + 0.08 * Math.sin(t * 0.31) + 0.7 * env.wind.gust;
    env.wind.x = 0.85 + 0.12 * Math.sin(t * 0.11); env.wind.z = 0.35 * Math.sin(t * 0.07);
    env.uniforms.uTime.value = t; env.uniforms.uNight.value = env.night; env.uniforms.uLantern.value = env.lantern;
    env.uniforms.uWind.value.set(env.wind.x, env.wind.z, env.wind.strength);
  }
  return env;
}
