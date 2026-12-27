// decor/flora/index.ts — растения сада. Весь ветер живёт в вершинных шейдерах; на CPU только падающие листья.
import type { Ctx } from '../../core/types.ts';
import * as THREE from 'three';
import { createAtlas } from './atlas.ts';
import { createFoliage } from './foliage.ts';
import { createTrees } from './trees.ts';
import { createShrubs } from './shrubs.ts';
import { createGround } from './ground.ts';
import { createFalling } from './falling.ts';
import { createBushFactory, BUSH_KINDS } from './bushes.ts';

export function createFlora(ctx: Ctx) {
  const group = new THREE.Group(); group.name = 'flora';
  const atlas = createAtlas({ mobile: ctx.quality.mobile, anisotropy: ctx.quality.mobile ? 2 : 6 });
  const F = createFoliage(ctx, atlas), trees = createTrees(ctx, F), falling = createFalling(ctx, F, trees.maple);
  group.add(trees.group, createShrubs(ctx, F).group, createGround(ctx, F).group, falling.mesh);
  group.traverse((o) => { o.updateMatrix(); if (o !== group) o.matrixAutoUpdate = false; });
  return { group, update: falling.update, makeBush: createBushFactory(F), bushKinds: BUSH_KINDS };
}
