// tea/index.ts — чаепитие: чайник, чашка, струя, пар и руки. Черновик: состояния без моделей.
import * as THREE from 'three';
import type { Ctx, TeaPart, TeaPhase } from '../core/types.ts';
import { TEA } from '../core/layout.ts';

export function createTea(ctx: Ctx): TeaPart {
  const group = new THREE.Group(); group.name = 'tea';
  let phase: TeaPhase = 'empty', level = 0, t = 0, active = false;
  const at = { x: TEA.cup.x, y: TEA.table.y + 0.05, z: TEA.cup.z };
  const set = (p: TeaPhase) => { phase = p; ctx.bus.emit('tea:state', { phase, level }); };
  const next = () => {
    if (!active || phase === 'pouring' || phase === 'sipping') return false;
    t = 0; if (phase === 'empty') { set('pouring'); ctx.bus.emit('tea:pour', { ...at, on: true }); } else { set('sipping'); ctx.bus.emit('tea:sip', { ...at, left: Math.max(0, level - TEA.sip) }); }
    return true;
  };
  ctx.bus.on('pointer:tap', (e) => { const a = e.object?.userData.action; if ((a === 'teapot' && phase === 'empty') || (a === 'cup' && phase === 'full')) next(); });
  return {
    group, next, get phase() { return phase; }, get level() { return level; },
    setActive(on) { active = on; },
    update(dt) {
      if (phase !== 'pouring' && phase !== 'sipping') return; t += dt; if (t < 3) return;
      if (phase === 'pouring') { level = 1; ctx.bus.emit('tea:pour', { ...at, on: false }); set('full'); } else { level = Math.max(0, level - TEA.sip); if (level < 0.05) level = 0; set(level ? 'full' : 'empty'); }
    },
  };
}
