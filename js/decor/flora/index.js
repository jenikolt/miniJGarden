// decor/flora/index.js — растения сада. Весь ветер живёт в вершинных шейдерах; на CPU только падающие листья.
import * as THREE from 'three';
import { createAtlas } from './atlas.js';
import { createFoliage } from './foliage.js';
import { createTrees } from './trees.js';
import { createShrubs } from './shrubs.js';
import { createGround } from './ground.js';
import { createFalling } from './falling.js';
import { createBushFactory, BUSH_KINDS } from './bushes.js';

export function createFlora(ctx) {
  const group = new THREE.Group(); group.name = 'flora';
  const atlas = createAtlas({ mobile: ctx.quality.mobile, anisotropy: ctx.quality.mobile ? 2 : 6 });
  const F = createFoliage(ctx, atlas), trees = createTrees(ctx, F), falling = createFalling(ctx, F, trees.maple);
  group.add(trees.group, createShrubs(ctx, F).group, createGround(ctx, F).group, falling.mesh);
  group.traverse((o) => { o.updateMatrix(); if (o !== group) o.matrixAutoUpdate = false; });
  return { group, update: falling.update, makeBush: createBushFactory(F), bushKinds: BUSH_KINDS };
}
