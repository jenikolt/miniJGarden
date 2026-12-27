// app/thumbs.ts — миниатюры камней и зелени: рендер настоящих моделей в картинку один раз.
import type { Ctx } from '../core/types.ts';
import * as THREE from 'three';

export type Thumbs = ReturnType<typeof createThumbs>;
export function createThumbs(ctx: Ctx) {
  const W = 128, H = 96, cache = new Map<string, string>(), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, W / H, 0.05, 20);
  const key = new THREE.DirectionalLight(0xfff2dc, 3.4); key.position.set(-2, 3, 2.4); scene.add(key, new THREE.HemisphereLight(0xffffff, 0xb8a98c, 1.8));
  let rt: THREE.WebGLRenderTarget | null = null; const box = new THREE.Box3(), c = new THREE.Vector3(), s = new THREE.Vector3();
  return {
    get(id: string, make: () => THREE.Object3D | null | undefined): string {
      const ready = cache.get(id); if (ready) return ready;
      const o = make(); if (!o) return '';
      rt ||= new THREE.WebGLRenderTarget(W, H, { samples: 4, colorSpace: THREE.SRGBColorSpace });
      scene.add(o); o.updateMatrixWorld(true); box.setFromObject(o); box.getCenter(c); box.getSize(s);
      const R = Math.max(s.y * 1.12, s.x * 0.86, s.z * 0.8), d = R / 2 / Math.tan((12 * Math.PI) / 180) + s.z / 2; cam.position.set(c.x + d * 0.35, c.y + d * 0.36, c.z + d * 0.88); cam.lookAt(c);
      const r = ctx.renderer, prev = r.getRenderTarget(), col = r.getClearColor(new THREE.Color()), al = r.getClearAlpha(), ex = r.toneMappingExposure, px = new Uint8Array(W * H * 4);
      r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.toneMappingExposure = 1; r.render(scene, cam); r.readRenderTargetPixels(rt, 0, 0, W, H, px); r.setRenderTarget(prev); r.setClearColor(col, al); r.toneMappingExposure = ex; scene.remove(o);
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!, im = g.createImageData(W, H);
      // Цель в sRGB: байты уже закодированы, нужен только переворот строк
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = ((H - 1 - y) * W + x) * 4, b = (y * W + x) * 4, al2 = px[a + 3] / 255 || 1; for (let k = 0; k < 3; k++) im.data[b + k] = Math.min(255, px[a + k] / al2); im.data[b + 3] = px[a + 3]; }
      g.putImageData(im, 0, 0); const url = cv.toDataURL(); cache.set(id, url); return url;
    },
  };
}
