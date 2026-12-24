/**
 * Neu in Version 0.7: Kochstelle und Einrichtung.
 * IDs und Reihenfolge der `defineStates`-Aufrufe sind Teil des Speicherformats: nur hinten anhängen.
 */
import './blocksHoehle'; // vorher: die Zustands-IDs werden fortlaufend vergeben
import { defineStates, Shape, type Box } from './blockCore';
import type { TextureName } from './textures';

const HEARTH: Box[] = [
  // Vier Steine, zwei gekreuzte Scheite, Topf mit Rand und zwei Henkeln
  [1, 0, 1, 5, 4, 5],
  [11, 0, 1, 15, 4, 5],
  [1, 0, 11, 5, 4, 15],
  [11, 0, 11, 15, 4, 15],
  [6.5, 0, 2, 9.5, 2.5, 14],
  [2, 0.5, 6.5, 14, 3, 9.5],
  [3, 4, 3, 13, 11, 13],
  [2, 10, 2, 14, 12, 14],
  [0.5, 9, 6.5, 2, 11, 9.5],
  [14, 9, 6.5, 15.5, 11, 9.5],
];

/**
 * Kochstelle. Bit 0 = Feuer brennt; dazu 0 = leer, 2 = Zutaten im Topf, 4 = Essen fertig.
 * Inhalt, Brennstoff und Garzeit stehen in der Block-Entity.
 */
export const KITCHEN = defineStates(215, 6, (s) => {
  const wood: TextureName = s & 1 ? 'scheite_glut' : 'scheite';
  return {
    key: 'kochstelle',
    name: 'Kochstelle',
    top: (['topf_leer', 'topf_roh', 'topf_fertig'] as const)[s >> 1],
    side: 'topf_seite',
    bottom: 'topf_seite',
    shape: Shape.Box,
    boxes: HEARTH,
    boxTex: ['bruchstein', 'bruchstein', 'bruchstein', 'bruchstein', wood, wood, undefined, undefined, 'topf_seite', 'topf_seite'],
    lightEmission: s & 1 ? 11 : 0,
    hardness: 2,
    tool: 'spitzhacke',
    harvestTier: 0,
    interactive: true,
    kind: 'kochstelle',
    mapColor: 0x4a4650,
  };
});

/** Vom Himmel gefallen. Zustand 0 = glüht noch (mehr Splitter), 1 = am Morgen erkaltet. */
export const STAR_ROCK = defineStates(216, 2, (s) => ({
  key: 'sternenbrocken',
  name: 'Sternenbrocken',
  all: s ? 'sternenbrocken_kalt' : 'sternenbrocken',
  lightEmission: s ? 3 : 13,
  hardness: 3.5,
  tool: 'spitzhacke',
  harvestTier: 1,
  randomTicks: s === 0,
  kind: 'sternenbrocken',
  mapColor: 0x6a5a8a,
}));

/** Fundstelle. Zustand 0 = aufgewühlte Erde (Versteck eines Irrlichts), 1 = Sandverwehung mit etwas darin. */
export const FIND_SPOT = defineStates(217, 2, (s) => ({
  key: 'fundstelle',
  name: s ? 'Sandverwehung' : 'Aufgewühlte Erde',
  all: s ? 'verwehung' : 'fundstelle',
  ...(s ? { shape: Shape.Box, boxes: [[1, 0, 1, 15, 4, 15], [3, 4, 3, 13, 7, 12]] as Box[] } : {}),
  hardness: 0.7,
  tool: 'schaufel',
  randomTicks: s === 1,
  inCatalog: false,
  kind: 'fundstelle',
  mapColor: s ? 0xd8c080 : 0x6a4a2c,
}));
