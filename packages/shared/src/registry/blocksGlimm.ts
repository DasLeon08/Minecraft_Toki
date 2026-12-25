/**
 * Glimmwerk (ab Version 0.3): Leitungen, Schalter und Maschinen.
 * IDs und Reihenfolge der `defineStates`-Aufrufe sind Teil des Speicherformats: nur hinten anhängen.
 */
import { wallPlate } from './blocksExtra'; // auch wegen der Reihenfolge: Zustands-IDs werden fortlaufend vergeben
import { define, defineStates, RenderLayer, Shape, type BlockInput, type Box, type Facing } from './blockCore';
import type { TextureName } from './textures';

const PICK = { tool: 'spitzhacke', harvestTier: 0 } as const;

/** Sechs Richtungen: 0 = Norden (−Z), 1 = Osten (+X), 2 = Süden (+Z), 3 = Westen (−X), 4 = oben, 5 = unten. */
export type Dir6 = 0 | 1 | 2 | 3 | 4 | 5;
export const DIR_X = [0, 1, 0, -1, 0, 0] as const;
export const DIR_Y = [0, 0, 0, 0, 1, -1] as const;
export const DIR_Z = [-1, 0, 1, 0, 0, 0] as const;
export const OPPOSITE = [2, 3, 0, 1, 5, 4] as const;
/** Flächenindex (+X, −X, +Y, −Y, +Z, −Z) je Richtung. */
const FACE_OF = [5, 0, 4, 1, 2, 3];

function rotateY(b: Box, times: number): Box {
  let r = b;
  for (let i = 0; i < times; i++) r = [16 - r[5], r[1], r[0], 16 - r[2], r[4], r[3]];
  return r;
}

/** Dreht einen nach oben ausgerichteten Quader in eine der sechs Richtungen. */
function orient(b: Box, dir: number): Box {
  const [x0, y0, z0, x1, y1, z1] = b;
  switch (dir) {
    case 0:
      return [x0, z0, 16 - y1, x1, z1, 16 - y0];
    case 1:
      return [y0, x0, z0, y1, x1, z1];
    case 2:
      return [x0, z0, y0, x1, z1, y1];
    case 3:
      return [16 - y1, x0, z0, 16 - y0, x1, z1];
    case 5:
      return [x0, 16 - y1, z0, x1, 16 - y0, z1];
    default:
      return b;
  }
}

function six(dir: number, front: TextureName, side: TextureName, back: TextureName = side): TextureName[] {
  const f: TextureName[] = [side, side, side, side, side, side];
  f[FACE_OF[dir]] = front;
  f[FACE_OF[OPPOSITE[dir]]] = back;
  return f;
}

// ---------------------------------------------------------------------------
// Erz, Leitung, Quellen
// ---------------------------------------------------------------------------

export const GLIMM_ORE = define(140, { key: 'glimmerz', name: 'Glimmerz', all: 'glimmerz', hardness: 3, tool: 'spitzhacke', harvestTier: 2, lightEmission: 5, mapColor: 0xe0a030 });
export const DEEP_GLIMM_ORE = define(141, { key: 'tiefen_glimmerz', name: 'Glimmerz (tief)', all: 'tiefen_glimmerz', hardness: 4, tool: 'spitzhacke', harvestTier: 2, lightEmission: 5, mapColor: 0xc08a28 });
export const GLIMM_BLOCK = define(142, { key: 'glimmblock', name: 'Glimmblock', all: 'glimmblock', hardness: 3, ...PICK, lightEmission: 4, mapColor: 0xffc23a });

/** Leitung; Zustand = Signalstärke 0–15. */
export const GLIMM_DUST = defineStates(143, 16, (p) => ({
  key: 'glimmstaub',
  name: 'Glimmstaub',
  all: (['glimm_0', 'glimm_1', 'glimm_2', 'glimm_3'] as const)[p === 0 ? 0 : p < 6 ? 1 : p < 11 ? 2 : 3],
  icon: 'glimmstaub',
  shape: Shape.Box,
  layer: RenderLayer.Cutout,
  solid: false,
  boxes: [[1, 0, 1, 15, 1, 15]],
  hardness: 0,
  kind: 'glimmstaub',
  mapColor: 0xd99a2a,
}));

/** Schalter an Wand (0–3 = Richtung weg von der Wand) oder Boden (4 = Nord–Süd, 5 = Ost–West); + 6 × an. */
export const LEVER = defineStates(144, 12, (s) => {
  const a = s % 6;
  const on = s >= 6;
  const boxes: Box[] =
    a < 4
      ? [[5, 4, 13, 11, 12, 16], on ? [7, 5, 10, 9, 7, 13] : [7, 9, 10, 9, 11, 13], on ? [7, 3, 7, 9, 6, 10] : [7, 10, 7, 9, 13, 10]]
      : [[5, 0, 4, 11, 3, 12], on ? [7, 3, 8, 9, 6, 11] : [7, 3, 5, 9, 6, 8], on ? [7, 6, 10, 9, 9, 13] : [7, 6, 3, 9, 9, 6]];
  return {
    key: 'hebel',
    name: 'Hebel',
    all: 'bruchstein',
    icon: 'hebel',
    shape: Shape.Box,
    solid: false,
    boxes: boxes.map((b) => rotateY(b, a < 4 ? a : a - 4)),
    boxTex: [undefined, 'eiche_rinde', on ? 'glimm_an' : 'glimm_aus'],
    hardness: 0.5,
    interactive: true,
    kind: 'hebel',
    mapColor: 0x8a7a66,
  };
});

const button =
  (key: string, name: string, tex: TextureName, tool: 'spitzhacke' | 'axt') =>
  (s: number): BlockInput => {
    const a = s % 5;
    const on = s >= 5;
    const box: Box = a < 4 ? rotateY([5, 6, on ? 15 : 14, 11, 10, 16], a) : [5, 0, 6, 11, on ? 1 : 2, 10];
    return { key, name, all: tex, shape: Shape.Box, solid: false, boxes: [box], hardness: 0.5, tool, interactive: true, kind: 'taster', mapColor: 0x8a8694 };
  };
/** Taster: 0–3 = an der Wand, 4 = am Boden; + 5 × gedrückt. */
export const STONE_BUTTON = defineStates(145, 10, button('steintaster', 'Steintaster', 'polierter_stein', 'spitzhacke'));
export const WOOD_BUTTON = defineStates(146, 10, button('holztaster', 'Holztaster', 'eiche_bretter', 'axt'));

const plate =
  (key: string, name: string, tex: TextureName, tool: 'spitzhacke' | 'axt') =>
  (s: number): BlockInput => ({
    key,
    name,
    all: tex,
    shape: Shape.Box,
    solid: false,
    boxes: [[1, 0, 1, 15, s ? 1 : 2, 15]],
    hardness: 0.5,
    tool,
    kind: 'platte',
    mapColor: 0x9a96a4,
  });
/** Druckplatten; Zustand 1 = gedrückt. Stein reagiert auf Spieler und Kreaturen, Holz auch auf Items. */
export const STONE_PLATE = defineStates(147, 2, plate('steinplatte', 'Druckplatte aus Stein', 'polierter_stein', 'spitzhacke'));
export const WOOD_PLATE = defineStates(148, 2, plate('holzplatte', 'Druckplatte aus Holz', 'eiche_bretter', 'axt'));

/** Umkehrer: brennt, solange sein Halt kein Signal bekommt. 0 = am Boden, 1–4 = Wand (Richtung − 1); + 5 × erloschen. */
export const GLIMM_TORCH = defineStates(149, 10, (s) => ({
  key: 'glimmfackel',
  name: 'Glimmfackel',
  all: s >= 5 ? 'glimmfackel_aus' : 'glimmfackel',
  shape: Shape.Torch,
  layer: RenderLayer.Cutout,
  solid: false,
  opaque: false,
  lightEmission: s >= 5 ? 0 : 8,
  hardness: 0,
  kind: 'glimmfackel',
  mapColor: 0xffc23a,
}));

/** Verzögerer: Ausgang-Richtung + 4 × Stufe (0–3) + 16 × an. */
export const REPEATER = defineStates(150, 32, (s) => {
  const f = s & 3;
  const delay = (s >> 2) & 3;
  const on = s >= 16;
  const pins: Box[] = [
    [7, 2, 2, 9, 6, 4],
    [7, 2, 6 + delay * 2, 9, 6, 8 + delay * 2],
  ];
  const pin: TextureName = on ? 'glimm_an' : 'glimm_aus';
  return {
    key: 'verzoegerer',
    name: 'Verzögerer',
    top: on ? 'verzoegerer_an' : 'verzoegerer',
    side: 'polierter_stein',
    bottom: 'polierter_stein',
    topRot: f,
    shape: Shape.Box,
    boxes: [[0, 0, 0, 16, 2, 16], ...pins.map((b) => rotateY(b, f))],
    boxTex: [undefined, pin, pin],
    hardness: 0,
    interactive: true,
    kind: 'verzoegerer',
    mapColor: 0xb0a8b8,
  };
});

export const GLIMM_LAMP = defineStates(151, 2, (on) => ({
  key: 'glimmlampe',
  name: 'Glimmlampe',
  all: on ? 'glimmlampe_an' : 'glimmlampe',
  hardness: 0.3,
  lightEmission: on ? 15 : 0,
  kind: 'glimmlampe',
  mapColor: 0xd8b060,
}));

// ---------------------------------------------------------------------------
// Maschinen
// ---------------------------------------------------------------------------

const ROD: Box = [6, 12, 6, 10, 16, 10];
const piston =
  (sticky: boolean) =>
  (s: number): BlockInput => {
    const dir = s % 6;
    const out = s >= 6;
    const head: TextureName = sticky ? 'haftstoesser_kopf' : 'stoesser_kopf';
    return {
      key: sticky ? 'haftstoesser' : 'stoesser',
      name: sticky ? 'Haftstösser' : 'Stösser',
      sixFaces: six(dir, out ? 'stoesser_innen' : head, 'stoesser_seite', 'bruchstein'),
      hardness: 1.5,
      tool: 'spitzhacke',
      kind: 'stoesser',
      mapColor: 0x9a8a6e,
      ...(out ? { shape: Shape.Box, boxes: [orient([0, 0, 0, 16, 12, 16], dir), orient(ROD, dir)], boxTex: [undefined, 'eiche_bretter'] as (TextureName | undefined)[] } : {}),
    };
  };
/** Stösser: Richtung (0–5) + 6 × ausgefahren. */
export const PISTON = defineStates(152, 12, piston(false));
export const STICKY_PISTON = defineStates(153, 12, piston(true));
/** Kopf eines ausgefahrenen Stössers: Richtung + 6 × haftend. */
export const PISTON_HEAD = defineStates(154, 12, (s) => {
  const dir = s % 6;
  return {
    key: 'stoesserkopf',
    name: 'Stösserkopf',
    sixFaces: six(dir, s >= 6 ? 'haftstoesser_kopf' : 'stoesser_kopf', 'eiche_bretter', 'stoesser_kopf'),
    shape: Shape.Box,
    boxes: [orient([0, 12, 0, 16, 16, 16], dir), orient([6, 0, 6, 10, 12, 10], dir)],
    boxTex: [undefined, 'eiche_bretter'],
    hardness: 1.5,
    tool: 'spitzhacke',
    kind: 'stoesserkopf',
    inCatalog: false,
    mapColor: 0xb0814d,
  };
});

/** Werfer: Richtung + 6 × ausgelöst. */
export const DISPENSER = defineStates(155, 12, (s) => ({
  key: 'werfer',
  name: 'Werfer',
  sixFaces: six(s % 6, 'werfer_vorn', 'schmelze_seite', 'schmelze_seite'),
  hardness: 3.5,
  ...PICK,
  interactive: true,
  kind: 'werfer',
  mapColor: 0x6b6776,
}));

/** Trichter: 0 = nach unten, 1–4 = zur Seite (Richtung − 1); + 5 × gesperrt. */
export const HOPPER = defineStates(156, 10, (s) => {
  const a = s % 5;
  const spout: Box = a === 0 ? [6, 0, 6, 10, 4, 10] : rotateY([6, 4, 0, 10, 8, 4], a - 1);
  return {
    key: 'trichter',
    name: 'Trichter',
    top: 'trichter_oben',
    side: 'trichter',
    bottom: 'trichter',
    shape: Shape.Box,
    boxes: [[0, 10, 0, 16, 16, 16], [4, 4, 4, 12, 10, 12], spout],
    hardness: 3,
    ...PICK,
    interactive: true,
    kind: 'trichter',
    mapColor: 0x5a5c66,
  };
});

/** Klangstein: Zustand = Tonhöhe (0–24). */
export const NOTE_BLOCK = defineStates(157, 25, () => ({ key: 'klangstein', name: 'Klangstein', all: 'klangstein', hardness: 0.8, tool: 'axt', interactive: true, kind: 'klangstein', mapColor: 0x9a6a44 }));

/** Sonnenauge: misst das Tageslicht. Zustand = Signalstärke + 16 × umgekehrt (misst die Dunkelheit). */
export const SUN_EYE = defineStates(158, 32, (s) => ({
  key: 'sonnenauge',
  name: 'Sonnenauge',
  top: s >= 16 ? 'sonnenauge_nacht' : 'sonnenauge',
  side: 'fichte_bretter',
  bottom: 'fichte_bretter',
  shape: Shape.Box,
  boxes: [[0, 0, 0, 16, 6, 16]],
  hardness: 0.2,
  tool: 'axt',
  interactive: true,
  kind: 'sonnenauge',
  mapColor: 0xd8c08a,
}));

/** Merker: gibt hinten einen kurzen Impuls, wenn sich der Block vor seinem Auge ändert. Richtung des Auges + 6 × an. */
export const OBSERVER = defineStates(159, 12, (s) => ({
  key: 'merker',
  name: 'Merker',
  sixFaces: six(s % 6, 'merker_vorn', 'merker_seite', s >= 6 ? 'merker_hinten_an' : 'merker_hinten'),
  hardness: 3,
  ...PICK,
  kind: 'merker',
  mapColor: 0x6b6776,
}));

// ---------------------------------------------------------------------------
// Türen aus Eisen, Falltüren
// ---------------------------------------------------------------------------

const trapdoor =
  (key: string, name: string, tex: TextureName, iron: boolean) =>
  (s: number): BlockInput => {
    const box: Box = s & 4 ? rotateY([0, 0, 13, 16, 16, 16], s & 3) : s & 8 ? [0, 13, 0, 16, 16, 16] : [0, 0, 0, 16, 3, 16];
    return {
      key,
      name,
      all: tex,
      shape: Shape.Box,
      layer: RenderLayer.Cutout,
      boxes: [box],
      hardness: iron ? 5 : 3,
      ...(iron ? PICK : { tool: 'axt' as const }),
      interactive: !iron,
      kind: 'falltuer',
      mapColor: iron ? 0xc8ccd4 : 0xb0814d,
    };
  };
/** Falltür: Richtung weg von der Angel + 4 × offen + 8 × oben. */
export const TRAPDOOR = defineStates(160, 16, trapdoor('falltuer', 'Falltür', 'falltuer', false));
export const IRON_TRAPDOOR = defineStates(161, 16, trapdoor('eisenfalltuer', 'Eisenfalltür', 'eisenfalltuer', true));

/** Eisentür: wie andere Türen (Richtung + 4 × offen + 8 × obere Hälfte), öffnet nur mit Signal. */
export const IRON_DOOR = defineStates(162, 16, (s) => {
  const f = s & 3;
  return {
    key: 'eisentuer',
    name: 'Eisentür',
    all: s & 8 ? 'tuer_eisen_oben' : 'tuer_eisen_unten',
    shape: Shape.Box,
    layer: RenderLayer.Cutout,
    boxes: [wallPlate((s & 4 ? (f + 1) & 3 : f) as Facing, 3)],
    hardness: 5,
    ...PICK,
    kind: 'door',
    mapColor: 0xc8ccd4,
  };
});

/** Blöcke, die auf Signale reagieren oder welche abgeben. */
export const GLIMM_KINDS = new Set(['glimmstaub', 'hebel', 'taster', 'platte', 'glimmfackel', 'verzoegerer', 'glimmlampe', 'stoesser', 'stoesserkopf', 'werfer', 'trichter', 'klangstein', 'spieldose', 'sonnenauge', 'merker', 'falltuer', 'door', 'gate', 'sternlaterne', 'schiene', 'triebschiene', 'meldeschiene', 'horchstein']);
