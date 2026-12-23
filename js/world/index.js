// world/index.js — архитектура и ландшафт: плита, дом, ограда, пруд, мостик.
import * as THREE from 'three';
import { Batch } from '../core/kit.js';
import { POND, HOUSE, pondSDF } from '../core/layout.js';
import { builder } from './util.js';
import { buildTerrain } from './terrain.js';
import { buildRoof } from './roof.js';
import { buildHouse } from './house.js';
import { buildInterior } from './interior.js';
import { buildFence } from './fence.js';
import { buildBridge, bridgeY } from './bridge.js';
import { buildWater, bedMaterial } from './water.js';
import { buildShore } from './shore.js';

export function createWorld(ctx) {
  const group = new THREE.Group(); group.name = 'world';
  const statics = new Batch(ctx.mats), tiles = new Batch(ctx.mats), b = builder(statics);
  const water = buildWater(ctx);
  const { ground, bottom } = buildTerrain(ctx, b, bedMaterial(ctx, water.day));
  buildRoof(b, tiles); buildHouse(b); buildFence(ctx, b, group); buildBridge(b);
  const interior = buildInterior(ctx), stones = buildShore(ctx, group);
  // черепица тень не отбрасывает: это делает подшивка той же формы (втрое дешевле)
  group.add(ground, bottom, water.mesh, statics.build({ name: 'world' }), tiles.build({ name: 'tiles', cast: false }), interior.group);

  const splash = (e) => water.ripple(e.x, e.z, e.power ?? 0.5);
  ctx.bus.on('koi:splash', splash); ctx.bus.on('frog:plop', splash);
  ctx.bus.on('pointer:tap', (e) => { if (e.x !== undefined && pondSDF(e.x, e.z) < -0.1) water.ripple(e.x, e.z, 0.55); });

  return {
    group, groundMesh: ground, waterMesh: water.mesh, waterY: POND.waterY,
    ripple: water.ripple, setLamps: water.setLamps, bridgeY, shoreStones: stones,
    eaveBeam: { ...HOUSE.eave, thickness: 0.05 },
    update(dt, t) { water.update(dt, t); interior.update(dt, t); },
  };
}
