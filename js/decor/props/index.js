// decor/props/index.js — реквизит: собирает фонари, фурины, эма, сиси-одоси, кайму песка, дорожку, веранду.
import * as THREE from 'three';
import { Batch } from '../../core/kit.js';
import { createLanterns } from './lanterns.js';
import { createChimes } from './chimes.js';
import { createShishi } from './shishi.js';
import { createPebbles, buildBorder, buildPath, buildTsukubai } from './ground.js';
import { buildEngawa } from './engawa.js';

export function createProps(ctx) {
  const group = new THREE.Group(); group.name = 'props';
  const batch = new Batch(ctx.mats), pebbles = createPebbles(ctx);
  const lanterns = createLanterns(ctx, batch), chimes = createChimes(ctx, batch), shishi = createShishi(ctx, batch, pebbles);
  buildBorder(ctx, batch, pebbles); buildPath(ctx, batch);
  const bowl = buildTsukubai(ctx, batch, pebbles), engawa = buildEngawa(ctx, batch);
  group.add(batch.build({ name: 'props' }), pebbles.build(), lanterns.group, chimes.group, shishi.group, bowl.mesh, engawa.steam);

  ctx.bus.on('pointer:tap', (e) => {
    let o = e.object; while (o && !o.userData?.action) o = o.parent;
    const a = o?.userData.action, i = o?.userData.index ?? 0;
    if (a === 'lantern') lanterns.tap(i); else if (a === 'chime') chimes.tapChime(i); else if (a === 'ema') chimes.tapEma(e.x); else if (a === 'shishi') shishi.tap();
  });
  return { group, lanterns, chimes, shishi, update(dt, t) { lanterns.update(dt, t); chimes.update(dt); shishi.update(dt); bowl.update(dt); } };
}
