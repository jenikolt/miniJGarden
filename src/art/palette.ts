// art/palette.ts — цвет и свет по часам суток. Опорные точки смешиваются линейно; объекты переиспользуются.
import * as THREE from 'three';

// Небо: zen зенит, mid середина, hor горизонт, glow сияние у солнца, mist туман внизу (свет), shade туман (тень),
// hill ближние острова, far дальние горы, cloud облака.
// Свет: sun/si солнце или луна, hs/hg/hi полусфера, exp экспозиция, ei сила окружения, disc диск солнца, star звёзды.
const COLORS = ['zen', 'mid', 'hor', 'glow', 'mist', 'shade', 'hill', 'far', 'cloud', 'sun', 'hs', 'hg'] as const;
const NUMS = ['si', 'hi', 'exp', 'ei', 'disc', 'star', 'fog'] as const;
type ColorKey = (typeof COLORS)[number];
type NumKey = (typeof NUMS)[number];
/** Опорная точка: цвета числами. */
type PaletteKey = Record<ColorKey | NumKey, number>;
export type Palette = Record<ColorKey, THREE.Color> & Record<NumKey, number>;
const NIGHT: PaletteKey = { zen: 0x0b1430, mid: 0x1a2a4e, hor: 0x3a5076, glow: 0x7f97bf, mist: 0x40537a, shade: 0x17213c, hill: 0x18243f, far: 0x2b3d60, cloud: 0x4d6189, sun: 0xa9c2f2, hs: 0x7f9bd4, hg: 0x2b3448, si: 1.45, hi: 0.55, exp: 1.12, ei: 1.0, disc: 0, star: 1, fog: 0.8 };
const KEYS: [hour: number, key: PaletteKey][] = [
  [0, NIGHT], [4.3, NIGHT],
  [5.5, { zen: 0x32466f, mid: 0x7e88a6, hor: 0xd8b0a4, glow: 0xf3b592, mist: 0x98a0b4, shade: 0x525d7e, hill: 0x47557a, far: 0x7a84a2, cloud: 0xc9a6a8, sun: 0xffc9a0, hs: 0x9fb0d6, hg: 0x574f52, si: 0.06, hi: 1.1, exp: 1.1, ei: 0.85, disc: 0.2, star: 0.25, fog: 1.2 }],
  [6.6, { zen: 0x6d8ba8, mid: 0xc0bfb9, hor: 0xf6d3b0, glow: 0xffc890, mist: 0xe6d6ca, shade: 0x9c9fab, hill: 0x66808a, far: 0xa6b0b4, cloud: 0xf4d9c6, sun: 0xffcb94, hs: 0xbccbe0, hg: 0x7d7358, si: 3.4, hi: 0.8, exp: 1.02, ei: 0.62, disc: 1, star: 0, fog: 1.5 }],
  [8.8, { zen: 0x7299ae, mid: 0xb3c8c6, hor: 0xeee4cd, glow: 0xfff0cc, mist: 0xe9e6da, shade: 0xa6b7ba, hill: 0x5e837e, far: 0x9db4b2, cloud: 0xf6f0e2, sun: 0xffe7c4, hs: 0xc9dbe6, hg: 0x84805e, si: 3.7, hi: 0.6, exp: 0.94, ei: 0.5, disc: 0.4, star: 0, fog: 1.1 }],
  [11.5, { zen: 0x6c9ab2, mid: 0xaccaca, hor: 0xe9e7d6, glow: 0xfffae6, mist: 0xebebe1, shade: 0xa8bdc0, hill: 0x5b857c, far: 0x9ab7b4, cloud: 0xf8f5ea, sun: 0xfff1da, hs: 0xcde0ea, hg: 0x868462, si: 3.7, hi: 0.52, exp: 0.82, ei: 0.5, disc: 0.2, star: 0, fog: 0.8 }],
  [14.4, { zen: 0x7199ac, mid: 0xb9cbc2, hor: 0xefe5cb, glow: 0xffefca, mist: 0xece7d8, shade: 0xa8babb, hill: 0x60847a, far: 0xa0b5ac, cloud: 0xf8f0de, sun: 0xffe8c6, hs: 0xcadbe2, hg: 0x88815c, si: 3.9, hi: 0.52, exp: 0.86, ei: 0.5, disc: 0.3, star: 0, fog: 0.9 }],
  [16.2, { zen: 0x6c93a8, mid: 0xbfcabd, hor: 0xf4ddb2, glow: 0xffdc9c, mist: 0xf2ebde, shade: 0x9db0b8, hill: 0x5d7d78, far: 0x9fb0a8, cloud: 0xfbe9cc, sun: 0xffd49a, hs: 0xbfd0de, hg: 0x8a7a54, si: 4.5, hi: 0.52, exp: 0.92, ei: 0.48, disc: 0.6, star: 0, fog: 1 }],
  [17.5, { zen: 0x647f9c, mid: 0xcab09c, hor: 0xf8c688, glow: 0xffbc70, mist: 0xeccdb2, shade: 0x8f93a6, hill: 0x5d6b7c, far: 0xa89a98, cloud: 0xfacba0, sun: 0xffb66e, hs: 0xafbcd8, hg: 0x7d664c, si: 4.2, hi: 0.7, exp: 1.02, ei: 0.5, disc: 0.9, star: 0, fog: 1.1 }],
  [18.4, { zen: 0x40557f, mid: 0x9a8a9a, hor: 0xf2a071, glow: 0xff9458, mist: 0xcaa09a, shade: 0x6c6a90, hill: 0x4a4f74, far: 0x8a7590, cloud: 0xf0a288, sun: 0xff9550, hs: 0xa2b2c8, hg: 0x74664e, si: 3.6, hi: 1.05, exp: 1.12, ei: 0.8, disc: 1, star: 0.05, fog: 1.2 }],
  [19.2, { zen: 0x1c2e5a, mid: 0x4d5c8c, hor: 0x9a8c98, glow: 0xcc9a88, mist: 0x6a7aa0, shade: 0x36426c, hill: 0x2b3860, far: 0x58628e, cloud: 0x927d9c, sun: 0xc8bca8, hs: 0x8298b8, hg: 0x3a4246, si: 0.06, hi: 0.72, exp: 1.08, ei: 0.55, disc: 0, star: 0.4, fog: 1.1 }],
  [20.6, NIGHT], [24, NIGHT],
];

const table = KEYS.map(([h, k]) => { const o = { h } as Palette & { h: number }; for (const c of COLORS) o[c] = new THREE.Color(k[c]); for (const n of NUMS) o[n] = k[n]; return o; });

export function createPalette() {
  const out = {} as Palette; for (const c of COLORS) out[c] = new THREE.Color(); for (const n of NUMS) out[n] = 0;
  return {
    now: out,
    sample(hour: number) {
      let i = 0; while (i < table.length - 2 && table[i + 1].h <= hour) i++;
      const a = table[i], b = table[i + 1], t = Math.min(1, Math.max(0, (hour - a.h) / (b.h - a.h)));
      for (const c of COLORS) out[c].lerpColors(a[c], b[c], t);
      for (const n of NUMS) out[n] = a[n] + (b[n] - a[n]) * t;
      return out;
    },
  };
}
