/**
 * Sternkunde (ab Version 0.3): Sternenlinse und Falterglas.
 * IDs und Reihenfolge der `defineStates`-Aufrufe sind Teil des Speicherformats: nur hinten anhängen.
 */
import './blocksDeko'; // vorher: die Zustands-IDs werden fortlaufend vergeben
import { define, defineStates, Shape, type Box } from './blockCore';

function rotateY(b: Box, times: number): Box {
  let r = b;
  for (let i = 0; i < times; i++) r = [16 - r[5], r[1], r[0], 16 - r[2], r[4], r[3]];
  return r;
}

/** Fernrohr auf einem Ständer, schräg nach oben gerichtet (Grundform blickt nach Norden, −Z). */
const LENS: Box[] = [
  [3, 0, 3, 13, 2, 13],
  [7, 2, 7, 9, 7, 9],
  [7, 5, 11, 9, 7, 15],
  [6, 6, 8, 10, 10, 13],
  [5.5, 8, 4, 10.5, 13, 9],
  [5, 10, 0, 11, 16, 5],
];

/** Sternenlinse; Zustand = Richtung (0–3), +4 = wach (zeigt den Weg zum Sternenrand). */
export const STAR_LENS = defineStates(182, 8, (s) => ({
  key: 'sternenlinse',
  name: 'Sternenlinse',
  all: 'linse_messing',
  shape: Shape.Box,
  boxes: LENS.map((b) => rotateY(b, s & 3)),
  boxTex: ['polierter_tiefenstein', undefined, 'linse_rohr', undefined, 'linse_rohr', s >= 4 ? 'linse_glas_wach' : 'linse_glas'],
  lightEmission: s >= 4 ? 12 : 5,
  hardness: 3,
  tool: 'spitzhacke',
  harvestTier: 0,
  interactive: true,
  kind: 'linse',
  mapColor: 0xc8963c,
}));

/** Glutfalter im Glas: kleine Lampe, die flackert, solange man sie stehen lässt. */
export const MOTH_GLASS = define(183, {
  key: 'falterglas',
  name: 'Falterglas',
  all: 'falterglas',
  shape: Shape.Box,
  boxes: [
    [5, 0, 5, 11, 8, 11],
    [6, 8, 6, 10, 10, 10],
  ],
  boxTex: [undefined, 'eiche_rinde'],
  lightEmission: 12,
  hardness: 0.3,
  mapColor: 0xffb04a,
});
