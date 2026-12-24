/** Biome der Oberwelt. */
export enum Biome {
  Ocean = 0,
  Beach = 1,
  Plains = 2,
  Forest = 3,
  Desert = 4,
  Mountains = 5,
  Snowfields = 6,
  Taiga = 7,
  Swamp = 8,
  // Ab Generator 3
  Savanna = 9,
  BirchGrove = 10,
  Meadow = 11,
  Jungle = 12,
  River = 13,
  /** Sternenrand (Version 0.4). */
  Rim = 14,
  // Ab Generator 6
  Autumn = 15,
  Geyser = 16,
  Ash = 17,
  Reef = 18,
  Kelp = 19,
}

export const BIOME_NAMES: Record<Biome, string> = {
  [Biome.Ocean]: 'Ozean',
  [Biome.Beach]: 'Strand',
  [Biome.Plains]: 'Ebene',
  [Biome.Forest]: 'Wald',
  [Biome.Desert]: 'Wüste',
  [Biome.Mountains]: 'Gebirge',
  [Biome.Snowfields]: 'Schneefelder',
  [Biome.Taiga]: 'Taiga',
  [Biome.Swamp]: 'Sumpf',
  [Biome.Savanna]: 'Savanne',
  [Biome.BirchGrove]: 'Birkenhain',
  [Biome.Meadow]: 'Blumenwiese',
  [Biome.Jungle]: 'Dschungel',
  [Biome.River]: 'Fluss',
  [Biome.Rim]: 'Sternenrand',
  [Biome.Autumn]: 'Herbstwald',
  [Biome.Geyser]: 'Geysirfeld',
  [Biome.Ash]: 'Aschenland',
  [Biome.Reef]: 'Korallenriff',
  [Biome.Kelp]: 'Tangwald',
};

/** Farbfaktoren für Gras und Laub je Biom (werden mit der Textur multipliziert). */
export const BIOME_TINT: Record<Biome, { grass: [number, number, number]; leaves: [number, number, number] }> = {
  [Biome.Ocean]: { grass: [1, 1, 1], leaves: [1, 1, 1] },
  [Biome.Beach]: { grass: [1.05, 1, 0.9], leaves: [1, 1, 1] },
  [Biome.Plains]: { grass: [1.04, 0.95, 0.8], leaves: [1, 1, 0.95] },
  [Biome.Forest]: { grass: [0.86, 0.94, 0.88], leaves: [0.92, 0.95, 0.95] },
  [Biome.Desert]: { grass: [1.5, 1.08, 0.7], leaves: [1.3, 1.05, 0.75] },
  [Biome.Mountains]: { grass: [0.9, 0.96, 1.05], leaves: [0.9, 0.96, 1] },
  [Biome.Snowfields]: { grass: [0.86, 0.95, 1.2], leaves: [0.85, 0.95, 1.15] },
  [Biome.Taiga]: { grass: [0.78, 0.88, 1], leaves: [0.9, 0.95, 1.02] },
  [Biome.Swamp]: { grass: [0.88, 0.78, 0.62], leaves: [0.95, 0.9, 0.8] },
  [Biome.Savanna]: { grass: [1.5, 0.93, 0.68], leaves: [1.18, 1.02, 0.8] },
  [Biome.BirchGrove]: { grass: [1, 0.98, 0.86], leaves: [1.12, 1.05, 0.8] },
  [Biome.Meadow]: { grass: [0.92, 0.99, 0.92], leaves: [0.95, 1.02, 1] },
  [Biome.Jungle]: { grass: [0.64, 0.92, 0.58], leaves: [0.85, 1.08, 0.8] },
  [Biome.River]: { grass: [0.95, 1, 0.9], leaves: [1, 1, 1] },
  [Biome.Rim]: { grass: [0.7, 0.95, 1.3], leaves: [0.9, 1, 1.2] },
  [Biome.Autumn]: { grass: [1.56, 0.95, 0.52], leaves: [1.25, 0.95, 0.7] },
  [Biome.Geyser]: { grass: [1.12, 1, 0.8], leaves: [1, 1, 0.9] },
  [Biome.Ash]: { grass: [1.1, 0.72, 0.6], leaves: [0.9, 0.7, 0.6] },
  [Biome.Reef]: { grass: [1, 1, 1], leaves: [1, 1, 1] },
  [Biome.Kelp]: { grass: [1, 1, 1], leaves: [1, 1, 1] },
};
/** Ist es hier kalt genug für Schnee statt Regen? In der Höhe fällt überall Schnee. */
export function isSnowy(biome: Biome, y: number): boolean {
  return biome === Biome.Snowfields || biome === Biome.Taiga || y > 112;
}
/** In der Wüste und Savanne regnet es nicht. */
export function isDry(biome: Biome): boolean {
  return biome === Biome.Desert || biome === Biome.Savanna || biome === Biome.Rim || biome === Biome.Ash;
}

/** Offenes Meer samt Riffen und Tangwäldern. */
export const isSea = (biome: Biome): boolean => biome === Biome.Ocean || biome === Biome.Reef || biome === Biome.Kelp;

/** Hier ziehen Sandstürme durch. */
export const isSandy = (biome: Biome): boolean => biome === Biome.Desert || biome === Biome.Savanna;

/** Version der Weltgenerierung für neue Welten (wird in den Weltdaten gespeichert). */
export const GENERATOR_VERSION = 6;
