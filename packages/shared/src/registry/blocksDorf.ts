/**
 * Dörfer und Gleise (ab Version 0.5): Schienen, Dorfglocke, Wimpelkette.
 * IDs und Reihenfolge der `defineStates`-Aufrufe sind Teil des Speicherformats: nur hinten anhängen.
 */
import './blocksStern'; // vorher: die Zustands-IDs werden fortlaufend vergeben
import { defineStates, RenderLayer, Shape, type BlockInput, type BlockKind, type Box } from './blockCore';
import type { TextureName } from './textures';

/**
 * Formen einer Schiene: 0 = Nord–Süd, 1 = Ost–West, 2–5 = bergauf nach N/O/S/W,
 * 6–9 = Kurven Süd–Ost, Süd–West, Nord–West, Nord–Ost.
 */
export const RAIL_ENDS: readonly (readonly [number, number])[] = [
  [0, 2],
  [3, 1],
  [2, 0],
  [3, 1],
  [0, 2],
  [1, 3],
  [2, 1],
  [2, 3],
  [0, 3],
  [0, 1],
];
/** Richtung, in die es bergauf geht (−1 = eben). */
export const RAIL_UP: readonly number[] = [-1, -1, 0, 1, 2, 3, -1, -1, -1, -1];

const rail = (key: string, name: string, kind: BlockKind, tex: TextureName, extra: Partial<BlockInput> = {}): BlockInput => ({
  key,
  name,
  all: tex,
  shape: Shape.Rail,
  layer: RenderLayer.Cutout,
  solid: false,
  hardness: 0.7,
  tool: 'spitzhacke',
  kind,
  mapColor: 0x8a7a68,
  ...extra,
});
const slopeBox = (shape: number): Box[] => [[0, 0, 0, 16, RAIL_UP[shape] >= 0 ? 8 : 2, 16]];

export const RAIL = defineStates(195, 10, (s) => rail('schiene', 'Schiene', 'schiene', s >= 6 ? 'schiene_kurve' : 'schiene', { boxes: slopeBox(s), icon: 'schiene' }));
/** Beschleunigt mit Glimmstrom, bremst ohne; Zustand = Form (0–5) + 6 × an. */
export const POWER_RAIL = defineStates(196, 12, (s) => rail('triebschiene', 'Triebschiene', 'triebschiene', s >= 6 ? 'triebschiene_an' : 'triebschiene', { boxes: slopeBox(s % 6), icon: 'triebschiene_an', lightEmission: s >= 6 ? 4 : 0 }));
/** Gibt ein Signal, solange eine Lore darauf steht; Zustand = Form (0–5) + 6 × gedrückt. */
export const SENSOR_RAIL = defineStates(197, 12, (s) => rail('meldeschiene', 'Meldeschiene', 'meldeschiene', s >= 6 ? 'meldeschiene_an' : 'meldeschiene', { boxes: slopeBox(s % 6), icon: 'meldeschiene' }));

const turn = (b: Box): Box => [b[2], b[1], b[0], b[5], b[4], b[3]];
const BELL: Box[] = [
  [1, 0, 6, 3, 16, 10],
  [13, 0, 6, 15, 16, 10],
  [3, 13, 7, 13, 15, 9],
  [6, 10, 6, 10, 13, 10],
  [5, 5, 5, 11, 10, 11],
  [4, 4, 4, 12, 5, 12],
  [7, 2, 7, 9, 4, 9],
];

/** Dorfglocke; Zustand 0 = Balken Ost–West, 1 = Nord–Süd. */
export const VILLAGE_BELL = defineStates(198, 2, (s) => ({
  key: 'dorfglocke',
  name: 'Dorfglocke',
  all: 'glocke',
  shape: Shape.Box,
  boxes: s ? BELL.map(turn) : BELL,
  boxTex: ['eiche_rinde', 'eiche_rinde', 'eiche_rinde', undefined, undefined, undefined, 'eisenblock'],
  hardness: 2,
  tool: 'spitzhacke',
  interactive: true,
  kind: 'glocke',
  mapColor: 0xe0a83c,
}));

/** Wimpelkette; Zustand 0 = gespannt von West nach Ost, 1 = von Nord nach Süd. */
export const PENNANTS = defineStates(199, 2, (s) => ({
  key: 'wimpelkette',
  name: 'Wimpelkette',
  all: 'wimpel',
  icon: 'wimpel',
  shape: Shape.Pennant,
  layer: RenderLayer.Cutout,
  solid: false,
  boxes: [s ? [7, 5, 0, 9, 16, 16] : [0, 5, 7, 16, 16, 9]],
  hardness: 0,
  kind: 'wimpel',
  mapColor: 0xd8503c,
}));
