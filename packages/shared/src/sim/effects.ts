/** Kräuterkunde: Wirkungen von Elixieren und was im Kräuterkessel entsteht. */
import { CACTUS, EMBER_POPPY, GLIMM_DUST, LAVENDER, LILY_PAD, REED, SPOT_MUSHROOM, STAR_FLOWER, SUNCUP } from '../registry/blocks';
import { ELIXIRS, getItem, RUNE_CRYSTAL, WATER_BOTTLE, type ElixirKey } from '../registry/items';

export enum Effect {
  Eile = 0,
  Sprung = 1,
  Federleicht = 2,
  Nachtsicht = 3,
  Wasseratmung = 4,
  Feuerschutz = 5,
  Kraft = 6,
}

export const EFFECTS: readonly { id: Effect; name: string; info: string; color: number }[] = [
  { id: Effect.Eile, name: 'Eile', info: 'schneller laufen', color: 0xf6cc42 },
  { id: Effect.Sprung, name: 'Sprungkraft', info: 'höher springen', color: 0x7e9cf4 },
  { id: Effect.Federleicht, name: 'Federleicht', info: 'sanft zu Boden gleiten', color: 0xdfe8c8 },
  { id: Effect.Nachtsicht, name: 'Nachtsicht', info: 'im Dunkeln sehen', color: 0xa37ad8 },
  { id: Effect.Wasseratmung, name: 'Wasseratmung', info: 'unter Wasser atmen', color: 0x4aa8d8 },
  { id: Effect.Feuerschutz, name: 'Feuerschutz', info: 'Feuer und Lava schaden nicht', color: 0xf08a3c },
  { id: Effect.Kraft, name: 'Kraft', info: 'stärker zuschlagen', color: 0xc8486a },
];

/** [Wirkung, Stufe ab 1, Restzeit in Ticks] */
export type ActiveEffect = [Effect, number, number];

/** Pflanze → Elixier. */
export const BREW_PLANTS = new Map<number, ElixirKey>([
  [EMBER_POPPY, 'heilung'],
  [SUNCUP, 'eile'],
  [STAR_FLOWER, 'sprung'],
  [REED, 'federleicht'],
  [LAVENDER, 'nachtsicht'],
  [LILY_PAD, 'wasseratmung'],
  [CACTUS, 'feuerschutz'],
  [SPOT_MUSHROOM, 'kraft'],
]);

/** Zutaten, die ein Elixier verlängern bzw. verstärken. */
export const isAgent = (id: number): boolean => id === GLIMM_DUST[0] || id === RUNE_CRYSTAL;
export const isBottle = (id: number): boolean => id === WATER_BOTTLE || getItem(id)?.elixir !== undefined;

/**
 * Was wird aus einer Flasche? `plant` und `agent` dürfen fehlen.
 * Wasser + Pflanze (+ Zutat) ergibt ein Elixier; ein einfaches Elixier lässt sich nachträglich verfeinern.
 */
export function brewResult(bottle: number, plant: number | null, agent: number | null): number | null {
  const variant = agent === null ? 'normal' : agent === GLIMM_DUST[0] ? 'lang' : agent === RUNE_CRYSTAL ? 'stark' : null;
  if (!variant) return null;
  if (bottle === WATER_BOTTLE) {
    const kind = plant === null ? undefined : BREW_PLANTS.get(plant);
    return kind ? (ELIXIRS[kind][variant] ?? null) : null;
  }
  if (plant !== null || variant === 'normal') return null;
  for (const e of Object.values(ELIXIRS)) if (e.normal === bottle) return e[variant] ?? null;
  return null;
}

export const BREW_TICKS = 260;
