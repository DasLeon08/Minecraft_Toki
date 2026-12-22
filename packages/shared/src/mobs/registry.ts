/** Kreaturen als Daten: Werte, Beute, Verhalten. Eigene Entwürfe und Namen (siehe docs/NAMING.md). */
import {
  BOAT,
  CARROT,
  COOKED_GRUNZEL,
  COOKED_HORNRIND,
  COOKED_PICKHUHN,
  COOKED_SILBERLING,
  COOKED_WOLLBOCK,
  FEATHER,
  GOLD_COIN,
  LEATHER,
  LUMIT,
  MOSS_CLUMP,
  PUMPKIN_SEEDS,
  RAW_GRUNZEL,
  RAW_HORNRIND,
  RAW_PICKHUHN,
  RAW_SILBERLING,
  RAW_WOLLBOCK,
  SPORE_POWDER,
  THORN,
  THREAD,
  WHEAT_ITEM,
  WHEAT_SEEDS,
} from '../registry/items';
import { GLIMM_DUST, WOOL } from '../registry/blocks';
import type { ItemStack } from '../sim/inventory';

export enum MobType {
  Wollbock = 0,
  Grunzel = 1,
  Hornrind = 2,
  Pickhuhn = 3,
  Moderling = 4,
  Dornling = 5,
  Krabbler = 6,
  Sporling = 7,
  Steinhueter = 8,
  Siedler = 9,
  Kahn = 10,
  Silberling = 11,
  Glimmqualle = 12,
}

export type MobBrain = 'tier' | 'nahkampf' | 'fernkampf' | 'kletterer' | 'berster' | 'waechter' | 'siedler' | 'gefaehrt' | 'fisch' | 'qualle';

export interface MobDef {
  type: MobType;
  key: string;
  name: string;
  /** Akkusativ für Meldungen («von einem Moderling»). */
  killer: string;
  hostile: boolean;
  brain: MobBrain;
  health: number;
  width: number;
  height: number;
  /** Laufgeschwindigkeit (Spieler gehend = 0,1). */
  speed: number;
  attack: number;
  /** Widerstand gegen Rückstoss 0–1. */
  heavy: number;
  xp: [number, number];
  /** Futter zum Anlocken und Züchten. */
  food: number[];
  /** Zerfällt im Sonnenlicht. */
  sunWeak: boolean;
  /** Tonhöhe der Laute. */
  pitch: number;
  loot: (rand: () => number, ctx: LootContext) => ItemStack[];
}

export interface LootContext {
  burning: boolean;
  sheared: boolean;
  variant: number;
}

const n = (rand: () => number, a: number, b: number): number => a + Math.floor(rand() * (b - a + 1));
const stack = (id: number, count: number): ItemStack[] => (count > 0 ? [{ id, count }] : []);

export const MOBS: readonly MobDef[] = [
  {
    type: MobType.Wollbock,
    key: 'wollbock',
    name: 'Wollbock',
    killer: 'einem Wollbock',
    hostile: false,
    brain: 'tier',
    health: 8,
    width: 0.9,
    height: 1.3,
    speed: 0.055,
    attack: 0,
    heavy: 0,
    xp: [1, 3],
    food: [WHEAT_ITEM],
    sunWeak: false,
    pitch: 0.9,
    loot: (r, c) => [...stack(c.burning ? COOKED_WOLLBOCK : RAW_WOLLBOCK, n(r, 1, 2)), ...stack(WOOL[c.variant] ?? WOOL[0], c.sheared ? 0 : 1)],
  },
  {
    type: MobType.Grunzel,
    key: 'grunzel',
    name: 'Grunzel',
    killer: 'einem Grunzel',
    hostile: false,
    brain: 'tier',
    health: 10,
    width: 0.9,
    height: 0.9,
    speed: 0.06,
    attack: 0,
    heavy: 0,
    xp: [1, 3],
    food: [CARROT],
    sunWeak: false,
    pitch: 0.7,
    loot: (r, c) => stack(c.burning ? COOKED_GRUNZEL : RAW_GRUNZEL, n(r, 1, 3)),
  },
  {
    type: MobType.Hornrind,
    key: 'hornrind',
    name: 'Hornrind',
    killer: 'einem Hornrind',
    hostile: false,
    brain: 'tier',
    health: 14,
    width: 1,
    height: 1.4,
    speed: 0.05,
    attack: 3,
    heavy: 0.3,
    xp: [1, 3],
    food: [WHEAT_ITEM],
    sunWeak: false,
    pitch: 0.45,
    loot: (r, c) => [...stack(c.burning ? COOKED_HORNRIND : RAW_HORNRIND, n(r, 1, 3)), ...stack(LEATHER, n(r, 0, 2))],
  },
  {
    type: MobType.Pickhuhn,
    key: 'pickhuhn',
    name: 'Pickhuhn',
    killer: 'einem Pickhuhn',
    hostile: false,
    brain: 'tier',
    health: 4,
    width: 0.5,
    height: 0.8,
    speed: 0.055,
    attack: 0,
    heavy: 0,
    xp: [1, 2],
    food: [WHEAT_SEEDS, PUMPKIN_SEEDS],
    sunWeak: false,
    pitch: 1.9,
    loot: (r, c) => [...stack(c.burning ? COOKED_PICKHUHN : RAW_PICKHUHN, 1), ...stack(FEATHER, n(r, 0, 2))],
  },
  {
    type: MobType.Moderling,
    key: 'moderling',
    name: 'Moderling',
    killer: 'einem Moderling',
    hostile: true,
    brain: 'nahkampf',
    health: 20,
    width: 0.7,
    height: 1.7,
    speed: 0.066,
    attack: 3,
    heavy: 0,
    xp: [5, 5],
    food: [],
    sunWeak: true,
    pitch: 0.55,
    loot: (r) => [...stack(MOSS_CLUMP, n(r, 0, 2)), ...(r() < 0.04 ? stack(CARROT, 1) : []), ...(r() < 0.05 ? stack(GOLD_COIN, 1) : [])],
  },
  {
    type: MobType.Dornling,
    key: 'dornling',
    name: 'Dornling',
    killer: 'einem Dornling',
    hostile: true,
    brain: 'fernkampf',
    health: 16,
    width: 0.7,
    height: 1.8,
    speed: 0.07,
    attack: 3,
    heavy: 0,
    xp: [5, 5],
    food: [],
    sunWeak: true,
    pitch: 1.3,
    loot: (r) => [...stack(THORN, n(r, 0, 3)), ...(r() < 0.1 ? stack(PUMPKIN_SEEDS, 1) : [])],
  },
  {
    type: MobType.Krabbler,
    key: 'krabbler',
    name: 'Höhlenkrabbler',
    killer: 'einem Höhlenkrabbler',
    hostile: true,
    brain: 'kletterer',
    health: 16,
    width: 1.2,
    height: 0.8,
    speed: 0.082,
    attack: 2,
    heavy: 0,
    xp: [5, 5],
    food: [],
    sunWeak: false,
    pitch: 2.2,
    loot: (r) => [...stack(THREAD, n(r, 0, 2)), ...stack(GLIMM_DUST[0], r() < 0.4 ? n(r, 1, 2) : 0)],
  },
  {
    type: MobType.Sporling,
    key: 'sporling',
    name: 'Sporling',
    killer: 'einem Sporling',
    hostile: true,
    brain: 'berster',
    health: 18,
    width: 0.8,
    height: 1.4,
    speed: 0.068,
    attack: 0,
    heavy: 0,
    xp: [5, 5],
    food: [],
    sunWeak: false,
    pitch: 1,
    loot: (r) => stack(SPORE_POWDER, n(r, 0, 2)),
  },
  {
    type: MobType.Steinhueter,
    key: 'steinhueter',
    name: 'Steinhüter',
    killer: 'einem Steinhüter',
    hostile: true,
    brain: 'waechter',
    health: 80,
    width: 1.3,
    height: 2.6,
    speed: 0.06,
    attack: 8,
    heavy: 0.9,
    xp: [50, 50],
    food: [],
    sunWeak: false,
    pitch: 0.25,
    loot: (r) => [...stack(LUMIT, n(r, 2, 4)), ...stack(GOLD_COIN, n(r, 8, 16))],
  },
  {
    type: MobType.Siedler,
    key: 'siedler',
    name: 'Siedler',
    killer: 'einem Siedler',
    hostile: false,
    brain: 'siedler',
    health: 20,
    width: 0.6,
    height: 1.8,
    speed: 0.055,
    attack: 0,
    heavy: 0,
    xp: [0, 0],
    food: [],
    sunWeak: false,
    pitch: 1.05,
    loot: () => [],
  },
  {
    // Kein Lebewesen, aber beweglich, speicherbar und anklickbar wie eines (siehe sim/vehicles.ts)
    type: MobType.Kahn,
    key: 'kahn',
    name: 'Kahn',
    killer: 'einem Kahn',
    hostile: false,
    brain: 'gefaehrt',
    health: 5,
    width: 1.3,
    height: 0.55,
    speed: 0,
    attack: 0,
    heavy: 0.9,
    xp: [0, 0],
    food: [],
    sunWeak: false,
    pitch: 1,
    loot: () => [{ id: BOAT, count: 1 }],
  },
  {
    type: MobType.Silberling,
    key: 'silberling',
    name: 'Silberling',
    killer: 'einem Silberling',
    hostile: false,
    brain: 'fisch',
    health: 3,
    width: 0.45,
    height: 0.35,
    speed: 0.012,
    attack: 0,
    heavy: 0,
    xp: [1, 3],
    food: [],
    sunWeak: false,
    pitch: 2,
    loot: (_r, c) => [{ id: c.burning ? COOKED_SILBERLING : RAW_SILBERLING, count: 1 }],
  },
  {
    type: MobType.Glimmqualle,
    key: 'glimmqualle',
    name: 'Glimmqualle',
    killer: 'einer Glimmqualle',
    hostile: false,
    brain: 'qualle',
    health: 8,
    width: 0.8,
    height: 0.8,
    speed: 0.006,
    attack: 2,
    heavy: 0.2,
    xp: [2, 4],
    food: [],
    sunWeak: false,
    pitch: 1.6,
    loot: (r) => stack(GLIMM_DUST[0], n(r, 1, 3)),
  },
];

export const HOSTILE_TYPES = [MobType.Moderling, MobType.Dornling, MobType.Krabbler, MobType.Sporling];
export const ANIMAL_TYPES = [MobType.Wollbock, MobType.Grunzel, MobType.Hornrind, MobType.Pickhuhn];

/** Anzeige-Flags im Snapshot. */
export const MobFlag = { Baby: 1, Sheared: 2, Fire: 4, Angry: 8, Dying: 16, Grazing: 32, Love: 64 } as const;

/** [id, typ, x, y, z, yaw, kopfYaw, kopfPitch, flags, variante, aufgebläht 0–10, verletzt 0/1] */
export type MobSnapshot = [number, number, number, number, number, number, number, number, number, number, number, number];
