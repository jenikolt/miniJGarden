// core/types.ts — контракты между частями сада. Реализации живут в своих папках, здесь только договорённости.
import type * as THREE from 'three';
import type * as layoutModule from './layout.ts';

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];
export interface PointXZ { x: number; z: number }
export interface PointXYZ extends PointXZ { y: number }

// ---- камни и зелень ----
export type StoneKind = 'tall' | 'low' | 'flat' | 'arch' | 'pebble';
export type GreenKind = 'moss' | 'azalea' | 'fern' | 'pine' | 'grass';

export interface GreenData { kind: GreenKind; seed?: number; angle?: number; s?: number; y?: number; k?: number }
/** Камень в записи сада и в пресете: только числа, без объектов сцены. */
export interface StoneData { id?: number; kind: StoneKind; variant?: number; x: number; z: number; rot?: number; scale?: number; bushes?: GreenData[] }
/** Зелень на живом камне. */
export interface Green extends Required<GreenData> { obj: THREE.Object3D; grow: number }
export interface Stone extends Required<Omit<StoneData, 'bushes'>> {
  bushes: Green[]; obj: THREE.Group; body: THREE.Group; model: string;
  state: 'held' | 'fall' | 'rest'; bounced: boolean;
  rx: number; rz: number; r: number; h: number; size: number; mass: number;
  y: number; vx: number; vy: number; vz: number; tx: number; tz: number; tiltX: number; tiltZ: number; wX: number; wZ: number; trail: number; bumpT: number;
  /** Кольца: сколько и вокруг какого места проведены. */
  ringN: number; ringX?: number; ringZ?: number;
}

// ---- песок ----
export type HandTool = 'rake5' | 'rake3' | 'stick' | 'smooth';
export type Tool = 'hand' | 'stone' | 'ring' | 'bush' | HandTool;
export type Pattern = 'straight' | 'waves' | 'none';
/** Кто провёл по песку: рука игрока, его команда «весь сад» или «кольца», пресет, стартовый узор, сброс, отмена. */
export type RakeSource = 'hand' | 'whole' | 'ring' | 'preset' | 'start' | 'reset' | 'undo';
export interface SandStats { raked: number; direction: { angle: number; coherence: number }; rings: { id: number; coverage: number }[] }

export interface FieldSnapshot { H: Int8Array; flow: Float32Array; w: number; h: number }
/** Снимок для отмены. rings: [id камня, число колец, x, z]. */
export interface SandSnapshot { sand: FieldSnapshot; stones: StoneData[]; rings?: [number, number, number?, number?][] }
/** Прогресс игрока. Поля необязательные: записи прежних версий читаются как есть. */
export interface GameSave {
  v?: number; journey?: { done: string[]; hidden: boolean }; theme?: string | null; themesDone?: string[]; koansSeen?: string[]; reached?: string[]; bestHarmony?: number; hintsOn?: boolean;
}
export interface GardenSave extends SandSnapshot { game?: GameSave }
export interface Preset { id: string; title: string; jp: string; text: string; stones: StoneData[]; rake: { type: Pattern; angle: number } }

// ---- шина событий: имя → данные ----
type Powered = PointXYZ & { power: number };
type StoneAt = PointXZ & { id: number; size: number };
export interface BusEvents {
  'boot:progress': { value: number; label: string }; 'boot:ready': void; 'part:broken': { key: string };
  'lanterns:on': void; 'lanterns:off': void; 'wind:gust': { power: number }; 'lantern:lit': PointXYZ & { index: number };
  'shishi:knock': Powered; 'shishi:pour': PointXYZ; 'chime:ring': Powered & { index: number }; 'ema:clack': Powered;
  'koi:splash': Powered; 'frog:plop': Powered; 'cat:purr': PointXYZ; 'cat:meow': PointXYZ; 'bird:sing': PointXYZ; 'cricket:chirp': PointXYZ;
  'sand:rake': PointXZ & { speed: number; tool: HandTool | 'ring'; source: RakeSource };
  /** length — путь штриха рукой, м. */
  'sand:end': { tool: HandTool | 'ring'; source: RakeSource; length?: number };
  'sand:history': { n: number };
  'stone:lift': StoneAt; 'stone:place': StoneAt; 'stone:bump': PointXZ & { power: number }; 'stone:select': { id: number; size: number };
  'stone:remove': { id: number }; 'stone:edit': { id: number }; 'bush:place': PointXZ & { kind: GreenKind; stoneId: number }; 'garden:reset': void;
  'save:ok': void; 'save:error': void;
  'pointer:first': void; 'pointer:tap': PointXZ & { point: THREE.Vector3; object: THREE.Object3D | null };
  'ui:click': void; 'ui:open': void; 'ui:close': void;
  /** Взгляд перешёл в сад или на место от первого лица (в темноте занавеса). */
  'view:change': { view: Place };
  'tea:state': { phase: TeaPhase; level: number };
  /** on — струя пошла или кончилась. */
  'tea:pour': PointXYZ & { on: boolean };
  /** Глоток: в момент, когда чай попал в рот. left — сколько осталось, 0..1. */
  'tea:sip': PointXYZ & { left: number };
  /** Посуда: lift — взяли, set — поставили. */
  'tea:ware': PointXYZ & { what: 'pot' | 'cup'; move: 'lift' | 'set' };
  /** Створки поехали: open — раскрываются. */
  'shoji:slide': PointXYZ & { open: boolean };
  'game:principle': { id: string; on: boolean; title: string }; 'game:milestone': Milestone; 'game:koan': { text: string }; 'game:progress': void;
}
export type BusEvent = keyof BusEvents;
type Payload<K extends BusEvent> = BusEvents[K] extends void ? [] : [data: BusEvents[K]];
export interface Bus {
  on<K extends BusEvent>(type: K, fn: (data: BusEvents[K]) => void): () => void;
  emit<K extends BusEvent>(type: K, ...data: Payload<K>): void;
}
export interface Milestone { id: string; title: string; text: string }

// ---- места от первого лица ----
export type Place = 'garden' | 'tea' | 'bridge';
export type TeaPhase = 'empty' | 'pouring' | 'full' | 'sipping';
export type LandscapeName = 'mist' | 'lake' | 'valley';

// ---- среда ----
export type TimeOfDay = 'dawn' | 'day' | 'evening' | 'night';
export interface Wind { x: number; z: number; strength: number; gust: number }
export type Uniforms = Record<string, THREE.IUniform>;
export interface EnvUniforms extends Uniforms { uTime: THREE.IUniform<number>; uWind: THREE.IUniform<THREE.Vector3>; uNight: THREE.IUniform<number>; uLantern: THREE.IUniform<number> }
export interface Env {
  hour: number; targetHour: number; auto: boolean; dayMinutes: number;
  night: number; dusk: number; lantern: number;
  sunDir: THREE.Vector3; wind: Wind; uniforms: EnvUniforms;
  setTime(name: TimeOfDay): void; jump(hour: number): void; update(dt: number, t: number): void;
}
export interface Quality { mobile: boolean; tier: number; shadowSize: number; density: number }

// ---- материалы и модели ----
export interface TextureSet { map: THREE.Texture; normalMap: THREE.Texture; tile: Vec2 }
export interface Textures { ready: Promise<unknown>; noise: THREE.Texture; get(name: string): TextureSet }
export interface Mats { ready: Promise<unknown>; names: string[]; textures: Textures; get(name: string): THREE.MeshStandardMaterial }
export interface Models { has(name: string): boolean; get(name: string): THREE.Object3D | null; names(): string[] }

// ---- части сцены: то, чем они пользуются друг у друга ----
export interface Part { group?: THREE.Object3D; update?(dt: number, t: number): void }
export interface WorldPart extends Part {
  group: THREE.Group; ripple(x: number, z: number, power?: number): void; bridgeY(x: number): number; shoreStones: ShoreStone[]; setLamps(list: THREE.Vector4[]): void;
  /** Раздвинуть створки сёдзи перед столиком (или вернуть как было). */
  setShoji(open: boolean, instant?: boolean): void;
}
export interface ShoreStone extends PointXZ { r: number }
export interface FloraPart extends Part { group: THREE.Group; makeBush(kind: GreenKind, seed: number): THREE.Object3D | null }
export interface LifePart extends Part { /** Бабочка, за которой следит кот. */ lure: PointXYZ }
export interface AudioPart extends Part { unlock(): void; setEnabled(on: boolean): void; setVolumes(v: Partial<Volumes>): void; /** Короткий пример группы, когда двигают её ползунок. */ preview(group: keyof Volumes): void }
/** Громкости 0..1; 0.75 — задуманный баланс. */
export interface Volumes {
  master: number; music: number;
  /** ветер, листва, стволы бамбука */ wind: number;
  /** ручей, пруд, капли */ water: number;
  /** удар бамбука сиси-одоси */ shishi: number;
  /** стук деревянных табличек эма */ plaques: number;
  /** колокольчики фурин */ chimes: number;
  /** птицы, сверчки, кот, лягушка, карпы */ life: number;
  /** песок, камни, чай, сёдзи, интерфейс */ hands: number;
}

/** Пока двор собирается, части появляются по одной: читать через ?. */
/** Небо отдаёт цвета текущего часа: по ним красится отражение в пруду. */
export interface SkyPart extends Part {
  readonly landscape: LandscapeName;
  /** Сменить вид за оградой; instant — без растворения. */
  setLandscape(name: LandscapeName, instant?: boolean): void;
  palette: Record<'zen' | 'mid' | 'hor' | 'sun', THREE.Color>;
}
/** Чаепитие. Живёт на столике в комнате; работает, пока игрок сидит за ним. */
export interface TeaPart extends Part {
  group: THREE.Group; readonly phase: TeaPhase; readonly level: number;
  /** Следующее уместное действие: пусто — налить, налито — глоток. false — сейчас нельзя. */
  next(): boolean;
  /** Сел за столик или встал: незаконченное движение завершается сразу. */
  setActive(on: boolean): void;
}
export interface Parts {
  mats?: Mats; sky?: SkyPart; world?: WorldPart; flora?: FloraPart; props?: Part; life?: LifePart; audio?: AudioPart;
  sand?: import('../sand/index.ts').SandPart; tea?: TeaPart; game?: import('../game/index.ts').Game;
}
export type PartKey = keyof Parts;

/** Общий контекст. app и models появляются до первой части, которой они нужны. */
export interface Ctx {
  THREE: typeof THREE; scene: THREE.Scene; camera: THREE.PerspectiveCamera; renderer: THREE.WebGLRenderer; canvas: HTMLCanvasElement;
  bus: Bus; env: Env; layout: typeof layoutModule; quality: Quality; mats: Mats; models?: Models; parts: Parts;
  app: import('../app/types.ts').App;
  /** Тени пересчитать в ближайшем кадре. */
  shadowsDirty: boolean; QA: boolean;
  /** Камерой управляет тест. */
  freeCamera?: boolean;
  /** Держать полный FPS. */
  poke?(): void;
}
