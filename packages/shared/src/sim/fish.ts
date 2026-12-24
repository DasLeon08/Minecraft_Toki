/** Fischarten: Wo, wann und bei welchem Wetter sie beissen, und wie gross sie werden. */
import { Biome } from '../gen/biomes';
import { FISH_ITEMS, RAW_GOLDBARSCH, RAW_SILBERLING, type FishKey } from '../registry/items';

export type FishId = 'silberling' | 'goldbarsch' | FishKey;

/** Umstände an der Stelle des Schwimmers. */
export interface FishingSpot {
  biome: Biome | null;
  /** Anteil des Tages 0–1 (0 = Sonnenaufgang, 0,5 = Sonnenuntergang). */
  day: number;
  /** 0 = klar, 1 = Regen, 2 = Gewitter. */
  weather: number;
  /** Unter der Erde (kein Himmelslicht). */
  cave: boolean;
}

export interface FishDef {
  id: FishId;
  item: number;
  /** Häufigkeit, wenn die Umstände passen. */
  weight: number;
  /** Grösse in Zentimetern, klein bis riesig. */
  size: [number, number];
  /** Kurz fürs Buch. */
  where: string;
  when: string;
  fits: (s: FishingSpot) => boolean;
}

const night = (s: FishingSpot): boolean => s.day > 0.54 && s.day < 0.96;
/** Dämmerung: die halbe Stunde um Auf- und Untergang. */
const dusk = (s: FishingSpot): boolean => s.day > 0.94 || s.day < 0.05 || (s.day > 0.45 && s.day < 0.56);
const at = (...b: Biome[]) => (s: FishingSpot): boolean => !s.cave && s.biome !== null && b.includes(s.biome);
const SEA = at(Biome.Ocean, Biome.Beach, Biome.Reef, Biome.Kelp);
const fresh = (s: FishingSpot): boolean => !s.cave && s.biome !== Biome.Ocean && s.biome !== Biome.Reef && s.biome !== Biome.Kelp && s.biome !== Biome.Beach && s.biome !== Biome.Rim;

export const FISHES: readonly FishDef[] = [
  { id: 'silberling', item: RAW_SILBERLING, weight: 60, size: [12, 32], where: 'überall', when: 'immer', fits: (s) => !s.cave },
  { id: 'goldbarsch', item: RAW_GOLDBARSCH, weight: 24, size: [20, 55], where: 'überall', when: 'am Tag', fits: (s) => !s.cave && !night(s) },
  { id: 'wiesenploetze', item: FISH_ITEMS.wiesenploetze, weight: 30, size: [14, 38], where: 'Ebene, Blumenwiese, Wald', when: 'bei Regen', fits: (s) => at(Biome.Plains, Biome.Meadow, Biome.Forest)(s) && s.weather > 0 },
  { id: 'kupferkarausche', item: FISH_ITEMS.kupferkarausche, weight: 28, size: [16, 44], where: 'Savanne, Birkenhain', when: 'am Tag', fits: (s) => at(Biome.Savanna, Biome.BirchGrove)(s) && !night(s) },
  { id: 'sandgruendling', item: FISH_ITEMS.sandgruendling, weight: 30, size: [8, 22], where: 'Strand, Wüste', when: 'am Tag', fits: (s) => at(Biome.Beach, Biome.Desert)(s) && !night(s) },
  { id: 'eiszander', item: FISH_ITEMS.eiszander, weight: 30, size: [30, 85], where: 'Schneefelder, Taiga, Gebirge', when: 'immer', fits: at(Biome.Snowfields, Biome.Taiga, Biome.Mountains) },
  { id: 'farnhecht', item: FISH_ITEMS.farnhecht, weight: 26, size: [40, 110], where: 'Dschungel, Fluss', when: 'in der Dämmerung', fits: (s) => at(Biome.Jungle, Biome.River)(s) && dusk(s) },
  { id: 'schlammwels', item: FISH_ITEMS.schlammwels, weight: 30, size: [55, 150], where: 'Sumpf', when: 'nachts oder bei Regen', fits: (s) => at(Biome.Swamp)(s) && (night(s) || s.weather > 0) },
  { id: 'mondkarpfen', item: FISH_ITEMS.mondkarpfen, weight: 18, size: [25, 70], where: 'Seen und Flüsse', when: 'in klaren Nächten', fits: (s) => fresh(s) && night(s) && s.weather === 0 },
  { id: 'tiefenaal', item: FISH_ITEMS.tiefenaal, weight: 22, size: [50, 140], where: 'Ozean', when: 'nachts', fits: (s) => at(Biome.Ocean, Biome.Reef, Biome.Kelp)(s) && night(s) },
  { id: 'sturmmakrele', item: FISH_ITEMS.sturmmakrele, weight: 40, size: [25, 60], where: 'Ozean, Strand', when: 'bei Gewitter', fits: (s) => SEA(s) && s.weather === 2 },
  { id: 'blindling', item: FISH_ITEMS.blindling, weight: 50, size: [6, 20], where: 'unter der Erde', when: 'immer', fits: (s) => s.cave },
  { id: 'bartkoenig', item: FISH_ITEMS.bartkoenig, weight: 1.4, size: [150, 240], where: 'Fluss, Sumpf', when: 'bei Sonnenaufgang', fits: (s) => at(Biome.River, Biome.Swamp)(s) && (s.day > 0.95 || s.day < 0.07) },
];

export const fishDef = (id: string): FishDef | undefined => FISHES.find((f) => f.id === id);
export const fishByItem = (item: number): FishDef | undefined => FISHES.find((f) => f.item === item);

export interface Catch {
  fish: FishDef;
  cm: number;
}

/** Zieht einen passenden Fisch. `quick` 0–1: Wie schnell kam der Anhieb? Schnelle Reaktion bringt grössere und seltenere. */
export function pickFish(spot: FishingSpot, rand: () => number, quick: number): Catch {
  const list = FISHES.filter((f) => f.fits(spot));
  if (!list.length) list.push(FISHES[0]);
  // Seltene Arten profitieren vom schnellen Anhieb
  const w = (f: FishDef): number => f.weight * (f.weight < 40 ? 0.7 + quick * 0.6 : 1);
  let r = rand() * list.reduce((a, f) => a + w(f), 0);
  const fish = list.find((f) => (r -= w(f)) <= 0) ?? list[0];
  // Mittelwert zweier Würfe: meist mittlere Grössen, Riesen bleiben besonders
  const roll = ((rand() + rand()) / 2) * (0.72 + quick * 0.28);
  return { fish, cm: Math.round(fish.size[0] + (fish.size[1] - fish.size[0]) * roll) };
}
