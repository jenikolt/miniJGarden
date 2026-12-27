// core/layout.ts — единственный источник координат сада.
// Метры. +X вправо, +Y вверх, +Z к зрителю. Камера смотрит спереди-справа-сверху.

export const PLATE = { x0: -12, x1: 12, z0: -9, z1: 9, thickness: 1.6 };
export const FENCE = { x0: -11.5, x1: 11.5, z0: -8.6, z1: 8.4, height: 1.9 }; // лево, зад, право; перед открыт (низкий бортик)
export const GATE = { x: -11.5, z: -0.9, width: 1.8, height: 2.5 };           // калитка в левом заборе

export const HOUSE = {
  x0: -10.4, x1: -1.8, z0: -8.2, z1: -3.6,   // стены
  floorY: 0.5,
  engawa: { z0: -3.6, z1: -2.3, y: 0.5 },    // веранда во всю ширину дома
  eave: { z: -1.75, y: 2.75, x0: -10.9, x1: -1.3 }, // нижняя кромка крыши спереди
  ridgeY: 4.9,
};

// Песчаный прямоугольник (karesansui) — главное место игры.
const BED = { x0: -6, x1: 3, z0: 0.3, z1: 5.7 };
export const SAND = { ...BED, y: 0.03, w: BED.x1 - BED.x0, d: BED.z1 - BED.z0, cx: (BED.x0 + BED.x1) / 2, cz: (BED.z0 + BED.z1) / 2 };
export const SAND_BORDER = 0.38; // ширина каймы из камешков вокруг песка

export const POND = {
  a: { x: 7.6, z: -4.2, r: 2.9 }, b: { x: 7.9, z: 2.0, r: 2.1 }, neck: 1.0, blend: 0.9,
  waterY: -0.12, depth: 0.95,
};
export const BRIDGE = { x0: 5.6, x1: 9.9, z: -0.55, width: 1.05, rise: 0.62 }; // арка вдоль X через перешеек

/** Место за чайным столиком: сидящий смотрит в сад (+Z). Проём сёдзи — створки 2 и 3 разъезжаются от середины комнаты. */
export const TEA = {
  eye: { x: -6.1, y: 1.28, z: -5.72 },                       // глаза сидящего на пятках
  table: { x: -6.1, z: -4.98, y: 0.81, w: 1.0, d: 0.62 },    // y — верх столешницы
  pot: { x: -6.36, z: -4.92 }, cup: { x: -5.98, z: -5.12 },  // где стоят чайник и чашка
  seat: { x: -6.1, z: -5.72 },
  open: { x0: -7.17, x1: -5.03 },                            // раскрытый проём
  sip: 1 / 3,                                                // доля чашки за глоток
};
/** Стоящий на середине мостика; eye.z сдвигается к тем перилам, в чью сторону смотрят. */
export const BRIDGE_EYE = { x: 7.75, y: 2.05, z: -0.55, lean: 0.34 };

export const MOUND = { x: 3.0, z: -6.7, r: 2.5, h: 0.85 };                     // холмик цукияма

export const PATH: [number, number][] = [ // дорожка из плоских камней: калитка → веранда → мостик
  [-10.8, -0.95], [-10.0, -0.8], [-9.15, -1.0], [-8.3, -0.82], [-7.45, -1.02], [-6.6, -0.84], [-5.75, -1.0], [-4.9, -0.85],
  [-4.05, -1.02], [-3.2, -0.84], [-2.35, -1.0], [-1.5, -0.86], [-0.65, -1.02], [0.2, -0.82], [1.05, -0.98], [1.9, -0.8], [2.75, -0.92], [3.6, -0.7], [4.4, -0.66], [5.1, -0.55],
];

export const PLACES = {
  toroPath: { x: 3.7, z: 0.35 },      // каменный фонарь касуга у дорожки
  toroPond: { x: 5.0, z: 3.7 },       // низкий фонарь юкими у воды
  toroPine: { x: -7.6, z: 5.3 },      // фонарь под сосной
  toroMound: { x: 1.2, z: -5.2 },     // фонарь у холма
  shishi: { x: 4.35, z: -2.6 },       // сиси-одоси, вода стекает в пруд (+X)
  tsukubai: { x: -0.5, z: -2.7 },     // каменная чаша с ковшом
  pine: { x: -9.0, z: 3.4 },          // сосна нивaки
  maple: { x: 3.0, z: -6.7 },         // красный клён на холме
  bamboo: { x0: 5.2, x1: 11.0, z: -8.0 }, // роща у заднего забора
  catBed: { x: -3.35, z: -2.9 },       // подушка кота на веранде
};

interface Rect { x0: number; x1: number; z0: number; z1: number }
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Знаковое расстояние до берега: < 0 — вода. */
export function pondSDF(x: number, z: number): number {
  const { a, b, neck, blend } = POND;
  const da = Math.hypot(x - a.x, z - a.z) - a.r - Math.sin(Math.atan2(z - a.z, x - a.x) * 3 + 0.6) * 0.16;
  const db = Math.hypot(x - b.x, z - b.z) - b.r - Math.sin(Math.atan2(z - b.z, x - b.x) * 3) * 0.12;
  const vx = b.x - a.x, vz = b.z - a.z;
  const t = Math.min(1, Math.max(0, ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz)));
  const dn = Math.hypot(x - a.x - vx * t, z - a.z - vz * t) - neck;
  return smin(smin(da, db, blend), dn, blend);
}

/** Расстояние снаружи прямоугольника (0 внутри). */
export function rectDist(x: number, z: number, r: Rect): number {
  return Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
}

/** Высота земли. Под домом, песком и дорожкой ровно 0; пруд — впадина; холм — подъём. */
export function heightAt(x: number, z: number): number {
  let h = 0.045 * Math.sin(x * 0.7 + 1.3) * Math.cos(z * 0.6) + 0.025 * Math.sin(x * 1.9 + z * 1.3);
  const m = Math.hypot(x - MOUND.x, z - MOUND.z) / MOUND.r;
  if (m < 1) h += MOUND.h * (1 - smooth(0, 1, m));
  const flat = Math.min(
    rectDist(x, z, SAND) - SAND_BORDER,
    rectDist(x, z, { x0: HOUSE.x0, x1: HOUSE.x1, z0: HOUSE.z0, z1: HOUSE.engawa.z1 }),
    rectDist(x, z, { x0: -11.5, x1: 5.4, z0: -1.2, z1: -0.6 }),
  );
  h *= smooth(0, 0.9, flat);
  const d = pondSDF(x, z);
  if (d < 0.5) h = h * smooth(0, 0.5, d) - POND.depth * smooth(0.12, -1.3, d);
  return h;
}

/** Свободна ли точка лужайки (для травы, кустов, животных). */
export function isLawn(x: number, z: number, margin = 0): boolean {
  if (x < FENCE.x0 + 0.2 + margin || x > FENCE.x1 - 0.2 - margin || z < FENCE.z0 + 0.2 + margin || z > FENCE.z1 - 0.1 - margin) return false;
  if (rectDist(x, z, SAND) < SAND_BORDER + margin) return false;
  if (rectDist(x, z, { x0: HOUSE.x0, x1: HOUSE.x1, z0: HOUSE.z0, z1: HOUSE.engawa.z1 }) < 0.15 + margin) return false;
  if (pondSDF(x, z) < 0.3 + margin) return false;
  for (const [px, pz] of PATH) if (Math.hypot(x - px, z - pz) < 0.4 + margin) return false;
  return true;
}
