// app/types.ts — договор между вводом, интерфейсом и приложением.
import type { LandscapeName, Pattern, Preset, Stone, TimeOfDay, Volumes } from '../core/types.ts';
import type { Rig } from './camera.ts';
import type { Guides } from './guides.ts';
import type { Hud } from './hud.ts';
import type { Input } from './input.ts';
import type { Panels } from './panels.ts';
import type { Thumbs } from './thumbs.ts';

export interface Settings extends Volumes { sound: boolean; hints: boolean; number: boolean; auto: boolean; time: TimeOfDay | null; landscape: LandscapeName }
/** Кнопка на панели: грабли — одна кнопка на два размера. */
export type ToolButton = 'hand' | 'stone' | 'rake' | 'stick' | 'ring' | 'smooth' | 'bush';
export type ViewName = 'overview' | 'sand' | 'veranda' | 'pond' | 'house' | 'chimes' | 'tea' | 'bridge';
export type PageName = 'harmony' | 'views' | 'sound' | 'menu' | 'reset' | 'help' | 'about';

/** Команды, доступные кнопкам и клавиатуре. */
export interface AppCommands {
  saveSettings(): void; applyVolumes(): void; toggleSound(): void; setTime(t: TimeOfDay): void;
  /** Перейти к ракурсу; 'tea' и 'bridge' — от первого лица. */
  visit(view: ViewName): void; setLandscape(name: LandscapeName): void;
  /** Главное действие места: чай или корм карпам. */
  act(): void;
  undo(): void; reset(): void; preset(p: Preset): void; whole(type: Pattern): void;
  showNumber(on: boolean): void; select(st: Stone | null): void; note(text: string): void; refreshHints(): void;
  watch(on: boolean): void; showWake(): void; photo(): Promise<void>; resize(w: number, h: number): void;
  onHeld(st: Stone | null): void; onHeldMove(st: Stone, out: boolean): void;
  start(): Promise<void>; update(dt: number, t: number): void;
}
export interface App extends AppCommands {
  settings: Settings; rig: Rig; guides: Guides; thumbs: Thumbs; input: Input; hud: Hud; panels: Panels;
  /** Что не так с сохранением: показать при входе. */
  saveTrouble?: string;
}
/** Что нужно вводу от приложения. */
export type InputHost = Pick<AppCommands, 'note' | 'select' | 'onHeld' | 'onHeldMove'>;
