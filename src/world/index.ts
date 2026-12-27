// world/index.ts — архитектура и ландшафт: плита, дом, ограда, пруд, мостик.
import type { Ctx, PointXZ } from '../core/types.ts';
import * as THREE from 'three';
import { Batch } from '../core/kit.ts';
import { POND, HOUSE, pondSDF } from '../core/layout.ts';
import { builder } from './util.ts';
import { buildTerrain } from './terrain.ts';
import { buildRoof } from './roof.ts';
import { buildHouse } from './house.ts';
import { buildInterior } from './interior.ts';
import { buildShoji } from './shoji.ts';
import { buildFence } from './fence.ts';
import { buildBridge, bridgeY } from './bridge.ts';
import { buildWater, bedMaterial } from './water.ts';
import { buildShore } from './shore.ts';

export function createWorld(ctx: Ctx) {
  const group = new THREE.Group(); group.name = 'world';
  const statics = new Batch(ctx.mats), tiles = new Batch(ctx.mats), b = builder(statics);
  const water = buildWater(ctx);
  const { ground, bottom } = buildTerrain(ctx, b, bedMaterial(ctx, water.day));
  buildRoof(b, tiles); buildHouse(b); buildFence(ctx, b, group); buildBridge(b);
  const interior = buildInterior(ctx), shoji = buildShoji(ctx), roofTiles = tiles.build({ name: 'tiles', cast: false }), stones = buildShore(ctx, group);
  // черепица тень не отбрасывает: это делает подшивка той же формы (втрое дешевле)
  group.add(ground, bottom, water.mesh, statics.build({ name: 'world' }), roofTiles, interior.group, shoji.group);

  const splash = (e: PointXZ & { power?: number }) => water.ripple(e.x, e.z, e.power ?? 0.5);
  ctx.bus.on('koi:splash', splash); ctx.bus.on('frog:plop', splash);
  ctx.bus.on('pointer:tap', (e) => { if (e.x !== undefined && pondSDF(e.x, e.z) < -0.1) water.ripple(e.x, e.z, 0.55); });

  return {
    group, groundMesh: ground, waterMesh: water.mesh, waterY: POND.waterY,
    setShoji: shoji.set,
    ripple: water.ripple, setLamps: water.setLamps, bridgeY, shoreStones: stones,
    eaveBeam: { ...HOUSE.eave, thickness: 0.05 },
    update(dt: number, t: number) {
      water.update(dt, t); shoji.update(dt);
      roofTiles.visible = ctx.app?.rig?.place !== 'tea'; // из комнаты черепицы не видно
    },
  };
}
