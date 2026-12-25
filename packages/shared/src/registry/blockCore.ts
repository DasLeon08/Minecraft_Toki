/**
 * Datengetriebene Block-Registry. Numerische IDs sind Laufzeit-IDs
 * (werden so auch gespeichert), String-IDs haben den Namespace `bc:`.
 */
import { NAMESPACE } from '../constants';
import { textureLayer, type TextureName } from './textures';

export enum RenderLayer {
  None = 0,
  Opaque = 1,
  Cutout = 2,
  Translucent = 3,
}

export enum Shape {
  None = 0,
  Cube = 1,
  /** Zwei gekreuzte Flächen (Pflanzen). */
  Cross = 2,
  /** Dünner Stab (Fackel). */
  Torch = 3,
  /** Aus einzelnen Quadern zusammengesetzt (Treppe, Tür, Zaun …). */
  Box = 4,
  /** Vier senkrechte Flächen im Raster (Feldfrüchte). */
  Crop = 5,
  /** Flache oder schräge Schiene. */
  Rail = 6,
  /** Eine dünne Fläche quer durch den Block (Wimpelkette). */
  Pennant = 7,
}

/** Quader in 1/16-Block: x0, y0, z0, x1, y1, z1. */
export type Box = readonly [number, number, number, number, number, number];

/** Himmelsrichtungen für Blockzustände: 0 = Norden (−Z), 1 = Osten (+X), 2 = Süden (+Z), 3 = Westen (−X). */
export type Facing = 0 | 1 | 2 | 3;
export const FACING_DX = [0, 1, 0, -1] as const;
export const FACING_DZ = [-1, 0, 1, 0] as const;

/** Verhalten mit eigener Logik (Platzieren, Benutzen, Verbinden). */
export type BlockKind =
  | 'normal'
  | 'slab'
  | 'stairs'
  | 'door'
  | 'gate'
  | 'fence'
  | 'wall'
  | 'ladder'
  | 'torch'
  | 'bed'
  | 'chest'
  | 'furnace'
  | 'crop'
  | 'sapling'
  | 'farmland'
  // Glimmwerk
  | 'glimmstaub'
  | 'hebel'
  | 'taster'
  | 'platte'
  | 'glimmfackel'
  | 'verzoegerer'
  | 'glimmlampe'
  | 'stoesser'
  | 'stoesserkopf'
  | 'werfer'
  | 'trichter'
  | 'klangstein'
  | 'sonnenauge'
  | 'merker'
  | 'falltuer'
  // Einrichtung
  | 'teppich'
  | 'topf'
  | 'kessel'
  | 'tafel'
  | 'linse'
  | 'sternlaterne'
  | 'kokon'
  // Dörfer und Gleise
  | 'schiene'
  | 'triebschiene'
  | 'meldeschiene'
  | 'glocke'
  | 'wimpel'
  // Unter der Erde
  | 'ranke'
  | 'grottenpflanze'
  | 'druse'
  | 'zapfen'
  | 'horchstein'
  // Version 0.7
  | 'kochstelle'
  | 'sternenbrocken'
  | 'fundstelle'
  | 'seil'
  | 'seilrolle'
  | 'ahornstamm'
  | 'aschenblume'
  | 'geysir'
  | 'meerespflanze'
  | 'korallenstein'
  | 'riesenmuschel'
  | 'luftquelle'
  | 'esse'
  | 'loeschkuebel'
  | 'glutherz'
  | 'rahmen'
  | 'vitrine'
  | 'staender'
  | 'fahne'
  | 'webstuhl'
  | 'spieldose'
  | 'wabenkorb'
  | 'kerze'
  | 'raetsel';

/** Einfärbung nach Biom: 0 = keine, 1 = Gras, 2 = Laub. */
export type TintKind = 0 | 1 | 2;

/** Flächenreihenfolge: +X, -X, +Y, -Y, +Z, -Z. */
export const FACE_PX = 0;
export const FACE_NX = 1;
export const FACE_PY = 2;
export const FACE_NY = 3;
export const FACE_PZ = 4;
export const FACE_NZ = 5;

export type ToolType = 'none' | 'spitzhacke' | 'schaufel' | 'axt';

export interface BlockDef {
  id: number;
  key: string;
  /** Anzeigename (Deutsch). */
  name: string;
  shape: Shape;
  layer: RenderLayer;
  /** Hat eine Kollisionsbox. */
  solid: boolean;
  /** Voller, lichtundurchlässiger Würfel (verdeckt Nachbarflächen, blockiert Licht). */
  opaque: boolean;
  /** Zusätzliche Lichtabschwächung beim Durchgang (0 = keine, `CLEAR_WATER` = nur eine Stufe, aber auch senkrecht). */
  lightFilter: number;
  /** Eigenes Licht (0–15). */
  lightEmission: number;
  /** Flächen zwischen zwei gleichen Blöcken weglassen (Laub, Glas, Wasser). */
  cullSame: boolean;
  /** Kann ohne Abbauen überschrieben werden (Luft, Wasser, Gras). */
  replaceable: boolean;
  /** Mit Fadenkreuz anvisierbar. */
  selectable: boolean;
  liquid: boolean;
  /** Härte (Abbauzeit-Basis); 0 = sofort, −1 = unzerstörbar. */
  hardness: number;
  /** Bevorzugtes Werkzeug (schneller). */
  tool: ToolType;
  /** Mindeststufe des passenden Werkzeugs, damit der Block etwas droppt (−1 = keine Anforderung). */
  harvestTier: number;
  /** Wasser-Stufe: 0 = Quelle, 1–7 = fliessend, 8 = fallend, −1 = kein Wasser. */
  waterLevel: number;
  /** Lava-Stufe: 0 = Quelle, 1–3 = fliessend, 8 = fallend, −1 = keine Lava. */
  lavaLevel: number;
  /** Reagiert auf Rechtsklick (Fenster, Tür, Bett …). */
  interactive: boolean;
  kind: BlockKind;
  /** Quader für Kollision und Darstellung (nur Shape.Box). */
  boxes: readonly Box[] | null;
  /** Eigene Textur je Quader (−1 = die Flächen des Blocks). */
  boxTex: readonly number[] | null;
  /** Eigenes flaches Bild als Item (−1 = aus der Blockform). */
  icon: number;
  /** Kleine Pflanze, die in dem Block steht (−1 = keine). */
  plant: number;
  /** Item, das diesen Block bzw. Zustand repräsentiert. */
  item: number;
  /** Grundzustand und Zustandsindex (für Blöcke mit mehreren Zuständen). */
  base: number;
  state: number;
  /** Daran kann man hochklettern. */
  slippery: boolean;
  climbable: boolean;
  /** Fällt ohne Unterlage (Sand, Kies). */
  gravity: boolean;
  /** Bekommt Zufalls-Ticks (Wachstum, Zerfall). */
  randomTicks: boolean;
  tint: TintKind;
  /** Drehung der Ober-/Unterseite in 90°-Schritten. */
  topRot: number;
  /** Widerstand gegen Explosionen (Standard: Härte × 3). */
  resistance: number;
  /** Textur-Layer pro Fläche (+X, -X, +Y, -Y, +Z, -Z). */
  faces: [number, number, number, number, number, number];
  /** Im Creative-Katalog sichtbar. */
  inCatalog: boolean;
  /** Farbe für Partikel/Karten (RGB). */
  mapColor: number;
}

/** Lichtfilter von Wasser: eine Stufe je Block, auch für die Sonne von oben. */
export const CLEAR_WATER = 128;

export interface BlockInput {
  key: string;
  name: string;
  shape?: Shape;
  layer?: RenderLayer;
  solid?: boolean;
  opaque?: boolean;
  lightFilter?: number;
  lightEmission?: number;
  cullSame?: boolean;
  replaceable?: boolean;
  selectable?: boolean;
  liquid?: boolean;
  hardness?: number;
  tool?: ToolType;
  harvestTier?: number;
  waterLevel?: number;
  lavaLevel?: number;
  interactive?: boolean;
  kind?: BlockKind;
  boxes?: Box[];
  boxTex?: (TextureName | undefined)[];
  icon?: TextureName;
  plant?: TextureName;
  item?: number;
  base?: number;
  state?: number;
  climbable?: boolean;
  /** Man rutscht darauf. */
  slippery?: boolean;
  gravity?: boolean;
  randomTicks?: boolean;
  tint?: TintKind;
  topRot?: number;
  resistance?: number;
  /** Blickrichtung der Vorderseite (dann nur dort `front`). */
  facing?: Facing;
  /** Texturen für alle sechs Flächen (+X, -X, +Y, -Y, +Z, -Z). */
  sixFaces?: TextureName[];
  /** Eigene Textur für die Seiten ±Z (Vorder-/Rückseite), sonst `side`. */
  front?: TextureName;
  /** Eine Textur für alle Flächen … */
  all?: TextureName;
  /** … oder getrennt für oben / unten / Seiten. */
  top?: TextureName;
  bottom?: TextureName;
  side?: TextureName;
  inCatalog?: boolean;
  mapColor?: number;
}

export const defs: BlockDef[] = [];

/** Zustands-IDs ohne eigenes Item beginnen hier (256–511 sind für Items reserviert). */
export const FIRST_STATE_ID = 512;
export const MAX_BLOCK_ID = 4096;

export function define(id: number, input: BlockInput): number {
  if (defs[id]) throw new Error(`Block-ID ${id} doppelt vergeben`);
  const shape = input.shape ?? Shape.Cube;
  const all = input.all;
  const top = textureLayer((input.top ?? all ?? 'stein') as TextureName);
  const bottom = textureLayer((input.bottom ?? all ?? input.top ?? 'stein') as TextureName);
  const side = textureLayer((input.side ?? all ?? 'stein') as TextureName);
  const front = input.front ? textureLayer(input.front) : side;
  const faces: BlockDef['faces'] = [front, front, top, bottom, front, front];
  if (input.facing !== undefined) {
    faces[FACE_PX] = faces[FACE_NX] = faces[FACE_PZ] = faces[FACE_NZ] = side;
    faces[[FACE_NZ, FACE_PX, FACE_PZ, FACE_NX][input.facing]] = front;
  }
  if (input.sixFaces) input.sixFaces.forEach((n, i) => (faces[i] = textureLayer(n)));
  const layer = input.layer ?? (shape === Shape.None ? RenderLayer.None : RenderLayer.Opaque);
  defs[id] = {
    id,
    key: `${NAMESPACE}:${input.key}`,
    name: input.name,
    shape,
    layer,
    solid: input.solid ?? (shape === Shape.Cube || shape === Shape.Box),
    opaque: input.opaque ?? (shape === Shape.Cube && layer === RenderLayer.Opaque),
    lightFilter: input.lightFilter ?? 0,
    lightEmission: input.lightEmission ?? 0,
    cullSame: input.cullSame ?? false,
    replaceable: input.replaceable ?? false,
    selectable: input.selectable ?? shape !== Shape.None,
    liquid: input.liquid ?? false,
    hardness: input.hardness ?? 1,
    tool: input.tool ?? 'none',
    harvestTier: input.harvestTier ?? -1,
    waterLevel: input.waterLevel ?? -1,
    lavaLevel: input.lavaLevel ?? -1,
    interactive: input.interactive ?? false,
    kind: input.kind ?? 'normal',
    boxes: input.boxes ?? null,
    boxTex: input.boxTex ? input.boxTex.map((t) => (t ? textureLayer(t) : -1)) : null,
    icon: input.icon ? textureLayer(input.icon) : -1,
    plant: input.plant ? textureLayer(input.plant) : -1,
    item: input.item ?? id,
    base: input.base ?? id,
    state: input.state ?? 0,
    climbable: input.climbable ?? false,
    slippery: input.slippery ?? false,
    gravity: input.gravity ?? false,
    randomTicks: input.randomTicks ?? false,
    tint: input.tint ?? 0,
    topRot: input.topRot ?? 0,
    resistance: input.resistance ?? Math.max(0, input.hardness ?? 1) * 3,
    faces,
    inCatalog: input.inCatalog ?? (shape !== Shape.None && id < FIRST_STATE_ID),
    mapColor: input.mapColor ?? 0x888888,
  };
  return id;
}

let nextState = FIRST_STATE_ID;

/**
 * Definiert einen Block mit mehreren Zuständen. Zustand 0 bekommt `baseId` (und ist das Item),
 * alle weiteren fortlaufende IDs ab 512. Reihenfolge der Aufrufe nie ändern – die IDs stehen in Spielständen.
 */
export function defineStates(baseId: number, count: number, make: (state: number) => BlockInput): number[] {
  const ids: number[] = [];
  for (let i = 0; i < count; i++) {
    const input = make(i);
    const id = i === 0 ? baseId : nextState++;
    ids.push(define(id, { ...input, key: i === 0 ? input.key : `${input.key}#${i}`, item: input.item ?? baseId, base: baseId, state: i }));
  }
  return ids;
}

/** Wie `defineStates`, aber alle Zustände liegen im Zustandsbereich (das Item existiert bereits als eigener Block). */
export function defineVariants(itemId: number, count: number, make: (state: number) => BlockInput): number[] {
  const ids: number[] = [];
  for (let i = 0; i < count; i++) {
    const input = make(i);
    ids.push(define(nextState++, { ...input, key: `${input.key}#${i}`, item: itemId, base: itemId, state: i }));
  }
  return ids;
}
