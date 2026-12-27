// core/models.ts — GLB из Blender. Встроены в бандл (file:// и офлайн работают без fetch).
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type * as THREE from 'three';
import type { Mats, Models } from './types.ts';
import { tint, isMesh } from './kit.ts';
import rocks from '../../assets/models/rocks.glb';
import props from '../../assets/models/props.glb';
import trees from '../../assets/models/trees.glb';
import tea from '../../assets/models/tea.glb';

export async function loadModels(mats: Mats): Promise<Models> {
  const table = new Map<string, THREE.Object3D>(), loader = new GLTFLoader();
  for (const [file, bytes] of Object.entries({ rocks, props, trees, tea })) {
    if (!bytes || bytes.length < 32) continue; // пустая заглушка до экспорта
    try {
      const buf = bytes.slice().buffer;
      const gltf = await loader.parseAsync(buf, '');
      for (const node of [...gltf.scene.children]) {
        node.traverse((o) => {
          if (!isMesh(o)) return;
          const name = o.material.name.replace(/\.\d+$/, '');
          o.material.dispose(); o.material = mats.get(name); // имя материала Blender = имя в mats
          if (!o.geometry.attributes.color) tint(o.geometry, 0xffffff); // у mats включены vertexColors
          o.castShadow = o.receiveShadow = true;
        });
        node.position.set(0, 0, 0);
        table.set(node.name.replace(/[._]\d{3}$/, ''), node);
      }
    } catch (e) { console.error('[models] ' + file, e); }
  }
  return {
    has: (n) => table.has(n),
    /** Клон Object3D (геометрия общая) или null. */
    get: (n) => (table.has(n) ? table.get(n)!.clone(true) : null),
    names: () => [...table.keys()],
  };
}
