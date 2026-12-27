// core/stone-kinds.ts — единый каталог видов камней. Без three: читают и правила игры, и песок.

import type { StoneKind } from './types.ts';

/** Номинальные размеры при scale = 1: радиус пятна и высота, м (для подсказок). Точные габариты песок берёт из 3D-модели. */
export const STONE_DIMS: Record<StoneKind, { r: number; h: number }> = {
  tall: { r: 0.34, h: 1.0 }, low: { r: 0.5, h: 0.45 }, flat: { r: 0.45, h: 0.25 }, arch: { r: 0.42, h: 0.7 }, pebble: { r: 0.11, h: 0.14 },
};
/** Звуковой/весовой размер вида при scale = 1: size = KIND_SIZE × scale. */
export const KIND_SIZE: Record<StoneKind, number> = { tall: 1, low: 0.8, arch: 0.75, flat: 0.55, pebble: 0.15 };
