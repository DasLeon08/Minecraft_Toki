/**
 * Neu in Version 0.7: Kochstelle und Einrichtung.
 * IDs und Reihenfolge der `defineStates`-Aufrufe sind Teil des Speicherformats: nur hinten anhängen.
 */
import './blocksHoehle'; // vorher: die Zustands-IDs werden fortlaufend vergeben
import { CLEAR_WATER, define, defineStates, RenderLayer, Shape, type Box } from './blockCore';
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

// ---------------------------------------------------------------------------
// Landschaften von Generator 6: Herbstwald, Geysirfeld, Aschenland
// ---------------------------------------------------------------------------
/** Ahornstamm. Zustand 1 = angezapft: Der Saft muss erst nachfliessen. */
export const MAPLE_LOG = defineStates(220, 2, (s) => ({
  key: 'ahornstamm',
  name: 'Ahornstamm',
  top: 'ahorn_kern',
  side: s ? 'ahorn_rinde_zapf' : 'ahorn_rinde',
  hardness: 2,
  tool: 'axt',
  randomTicks: s === 1,
  kind: 'ahornstamm',
  mapColor: 0x6a5648,
}));
/** Ahornlaub in Gold, Orange und Rot. */
export const MAPLE_LEAVES = defineStates(221, 3, (s) => ({
  key: 'ahornlaub',
  name: 'Ahornlaub',
  all: (['ahorn_laub_gold', 'ahorn_laub_orange', 'ahorn_laub_rot'] as const)[s],
  layer: RenderLayer.Cutout,
  opaque: false,
  lightFilter: 1,
  cullSame: true,
  hardness: 0.2,
  randomTicks: true,
  mapColor: [0xe0a83a, 0xd8742c, 0xb83a2c][s],
}));
export const MAPLE_PLANKS = define(222, { key: 'ahornbretter', name: 'Ahornbretter', all: 'ahorn_bretter', hardness: 2, tool: 'axt', mapColor: 0xc88a58 });
export const MAPLE_SAPLING = define(223, {
  key: 'ahornsetzling',
  name: 'Ahornsetzling',
  all: 'ahorn_setzling',
  shape: Shape.Cross,
  layer: RenderLayer.Cutout,
  solid: false,
  opaque: false,
  hardness: 0,
  kind: 'sapling',
  randomTicks: true,
  mapColor: 0xd8742c,
});
/** Laubhaufen: federt Stürze ab, manchmal liegt eine Kastanie darin. */
export const LEAF_PILE = define(224, {
  key: 'laubhaufen',
  name: 'Laubhaufen',
  all: 'laubhaufen',
  shape: Shape.Box,
  boxes: [[0, 0, 0, 16, 3, 16]],
  solid: false,
  replaceable: true,
  hardness: 0.1,
  tool: 'schaufel',
  mapColor: 0xc87830,
});
export const ASH = define(225, { key: 'asche', name: 'Asche', all: 'asche', hardness: 0.5, tool: 'schaufel', mapColor: 0x5a5658 });
export const BASALT = define(226, { key: 'basalt', name: 'Basalt', top: 'basalt_oben', side: 'basalt_seite', hardness: 1.8, tool: 'spitzhacke', harvestTier: 0, mapColor: 0x3a383e });
/** Glutstein: leuchtet, verbrennt alle, die ohne Vorsicht darauf treten. */
export const EMBER_STONE = define(227, { key: 'glutstein', name: 'Glutstein', all: 'glutstein', hardness: 1.2, tool: 'spitzhacke', harvestTier: 0, lightEmission: 9, mapColor: 0xc0501c });
export const CHARRED_LOG = define(228, { key: 'kohlestamm', name: 'Verkohlter Stamm', top: 'kohlestamm_oben', side: 'kohlestamm', hardness: 1.4, tool: 'axt', mapColor: 0x282428 });
export const ASH_BLOOM = define(229, {
  key: 'aschenblume',
  name: 'Aschenblume',
  all: 'aschenblume',
  shape: Shape.Cross,
  layer: RenderLayer.Cutout,
  solid: false,
  opaque: false,
  hardness: 0,
  lightEmission: 5,
  kind: 'aschenblume',
  mapColor: 0xff8a4a,
});
/** Sinter: Kalkterrassen, gefärbt von warmem Wasser (weiss, orange, türkis). */
export const SINTER = defineStates(230, 3, (s) => ({
  key: 'sinter',
  name: 'Sinter',
  all: (['sinter', 'sinter_orange', 'sinter_tuerkis'] as const)[s],
  hardness: 0.9,
  tool: 'spitzhacke',
  harvestTier: 0,
  mapColor: [0xe8e0cc, 0xe0985a, 0x68b8b0][s],
}));
/** Geysir: bricht regelmässig aus und trägt alles in die Höhe (`physics/geyser.ts`). Lässt sich mitnehmen. */
export const GEYSER = define(231, { key: 'geysir', name: 'Geysir', top: 'geysir_oben', side: 'sinter', bottom: 'sinter', hardness: 2, tool: 'spitzhacke', harvestTier: 1, kind: 'geysir', mapColor: 0x8ad0d8 });

// ---------------------------------------------------------------------------
// Unterwasserwelt (Generator 6). Pflanzen und Muscheln sind selbst Wasserquellen (`waterLevel: 0`):
// Wer sie wegnimmt, hinterlässt Wasser statt eines Lochs (siehe `isSeaBlock`).
// ---------------------------------------------------------------------------
const SEA_NAMES = ['Tang', 'Tang', 'Seegras', 'Leuchttang', 'Rote Fächeralge', 'Gelbe Fächeralge', 'Violette Fächeralge', 'Seeanemone'];
const SEA_TEX = ['tang', 'tang_spitze', 'seegras', 'leuchttang', 'faecher_rot', 'faecher_gelb', 'faecher_violett', 'anemone'] as const;
/** Meerespflanzen. 0 = Tangstängel, 1 = Tangspitze (wächst), 2 = Seegras, 3 = Leuchttang, 4–6 = Fächeralgen, 7 = Anemone. */
export const SEA_PLANT = defineStates(232, 8, (s) => ({
  key: 'meerespflanze',
  name: SEA_NAMES[s],
  all: SEA_TEX[s],
  shape: Shape.Cross,
  layer: RenderLayer.Cutout,
  solid: false,
  opaque: false,
  lightFilter: CLEAR_WATER,
  lightEmission: s === 3 ? 11 : s === 7 ? 4 : 0,
  hardness: 0,
  waterLevel: 0,
  randomTicks: s < 2,
  kind: 'meerespflanze',
  inCatalog: false,
  mapColor: [0x3a6a34, 0x4a7e3c, 0x4a9a58, 0x4ad8c0, 0xd8503c, 0xe8b83c, 0x9a5ac8, 0xf08ab0][s],
}));
/** Korallenstein in vier Farben, leuchtet schwach. An hellen Stellen wachsen Fächer darauf. */
export const CORAL = defineStates(233, 4, (s) => ({
  key: 'korallenstein',
  name: ['Roter Korallenstein', 'Gelber Korallenstein', 'Violetter Korallenstein', 'Blauer Korallenstein'][s],
  all: (['koralle_rot', 'koralle_gelb', 'koralle_violett', 'koralle_blau'] as const)[s],
  hardness: 0.9,
  tool: 'spitzhacke',
  harvestTier: 0,
  lightEmission: 3,
  randomTicks: true,
  kind: 'korallenstein',
  inCatalog: false,
  mapColor: [0xd0503e, 0xe0b040, 0x9458c0, 0x4a7ed8][s],
}));
/** Zustand: Bit 0 = offen, darüber der Inhalt (0 leer, 1 Sandkorn, 2 Perle). */
export const clamState = (open: boolean, content: 0 | 1 | 2): number => (content << 1) | (open ? 1 : 0);
export const CLAM = defineStates(234, 6, (s) => {
  const open = (s & 1) === 1;
  const shell: Box[] = [[2, 0, 2, 14, 2, 14], [1, 2, 1, 15, 5, 15]];
  // Offen: Der Deckel schwebt am Scharnier über der Schale, der Inhalt ist von drei Seiten zu sehen
  const boxes: Box[] = open ? [...shell, [2, 5, 2, 14, 6, 13], [4, 6, 12, 12, 10, 15], [1, 10, 2, 15, 13, 15], [3, 13, 4, 13, 15, 13]] : [...shell, [1, 5, 1, 15, 8, 15], [3, 8, 3, 13, 10, 13]];
  if (open && s >> 1) boxes.push(s >> 1 === 2 ? [6, 6, 5, 10, 10, 9] : [7, 6, 6, 9, 7, 8]);
  return {
    key: 'riesenmuschel',
    name: 'Riesenmuschel',
    all: 'muschel',
    shape: Shape.Box,
    layer: RenderLayer.Cutout,
    boxes,
    boxTex: open ? [undefined, undefined, 'muschel_innen', 'muschel_innen', undefined, undefined, s >> 1 === 1 ? 'sand' : 'perle_block'] : undefined,
    opaque: false,
    lightFilter: CLEAR_WATER,
    lightEmission: s === 5 ? 6 : 0,
    hardness: 1.6,
    tool: 'spitzhacke',
    harvestTier: 1,
    waterLevel: 0,
    interactive: true,
    randomTicks: true,
    kind: 'riesenmuschel',
    mapColor: 0xb8a8c8,
  };
});
/** Luftquelle: Aus ihr steigen Blasen, in denen man atmen kann. */
export const AIR_VENT = define(235, { key: 'luftquelle', name: 'Luftquelle', top: 'luftquelle_oben', side: 'luftquelle_seite', bottom: 'luftquelle_seite', hardness: 1.4, tool: 'spitzhacke', harvestTier: 0, lightEmission: 6, kind: 'luftquelle', mapColor: 0x6ad0e8 });
export const NACRE = defineStates(236, 2, (s) => ({
  key: 'perlmuttblock',
  name: s ? 'Perlmuttziegel' : 'Perlmuttblock',
  all: s ? 'perlmuttziegel' : 'perlmutt_block',
  hardness: 1.2,
  tool: 'spitzhacke',
  harvestTier: 0,
  inCatalog: s === 0,
  mapColor: 0xdcd4e6,
}));

// ---------------------------------------------------------------------------
// Glutschmiede (sim/forge.ts)
// ---------------------------------------------------------------------------
const RIM: Box[] = [[0, 9, 0, 16, 13, 3], [0, 9, 13, 16, 13, 16], [0, 9, 3, 3, 13, 13], [13, 9, 3, 16, 13, 13]];
/** Esse. Zustand = Zahl der Glutsteine (0–3), bei 3 ist sie entfacht. */
export const FORGE_HEARTH = defineStates(237, 4, (s) => ({
  key: 'esse',
  name: 'Esse',
  all: 'esse',
  shape: Shape.Box,
  boxes: [[0, 0, 0, 16, 9, 16], ...RIM, [3, 9, 3, 13, [10, 10, 11, 12][s], 13]],
  boxTex: [undefined, undefined, undefined, undefined, undefined, (['asche', 'glutstein', 'glutstein', 'glutherz'] as const)[s]],
  opaque: false,
  lightEmission: [0, 5, 9, 14][s],
  hardness: -1,
  interactive: true,
  kind: 'esse',
  mapColor: 0x4a3a38,
}));
/** Löschkübel: 0 = voll, 1 = gekippt. Holzdauben, ein Eisenreif und ein Bügel. */
const BUCKET: { boxes: Box[]; tex: (TextureName | undefined)[] }[] = [
  {
    boxes: [[3, 1, 3, 13, 2, 13], [2, 2, 2, 14, 12, 4], [2, 2, 12, 14, 12, 14], [2, 2, 4, 4, 12, 12], [12, 2, 4, 14, 12, 12], [1, 5, 1, 15, 7, 15], [4, 7, 4, 12, 11, 12], [7, 11, 1, 9, 16, 2], [7, 11, 14, 9, 16, 15]],
    tex: [undefined, undefined, undefined, undefined, undefined, 'eisenblock', 'wasser', 'eisenblock', 'eisenblock'],
  },
  {
    boxes: [[1, 3, 3, 2, 13, 13], [2, 12, 2, 12, 14, 14], [2, 2, 2, 12, 4, 14], [2, 4, 2, 12, 12, 4], [2, 4, 12, 12, 12, 14], [6, 1, 1, 8, 15, 2], [6, 1, 14, 8, 15, 15], [6, 14, 2, 8, 15, 14], [6, 1, 2, 8, 2, 14], [6, 14, 7, 8, 16, 9]],
    tex: [undefined, undefined, undefined, undefined, undefined, 'eisenblock', 'eisenblock', 'eisenblock', 'eisenblock', 'eisenblock'],
  },
];
export const QUENCH_BUCKET = defineStates(238, 2, (s) => ({
  key: 'loeschkuebel',
  name: 'Löschkübel',
  all: 'fichte_bretter',
  shape: Shape.Box,
  boxes: BUCKET[s].boxes,
  boxTex: BUCKET[s].tex,
  opaque: false,
  hardness: -1,
  interactive: true,
  randomTicks: s === 1,
  kind: 'loeschkuebel',
  mapColor: 0x6a4a30,
}));
/** Glutherz: Schmelzen, Kessel und Kochstellen daneben brauchen keinen Brennstoff mehr. */
export const EMBER_HEART = define(239, { key: 'glutherz', name: 'Glutherz', all: 'glutherz', hardness: 3, tool: 'spitzhacke', harvestTier: 0, lightEmission: 15, kind: 'glutherz', mapColor: 0xff7a2a });

// ---------------------------------------------------------------------------
// Ausstellen (sim/exhibits.ts)
// ---------------------------------------------------------------------------
/** Dreht einen Quader, der an der Südseite des Blocks sitzt, für die sechs Richtungen eines Rahmens. */
function frameBox([x0, y0, z0, x1, y1, z1]: Box, state: number): Box {
  switch (state) {
    case 0:
      return [x0, y0, z0, x1, y1, z1];
    case 1:
      return [16 - z1, y0, x0, 16 - z0, y1, x1];
    case 2:
      return [16 - x1, y0, 16 - z1, 16 - x0, y1, 16 - z0];
    case 3:
      return [z0, y0, 16 - x1, z1, y1, 16 - x0];
    case 4:
      return [x0, 16 - z1, y0, x1, 16 - z0, y1];
    default:
      return [x0, z0, y0, x1, z1, y1];
  }
}
const FRAME_PARTS: Box[] = [[2, 2, 15, 14, 14, 16], [1, 1, 14, 15, 3, 16], [1, 13, 14, 15, 15, 16], [1, 3, 14, 3, 13, 16], [13, 3, 14, 15, 13, 16]];
/** Schaurahmen: 0–3 = an der Wand (Richtung, in die er schaut), 4 = am Boden, 5 = an der Decke. */
export const FRAME = defineStates(240, 6, (s) => ({
  key: 'schaurahmen',
  name: 'Schaurahmen',
  icon: 'schaurahmen',
  all: 'fichte_bretter',
  shape: Shape.Box,
  boxes: FRAME_PARTS.map((b) => frameBox(b, s)),
  boxTex: ['rahmen_leinwand'],
  solid: false,
  opaque: false,
  hardness: 0.2,
  interactive: true,
  kind: 'rahmen',
  mapColor: 0x7a5836,
}));
/**
 * Rüstungsständer, zwei Blöcke hoch: 0–3 = unten, 4–7 = oben; Richtung, in die er schaut.
 * Arme und Rüstung zeichnet der Client, weil sie sich bewegen.
 */
export const STAND = defineStates(241, 8, (s) => {
  const turned = (s & 1) === 1;
  const bar = (y0: number, y1: number, half: number, thick: number): Box => (turned ? [8 - thick, y0, 8 - half, 8 + thick, y1, 8 + half] : [8 - half, y0, 8 - thick, 8 + half, y1, 8 + thick]);
  return {
    key: 'ruestungsstaender',
    name: 'Rüstungsständer',
    icon: 'ruestungsstaender',
    all: 'eiche_bretter',
    shape: Shape.Box,
    boxes: s < 4 ? [[2, 0, 2, 14, 1, 14], [7, 1, 7, 9, 16, 9], bar(11, 12, 3, 1)] : [[7, 0, 7, 9, 9, 9], bar(5, 7, 4, 1), [6, 9, 6, 10, 13, 10]],
    boxTex: s < 4 ? ['polierter_stein'] : undefined,
    opaque: false,
    hardness: 1,
    tool: 'axt',
    interactive: true,
    kind: 'staender',
    mapColor: 0xb08a54,
  };
});
/** Vitrine: 0 = leer, 1 = etwas liegt darin (dann brennt das Licht im Deckel). */
export const VITRINE = defineStates(242, 2, (s) => ({
  key: 'vitrine',
  name: 'Vitrine',
  all: 'glas',
  shape: Shape.Box,
  layer: RenderLayer.Cutout,
  boxes: [[1, 0, 1, 15, 3, 15], [2, 3, 2, 14, 14, 14], [1, 14, 1, 15, 16, 15], [6, 13, 6, 10, 14, 10], [1, 3, 1, 2, 14, 2], [14, 3, 1, 15, 14, 2], [1, 3, 14, 2, 14, 15], [14, 3, 14, 15, 14, 15]],
  boxTex: ['fichte_bretter', undefined, 'fichte_bretter', s ? 'leuchtkristall' : 'eisenblock', 'eisenblock', 'eisenblock', 'eisenblock', 'eisenblock'],
  opaque: false,
  hardness: 0.5,
  lightEmission: s ? 10 : 0,
  interactive: true,
  kind: 'vitrine',
  mapColor: 0xb8d8e0,
}));
export const EXHIBIT_KINDS: ReadonlySet<string> = new Set(['rahmen', 'vitrine', 'staender']);

// ---------------------------------------------------------------------------
// Fahnen (sim/design.ts, sim/weaving.ts). Das Tuch und die obere Hälfte des Masts zeichnet der Client.
// ---------------------------------------------------------------------------
/** Fahne: 0 = am Mast, 1–4 = Behang an der Wand (Richtung + 1). */
export const FLAG = defineStates(243, 5, (s) => ({
  key: 'fahne',
  name: 'Fahne',
  icon: 'fahne',
  all: 'fichte_bretter',
  shape: Shape.Box,
  boxes: s === 0 ? [[7, 0, 7, 9, 16, 9], [6, 0, 6, 10, 2, 10]] : [turned([0, 14, 14, 16, 16, 16], s - 1)],
  solid: false,
  opaque: false,
  hardness: 0.6,
  tool: 'axt',
  kind: 'fahne',
  mapColor: 0xe8e4da,
}));
/** Webstuhl: 0–3 = Richtung, in die er schaut. */
export const LOOM = defineStates(244, 4, (s) => ({
  key: 'webstuhl',
  name: 'Webstuhl',
  all: 'eiche_bretter',
  shape: Shape.Box,
  boxes: ([[1, 0, 11, 3, 16, 14], [13, 0, 11, 15, 16, 14], [1, 0, 3, 3, 8, 6], [13, 0, 3, 15, 8, 6], [3, 13, 11, 13, 15, 13], [3, 6, 2, 13, 8, 5], [3, 7, 5, 13, 9, 7], [3, 8, 7, 13, 13, 9], [1, 1, 6, 3, 3, 11], [13, 1, 6, 15, 3, 11]] as Box[]).map((b) => turned(b, s)),
  boxTex: [undefined, undefined, undefined, undefined, 'fichte_bretter', 'fichte_bretter', 'webstuhl_tuch', 'webstuhl_tuch'],
  opaque: false,
  hardness: 2,
  tool: 'axt',
  interactive: true,
  kind: 'webstuhl',
  mapColor: 0xb08a54,
}));

/** Spieldose (sim/musicbox.ts): 0–3 = Richtung, dazu 4 = spielt gerade. */
export const MUSIC_BOX = defineStates(245, 8, (s) => ({
  key: 'spieldose',
  name: 'Spieldose',
  all: 'fichte_bretter',
  shape: Shape.Box,
  // Kasten, Walze, Kamm, offener Deckel und die Kurbel, die beim Spielen oben steht
  boxes: ([[2, 0, 3, 14, 5, 13], [3, 5, 6, 13, 8, 9], [4, 5, 4, 12, 6, 5], [2, 5, 12, 14, 14, 13], s < 4 ? [14, 2, 7, 16, 3, 11] : [14, 2, 7, 16, 6, 8]] as Box[]).map((b) => turned(b, s & 3)),
  boxTex: [undefined, 'goldblock', 'eisenblock', undefined, 'eisenblock'],
  opaque: false,
  hardness: 0.8,
  tool: 'axt',
  interactive: true,
  kind: 'spieldose',
  mapColor: 0x7a5836,
}));

const CANDLE_COLORS = [['weiss', 'Weisse'], ['grau', 'Graue'], ['schwarz', 'Schwarze'], ['rot', 'Rote'], ['gelb', 'Gelbe'], ['gruen', 'Grüne'], ['blau', 'Blaue'], ['violett', 'Violette']] as const;

// ---------------------------------------------------------------------------
// Bestäuber (mobs/brummel.ts)
// ---------------------------------------------------------------------------
export const HIVE_FULL = 4;
const STRAW: Box[] = [[2, 0, 2, 14, 6, 14], [3, 6, 3, 13, 11, 13], [5, 11, 5, 11, 14, 11]];
/** Mit jeder Füllung quillt mehr Honig hervor. */
const OOZE: Box[] = [[6, 1, 1, 10, 2, 2], [3, 4, 1, 5, 6, 2], [11, 3, 1, 13, 6, 2], [5, 6, 2, 11, 9, 3]];
/** Wabenkorb aus Stroh: Richtung des Fluglochs × 5 + Füllung 0–4. Bewohner stehen in der Block-Entity. */
export const HIVE = defineStates(246, 20, (s) => {
  const fill = s % (HIVE_FULL + 1);
  return {
    key: 'wabenkorb',
    name: 'Wabenkorb',
    all: 'wabenkorb',
    shape: Shape.Box,
    boxes: [...STRAW, [6, 2, 1, 10, 4, 2] as Box, ...OOZE.slice(0, fill)].map((b) => turned(b, Math.floor(s / (HIVE_FULL + 1)))),
    boxTex: [undefined, undefined, undefined, 'wolle_schwarz', 'goldblock', 'goldblock', 'goldblock', 'goldblock'],
    opaque: false,
    hardness: 0.6,
    tool: 'axt',
    interactive: true,
    kind: 'wabenkorb',
    mapColor: 0xc8a24a,
  };
});
const CANDLE_AT: [number, number, number][][] = [[[7, 6, 7]], [[5, 7, 6], [9, 5, 9]], [[5, 7, 5], [9, 5, 7], [6, 4, 10]]];
/** Kerzen: Farbe × 6 + Anzahl − 1 (0–2) + 3, wenn sie brennen. */
export const CANDLE = defineStates(247, 48, (s) => {
  const [color, count, lit] = [Math.floor(s / 6), s % 3, s % 6 >= 3];
  const wool = `wolle_${CANDLE_COLORS[color][0]}` as TextureName;
  return {
    key: 'kerze',
    name: `${CANDLE_COLORS[color][1]} Kerze`,
    all: wool,
    shape: Shape.Box,
    boxes: CANDLE_AT[count].flatMap(([x, h, z]): Box[] => [[x, 0, z, x + 2, h, z + 2], [x, h, z, x + 1, h + (lit ? 2 : 1), z + 1]]),
    boxTex: CANDLE_AT[count].flatMap(() => [undefined, lit ? ('goldblock' as const) : ('wolle_schwarz' as const)]),
    solid: false,
    opaque: false,
    lightEmission: lit ? [6, 10, 13][count] : 0,
    hardness: 0.1,
    interactive: true,
    randomTicks: lit,
    kind: 'kerze',
    inCatalog: false,
    mapColor: 0xe8e0c8,
  };
});

// ---------------------------------------------------------------------------
// Eis und Rätselruinen (gen/ruins.ts, sim/riddles.ts)
// ---------------------------------------------------------------------------
/** 0 = blankes Eis, 1 = Eisziegel. Auf beidem rutscht man. */
export const ICE = defineStates(248, 2, (s) => ({
  key: 'eis',
  name: s ? 'Eisziegel' : 'Eis',
  all: s ? 'eisziegel' : 'eis',
  ...(s ? {} : { layer: RenderLayer.Translucent, opaque: false, cullSame: true, lightFilter: 1 }),
  slippery: true,
  hardness: s ? 0.8 : 0.4,
  tool: 'spitzhacke' as const,
  inCatalog: s === 0,
  mapColor: s ? 0xb4d8f0 : 0x9cccf4,
}));

/** Zustände des Rätselblocks 249. Was in einer Ruine noch zum Rätsel gehört, lässt sich nicht abbauen. */
export const Riddle = {
  LichtAus: 0,
  LichtAn: 1,
  /** Frostlicht zum Mitnehmen: aus und an. */
  LampeAus: 2,
  LampeAn: 3,
  /** Fünf Echosteine, danach dieselben klingend. */
  Echo: 4,
  EchoKlingt: 9,
  Lauschstein: 14,
  LauschtVor: 15,
  LauschGeloest: 16,
  /** Echosteine zum Mitnehmen, danach dieselben klingend. */
  Klang: 17,
  KlangKlingt: 22,
  /** Versperrt im Eisturm die Leiter. */
  Siegel: 27,
} as const;
const GEM = ['wolle_rot', 'wolle_gelb', 'wolle_gruen', 'wolle_blau', 'wolle_violett'] as const;
const TONE_NAME = ['Roter', 'Gelber', 'Grüner', 'Blauer', 'Violetter'];
const BOWL: Box[] = [[5, 0, 5, 11, 2, 11], [7, 2, 7, 9, 5, 9], [4, 5, 4, 12, 8, 12]];
const PILLAR: Box[] = [[1, 0, 1, 15, 3, 15], [2, 3, 2, 14, 13, 14], [1, 13, 1, 15, 16, 15]];
export const RIDDLE = defineStates(249, 28, (s) => {
  const base = { shape: Shape.Box, opaque: false, tool: 'spitzhacke' as const, kind: 'raetsel' as const, inCatalog: false, interactive: true };
  if (s < 4) {
    const lit = s === Riddle.LichtAn || s === Riddle.LampeAn;
    return {
      ...base,
      key: 'frostlicht',
      name: 'Frostlicht',
      all: 'eisziegel',
      // Schale auf einem Fuss; brennt sie, steht eine Flamme aus Eis darin
      boxes: [...BOWL, ...((lit ? [[5, 8, 5, 11, 12, 11], [6, 12, 6, 10, 15, 10]] : [[7, 8, 7, 9, 10, 9]]) as Box[])],
      boxTex: [undefined, 'polierter_tiefenstein', undefined, lit ? 'kristall_tuerkis' : 'eis', lit ? 'kristall_tuerkis' : undefined],
      lightEmission: lit ? 12 : 0,
      hardness: s < Riddle.LampeAus ? -1 : 0.6,
      mapColor: 0x8adcf0,
    };
  }
  if (s === Riddle.Siegel) return { ...base, key: 'eissiegel', name: 'Eissiegel', all: 'eis', boxes: [[0, 0, 0, 16, 16, 16], [3, 16, 7, 13, 17, 9], [7, 16, 3, 9, 17, 13]], boxTex: [undefined, 'kristall_tuerkis', 'kristall_tuerkis'], hardness: -1, lightEmission: 5, mapColor: 0x9cccf4 };
  if (s >= Riddle.Lauschstein && s <= Riddle.LauschGeloest) {
    const on = s !== Riddle.Lauschstein;
    return { ...base, key: 'lauschstein', name: 'Lauschstein', all: 'echostein', boxes: [[1, 0, 1, 15, 3, 15], [3, 3, 3, 13, 9, 13], [1, 9, 1, 15, 12, 15], [4, 12, 4, 12, on ? 14 : 13, 12]], boxTex: [undefined, undefined, undefined, on ? 'leuchtkristall' : 'goldblock'], hardness: -1, lightEmission: on ? 11 : 3, mapColor: 0xd8b04a };
  }
  const free = s >= Riddle.Klang;
  const i = (s - (free ? Riddle.Klang : Riddle.Echo)) % 5;
  const lit = s >= (free ? Riddle.KlangKlingt : Riddle.EchoKlingt);
  return {
    ...base,
    key: 'echostein',
    name: `${TONE_NAME[i]} Echostein`,
    all: 'echostein',
    // Ein Edelstein geht quer durch die Säule; klingt sie, tritt er hervor
    boxes: [...PILLAR, ...((lit ? [[0, 4, 4, 16, 12, 12], [4, 4, 0, 12, 12, 16]] : [[1, 5, 5, 15, 11, 11], [5, 5, 1, 11, 11, 15]]) as Box[])],
    boxTex: [undefined, undefined, undefined, GEM[i], GEM[i]],
    lightEmission: lit ? 13 : 2,
    hardness: free ? 0.8 : -1,
    randomTicks: lit,
    mapColor: 0x7a7468,
  };
});
