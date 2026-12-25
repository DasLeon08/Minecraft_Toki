/**
 * Item-Registry. IDs 0–255 sind Block-Items (gleiche ID wie der Block),
 * IDs ab 256 sind eigenständige Items (Werkzeuge, Rüstung, Nahrung, Material).
 */
import { CANDLE, CHARRED_LOG, CORAL, ICE, RIDDLE, Riddle, EMBER_STONE, LEAF_PILE, MAPLE_LOG, MAPLE_PLANKS, MAPLE_SAPLING, NACRE, SEA_PLANT, SINTER } from './blocksNacht';
import { NAMESPACE } from '../constants';
import {
  ACACIA_LOG,
  ACACIA_PLANKS,
  ALL_BLOCKS,
  BIRCH_LOG,
  BIRCH_PLANKS,
  BOOKSHELF,
  CARROTS,
  CHEST,
  CRAFTING_TABLE,
  defs,
  WOOL_COLORS,
  JUNGLE_LOG,
  JUNGLE_PLANKS,
  LADDER,
  NOTE_BLOCK,
  OAK_DOOR,
  OAK_FENCE,
  OAK_LOG,
  OAK_PLANKS,
  PUMPKIN_STEM,
  SAPLINGS,
  Shape,
  SLABS,
  SPRUCE_DOOR,
  SPRUCE_FENCE,
  SPRUCE_LOG,
  SPRUCE_PLANKS,
  STAIRS,
  SUN_EYE,
  TRAPDOOR,
  WHEAT,
  WOOD_BUTTON,
  WOOD_PLATE,
  WOOL,
  type ToolType,
} from './blocks';
import { textureLayer, type TextureName } from './textures';

/** Holzblöcke brennen in der Schmelze (Ticks). */
const BLOCK_FUEL = new Map<number, number>([
  [OAK_PLANKS, 300],
  [BIRCH_PLANKS, 300],
  [SPRUCE_PLANKS, 300],
  [OAK_LOG, 300],
  [BIRCH_LOG, 300],
  [SPRUCE_LOG, 300],
  [CRAFTING_TABLE, 300],
  [CHEST, 300],
  [ACACIA_LOG, 300],
  [ACACIA_PLANKS, 300],
  [JUNGLE_LOG, 300],
  [JUNGLE_PLANKS, 300],
  [BOOKSHELF, 300],
  [OAK_FENCE, 300],
  [SPRUCE_FENCE, 300],
  [LADDER[0], 300],
  [OAK_DOOR[0], 200],
  [SPRUCE_DOOR[0], 200],
  [WOOD_BUTTON[0], 100],
  [WOOD_PLATE[0], 300],
  [NOTE_BLOCK[0], 300],
  [SUN_EYE[0], 300],
  [TRAPDOOR[0], 300],
  [MAPLE_LOG[0], 300],
  [MAPLE_PLANKS, 300],
  [MAPLE_SAPLING, 100],
  [LEAF_PILE, 60],
  [CHARRED_LOG, 900],
  [EMBER_STONE, 2400],
  ...SAPLINGS.map((id) => [id, 100] as [number, number]),
  ...WOOL.map((id) => [id, 100] as [number, number]),
  ...SLABS.slice(0, 5).map((ids) => [ids[0], 150] as [number, number]),
  ...STAIRS.slice(0, 5).map((ids) => [ids[0], 300] as [number, number]),
]);

export type ItemKind = 'block' | 'material' | 'tool' | 'armor' | 'food';

export interface ToolInfo {
  type: Exclude<ToolType, 'none'> | 'schwert' | 'hacke' | 'schere' | 'bogen' | 'feuerstahl' | 'angel' | 'schild';
  /** 0 = Holz, 1 = Stein, 2 = Eisen, 3 = Lumit */
  tier: number;
  speed: number;
  durability: number;
  attack: number;
  /** Angriffe pro Sekunde (bestimmt die Abklingzeit). */
  attackSpeed: number;
}

/** 0 = Helm, 1 = Brustpanzer, 2 = Beinschutz, 3 = Stiefel */
export type ArmorSlot = 0 | 1 | 2 | 3;

export interface ArmorInfo {
  slot: ArmorSlot;
  points: number;
  durability: number;
}

export interface FoodInfo {
  hunger: number;
  saturation: number;
  /** Darf auch ohne Hunger gegessen werden. */
  always?: boolean;
  /** Zusätzliche Heilung in Ticks (1 Herz pro 50 Ticks). */
  regen?: number;
  /** Bleibt nach dem Essen übrig (z. B. Schale). */
  leftover?: number;
}

export type BucketKind = 'leer' | 'wasser' | 'lava' | 'milch';

export interface ItemDef {
  id: number;
  key: string;
  name: string;
  kind: ItemKind;
  maxStack: number;
  /** Block, der beim Platzieren entsteht. */
  block?: number;
  tool?: ToolInfo;
  armor?: ArmorInfo;
  food?: FoodInfo;
  bucket?: BucketKind;
  bow?: boolean;
  /** Wird mit Rechtsklick geworfen. */
  throwable?: boolean;
  /** Lässt sich zu Wasser lassen. */
  boat?: boolean;
  /** Lässt sich auf eine Schiene stellen. */
  cart?: boolean;
  /** Rechtsklick trägt einen unbekannten Ort auf der Karte ein (verbraucht sich). */
  sketch?: boolean;
  /** Angel: Rechtsklick wirft aus bzw. holt ein. */
  rod?: boolean;
  /** Rechtsklick halten: blockt Angriffe von vorn. */
  shield?: boolean;
  /** Selbst gekochtes Gericht (Werte stehen am Stapel). */
  dish?: boolean;
  /** Wundertüte: Rechtsklick öffnet sie. */
  bag?: boolean;
  /** Horn: Rechtsklick bläst es. */
  horn?: boolean;
  /** Rechtsklick halten: vergrössert die Sicht. */
  zoom?: boolean;
  /** Notenrolle: Rechtsklick in die Luft öffnet das Stanzfenster. */
  roll?: boolean;
  /** Landkarte: Rechtsklick öffnet die Karte. */
  chart?: boolean;
  /** Baut eine Fläche von 3 × 3 Blöcken ab (schleichend nur einen). */
  area?: boolean;
  /** Fundstück aus einer Rätselruine: Rechtsklick entfaltet seine Kraft (sim/relics.ts). */
  relic?: 'frost' | 'echo';
  /** Bauplan-Werkzeug: Ecken markieren und Pläne einsetzen. */
  plan?: boolean;
  /** Wirkung beim Trinken (`effect` −1 = heilt sofort). */
  elixir?: { effect: number; level: number; ticks: number };
  /** Bleibt beim Herstellen im Raster zurück (z. B. leerer Eimer). */
  craftRemainder?: number;
  /** Brenndauer in Ticks als Brennstoff (0 = kein Brennstoff). */
  fuel: number;
  /** Textur-Layer für flache Icons/Sprites (bei Blöcken die Seitenfläche). */
  icon: number;
  /** Im Kreativ-Katalog sichtbar. */
  inCatalog: boolean;
}

const items: ItemDef[] = [];
const byKey = new Map<string, ItemDef>();

// Block-Items
for (const b of ALL_BLOCKS) {
  if (b.id === 0 || b.id >= 256) continue;
  const def: ItemDef = {
    id: b.id,
    key: b.key,
    name: b.name,
    kind: 'block',
    maxStack: 64,
    block: b.id,
    fuel: BLOCK_FUEL.get(b.id) ?? 0,
    icon: b.icon >= 0 ? b.icon : b.shape === Shape.Cube ? b.faces[4] : b.faces[0],
    inCatalog: b.inCatalog,
  };
  items[b.id] = def;
  byKey.set(def.key, def);
}

let nextId = 256;
function item(key: string, name: string, kind: ItemKind, tex: TextureName, extra: Partial<ItemDef> = {}): number {
  const id = nextId++;
  const def: ItemDef = {
    id,
    key: `${NAMESPACE}:${key}`,
    name,
    kind,
    maxStack: kind === 'tool' || kind === 'armor' ? 1 : 64,
    fuel: 0,
    icon: textureLayer(tex),
    inCatalog: true,
    ...extra,
  };
  items[id] = def;
  byKey.set(def.key, def);
  return id;
}

export const STICK = item('stock', 'Stock', 'material', 'stock', { fuel: 100 });
export const COAL = item('kohle', 'Kohle', 'material', 'kohle', { fuel: 1600 });
export const IRON_INGOT = item('eisenbarren', 'Eisenbarren', 'material', 'eisenbarren');
export const LUMIT = item('lumit', 'Lumit', 'material', 'lumit');
export const APPLE = item('apfel', 'Apfel', 'food', 'apfel', { food: { hunger: 4, saturation: 2.4 } });
export const BERRIES = item('waldbeeren', 'Waldbeeren', 'food', 'waldbeeren', { food: { hunger: 2, saturation: 0.4 } });

export const TIER_NAMES = ['Holz', 'Stein', 'Eisen', 'Lumit'] as const;
const TIER_KEYS = ['holz', 'stein', 'eisen', 'lumit'] as const;
const TIER_SPEED = [2, 4, 6, 8];
const TIER_DURABILITY = [59, 131, 250, 1561];

export type ToolKey = 'spitzhacke' | 'schaufel' | 'axt' | 'schwert';
const TOOL_TYPES: ToolKey[] = ['spitzhacke', 'schaufel', 'axt', 'schwert'];
const TOOL_ATTACK: Record<ToolKey, number[]> = { spitzhacke: [2, 3, 4, 5], schaufel: [2.5, 3.5, 4.5, 5.5], axt: [6, 7, 8, 9], schwert: [4, 5, 6, 7] };
const TOOL_ATTACK_SPEED: Record<ToolKey, number> = { spitzhacke: 1.2, schaufel: 1, axt: 0.9, schwert: 1.6 };

/** Werkzeug-IDs: TOOLS[typ][stufe] */
export const TOOLS = {} as Record<ToolKey, number[]>;
for (const type of TOOL_TYPES) {
  TOOLS[type] = TIER_KEYS.map((tierKey, tier) => {
    // z. B. «Holzspitzhacke», «Lumitschwert»
    return item(`${tierKey}_${type}`, capitalize(`${TIER_NAMES[tier]}${type}`), 'tool', `${tierKey}_${type}` as TextureName, {
      tool: { type, tier, speed: TIER_SPEED[tier], durability: TIER_DURABILITY[tier], attack: TOOL_ATTACK[type][tier], attackSpeed: TOOL_ATTACK_SPEED[type] },
      fuel: tier === 0 ? 200 : 0,
    });
  });
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

const ARMOR_KEYS = ['helm', 'brustpanzer', 'beinschutz', 'stiefel'] as const;
const ARMOR_LABEL = ['helm', 'brustpanzer', 'beinschutz', 'stiefel'];
const ARMOR_POINTS: Record<'eisen' | 'lumit', number[]> = { eisen: [2, 6, 5, 2], lumit: [3, 8, 6, 3] };
const ARMOR_DURABILITY: Record<'eisen' | 'lumit', number[]> = { eisen: [165, 240, 225, 195], lumit: [363, 528, 495, 429] };

/** Rüstungs-IDs: ARMOR[material][slot] */
export const ARMOR = {} as Record<'eisen' | 'lumit' | 'leder' | 'kupfer', number[]>;
for (const mat of ['eisen', 'lumit'] as const) {
  ARMOR[mat] = ARMOR_KEYS.map((k, slot) =>
    item(`${mat}_${k}`, `${mat === 'eisen' ? 'Eisen' : 'Lumit'}${ARMOR_LABEL[slot]}`, 'armor', `${mat}_${k}` as TextureName, {
      armor: { slot: slot as ArmorSlot, points: ARMOR_POINTS[mat][slot], durability: ARMOR_DURABILITY[mat][slot] },
    }),
  );
}

// ---------------------------------------------------------------------------
// Version 0.2 – nur hinten anhängen (IDs stehen in Spielständen)
// ---------------------------------------------------------------------------
const mat = (key: string, name: string, extra: Partial<ItemDef> = {}): number => item(key, name, 'material', key as TextureName, extra);
const food = (key: string, name: string, hunger: number, saturation: number, extra: Partial<FoodInfo> = {}, def: Partial<ItemDef> = {}): number =>
  item(key, name, 'food', key as TextureName, { food: { hunger, saturation, ...extra }, ...def });

export const COPPER_INGOT = mat('kupferbarren', 'Kupferbarren');
export const GOLD_INGOT = mat('goldbarren', 'Goldbarren');
export const GOLD_COIN = mat('goldmuenze', 'Goldmünze');
export const RUNE_CRYSTAL = mat('runenkristall', 'Runenkristall');
export const LEATHER = mat('leder', 'Leder');
export const FEATHER = mat('feder', 'Feder');
export const THREAD = mat('faden', 'Faden');
export const MOSS_CLUMP = mat('moosklumpen', 'Moosklumpen');
export const THORN = mat('dorn', 'Dorn');
export const SPORE_POWDER = mat('sporenpulver', 'Sporenpulver');
export const FLINT = mat('feuerstein', 'Feuerstein');
export const PAPER = mat('papier', 'Papier');
export const BOOK = mat('buch', 'Buch');
export const BOWL = mat('schale', 'Schale', { fuel: 100 });
export const COMPOST = mat('kompost', 'Kompost');
export const WHEAT_SEEDS = mat('weizensamen', 'Weizensamen', { block: WHEAT[0] });
export const PUMPKIN_SEEDS = mat('kuerbiskerne', 'Kürbiskerne', { block: PUMPKIN_STEM[0] });
export const WHEAT_ITEM = mat('weizengarbe', 'Weizen');
export const CARROT = food('karotte', 'Karotte', 3, 3.6, {}, { block: CARROTS[0] });
export const EGG = mat('ei', 'Ei', { maxStack: 16, throwable: true });
export const ARROW = mat('pfeil', 'Pfeil');
export const BUCKET = mat('eimer', 'Eimer', { maxStack: 16, bucket: 'leer' });
export const WATER_BUCKET = mat('wassereimer', 'Wassereimer', { maxStack: 1, bucket: 'wasser', craftRemainder: BUCKET });
export const LAVA_BUCKET = mat('lavaeimer', 'Lavaeimer', { maxStack: 1, bucket: 'lava', fuel: 20000, craftRemainder: BUCKET });
export const MILK_BUCKET = mat('milcheimer', 'Milcheimer', { maxStack: 1, bucket: 'milch', craftRemainder: BUCKET, food: { hunger: 0, saturation: 0, always: true, leftover: BUCKET } });

const weaponless = { tier: 0, speed: 1, attack: 1, attackSpeed: 4 };
export const BOW = item('bogen', 'Bogen', 'tool', 'bogen', { bow: true, tool: { ...weaponless, type: 'bogen', durability: 384 }, fuel: 300 });
export const SHEARS = item('schere', 'Schere', 'tool', 'schere', { tool: { ...weaponless, type: 'schere', speed: 5, durability: 238 } });
export const FIRE_STEEL = item('feuerstahl', 'Feuerstahl', 'tool', 'feuerstahl', { tool: { ...weaponless, type: 'feuerstahl', durability: 64 } });
/** Hacken nach Stufe. */
export const HOES: number[] = TIER_KEYS.map((tierKey, tier) =>
  item(`${tierKey}_hacke`, capitalize(`${TIER_NAMES[tier]}hacke`), 'tool', `${tierKey}_hacke` as TextureName, {
    tool: { type: 'hacke', tier, speed: TIER_SPEED[tier], durability: TIER_DURABILITY[tier], attack: 1, attackSpeed: 1 + tier },
    fuel: tier === 0 ? 200 : 0,
  }),
);

export const RAW_GRUNZEL = food('grunzel_roh', 'Rohes Grunzelfleisch', 3, 1.8);
export const COOKED_GRUNZEL = food('grunzel_gebraten', 'Grunzelbraten', 8, 12.8);
export const RAW_HORNRIND = food('hornrind_roh', 'Rohes Rindfleisch', 3, 1.8);
export const COOKED_HORNRIND = food('hornrind_gebraten', 'Hornrindsteak', 8, 12.8);
export const RAW_PICKHUHN = food('pickhuhn_roh', 'Rohes Pickhuhn', 2, 1.2);
export const COOKED_PICKHUHN = food('pickhuhn_gebraten', 'Gebratenes Pickhuhn', 6, 7.2);
export const RAW_WOLLBOCK = food('wollbock_roh', 'Rohes Bockfleisch', 2, 1.2);
export const COOKED_WOLLBOCK = food('wollbock_gebraten', 'Bockbraten', 6, 9.6);
export const BREAD = food('brot', 'Brot', 5, 6);
export const STEW = food('pilzeintopf', 'Pilzeintopf', 6, 7.2, { leftover: BOWL }, { maxStack: 1 });
export const PUMPKIN_PIE = food('kuerbiskuchen', 'Kürbiskuchen', 8, 4.8);
export const GOLD_APPLE = food('goldapfel', 'Goldapfel', 4, 9.6, { always: true, regen: 200 });

for (const [key, label, points, dur] of [
  ['leder', 'Leder', [1, 3, 2, 1], [55, 80, 75, 65]],
  ['kupfer', 'Kupfer', [2, 4, 3, 1], [110, 160, 150, 130]],
] as const) {
  ARMOR[key] = ARMOR_KEYS.map((k, slot) =>
    item(`${key}_${k}`, `${label}${ARMOR_LABEL[slot]}`, 'armor', `${key}_${k}` as TextureName, {
      armor: { slot: slot as ArmorSlot, points: points[slot], durability: dur[slot] },
    }),
  );
}

/** Erfahrungskugel: liegt wie ein Item in der Welt, landet aber nie im Inventar (Anzahl = Punkte). */
export const XP_ORB = item('erfahrung', 'Erfahrung', 'material', 'erfahrung', { inCatalog: false, maxStack: 30000 });

// ---------------------------------------------------------------------------
// Version 0.3 – nur hinten anhängen
// ---------------------------------------------------------------------------
export const BOAT = mat('kahn', 'Kahn', { maxStack: 1, boat: true, fuel: 400 });
export const FISHING_ROD = item('angel', 'Angel', 'tool', 'angel', { rod: true, tool: { ...weaponless, type: 'angel', durability: 96 }, fuel: 300 });
export const RAW_SILBERLING = food('silberling_roh', 'Roher Silberling', 2, 0.4);
export const COOKED_SILBERLING = food('silberling_gebraten', 'Gebratener Silberling', 5, 6);
export const RAW_GOLDBARSCH = food('goldbarsch_roh', 'Roher Goldbarsch', 2, 0.6);
export const COOKED_GOLDBARSCH = food('goldbarsch_gebraten', 'Gebratener Goldbarsch', 7, 10);
export const FISH_STEW = food('fischeintopf', 'Fischeintopf', 9, 11, { leftover: BOWL }, { maxStack: 1 });
export const COMPASS = mat('kompass', 'Kompass', { maxStack: 1 });
export const SHIELD = item('rundschild', 'Rundschild', 'tool', 'rundschild', { shield: true, tool: { ...weaponless, type: 'schild', durability: 320 } });
export const BOTTLE = mat('glasflasche', 'Glasflasche', { maxStack: 16 });
export const WATER_BOTTLE = mat('wasserflasche', 'Wasserflasche', { maxStack: 8, craftRemainder: BOTTLE });

export type ElixirKey = 'heilung' | 'eile' | 'sprung' | 'federleicht' | 'nachtsicht' | 'wasseratmung' | 'feuerschutz' | 'kraft';
export type ElixirVariant = 'normal' | 'lang' | 'stark';
/** [Schlüssel, Name, Wirkung (−1 = sofortige Heilung), Sekunden normal/lang/stark; 0 = gibt es nicht] */
const ELIXIR_LIST: [ElixirKey, string, number, [number, number, number]][] = [
  ['heilung', 'Heilelixier', -1, [1, 0, 1]],
  ['eile', 'Elixier der Eile', 0, [90, 240, 60]],
  ['sprung', 'Elixier der Sprungkraft', 1, [90, 240, 60]],
  ['federleicht', 'Federleicht-Elixier', 2, [60, 180, 0]],
  ['nachtsicht', 'Elixier der Nachtsicht', 3, [180, 480, 0]],
  ['wasseratmung', 'Elixier der Wasseratmung', 4, [120, 360, 0]],
  ['feuerschutz', 'Feuerschutz-Elixier', 5, [120, 360, 0]],
  ['kraft', 'Kraftelixier', 6, [90, 240, 60]],
];
/** Elixier-IDs: ELIXIRS[art][variante] */
export const ELIXIRS = {} as Record<ElixirKey, Partial<Record<ElixirVariant, number>>>;
for (const [key, name, effect, seconds] of ELIXIR_LIST) {
  ELIXIRS[key] = {};
  (['normal', 'lang', 'stark'] as const).forEach((v, i) => {
    if (!seconds[i]) return;
    ELIXIRS[key][v] = item(`elixier_${key}${v === 'normal' ? '' : `_${v}`}`, `${name}${v === 'lang' ? ' (lang)' : v === 'stark' ? ' (stark)' : ''}`, 'food', `elixier_${key}${v === 'normal' ? '' : `_${v}`}` as TextureName, {
      maxStack: 4,
      food: { hunger: 0, saturation: 0, always: true, leftover: BOTTLE },
      elixir: { effect, level: v === 'stark' ? 2 : 1, ticks: seconds[i] * 20 },
    });
  });
}

export const BLUEPRINT = item('bauplan', 'Bauplan', 'tool', 'bauplan', { plan: true, maxStack: 1 });
export const STAR_SHARD = mat('sternsplitter', 'Sternsplitter');
export const MOTH_DUST = mat('fahlstaub', 'Fahlstaub');
export const CART = mat('lore', 'Lore', { maxStack: 1, cart: true });
export const SKETCH = mat('lageskizze', 'Lageskizze', { maxStack: 16, sketch: true });
export const GLOW_BERRY = food('leuchtbeere', 'Leuchtbeeren', 2, 1);
export const CRYSTAL_SHARD = mat('kristallsplitter', 'Kristallsplitter');
export const LISTENER_FUR = mat('lauscherfell', 'Lauscherfell');
/** Getragen erhellt er die Dunkelheit. */
export const MINER_HELMET = item('grubenhelm', 'Grubenhelm', 'armor', 'grubenhelm', { armor: { slot: 0, points: 2, durability: 260 } });
/** Holt Entferntes heran; damit lassen sich auch scheue Wesen fürs Naturkundebuch beobachten. */
export const SPYGLASS = mat('fernglas', 'Fernglas', { maxStack: 1, zoom: true });
export const SADDLE = mat('sattel', 'Sattel', { maxStack: 1 });

/** Gerichte von der Kochstelle. Sättigung und Wirkung stehen am Stapel (`meal`), hier nur Durchschnittswerte. */
const DISH_NAMES = {
  gemuesesuppe: 'Gemüsesuppe',
  bauerntopf: 'Bauerntopf',
  jaegertopf: 'Jägertopf',
  grillplatte: 'Grillplatte',
  fischsuppe: 'Fischsuppe',
  meeresallerlei: 'Meeresallerlei',
  pilzpfanne: 'Pilzpfanne',
  kornbrei: 'Kornbrei',
  suesserbrei: 'Süsser Brei',
  beerengruetze: 'Beerengrütze',
  kraeutertee: 'Kräutertee',
  festmahl: 'Festmahl',
  bruehe: 'Zweifelhafte Brühe',
} as const;
export type DishKey = keyof typeof DISH_NAMES;
export const DISHES = {} as Record<DishKey, number>;
for (const key of Object.keys(DISH_NAMES) as DishKey[])
  DISHES[key] = food(key, DISH_NAMES[key], key === 'kraeutertee' ? 0 : 6, 4, { leftover: BOWL, always: key === 'kraeutertee' }, { maxStack: 16, dish: true, inCatalog: false });

/** Fischarten (roh); wo und wann sie beissen, steht in `sim/fish.ts`. */
const FISH_KINDS = {
  wiesenploetze: ['Wiesenplötze', 2],
  kupferkarausche: ['Kupferkarausche', 2],
  sandgruendling: ['Sandgründling', 1],
  eiszander: ['Eiszander', 3],
  farnhecht: ['Farnhecht', 4],
  schlammwels: ['Schlammwels', 4],
  mondkarpfen: ['Mondkarpfen', 3],
  tiefenaal: ['Tiefenaal', 3],
  sturmmakrele: ['Sturmmakrele', 3],
  blindling: ['Höhlenblindling', 1],
  bartkoenig: ['Bartkönig', 6],
} as const;
export type FishKey = keyof typeof FISH_KINDS;
export const FISH_ITEMS = {} as Record<FishKey, number>;
for (const key of Object.keys(FISH_KINDS) as FishKey[]) FISH_ITEMS[key] = food(key, FISH_KINDS[key][0], FISH_KINDS[key][1], 0.5);
export const COOKED_FISH = food('fisch_gebraten', 'Gebratener Fisch', 6, 8);
/** Beute des Nachtvogts: vertreibt Gegner, nachts im Dorf fordert es einen Ansturm heraus. */
export const VOGT_HORN = mat('vogthorn', 'Horn des Nachtvogts', { maxStack: 1, horn: true });
/** Vom Wanderkrämer: Was drin ist, weiss er angeblich selbst nicht. */
export const SURPRISE_BAG = mat('wundertuete', 'Wundertüte', { maxStack: 16, bag: true });
/** Aus angezapften Ahornstämmen. */
export const SYRUP = food('ahornsirup', 'Ahornsirup', 3, 4, { always: true, leftover: BOTTLE }, { maxStack: 16, elixir: { effect: 0, level: 1, ticks: 500 } });
export const CHESTNUT = food('kastanie', 'Kastanie', 1, 0.2);
export const ROAST_CHESTNUT = food('kastanie_geroestet', 'Geröstete Kastanie', 4, 5);

// Zustände mit eigenem Item: Aufheben und Setzen behalten die Farbe
const stateItem = (key: string, name: string, texture: TextureName, block: number): number => {
  const id = item(key, name, 'block', texture, { block });
  defs[block].item = id;
  return id;
};
export const SINTER_ITEMS = [SINTER[0], stateItem('sinter_orange', 'Oranger Sinter', 'sinter_orange', SINTER[1]), stateItem('sinter_tuerkis', 'Türkiser Sinter', 'sinter_tuerkis', SINTER[2])];
export const TANG = stateItem('tang', 'Tang', 'tang_spitze', SEA_PLANT[1]);
defs[SEA_PLANT[0]].item = TANG;
/** Meerespflanzen nach Zustand 2–7. */
export const SEA_ITEMS = (['seegras', 'leuchttang', 'faecher_rot', 'faecher_gelb', 'faecher_violett', 'anemone'] as const).map((k, i) => stateItem(k, defs[SEA_PLANT[i + 2]].name, k, SEA_PLANT[i + 2]));
export const SEAGRASS = SEA_ITEMS[0];
export const CORAL_ITEMS = CORAL.map((id, i) => stateItem(`korallenstein_${['rot', 'gelb', 'violett', 'blau'][i]}`, defs[id].name, (['koralle_rot', 'koralle_gelb', 'koralle_violett', 'koralle_blau'] as const)[i], id));
export const NACRE_BRICKS = stateItem('perlmuttziegel', 'Perlmuttziegel', 'perlmuttziegel', NACRE[1]);
export const PEARL = mat('perle', 'Perle');
export const NACRE_SHARD = mat('perlmutt', 'Perlmutt');
export const DRIED_TANG = food('tang_getrocknet', 'Getrockneter Tang', 2, 1.6);
export const MORAY_TOOTH = mat('muraenenzahn', 'Muränenzahn');
/** Luft reicht viermal so lange, und man sieht unter Wasser weiter. */
export const DIVE_HELMET = item('taucherhelm', 'Taucherhelm', 'armor', 'taucherhelm', { armor: { slot: 0, points: 2, durability: 240 } });
/** Schneller schwimmen. */
export const FINS = item('flossen', 'Flossen', 'armor', 'flossen', { armor: { slot: 3, points: 1, durability: 200 } });
/** Aus dem Glutherz geschmiedet. */
export const COLOSSUS_HAMMER = item('kolosshammer', 'Kolosshammer', 'tool', 'kolosshammer', { tool: { type: 'spitzhacke', tier: 3, speed: 7, durability: 2400, attack: 8, attackSpeed: 0.9 }, area: true });
/** Öffnet die Karte; im Schaurahmen wird sie zur Wandkarte. */
export const WORLD_CHART = mat('landkarte', 'Landkarte', { maxStack: 16, chart: true });
/** Trägt eine selbst gestanzte Melodie für die Spieldose. */
export const NOTE_ROLL = mat('notenrolle', 'Notenrolle', { maxStack: 16, roll: true });
/** Honig: Wirkung und Dauer stehen wie bei Gerichten am Stapel (`meal`). */
export const HONEY = food('honigglas', 'Honigglas', 6, 5, { always: true, leftover: BOTTLE }, { maxStack: 16, dish: true });
export const WAX = mat('wachs', 'Bienenwachs');
/** Kerzen in den acht Wollfarben. */
export const CANDLES = Array.from({ length: 8 }, (_, c) => {
  const id = stateItem(`kerze_${WOOL_COLORS[c]}`, defs[CANDLE[c * 6]].name, `wolle_${WOOL_COLORS[c]}`, CANDLE[c * 6]);
  for (let s = 1; s < 6; s++) defs[CANDLE[c * 6 + s]].item = id;
  return id;
});

export const ICE_BRICKS = stateItem('eisziegel', 'Eisziegel', 'eisziegel', ICE[1]);
/** Aus den Rätselruinen: Lampe und fünf klingende Steine zum Mitnehmen. */
export const FROST_LAMP = stateItem('frostlampe', 'Frostlicht', 'eisziegel', RIDDLE[Riddle.LampeAn]);
defs[RIDDLE[Riddle.LampeAus]].item = FROST_LAMP;
export const ECHO_STONES = Array.from({ length: 5 }, (_, i) => {
  const id = stateItem(`echostein_${WOOL_COLORS[3 + i]}`, defs[RIDDLE[Riddle.Klang + i]].name, 'echostein', RIDDLE[Riddle.Klang + i]);
  defs[RIDDLE[Riddle.KlangKlingt + i]].item = id;
  return id;
});
export const FROST_STAFF = item('froststab', 'Froststab', 'tool', 'froststab', { maxStack: 1, relic: 'frost' });
export const SINGING_BOWL = item('klangschale', 'Klangschale', 'tool', 'klangschale', { maxStack: 1, relic: 'echo' });

// Feldfrüchte werden durch ihr Saatgut repräsentiert
for (const [ids, seed] of [
  [WHEAT, WHEAT_SEEDS],
  [CARROTS, CARROT],
  [PUMPKIN_STEM, PUMPKIN_SEEDS],
] as const)
  for (const id of ids) defs[id].item = seed;

/** Repariert dieses Material das Werkzeug bzw. die Rüstung am Amboss? */
export function repairMaterial(id: number): number | null {
  const def = items[id];
  if (!def) return null;
  if (id === BOW || id === FISHING_ROD) return THREAD;
  if (id === SHEARS || id === FIRE_STEEL || id === SHIELD) return IRON_INGOT;
  if (id === MINER_HELMET || id === DIVE_HELMET) return COPPER_INGOT;
  if (id === FINS) return LEATHER;
  if (id === COLOSSUS_HAMMER) return LUMIT;
  if (def.tool) return [OAK_PLANKS, 18, IRON_INGOT, LUMIT][def.tool.tier];
  if (def.armor) return def.key.includes('leder') ? LEATHER : def.key.includes('kupfer') ? COPPER_INGOT : def.key.includes('eisen') ? IRON_INGOT : LUMIT;
  return null;
}

export const ITEM_COUNT = nextId;
export const ITEMS: readonly (ItemDef | undefined)[] = items;

export function getItem(id: number): ItemDef | undefined {
  return items[id];
}

export function itemName(id: number): string {
  return items[id]?.name ?? '?';
}

export function getItemByKey(key: string): ItemDef | undefined {
  return byKey.get(key.includes(':') ? key : `${NAMESPACE}:${key}`);
}

export function isValidItem(id: number): boolean {
  return Number.isInteger(id) && items[id] !== undefined;
}

export function maxStack(id: number): number {
  return items[id]?.maxStack ?? 64;
}

export function maxDurability(id: number): number {
  const d = items[id];
  return d?.tool?.durability ?? d?.armor?.durability ?? 0;
}

/** Alle Items für den Kreativ-Katalog (Blöcke zuerst). */
export const CATALOG_ITEMS: number[] = items.filter((d): d is ItemDef => !!d && d.inCatalog).map((d) => d.id);
