// life/cat-poses.ts — библиотека поз и сценок кота. Каналы: см. CH в cat-rig.ts (углы — градусы, метры — от стойки).
import { pose } from './cat-rig.ts';
import type { Channels, Pose } from './cat-rig.ts';

const all = (o: Channels) => o;
const legs = (names: string[], o: Channels): Channels => Object.fromEntries(names.flatMap((l: string) => Object.entries(o).map(([k, v]) => [l + k, v])));
const F = ['fL', 'fR'], H = ['hL', 'hR'];

export type PoseName = 'stand' | 'walk' | 'sit' | 'sitProud' | 'loaf' | 'sleep' | 'sleepLook' | 'crouch' | 'stretchFront' | 'arch' | 'lick' | 'wipeHi' | 'wipeLo' | 'purr' | 'yawn';
export const POSES = {} as Record<PoseName, Pose>;
const P = POSES;
P.stand = pose(all({ np: -6, hp: 4, tp0: -28, tp1: 12, ty1: 2, lid: 0.84 }));
P.walk = pose({ np: 14, hp: -10, tp0: 6, tp1: 42, ty1: 1.5, lid: 0.84, py: -0.006 }, P.stand);
P.sit = pose({
  py: -0.15, pz: 0.03, pp: -36, s1p: -14, s2p: 4, cp: 10, np: -2, hp: 40,
  ...legs(F, { z: -0.075, x: 0 }), fLx: -0.017, fRx: 0.017, fLlift: 16, fRlift: 16,
  ...legs(H, { z: 0.128, lift: -48, pole: 12 }), hLx: 0.004, hRx: -0.004, hLyaw: 8, hRyaw: -8,
  tp0: -30, tp1: 0, ty0: 32, ty1: 21, ty2: 4, lid: 0.84,
});
P.sitProud = pose({ np: -6, hp: 38, lid: 0.62, pp: -39 }, P.sit);
// буханочка: лапы под грудью
P.loaf = pose({
  py: -0.148, pz: 0.05, pp: -26, s1p: 14, s2p: 18, cp: 4, np: -24, hp: 16,
  ...legs(F, { y: 0.0, z: 0.02, lift: -50, pole: 12 }), fLx: -0.012, fRx: 0.012, fLyaw: -18, fRyaw: 18,
  ...legs(H, { z: 0.12, lift: -52, pole: 14 }), hLx: 0.004, hRx: -0.004, hLyaw: 6, hRyaw: -6,
  tp0: -30, tp1: 0, ty0: 38, ty1: 17, ty2: 2, lid: 0.42,
});
// сон клубком: позвоночник дугой, нос у хвоста
P.sleep = pose({
  px: -0.01, py: -0.158, pz: 0.043, pyaw: -62, pp: 0, pr: -16, s1y: 36, s2y: 40, cy: 40, s1p: 1, cp: 3, s2r: 6, cr: 6, np: 20, ny: 44, hp: 6, hy: 34, hr: -14,
  ...legs(F, { lift: -48 }), ...legs(H, { lift: -50 }),
  hLx: 0.03, hLz: 0.143, hLyaw: 40, hRx: 0.11, hRz: 0.113, hRyaw: 20, hLpole: 10, hRpole: -10,
  fLx: 0.065, fLz: -0.087, fLyaw: 120, fRx: 0.14, fRz: -0.047, fRyaw: 120, fLpole: 10, fRpole: -20,
  tp0: -40, tp1: 14, ty0: 46, ty1: 21, ty2: 2, lid: 0, elp: 8, erp: 8, elr: 10, err: 8,
});
P.sleepLook = pose({ np: -14, ny: 26, hp: 12, hy: 16, hr: 0, lid: 0.35, elp: 0, erp: 0, elr: 0, err: 0 }, P.sleep);
P.crouch = pose({ py: -0.07, ...legs(F, { z: 0.01, lift: 0 }), ...legs(H, { z: 0.02 }), np: -10, hp: 10, lid: 0.45, s1p: 6, cp: -6, tp0: -35, tp1: 5 }, P.stand);
// потягушки: грудь вниз, таз вверх, лапы далеко вперёд
P.stretchFront = pose({
  py: 0.0, pz: -0.045, pp: 24, s1p: 8, s2p: 2, cp: -10, np: -30, hp: -4, hr: 0,
  ...legs(F, { z: 0.105, lift: -34, pole: 12 }), fLx: 0.006, fRx: -0.006, fLtoe: -14, fRtoe: -14, ...legs(H, { z: -0.02, lift: 4 }),
  tp0: 48, tp1: 80, ty1: 3, lid: 0.0, elr: 34, err: 34, elp: -14, erp: -14,
});
// горка: спина дугой
P.arch = pose({ py: 0.012, pp: 18, s1p: 6, s2p: 16, cp: 14, np: 14, hp: 14, pz: 0.03, ...legs(F, { z: -0.035 }), ...legs(H, { z: 0.045, lift: 10 }), tp0: -20, tp1: -40, lid: 0.05, elr: 16, err: 16 }, P.stand);
// умывание сидя: правая лапа у рта, затем за ухом
P.lick = pose({ fRx: 0.03, fRy: 0.198, fRz: 0.002, fRlift: 62, fRtoe: 40, fRyaw: 22, fRpole: 24, np: 22, ny: -8, hp: 42, hy: -10, hr: -8, lid: 0.18, cr: 4 }, P.sit);
P.wipeHi = pose({ fRx: -0.012, fRy: 0.29, fRz: 0.0, fRlift: 88, fRtoe: 60, fRyaw: 32, fRpole: 50, np: 30, ny: 10, hp: 42, hy: 12, hr: 24, lid: 0, erp: 34, err: 18 }, P.lick);
P.wipeLo = pose({ fRx: 0.014, fRy: 0.215, fRz: 0.02, fRlift: 78, fRtoe: 50, fRpole: 34, np: 22, ny: 0, hp: 48, hy: 0, hr: 8, lid: 0, erp: 4 }, P.lick);
P.purr = pose({ lid: 0.0, np: -2, hp: 34, hr: 9, elr: 10, err: 10 }, P.sit);
P.yawn = pose({ np: -10, hp: 22, lid: 0, elr: 30, err: 30, elp: -10, erp: -10 }, P.sit);

export type SceneStep = [pose: PoseName, seconds: number, rate: number];
export type SceneName = 'wake' | 'lieDown' | 'getUp';
/** Сценки: [поза, секунды, множитель скорости пружин]. */
export const SCENES: Record<SceneName, SceneStep[]> = {
  wake: [['sleepLook', 1.7, 0.7], ['sleepLook', 1.2, 1], ['crouch', 1.3, 0.75], ['stretchFront', 1.2, 0.8], ['stretchFront', 1.6, 0.6], ['arch', 1.5, 0.8], ['stand', 0.9, 1]],
  lieDown: [['stand', 0.6, 1], ['crouch', 0.9, 0.8], ['loaf', 2.4, 0.7], ['sleepLook', 2.2, 0.6], ['sleep', 2, 0.55]],
  getUp: [['crouch', 0.5, 1.1], ['stand', 0.6, 1.1]],
};
