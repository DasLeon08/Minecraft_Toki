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

/** Dreht einen Quader, der zur Wand im Süden (+Z) zeigt, auf die vier Blickrichtungen 0–3 (N, O, S, W). */
const turned = (b: Box, f: number): Box =>
  f === 0 ? b : f === 1 ? [16 - b[5], b[1], b[0], 16 - b[2], b[4], b[3]] : f === 2 ? [16 - b[3], b[1], 16 - b[5], 16 - b[0], b[4], 16 - b[2]] : [b[2], b[1], 16 - b[3], b[5], b[4], 16 - b[0]];

/**
 * Kletterseil. Zustand 0–3 = Haken an der Wand, 4 = an der Decke, 5 = Seil, 6 = Ende mit Knoten.
 * Rollt sich von selbst nach unten ab (`sim/ropes.ts`).
 */
export const ROPE = defineStates(218, 7, (s) => {
  const strand: Box = [7.25, 0, 7.25, 8.75, s < 5 ? 13 : 16, 8.75];
  const boxes: Box[] =
    s < 4
      ? [strand, ...([[7, 12, 7, 9, 14, 16], [6.5, 10, 14.5, 9.5, 16, 16]] as Box[]).map((b) => turned(b, s))]
      : s === 4
        ? [strand, [6.5, 13, 6.5, 9.5, 16, 9.5]]
        : s === 5
          ? [strand]
          : [[7.25, 3, 7.25, 8.75, 16, 8.75], [6.25, 2, 6.25, 9.75, 5, 9.75], [7, 0, 7, 9, 2, 9]];
  return {
    key: 'kletterseil',
    name: 'Kletterseil',
    all: 'seil',
    boxTex: s < 4 ? [undefined, 'eisenblock', 'eisenblock'] : s === 4 ? [undefined, 'eisenblock'] : undefined,
    icon: 'seil_rolle',
    shape: Shape.Box,
    boxes,
    solid: false,
    opaque: false,
    climbable: true,
    hardness: 0.2,
    kind: 'seil',
    mapColor: 0xb89458,
  };
});

/** Seilrolle: Ende einer Seilrutsche. Zustand 0 = Pfosten am Boden, 1–4 = Wand, 5 = Decke. Verbindungen stehen in der Block-Entity. */
export const PULLEY = defineStates(219, 6, (s) => {
  const wheel: Box[] = [[5.5, 11, 5.5, 10.5, 16, 10.5]];
  const wall: Box[] = [[5, 4, 13.5, 11, 13, 16], [7, 8, 10, 9, 10, 14], [5.5, 6.5, 5.5, 10.5, 11.5, 10.5]];
  const boxes: Box[] = s === 0 ? [[5, 0, 5, 11, 2, 11], [6.5, 2, 6.5, 9.5, 11, 9.5], ...wheel] : s === 5 ? [[5, 14, 5, 11, 16, 11], [7, 6, 7, 9, 14, 9], [5.5, 1, 5.5, 10.5, 6, 10.5]] : wall.map((b) => turned(b, s - 1));
  return {
    key: 'seilrolle',
    name: 'Seilrolle',
    all: 'eisenblock',
    boxTex: s === 0 ? ['eisenblock', 'eiche_rinde', 'seil_rolle'] : ['eiche_bretter', 'eisenblock', 'seil_rolle'],
    icon: 'seilrolle',
    shape: Shape.Box,
    boxes,
    solid: false,
    opaque: false,
    interactive: true,
    hardness: 1.2,
    kind: 'seilrolle',
    mapColor: 0x9a9aa2,
  };
});
