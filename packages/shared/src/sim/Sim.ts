/**
 * Autoritative Simulation. Läuft im Singleplayer im Browser und im Multiplayer
 * identisch auf dem Server. Hier liegen Spieler, Tick-Reihenfolge und Blockänderungen;
 * die einzelnen Bereiche stehen in eigenen Dateien (Fenster, Items, Kreaturen, Flüssigkeiten …).
 */
import { Biome } from '../gen/biomes';
import { useHopper } from '../mobs/hopper';
import { useRay } from '../mobs/reef';
import { Codex } from './codex';
import { CaveZone } from '../gen/caves';
import { TICKS_PER_SECOND, WORLD_HEIGHT, SEA_LEVEL } from '../constants';
import type { ItemEntity, ItemEntitySnapshot } from '../entity/ItemEntity';

import type { WorldGenerator } from '../gen/generator';
import { EMBER_STONE, LEAF_PILE, ROPE, SEA_PLANT } from '../registry/blocksNacht';
import { ventBelow } from '../physics/geyser';
import { feedBrummel, openHive, tickHives } from '../mobs/brummel';
import { Exhibits } from './exhibits';
import { useBowl, useFrost } from './relics';
import { Riddles } from './riddles';
import { MusicBoxes } from './musicbox';
import { weave } from './weaving';
import { Forge } from './forge';
import { isTang } from './placement';
import { Caravan } from './caravan';
import { Raids } from './raids';
import { Ropes } from './ropes';
import { SkyEvents } from './skyEvents';
import { roomAt, standHeight } from '../world/stand';
import { inRim } from '../gen/rim';
import type { LightEngine } from '../light/light';
import { MobManager } from '../mobs/MobManager';
import { MobType } from '../mobs/registry';
import type { Mob } from '../mobs/Mob';
import { AABB } from '../physics/aabb';
import {
  AIR,
  CACTUS,
  COBBLESTONE,
  defs,
  EMBER_GLASS,
  FARMLAND,
  GRAVITY,
  GUARD_STONE,
  isLava,
  isSeaBlock,
  WATER,
  isWater,
  LAVA_LEVEL,
  LIGHT_HEART,
  LOOT_CHEST,
  MOTH_GLASS,
  SANDSTONE,
  SPAWNER,
  STONE,
  VILLAGE_STONE,
  WOOL,
  CAVE_MOSS,
  CONES,
} from '../registry/blocks';
import { ARROW, BOTTLE, getItem, isValidItem, maxStack, MILK_BUCKET, SHEARS, XP_ORB, GLOW_BERRY, MINER_HELMET } from '../registry/items';
import { blockDrops } from '../registry/mining';
import { hashInts, Rng } from '../util/hash';
import { columnIndex } from '../world/coords';
import type { ChunkColumn } from '../world/ChunkColumn';
import type { World } from '../world/World';
import { BlockActions, inReach } from './blockActions';
import { Builder } from './blueprint';
import { blockEntityTypeFor, cleanSign, createBlockEntity, type BlockEntity } from './blockEntities';
import { Effect } from './effects';
import { explode } from './explosion';
import { FluidSim, keyPos, LAVA_TYPE, posKey, WATER_TYPE } from './fluids';
import { tickFurnaces } from './furnaces';
import { Glimmwerk } from './glimm';
import { addToSlots, type ItemStack } from './inventory';
import { ItemManager, type SavedItemEntity } from './items';
import { fillLoot, lootTheme } from './loot';
import { ObjectManager } from './objects';
import { canStay, needsSupport, stateOf } from './placement';
import { MAX_AIR, PlayerState, type DamageCause, type GameMode } from './PlayerState';
import type { ClientMessage, ParticleKind, ServerEvent, SoundName, WeatherKind } from './protocol';
import { tickRandom } from './randomTicks';
import { cleanRules, DEFAULT_RULES, type WorldRules } from './rules';
import { Rune, runeLevel } from './runes';
import { useRod } from './fishing';
import { PROFESSIONS } from '../mobs/trades';
import { Orders, villageName } from './orders';
import { Rails } from './rails';
import { Rim } from './rim';
import { Vehicles } from './vehicles';
import { WindowManager } from './windows';

export interface SimOptions {
  world: World;
  light: LightEngine;
  /** Startzeit in Ticks. */
  time: number;
  dayLengthTicks: number;
  mode: GameMode;
  seed?: number;
  rules?: Partial<WorldRules>;
  /** Natürliches Spawnen von Kreaturen (Standard: an). */
  spawnMobs?: boolean;
  /** Obergrenze feindlicher Kreaturen pro Spieler. */
  maxMobs?: number;
  /** Generator der Welt: Biome für Kreaturen, Bauwerke für passende Beute. */
  generator?: WorldGenerator;
}

/** Setzt einen Block inkl. Licht-Update und Dirty-Markierung. */
export function applyBlockChange(world: World, light: LightEngine, x: number, y: number, z: number, id: number): boolean {
  if (world.getBlock(x, y, z) === id) return false;
  if (!world.setBlockRaw(x, y, z, id)) return false;
  light.onBlockChanged(x, y, z, id);
  world.markBlockDirty(x, y, z);
  const col = world.getColumn(x >> 4, z >> 4);
  if (col) col.modified = true;
  return true;
}

/** Weiter draussen reichen die gepackten Schlüssel für Blöcke nicht mehr. */
const MAX_COORD = 1_000_000;

/** Punkte für ein neu erreichtes Ziel. */
const GOAL_POINTS = 25;

const DEATH_MESSAGES: Record<DamageCause, string> = {
  fall: 'Du bist zu tief gefallen.',
  drown: 'Du bist ertrunken.',
  starve: 'Du bist verhungert.',
  void: 'Du bist ins Leere gestürzt.',
  generic: 'Du bist gestorben.',
  mob: 'Du wurdest von {k} besiegt.',
  arrow: 'Du wurdest von {k} getroffen.',
  explosion: 'Du bist bei der Explosion von {k} gestorben.',
  fire: 'Du bist verbrannt.',
  lava: 'Du bist in der Lava verglüht.',
  cactus: 'Du bist dem Kaktus zu nahe gekommen.',
  spores: 'Die Sporen waren zu stark.',
  cone: 'Ein Tropfsteinzapfen hat dich getroffen.',
  clam: 'Eine Riesenmuschel hat zugeschnappt.',
};

/** Ein Geräusch: Ort, Hörweite, Verursacher (Spielernummer oder 0). */
export interface Noise {
  x: number;
  y: number;
  z: number;
  radius: number;
  by: number;
  tick: number;
}

/** Wie weit man diese Klänge hört. */
const LOUDNESS: Partial<Record<SoundName, number>> = { break: 14, place: 10, door: 12, open: 8, explosion: 48, bell: 48, piston: 10, note: 16, anvil: 20, stomp: 24, arrowHit: 10, bow: 8, roll: 12, burst: 40 };

export interface PushInfo {
  /** Position der Quelle (für Richtung und Kamera-Wackeln). */
  x: number;
  z: number;
  strength: number;
  killer?: string;
}

type Listener = (ev: ServerEvent, playerId: number | null) => void;

const NEIGHBORS = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
] as const;

export class Sim {
  readonly world: World;
  readonly generator: WorldGenerator | null;
  private readonly light: LightEngine;
  time: number;
  readonly dayLengthTicks: number;
  readonly seed: number;
  /** Standard-Spielmodus der Welt (für neue Spieler). */
  mode: GameMode;
  rules: WorldRules;
  weather: WeatherKind = 0;
  /** Ticks bis zum nächsten Wetterwechsel. */
  weatherTimer: number;
  readonly players = new Map<number, PlayerState>();
  readonly water: FluidSim;
  readonly lava: FluidSim;
  readonly mobs: MobManager;
  readonly objects: ObjectManager;
  readonly windows: WindowManager;
  readonly actions: BlockActions;
  readonly builder: Builder;
  readonly rim: Rim;
  readonly glimm: Glimmwerk;
  readonly vehicles: Vehicles;
  readonly rails: Rails;
  readonly orders: Orders;
  /** Naturkundebuch. */
  readonly codex = new Codex(this);
  readonly sky = new SkyEvents(this);
  readonly ropes = new Ropes(this);
  readonly raids = new Raids(this);
  readonly caravan = new Caravan(this);
  readonly forge = new Forge(this);
  readonly riddles = new Riddles(this);
  /** Frisch gehackte Felder → Tick (gilt nur, solange die Welt läuft). */
  readonly tilled = new Map<number, number>();
  readonly exhibits = new Exhibits(this);
  readonly boxes = new MusicBoxes(this);
  /** Geräusche der letzten Sekunden (Lauscher, Horchsteine). */
  readonly noises: Noise[] = [];
  readonly itemManager: ItemManager;
  /** Weltspawn (wird vom Spiel gesetzt). */
  spawn = { x: 0.5, y: 80, z: 0.5 };
  tickCount = 0;
  /** Mehrere Zellen werden gerade gemeinsam gesetzt (Tür, Bett): Halt erst danach prüfen. */
  placing = false;
  private noDrops = false;
  /** Vorherige Blöcke beim gemeinsamen Setzen (für das Glimmwerk). */
  private readonly glimmOld = new Map<number, number>();
  private readonly listeners: Listener[] = [];
  private readonly rng: Rng;
  private nextEntityId = 1;
  private readonly spawners = new Set<number>();
  private readonly guards = new Set<number>();
  private readonly villages = new Set<number>();
  private sleepShown = '';

  constructor(opts: SimOptions) {
    this.generator = opts.generator ?? null;
    this.world = opts.world;
    this.light = opts.light;
    this.time = opts.time;
    this.dayLengthTicks = opts.dayLengthTicks;
    this.mode = opts.mode;
    this.seed = opts.seed ?? 1;
    this.rules = cleanRules(opts.rules, DEFAULT_RULES);
    this.rng = new Rng((this.seed ^ 0x51ed ^ Math.imul(this.time | 0, 2654435761)) >>> 0);
    this.weatherTimer = 12000 + this.rand(60000);
    const set = (x: number, y: number, z: number, id: number): void => this.setBlock(x, y, z, id);
    this.water = new FluidSim(this.world, set, WATER_TYPE);
    this.lava = new FluidSim(this.world, set, LAVA_TYPE);
    this.itemManager = new ItemManager(this);
    this.mobs = new MobManager(this);
    this.objects = new ObjectManager(this);
    this.windows = new WindowManager(this);
    this.actions = new BlockActions(this);
    this.builder = new Builder(this);
    this.rim = new Rim(this);
    this.glimm = new Glimmwerk(this);
    this.vehicles = new Vehicles(this);
    this.rails = new Rails(this);
    this.orders = new Orders(this);
    if (opts.spawnMobs === false) this.mobs.spawning = false;
    if (opts.maxMobs !== undefined) {
      this.mobs.hostileCap = opts.maxMobs;
      this.mobs.animalCap = Math.min(10, opts.maxMobs);
    }
    this.world.onColumnAdded = (col) => this.scanColumn(col);
    for (const col of this.world.columns.values()) this.scanColumn(col);
  }

  // -------------------------------------------------------------------------
  // Zufall, IDs, Ereignisse
  // -------------------------------------------------------------------------

  random(): number {
    return this.rng.next();
  }

  /** Ganzzahl in [0, n). */
  rand(n: number): number {
    return Math.floor(this.rng.next() * n);
  }

  newId(): number {
    return this.nextEntityId++;
  }

  get items(): Map<number, ItemEntity> {
    return this.itemManager.list;
  }

  onEvent(listener: Listener): () => void {
    this.listeners.push(listener);
    return () => {
      const i = this.listeners.indexOf(listener);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }

  /** `to` = Spieler-ID oder null für alle. */
  emit(ev: ServerEvent, to: number | null = null): void {
    for (const l of this.listeners) l(ev, to);
  }

  /** `pitch` = Tonhöhe (Klangstein) bzw. an/aus (Schalter, Stösser). */
  sound(name: SoundName, x: number, y: number, z: number, block?: number, pitch?: number): void {
    const loud = LOUDNESS[name];
    if (loud) this.noise(x, y, z, loud);
    this.emit(pitch === undefined ? { t: 'sound', name, x, y, z, block } : { t: 'sound', name, x, y, z, block, pitch });
  }

  /** Etwas ist zu hören: weckt Lauscher und Horchsteine, laute Geräusche lösen Zapfen von der Decke. */
  noise(x: number, y: number, z: number, radius: number, by = 0): void {
    if (this.noises.length >= 48) this.noises.shift();
    // Ohne Angabe gilt, wer am nächsten steht, als Verursacher
    if (!by) for (const p of this.players.values()) if (Math.hypot(p.x - x, p.y - y, p.z - z) < 7) by = p.id;
    this.noises.push({ x, y, z, radius, by, tick: this.tickCount + 1 });
    this.glimm.hear(x, y, z, radius);
    if (radius >= 14) this.shakeCones(Math.floor(x), Math.floor(y), Math.floor(z), radius >= 40 ? 0.8 : 0.22);
  }

  private shaking = false;

  /** Lose Zapfen im Umkreis fallen herab. */
  private shakeCones(x: number, y: number, z: number, chance: number): void {
    if (this.shaking) return;
    this.shaking = true;
    for (let dy = 0; dy <= 9; dy++)
      for (let dz = -4; dz <= 4; dz++)
        for (let dx = -4; dx <= 4; dx++) if (this.get(x + dx, y + dy, z + dz) === CONES[0] && this.random() < chance) this.dropCone(x + dx, y + dy, z + dz);
    this.shaking = false;
  }

  /** Löst einen hängenden Zapfen (und alles, was an ihm hängt); er stürzt herab. */
  private dropCone(x: number, y: number, z: number): void {
    const id = this.get(x, y, z);
    if (id <= 0 || defs[id].kind !== 'zapfen') return;
    this.setBlock(x, y, z, AIR);
    this.objects.falling(x, y, z, id);
  }

  /** Höhlenlandschaft an einer Stelle (alte Welten: keine). */
  caveZone(x: number, y: number, z: number): CaveZone {
    const g = this.generator;
    return g?.caves && !inRim(x) ? g.caves.zoneAt(x, y, z, g.sample(x, z).height) : CaveZone.Keine;
  }

  mobSound(name: SoundName, m: Mob): void {
    this.emit({ t: 'sound', name, x: m.x, y: m.y + m.height * 0.7, z: m.z, mob: m.def.type });
  }

  particles(kind: ParticleKind, x: number, y: number, z: number, count: number, block?: number): void {
    this.emit({ t: 'particles', kind, x, y, z, count, block });
  }

  /** Biom an einer Stelle (null, wenn der Generator unbekannt ist). */
  biomeAt(x: number, z: number): Biome | null {
    return this.generator?.sample(x, z).biome ?? null;
  }

  notice(p: PlayerState, text: string): void {
    this.emit({ t: 'notice', text }, p.id);
  }

  goal(p: PlayerState, id: string): void {
    if (p.goals.has(id) || p.mode === 'creative') return;
    p.goals.add(id);
    p.score += GOAL_POINTS;
    p.dirty = true;
    this.emit({ t: 'goal', id }, p.id);
  }

  checkArmorGoals(p: PlayerState): void {
    const slots = p.inventory.armor.slots;
    if (slots.some((s) => !s)) return;
    this.goal(p, 'ruestung');
    if (slots.every((s) => getItem(s!.id)?.key.startsWith('bc:lumit_'))) this.goal(p, 'lumitruestung');
  }

  // -------------------------------------------------------------------------
  // Tageszeit, Licht, Wetter
  // -------------------------------------------------------------------------

  /** 0 = Sonnenaufgang, 0,25 = Mittag, 0,5 = Sonnenuntergang, 0,75 = Mitternacht. */
  dayFraction(): number {
    const l = this.dayLengthTicks;
    return (((this.time % l) + l) % l) / l;
  }

  /** Wie stark das Sonnenlicht gerade gedämpft ist (0 = Tag, 11 = tiefe Nacht). */
  darkness(): number {
    const sun = Math.sin(this.dayFraction() * Math.PI * 2);
    const night = Math.max(0, Math.min(11, Math.round((0.18 - sun) * 22)));
    return Math.max(night, this.weather === 2 ? 6 : this.weather === 1 ? 3 : 0);
  }

  isNight(): boolean {
    return Math.sin(this.dayFraction() * Math.PI * 2) < -0.08;
  }

  /** Wirksame Helligkeit (0–15) aus Blocklicht und gedämpftem Sonnenlicht. */
  lightAt(x: number, y: number, z: number): number {
    const l = this.world.getLight(Math.floor(x), Math.floor(y), Math.floor(z));
    // Am Sternenrand herrscht immer dasselbe Dämmerlicht
    return Math.max(l & 15, (l >> 4) - (inRim(x) ? 7 : this.darkness()));
  }

  isRainingAt(x: number, y: number, z: number): boolean {
    return this.weather > 0 && !inRim(x) && this.world.getLight(Math.floor(x), Math.floor(y), Math.floor(z)) >> 4 === 15;
  }

  setWeather(kind: WeatherKind, ticks?: number): void {
    if (this.weather && kind === 0) this.sky.cleared();
    this.weather = kind;
    this.weatherTimer = ticks ?? (kind === 0 ? 14000 + this.rand(80000) : 6000 + this.rand(9000));
    this.emit({ t: 'weather', kind });
  }

  private tickWeather(): void {
    if (--this.weatherTimer > 0) return;
    if (this.weather === 0 && this.sky.now.meteors > 0) this.weatherTimer = 1200; // klarer Himmel für die Sternschnuppen
    else if (this.weather === 0) this.setWeather(this.random() < 0.3 ? 2 : 1);
    else this.setWeather(0);
  }

  // -------------------------------------------------------------------------
  // Spieler
  // -------------------------------------------------------------------------

  addPlayer(id: number, mode: GameMode = this.mode): PlayerState {
    const p = new PlayerState(id, mode);
    p.peaceful = this.rules.difficulty === 0;
    p.bornAt = this.time;
    p.cheated = mode === 'creative';
    this.players.set(id, p);
    return p;
  }

  removePlayer(id: number): void {
    const p = this.players.get(id);
    if (p) {
      this.windows.close(p);
      this.vehicles.dismount(p);
    }
    this.players.delete(id);
  }

  getPlayer(id: number): PlayerState | undefined {
    return this.players.get(id);
  }

  setRules(patch: Partial<WorldRules>): void {
    this.rules = cleanRules({ ...this.rules, ...patch }, this.rules);
    for (const p of this.players.values()) p.peaceful = this.rules.difficulty === 0;
    this.emit({ t: 'rules', rules: this.rules });
  }

  handle(msg: ClientMessage, playerId = 1): void {
    const p = this.players.get(playerId);
    if (!p) return;
    if (p.dead && msg.t !== 'respawn' && msg.t !== 'playerState') return;
    if (p.sleeping && msg.t !== 'playerState' && msg.t !== 'wake' && msg.t !== 'setRules') return;
    switch (msg.t) {
      case 'setBlock':
        this.actions.set(p, msg.seq, msg.x, msg.y, msg.z, msg.id);
        break;
      case 'swing':
        p.swings++;
        break;
      case 'startBreak':
        p.breakStart = { x: msg.x, y: msg.y, z: msg.z, tick: this.time };
        break;
      case 'breakBlock':
        this.actions.break(p, msg.seq, msg.x, msg.y, msg.z);
        break;
      case 'placeBlock':
        this.actions.place(p, msg.seq, msg);
        break;
      case 'useBlock':
        this.actions.use(p, msg.x, msg.y, msg.z, typeof msg.hy === 'number' && msg.hy >= 0 && msg.hy <= 1 ? msg.hy : 0.5);
        break;
      case 'weave':
        weave(this, p, msg.x, msg.y, msg.z, msg.slot, msg.design);
        break;
      case 'punch':
        this.boxes.punch(p, msg.slot, msg.tune);
        break;
      case 'knock':
        if ([msg.x, msg.y, msg.z].every(Number.isInteger) && inReach(p, msg.x, msg.y, msg.z)) this.exhibits.knock(p, msg.x, msg.y, msg.z);
        break;
      case 'useItem':
        this.actions.useItem(p, msg.hit);
        break;
      case 'openInventory':
        this.windows.openInventory(p);
        break;
      case 'closeWindow':
        this.windows.close(p);
        break;
      case 'windowClick':
        this.windows.click(p, msg.slot, msg.button === 1 ? 1 : 0, !!msg.shift);
        break;
      case 'windowSwap':
        this.windows.swap(p, msg.slot, msg.hotbar);
        break;
      case 'windowCollect':
        this.windows.collect(p);
        break;
      case 'recipe':
        this.windows.placeRecipe(p, msg.index, !!msg.all);
        break;
      case 'runeChoose':
        this.windows.chooseRune(p, msg.index);
        break;
      case 'trade':
        this.windows.trade(p, msg.index);
        break;
      case 'order':
        if (msg.act === 'drop') this.orders.drop(p, msg.index ?? -1);
        else this.windows.order(p, msg.act);
        break;
      case 'creativePick':
        if (p.mode !== 'creative') break;
        p.cursor = msg.id > 0 && isValidItem(msg.id) ? { id: msg.id, count: Math.max(1, Math.min(maxStack(msg.id), msg.count | 0)) } : null;
        p.dirty = true;
        break;
      case 'pickBlock':
        this.pickBlock(p, msg.id);
        break;
      case 'selectSlot':
        if (Number.isInteger(msg.slot) && msg.slot >= 0 && msg.slot < 9) {
          p.selected = msg.slot;
          p.drawStart = -1;
          p.lastAttack = this.tickCount;
          p.dirty = true;
        }
        break;
      case 'eat': {
        const elixir = getItem(p.inHand(!!msg.off)?.id ?? 0)?.elixir;
        if (!p.eat(!!msg.off)) break;
        this.sound(elixir ? 'drink' : 'eat', p.x, p.y, p.z);
        if (elixir) this.particles('rune', p.x, p.y + 1, p.z, 8);
        break;
      }
      case 'swapHands':
        p.swapHands();
        break;
      case 'block': {
        const on = !!msg.on && !!p.shieldHand() && !p.vehicle;
        if (on !== p.blockStart >= 0) p.blockStart = on ? this.tickCount : -1;
        break;
      }
      case 'build':
        this.builder.start(p, msg);
        break;
      case 'stopBuild':
        this.builder.stop(p);
        break;
      case 'setText':
        this.setText(p, msg.x, msg.y, msg.z, msg.lines);
        break;
      case 'drop':
        this.dropHeld(p, msg.all);
        break;
      case 'attack':
        this.attackMob(p, msg.mob);
        break;
      case 'attackPlayer':
        this.attackPlayer(p, msg.player);
        break;
      case 'useMob':
        this.useMob(p, msg.mob);
        break;
      case 'drawBow':
        if (getItem(p.heldId() ?? 0)?.bow && (p.mode === 'creative' || p.inventory.count(ARROW) > 0)) p.drawStart = this.tickCount;
        break;
      case 'releaseBow':
        this.releaseBow(p, !!msg.cancel);
        break;
      case 'throwItem':
        if (getItem(p.heldId() ?? 0)?.bag) {
          if (this.tickCount - p.lastThrow < 8) break;
          p.lastThrow = this.tickCount;
          this.caravan.openBag(p);
          break;
        }
        if (getItem(p.heldId() ?? 0)?.horn) {
          this.raids.blow(p);
          break;
        }
        if (getItem(p.heldId() ?? 0)?.relic) {
          if (getItem(p.heldId()!)!.relic === 'frost') useFrost(this, p);
          else useBowl(this, p);
          break;
        }
        if (getItem(p.heldId() ?? 0)?.sketch) {
          p.consumeHeld();
          this.sound('order', p.x, p.y + 1.4, p.z, undefined, 1.5);
          break;
        }
        if (p.heldId() === ROPE[0] && this.tickCount - p.lastThrow >= 8) {
          p.lastThrow = this.tickCount;
          this.objects.throwHook(p);
          p.consumeHeld();
          this.sound('bow', p.x, p.y + 1.4, p.z);
          break;
        }
        if (getItem(p.heldId() ?? 0)?.throwable && this.tickCount - p.lastThrow >= 4) {
          p.lastThrow = this.tickCount;
          this.objects.throwEgg(p);
          p.consumeHeld();
          this.sound('bow', p.x, p.y + 1.4, p.z);
        }
        break;
      case 'useRod':
        useRod(this, p);
        break;
      case 'dismount':
        this.vehicles.dismount(p);
        break;
      case 'wake':
        this.wake(p);
        break;
      case 'respawn':
        this.respawn(p);
        break;
      case 'setMode':
        if (msg.mode === 'creative' || msg.mode === 'survival') {
          p.mode = msg.mode;
          this.mode = msg.mode;
          if (msg.mode === 'creative') p.cheated = true;
          if (p.mode === 'creative') p.respawn();
          p.dirty = true;
        }
        break;
      case 'setRules':
        this.setRules(msg.rules);
        break;
      case 'playerState':
        this.onPlayerState(p, msg);
        break;
    }
  }

  private onPlayerState(p: PlayerState, m: Extract<ClientMessage, { t: 'playerState' }>): void {
    if (![m.x, m.y, m.z, m.yaw, m.pitch].every(Number.isFinite)) return;
    if (Math.abs(m.x) > MAX_COORD || Math.abs(m.z) > MAX_COORD || Math.abs(m.y) > 4096) return;
    if (p.sleeping) return;
    const dist = Math.hypot(m.x - p.x, m.z - p.z);
    p.fallSpeed = m.y - p.y;
    p.x = m.x;
    p.y = m.y;
    p.z = m.z;
    p.yaw = m.yaw;
    p.pitch = Math.max(-1.6, Math.min(1.6, m.pitch));
    p.inWater = !!m.inWater;
    p.eyesInWater = !!m.eyesInWater;
    p.onGround = m.onGround ?? true;
    p.sneaking = !!m.sneaking;
    p.sprinting = !!m.sprinting;
    p.inLava = !!m.inLava;
    p.onLadder = !!m.onLadder;
    p.zip = !!m.zip;
    if (p.dead) return;
    p.zipped = p.zip ? p.zipped + Math.min(2, dist) : 0;
    if (p.zipped > 40) this.goal(p, 'seilrutsche');
    if (m.steam) this.goal(p, 'geysir');
    if (p.vehicle) {
      p.drive = Number.isFinite(m.drive) ? Math.max(-1, Math.min(1, m.drive!)) : 0;
      if (m.ride) this.vehicles.steer(p, m.ride);
      return;
    }
    if (m.sprinting && dist < 2) p.addExhaustion(0.1 * dist);
    if (m.jumped) p.addExhaustion(m.sprinting ? 0.2 : 0.05);
    const safe = (3 + 1.5 * p.effect(Effect.Sprung)) * (inRim(p.x) ? 3 : 1);
    if (m.landedFrom > safe && !m.inWater) {
      // Heuballen federn den Sturz ab
      const below = this.world.getBlock(Math.floor(p.x), Math.floor(p.y - 0.3), Math.floor(p.z));
      const soft = defs[below]?.key === 'bc:strohballen' ? 0.2 : defs[below]?.kind === 'bed' ? 0.5 : below === CAVE_MOSS ? 0.4 : this.world.getBlock(Math.floor(p.x), Math.floor(p.y + 0.05), Math.floor(p.z)) === LEAF_PILE ? 0.3 : defs[below]?.kind === 'zapfen' ? 2 : 1;
      if (this.hurtPlayer(p, Math.ceil((m.landedFrom - safe) * soft), 'fall')) this.particles('land', p.x, p.y + 0.05, p.z, 10, below);
    }
    // Schritte sind zu hören, Schleichen nicht; rennen und landen ist lauter
    if (m.landedFrom > 1.4) this.noise(p.x, p.y, p.z, 16, p.id);
    else if (p.onGround && !p.sneaking && dist > 0.06 && dist < 2 && this.tickCount - p.lastStep >= 6) {
      p.lastStep = this.tickCount;
      this.noise(p.x, p.y, p.z, m.sprinting ? 13 : 9, p.id);
    }
    // Hohe Sprünge zertrampeln Ackerboden
    if (m.landedFrom > 1.1) {
      const [x, y, z] = [Math.floor(p.x), Math.floor(p.y - 0.1), Math.floor(p.z)];
      if (FARMLAND.includes(this.world.getBlock(x, y, z)) && this.random() < m.landedFrom - 0.6) this.setBlock(x, y, z, 2);
    }
  }

  /** Hält der Schild den Treffer auf? Er deckt den Halbkreis nach vorn und nutzt sich dabei ab. */
  private shielded(p: PlayerState, amount: number, cause: DamageCause, push: PushInfo): boolean {
    if (p.blockStart < 0 || this.tickCount - p.blockStart < 4 || !['mob', 'arrow', 'explosion'].includes(cause)) return false;
    const hand = p.shieldHand();
    if (!hand) {
      p.blockStart = -1;
      return false;
    }
    const dx = push.x - p.x;
    const dz = push.z - p.z;
    const l = Math.hypot(dx, dz);
    if (l > 0.01 && (-Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / l < 0.1) return false;
    this.sound('shield', p.x, p.y + 1, p.z);
    if (p.damageHeldTool(Math.max(1, Math.ceil(amount / 2)), hand === 'neben')) {
      p.blockStart = -1;
      this.sound('toolBreak', p.x, p.y, p.z);
    }
    if (l > 0.01) this.emit({ t: 'push', vx: (-dx / l) * 0.18, vy: 0, vz: (-dz / l) * 0.18 }, p.id);
    this.goal(p, 'schild');
    return true;
  }

  /** Verletzt einen Spieler. Gibt true zurück, wenn der Treffer zählte. */
  hurtPlayer(p: PlayerState, amount: number, cause: DamageCause, push?: PushInfo): boolean {
    if (p.dead || amount <= 0) return false;
    if (push && this.shielded(p, amount, cause, push)) return false;
    if (push?.killer) p.lastKiller = push.killer;
    const before = p.health;
    const died = p.damage(amount, cause);
    if (!died && p.health === before) return false;
    this.sound('hurt', p.x, p.y + 1, p.z);
    const yaw = push ? Math.atan2(-(push.x - p.x), -(push.z - p.z)) : p.yaw;
    this.emit({ t: 'hurt', yaw }, p.id);
    if (push && push.strength > 0) {
      const dx = p.x - push.x;
      const dz = p.z - push.z;
      const l = Math.hypot(dx, dz) || 1;
      this.emit({ t: 'push', vx: (dx / l) * push.strength, vy: Math.min(0.4, 0.22 + push.strength * 0.3), vz: (dz / l) * push.strength }, p.id);
    }
    if (died) this.onDeath(p);
    return true;
  }

  // -------------------------------------------------------------------------
  // Kampf
  // -------------------------------------------------------------------------

  /** Schaden eines Nahkampfschlags; je kürzer die Pause seit dem letzten Schlag, desto schwächer. */
  meleeDamage(p: PlayerState): { damage: number; crit: boolean; charge: number } {
    const held = p.held();
    const tool = getItem(held?.id ?? 0)?.tool;
    const cooldown = TICKS_PER_SECOND / (tool?.attackSpeed ?? 4);
    const charge = Math.min(1, (this.tickCount - p.lastAttack + 0.5) / cooldown);
    p.lastAttack = this.tickCount;
    let damage = (tool?.attack ?? 1) * (0.2 + 0.8 * charge * charge);
    const sharp = runeLevel(held, Rune.Schaerfe);
    if (sharp) damage += (0.5 * sharp + 0.5) * charge;
    damage += 2.5 * p.effect(Effect.Kraft) * charge;
    const crit = charge > 0.85 && !p.onGround && p.fallSpeed < 0 && !p.inWater && !p.onLadder && !p.sprinting;
    if (crit) damage *= 1.5;
    return { damage, crit, charge };
  }

  private attackMob(p: PlayerState, id: number): void {
    const m = this.mobs.list.get(id);
    if (!m || m.dying > 0) return;
    const reach = (p.mode === 'creative' ? 5 : 3.2) + m.halfWidth + 1;
    if (Math.hypot(m.x - p.x, m.y + m.height / 2 - (p.y + 1.4), m.z - p.z) > reach + m.height / 2) return;
    this.mobs.attack(p, m);
  }

  private attackPlayer(p: PlayerState, id: number): void {
    const o = this.players.get(id);
    if (!o || o === p || !this.rules.pvp || Math.hypot(o.x - p.x, o.y - p.y, o.z - p.z) > 4.6) return;
    const hit = this.meleeDamage(p);
    const strength = 0.35 + (p.sprinting ? 0.3 : 0) + runeLevel(p.held(), Rune.Wucht) * 0.3;
    if (!this.hurtPlayer(o, hit.damage, 'mob', { x: p.x, z: p.z, strength, killer: 'einem anderen Spieler' })) return;
    this.sound('hit', o.x, o.y + 1, o.z);
    this.particles(hit.crit ? 'crit' : 'hit', o.x, o.y + 1.1, o.z, 5);
    p.damageHeldTool();
  }

  private releaseBow(p: PlayerState, cancel: boolean): void {
    const start = p.drawStart;
    p.drawStart = -1;
    if (cancel || start < 0 || !getItem(p.heldId() ?? 0)?.bow) return;
    const t = (this.tickCount - start) / TICKS_PER_SECOND;
    const power = Math.min(1, (t * t + t * 2) / 3);
    if (power < 0.1) return;
    const creative = p.mode === 'creative';
    if (!creative && p.inventory.take(ARROW, 1) === 0) return;
    this.objects.shootBow(p, power, !creative);
    this.sound('bow', p.x, p.y + 1.4, p.z);
    p.dirty = true;
    if (p.damageHeldTool()) this.sound('toolBreak', p.x, p.y, p.z);
  }

  private useMob(p: PlayerState, id: number): void {
    const m = this.mobs.list.get(id);
    if (!m || m.dying > 0 || Math.hypot(m.x - p.x, m.y + m.height / 2 - (p.y + 1.4), m.z - p.z) > 6) return;
    const held = p.heldId();
    this.codex.met(p, m.def.type);
    if (m.def.brain === 'gefaehrt') {
      this.vehicles.mount(p, m);
      return;
    }
    if (m.def.type === MobType.Siedler) {
      if (!m.baby) this.windows.openTrade(p, m);
      return;
    }
    if (m.def.type === MobType.Kraemer || m.def.type === MobType.Marktkroete) {
      // Auch die Kröte anklicken geht: Der Laden steht ja auf ihrem Rücken
      const boss = this.caravan.peddler();
      if (boss) this.windows.openTrade(p, boss);
      return;
    }
    if (held === SHEARS && m.def.type === MobType.Wollbock && !m.sheared && !m.baby) {
      m.sheared = true;
      this.spawnItem({ id: WOOL[m.variant] ?? WOOL[0], count: 1 + this.rand(3) }, m.x, m.y + 0.8, m.z);
      this.sound('shear', m.x, m.y + 0.8, m.z);
      p.damageHeldTool();
      this.goal(p, 'schur');
      return;
    }
    if (getItem(held ?? 0)?.bucket === 'leer' && m.def.type === MobType.Hornrind && !m.baby) {
      if (p.mode === 'creative') p.inventory.add({ id: MILK_BUCKET, count: 1 });
      else this.actions.swapBucket(p, MILK_BUCKET);
      p.dirty = true;
      this.sound('bucket', m.x, m.y + 0.8, m.z, 13);
      this.goal(p, 'melken');
      return;
    }
    if (m.def.type === MobType.Grottling && held === GLOW_BERRY) {
      // Der Grottling dankt für die Beere: Unter Wasser geht einem eine Weile die Luft nicht aus
      p.consumeHeld();
      p.addEffect(Effect.Wasseratmung, 1, 1800);
      p.dirty = true;
      this.particles('heart', m.x, m.y + 0.5, m.z, 4);
      this.sound('eat', m.x, m.y, m.z);
      this.goal(p, 'grottling');
      return;
    }
    if (m.def.type === MobType.Glutfalter && held === BOTTLE) {
      // Ein Falter passt in eine Glasflasche und leuchtet darin weiter
      this.mobs.list.delete(m.id);
      if (p.mode === 'creative') p.inventory.add({ id: MOTH_GLASS, count: 1 });
      else this.actions.swapBucket(p, MOTH_GLASS);
      p.dirty = true;
      this.sound('pickup', m.x, m.y, m.z);
      return;
    }
    if (m.def.brain === 'begleiter') {
      this.mobs.useFox(p, m);
      return;
    }
    if (m.def.brain === 'brummel') {
      feedBrummel(this, p, m);
      return;
    }
    if (m.def.brain === 'rochen') {
      useRay(this, p, m);
      return;
    }
    if (m.def.brain === 'huepfer') {
      useHopper(this, p, m);
      return;
    }
    this.mobs.feed(p, m);
  }

  /** Blick durch die Sternenlinse: nachts bei klarem Himmel weisen die Sterne den Weg zu Bauwerken. */
  lookThroughLens(p: PlayerState, x: number, y: number, z: number): void {
    this.sound('click', x + 0.5, y + 0.8, z + 0.5, undefined, 1.4);
    if (inRim(x)) return this.notice(p, 'Näher als hier kommst du den Sternen nicht.');
    if (!this.isNight()) return this.notice(p, 'Durch die Linse siehst du nur Himmelblau. Komm in der Nacht wieder.');
    if (this.weather !== 0) return this.notice(p, 'Wolken verdecken die Sterne.');
    this.particles('rune', x + 0.5, y + 1.1, z + 0.5, 14);
    this.goal(p, 'sternwarte');
    // Die Karte liegt beim Spieler, darum sucht der Client die Orte aus dem Seed heraus
    this.emit({ t: 'lens', x, y, z }, p.id);
  }

  // -------------------------------------------------------------------------
  // Tod und Wiedereinstieg, Schlafen
  // -------------------------------------------------------------------------

  private respawn(p: PlayerState): void {
    if (!p.dead) return;
    p.respawn();
    p.bornAt = this.time;
    let s = this.spawn;
    // Ist der Startpunkt inzwischen zugebaut, die nächste freie Höhe nehmen
    const [wx, wy, wz] = [Math.floor(s.x), Math.floor(s.y), Math.floor(s.z)];
    const get = (x: number, y: number, z: number): number => this.world.getBlock(x, y, z);
    if (this.world.hasColumn(wx >> 4, wz >> 4) && !roomAt(get, wx, wy, wz)) s = { ...s, y: standHeight(get, wx, wy, wz, 24) ?? s.y };
    if (p.spawn) {
      const bx = Math.floor(p.spawn.x);
      const by = Math.floor(p.spawn.y);
      const bz = Math.floor(p.spawn.z);
      // Nur prüfen, wenn die Gegend geladen ist; sonst dem Spielstand vertrauen
      if (!this.world.hasColumn(bx >> 4, bz >> 4) || defs[this.world.getBlock(bx, by, bz)].kind === 'bed') s = p.spawn;
      else {
        p.spawn = null;
        this.notice(p, 'Dein Bett ist weg – du startest wieder am Weltanfang.');
      }
    }
    p.x = s.x;
    p.y = s.y;
    p.z = s.z;
    this.emit({ t: 'teleport', x: s.x, y: s.y, z: s.z }, p.id);
  }

  private onDeath(p: PlayerState): void {
    if (p.deathHandled) return;
    p.deathHandled = true;
    this.windows.close(p);
    this.vehicles.dismount(p);
    if (!this.rules.keepInventory) {
      // Inventar und ein Teil der Erfahrung fallen heraus
      for (const c of [p.inventory.main, p.inventory.armor, p.inventory.offhand])
        for (let i = 0; i < c.size; i++) {
          const s = c.slots[i];
          if (s) this.spawnItem(s, p.x, p.y + 1, p.z);
          c.slots[i] = null;
        }
      if (p.level > 0) this.dropXp(Math.min(100, p.level * 7), p.x, p.y + 0.5, p.z);
      p.level = 0;
      p.xpPoints = 0;
    }
    p.dirty = true;
    this.sound('death', p.x, p.y, p.z);
    this.emit({ t: 'death', message: DEATH_MESSAGES[p.lastDeath ?? 'generic'].replace('{k}', p.lastKiller || 'einem Unbekannten') }, p.id);
  }

  sleep(p: PlayerState, x: number, y: number, z: number): void {
    const d = defs[this.world.getBlock(x, y, z)];
    if (d.kind !== 'bed') return;
    // Immer am Fussteil ausrichten
    const f = d.state & 3;
    const fx = d.state >= 4 ? x - [0, 1, 0, -1][f] : x;
    const fz = d.state >= 4 ? z - [-1, 0, 1, 0][f] : z;
    if (inRim(x)) {
      this.notice(p, 'Unter diesen Sternen findest du keinen Schlaf.');
      return;
    }
    const had = p.spawn;
    p.spawn = { x: fx + 0.5, y: y + 0.6, z: fz + 0.5 };
    p.dirty = true;
    if (!this.isNight() && this.weather !== 2) {
      this.notice(p, had && Math.hypot(had.x - p.spawn.x, had.z - p.spawn.z) < 1 ? 'Schlafen geht nur nachts oder bei Gewitter.' : 'Wiedereinstieg gesetzt. Schlafen geht nur nachts oder bei Gewitter.');
      return;
    }
    if (this.mobs.find({ x: p.x, y: p.y, z: p.z }, 9, (m) => m.def.hostile)) {
      this.notice(p, 'Hier ist es zu gefährlich zum Schlafen – Gegner sind in der Nähe.');
      return;
    }
    this.vehicles.dismount(p);
    p.sleeping = { x: fx, y, z: fz };
    p.sleepTicks = 0;
    p.x = fx + 0.5;
    p.y = y + 0.6;
    p.z = fz + 0.5;
    p.dirty = true;
    this.emit({ t: 'teleport', x: p.x, y: p.y, z: p.z }, p.id);
  }

  private wake(p: PlayerState): void {
    if (!p.sleeping) return;
    p.sleeping = null;
    p.sleepTicks = 0;
    p.dirty = true;
  }

  private tickSleep(): void {
    let sleeping = 0;
    let awake = 0;
    let rested = true;
    for (const p of this.players.values()) {
      if (p.sleeping) {
        sleeping++;
        if (++p.sleepTicks < 70) rested = false;
        if (defs[this.world.getBlock(p.sleeping.x, p.sleeping.y, p.sleeping.z)]?.kind !== 'bed') this.wake(p);
      } else if (!p.dead) awake++;
    }
    const shown = sleeping ? `${sleeping}/${sleeping + awake}` : '';
    if (shown !== this.sleepShown) {
      this.sleepShown = shown;
      this.emit({ t: 'sleep', sleeping, total: sleeping + awake });
    }
    if (!sleeping || awake > 0 || !rested) return;
    // Alle schlafen: weiter zum nächsten Morgen
    if (this.isNight()) {
      const morning = (Math.floor(this.time / this.dayLengthTicks) + 1) * this.dayLengthTicks + Math.floor(this.dayLengthTicks * 0.01);
      if (this.rules.difficulty === 0) for (const p of this.players.values()) p.bornAt += morning - this.time;
      this.time = morning;
    }
    if (this.weather) this.setWeather(0);
    this.emit({ t: 'time', ticks: this.time });
    for (const p of this.players.values()) {
      if (!p.sleeping) continue;
      this.wake(p);
      this.goal(p, 'bett');
    }
  }

  // -------------------------------------------------------------------------
  // Items
  // -------------------------------------------------------------------------

  private pickBlock(p: PlayerState, id: number): void {
    const slots = p.inventory.main.slots;
    const idx = slots.findIndex((s, i) => i < 9 && s?.id === id);
    if (idx >= 0) p.selected = idx;
    else if (p.mode === 'creative' && getItem(id)?.inCatalog) {
      const empty = slots.findIndex((s, i) => i < 9 && !s);
      if (empty >= 0) p.selected = empty;
      slots[p.selected] = { id, count: maxStack(id) };
    } else {
      // Überleben: aus dem Inventar in die Hand holen
      const inv = slots.findIndex((s) => s?.id === id);
      if (inv < 0) return;
      [slots[p.selected], slots[inv]] = [slots[inv], slots[p.selected]];
    }
    p.dirty = true;
  }

  private dropHeld(p: PlayerState, all: boolean): void {
    const s = p.held();
    if (!s) return;
    const n = all ? s.count : 1;
    const stack: ItemStack = { ...s, count: n };
    s.count -= n;
    if (s.count <= 0) p.inventory.main.slots[p.selected] = null;
    p.dirty = true;
    this.throwItem(p, stack);
  }

  throwItem(p: PlayerState, stack: ItemStack): void {
    const e = this.spawnItem(stack, p.x, p.y + 1.3, p.z, false);
    const cp = Math.cos(p.pitch);
    e.vx = -Math.sin(p.yaw) * cp * 0.3;
    e.vy = Math.sin(p.pitch) * 0.3 + 0.1;
    e.vz = -Math.cos(p.yaw) * cp * 0.3;
    e.pickupDelay = 40;
  }

  spawnItem(stack: ItemStack, x: number, y: number, z: number, scatter = true): ItemEntity {
    return this.itemManager.spawn(stack, x, y, z, scatter);
  }

  /** Lässt Erfahrungskugeln fallen (auf höchstens acht Kugeln verteilt). */
  dropXp(points: number, x: number, y: number, z: number): void {
    let left = Math.floor(points);
    for (let i = 0; i < 8 && left > 0; i++) {
      const n = i === 7 ? left : Math.min(left, Math.max(1, Math.ceil(left / 3)));
      left -= n;
      this.spawnItem({ id: XP_ORB, count: n }, x, y, z).pickupDelay = 12;
    }
  }

  itemSnapshots(): ItemEntitySnapshot[] {
    return this.itemManager.snapshots();
  }

  serializeItems(): SavedItemEntity[] {
    return this.itemManager.serialize();
  }

  loadItems(list: SavedItemEntity[] | undefined): void {
    this.itemManager.load(list);
  }

  /** Items direkt ins Inventar legen (Tests, Befehle). */
  give(playerId: number, stack: ItemStack): ItemStack | null {
    const p = this.players.get(playerId);
    if (!p) return stack;
    p.dirty = true;
    return addToSlots(p.inventory.main.slots, stack);
  }

  // -------------------------------------------------------------------------
  // Blöcke und Block-Entities
  // -------------------------------------------------------------------------

  getBlockEntity(x: number, y: number, z: number): BlockEntity | undefined {
    const col = this.world.getColumn(x >> 4, z >> 4);
    return col?.blockEntities.get(columnIndex(x & 15, y, z & 15));
  }

  ensureBlockEntity(x: number, y: number, z: number, blockId: number): BlockEntity | undefined {
    const type = blockEntityTypeFor(blockId);
    const col = this.world.getColumn(x >> 4, z >> 4);
    if (!type || !col) return undefined;
    const key = columnIndex(x & 15, y, z & 15);
    let be = col.blockEntities.get(key);
    if (!be || be.type !== type) {
      be = createBlockEntity(type);
      if (blockId === LOOT_CHEST) fillLoot(be.container, this.seed, x, y, z, lootTheme(this.generator, x, y, z));
      col.blockEntities.set(key, be);
      col.modified = true;
    }
    return be;
  }

  /** Beschriftet eine Schrifttafel. */
  private setText(p: PlayerState, x: number, y: number, z: number, lines: unknown): void {
    if (![x, y, z].every(Number.isInteger) || !inReach(p, x, y, z, 3)) return;
    const be = this.ensureBlockEntity(x, y, z, this.world.getBlock(x, y, z));
    if (be?.type !== 'tafel') return;
    be.lines = cleanSign(lines);
    const col = this.world.getColumn(x >> 4, z >> 4);
    if (col) col.modified = true;
    this.emit({ t: 'text', x, y, z, lines: be.lines });
  }

  /** Setzt einen Block autoritativ, benachrichtigt alle Clients und aktualisiert die Umgebung. */
  setBlock(x: number, y: number, z: number, id: number): void {
    const old = this.world.getBlock(x, y, z);
    // Wo eine Meerespflanze stand, bleibt Wasser
    if (id === AIR && isSeaBlock(old)) id = WATER;
    if (!applyBlockChange(this.world, this.light, x, y, z, id)) return;
    const col = this.world.getColumn(x >> 4, z >> 4);
    if (col) {
      // Block-Entities pflegen (Schmelze an/aus behält ihren Inhalt)
      const key = columnIndex(x & 15, y, z & 15);
      const type = blockEntityTypeFor(id);
      const gone = col.blockEntities.get(key);
      if (gone?.type === 'wabenkorb' && type !== 'wabenkorb') openHive(this, gone, x, y, z);
      if (gone?.type === 'seilrolle' && type !== 'seilrolle') {
        col.blockEntities.delete(key);
        this.ropes.removed(x, y, z, gone.links);
      }
      if (!type) col.blockEntities.delete(key);
      else if (blockEntityTypeFor(old) !== type) this.ensureBlockEntity(x, y, z, id);
      const k = posKey(x, y, z);
      if (id === SPAWNER) this.spawners.add(k);
      else if (old === SPAWNER) this.spawners.delete(k);
      if (id === LIGHT_HEART) this.rim.hearts.add(k);
      else if (old === LIGHT_HEART) this.rim.hearts.delete(k);
    }
    this.emit({ t: 'blockChanged', x, y, z, id });
    // Fenster schliessen, wenn ihr Block verschwindet
    for (const p of this.players.values()) {
      const pos = p.window?.pos;
      if (pos && pos.x === x && pos.y === y && pos.z === z && (id === AIR || blockEntityTypeFor(id) !== blockEntityTypeFor(old))) this.windows.close(p);
    }
    if (this.placing) this.glimmOld.set(posKey(x, y, z), old);
    else this.afterChange(x, y, z, old);
  }

  /**
   * Tauscht nur den Zustand eines Bauteils (Leitungsstärke, Auslöser …). Form, Licht und Halt bleiben gleich,
   * darum ohne Folgen für die Nachbarn.
   */
  swapState(x: number, y: number, z: number, id: number): void {
    if (!applyBlockChange(this.world, this.light, x, y, z, id)) return;
    this.emit({ t: 'blockChanged', x, y, z, id });
  }

  /** Fällt gerade nichts herunter (Abbauen im Kreativmodus)? */
  get dropless(): boolean {
    return this.noDrops;
  }

  /** Führt `fn` aus, ohne dass mitgerissene Blöcke Items fallen lassen (Kreativ). */
  withoutDrops(on: boolean, fn: () => void): void {
    const before = this.noDrops;
    this.noDrops = on || before;
    fn();
    this.noDrops = before;
  }

  /** Folgen einer Änderung: Flüssigkeiten, Halt der Nachbarn, Schwerkraft, Signale. */
  afterChange(x: number, y: number, z: number, old = this.glimmOld.get(posKey(x, y, z)) ?? -1): void {
    if (this.glimmOld.size) this.glimmOld.delete(posKey(x, y, z));
    this.water.onBlockChanged(x, y, z, this.time);
    this.lava.onBlockChanged(x, y, z, this.time);
    this.fluidContact(x, y, z);
    this.checkSupport(x, y, z);
    this.checkGravity(x, y, z);
    for (const [dx, dy, dz] of NEIGHBORS) {
      this.checkSupport(x + dx, y + dy, z + dz);
      if (dy === 1) this.checkGravity(x, y + 1, z);
    }
    if (y > 0) this.shapeTang(x, y - 1, z);
    this.shapeTang(x, y, z);
    this.glimm.changed(x, y, z, old);
    this.rails.changed(x, y, z, old);
  }

  private readonly get = (x: number, y: number, z: number): number => (y < 0 || y >= WORLD_HEIGHT ? AIR : this.world.getBlockOrUnloaded(x, y, z));

  /** Nur das oberste Stück einer Tangpflanze trägt die Spitze. */
  private shapeTang(x: number, y: number, z: number): void {
    const id = this.get(x, y, z);
    if (!isTang(id)) return;
    const want = SEA_PLANT[isTang(this.get(x, y + 1, z)) ? 0 : 1];
    if (id !== want) this.swapState(x, y, z, want);
  }

  private checkSupport(x: number, y: number, z: number): void {
    const id = this.get(x, y, z);
    if (id <= 0 || !needsSupport(id) || canStay(this.get, x, y, z, id)) return;
    if (defs[id].kind === 'zapfen' && defs[id].state < 3) {
      this.dropCone(x, y, z);
      return;
    }
    this.breakNaturally(x, y, z, id);
  }

  /** Entfernt einen Block mit seinen üblichen Drops (ohne Werkzeug). */
  breakNaturally(x: number, y: number, z: number, id: number): void {
    this.exhibits.spill(x, y, z);
    if (!this.noDrops) for (const d of blockDrops(id, null, () => this.random())) this.spawnItem(d, x + 0.5, y + 0.3, z + 0.5);
    this.setBlock(x, y, z, AIR);
  }

  private checkGravity(x: number, y: number, z: number): void {
    const id = this.get(x, y, z);
    if (id <= 0 || !GRAVITY[id] || y <= 0) return;
    const below = this.get(x, y - 1, z);
    if (below < 0 || !defs[below].replaceable) return;
    this.setBlock(x, y, z, AIR);
    this.objects.falling(x, y, z, id);
  }

  /** Wasser und Lava erstarren, wo sie sich berühren. */
  private fluidContact(x: number, y: number, z: number): void {
    const id = this.get(x, y, z);
    const harden = (lx: number, ly: number, lz: number): void => {
      const l = this.get(lx, ly, lz);
      if (l < 0 || !isLava(l)) return;
      for (const [dx, dy, dz] of NEIGHBORS) {
        if (dy === -1) continue;
        const n = this.get(lx + dx, ly + dy, lz + dz);
        if (n < 0 || !isWater(n)) continue;
        this.setBlock(lx, ly, lz, LAVA_LEVEL[l] === 0 ? EMBER_GLASS : COBBLESTONE);
        this.sound('fizz', lx + 0.5, ly + 0.5, lz + 0.5);
        this.particles('smoke', lx + 0.5, ly + 1, lz + 0.5, 8);
        return;
      }
    };
    if (id > 0 && isLava(id)) {
      // Lava fällt auf Wasser: das Wasser wird zu Stein
      const below = this.get(x, y - 1, z);
      if (below > 0 && isWater(below)) {
        this.setBlock(x, y - 1, z, STONE);
        this.sound('fizz', x + 0.5, y, z + 0.5);
      }
      harden(x, y, z);
    } else if (id > 0 && isWater(id)) for (const [dx, dy, dz] of NEIGHBORS) harden(x + dx, y + dy, z + dz);
  }

  /** Öffnet bzw. schliesst eine Tür (beide Hälften); `want` = gewünschter Zustand (sonst umschalten). */
  toggleDoor(x: number, y: number, z: number, want?: boolean): void {
    const d = defs[this.world.getBlock(x, y, z)];
    if (d.kind !== 'door') return;
    const y0 = d.state >= 8 ? y - 1 : y;
    const lower = defs[this.world.getBlock(x, y0, z)];
    const upper = defs[this.world.getBlock(x, y0 + 1, z)];
    if (lower.base !== d.base || upper.base !== d.base) return;
    const open = want ?? (lower.state & 4) === 0;
    if (open === ((lower.state & 4) !== 0)) return;
    this.placing = true;
    this.setBlock(x, y0, z, stateOf(d.base, (lower.state & 3) + (open ? 4 : 0)));
    this.setBlock(x, y0 + 1, z, stateOf(d.base, (lower.state & 3) + (open ? 4 : 0) + 8));
    this.placing = false;
    // Beide Hälften gemeinsam melden (Merker, Leitungen)
    this.afterChange(x, y0, z);
    this.afterChange(x, y0 + 1, z);
    this.sound('door', x + 0.5, y0 + 1, z + 0.5, d.id);
  }

  /** Öffnet bzw. schliesst ein Zauntor oder eine Falltür. */
  toggleFlap(x: number, y: number, z: number, want?: boolean): void {
    const d = defs[this.world.getBlock(x, y, z)];
    const bit = d.kind === 'gate' ? 2 : d.kind === 'falltuer' ? 4 : 0;
    if (!bit) return;
    const open = want ?? (d.state & bit) === 0;
    if (open === ((d.state & bit) !== 0)) return;
    this.setBlock(x, y, z, stateOf(d.base, d.state ^ bit));
    this.sound('door', x + 0.5, y + 0.5, z + 0.5, d.id);
  }

  explode(x: number, y: number, z: number, power: number, killer: string): void {
    explode(this, x, y, z, power, killer);
  }

  /** Berührt die Box einen Kaktus? */
  touchesCactus(b: AABB): boolean {
    const e = 0.08;
    for (let y = Math.floor(b.minY); y <= Math.floor(b.maxY); y++)
      for (let z = Math.floor(b.minZ - e); z <= Math.floor(b.maxZ + e); z++)
        for (let x = Math.floor(b.minX - e); x <= Math.floor(b.maxX + e); x++) if (this.world.getBlock(x, y, z) === CACTUS) return true;
    return this.world.getBlock(Math.floor((b.minX + b.maxX) / 2), Math.floor(b.minY - 0.05), Math.floor((b.minZ + b.maxZ) / 2)) === CACTUS;
  }

  // -------------------------------------------------------------------------
  // Bauwerke: Brutsteine, Wächter, Dörfer
  // -------------------------------------------------------------------------

  private scanColumn(col: ChunkColumn): void {
    for (let sy = 0; sy < 16; sy++) {
      const s = col.blocks[sy];
      if (!s) continue;
      for (const [id, set] of [
        [SPAWNER, this.spawners],
        [LIGHT_HEART, this.rim.hearts],
        [GUARD_STONE[0], this.guards],
        [VILLAGE_STONE[0], this.villages],
        [VILLAGE_STONE[1], this.villages],
      ] as const) {
        for (let i = s.indexOf(id); i >= 0; i = s.indexOf(id, i + 1)) set.add(posKey(col.cx * 16 + (i & 15), sy * 16 + (i >> 8), col.cz * 16 + ((i >> 4) & 15)));
      }
    }
    this.glimm.scan(col);
  }

  private tickStructures(): void {
    if (this.tickCount % 20 !== 0) return;
    for (const p of this.players.values()) if (!p.dead && !p.inWater && !p.goals.has('halle') && p.y < SEA_LEVEL && this.generator?.landmarks?.insideHall(p.x, p.y, p.z)) this.goal(p, 'halle');
    for (const p of this.players.values()) if (!p.dead && p.y < 30 && !p.goals.has('werkstatt') && this.generator?.landmarks?.workshopRoom(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)) === 'schatz') this.goal(p, 'werkstatt');
    for (const p of this.players.values()) if (!p.dead && !p.goals.has('grotte') && p.y < 62 && this.caveZone(Math.floor(p.x), Math.floor(p.y + 1), Math.floor(p.z)) && !(this.world.getLight(Math.floor(p.x), Math.floor(p.y + 1), Math.floor(p.z)) >> 4)) this.goal(p, 'grotte');
    const near = (x: number, y: number, z: number, r: number): PlayerState | null => {
      for (const p of this.players.values()) if (!p.dead && Math.hypot(p.x - x, p.y - y, p.z - z) < r) return p;
      return null;
    };
    for (const k of this.spawners) {
      const [x, y, z] = keyPos(k);
      const id = this.world.getBlockOrUnloaded(x, y, z);
      if (id !== SPAWNER) {
        this.spawners.delete(k);
        continue;
      }
      const p = near(x + 0.5, y, z + 0.5, 16);
      const close = near(x + 0.5, y, z + 0.5, 7);
      // Der Brutstein im Wüstenbrunnen gehört zu keinem Verlies
      if (close && this.world.getBlock(x, y - 1, z) !== SANDSTONE) this.codex.find(close, 'o:verlies');
      if (!p || this.rules.difficulty === 0) continue;
      this.particles('flame', x + 0.5, y + 0.5, z + 0.5, 3);
      if (this.rand(14) !== 0) continue;
      let count = 0;
      for (const m of this.mobs.list.values()) if (m.def.hostile && Math.hypot(m.x - x, m.y - y, m.z - z) < 10) count++;
      if (count >= 5) continue;
      // Der Brutstein im Wüstenbrunnen steht auf Sandstein und ruft Sandläufer
      const type = this.world.getBlock(x, y - 1, z) === SANDSTONE ? MobType.Sandlaeufer : [MobType.Moderling, MobType.Krabbler, MobType.Dornling][hashInts(this.seed, x, y, z) % 3];
      for (let i = 0; i < 6 && count < 5; i++) {
        const sx = x + this.rand(9) - 4;
        const sz = z + this.rand(9) - 4;
        for (let dy = 1; dy >= -2; dy--) {
          if (this.world.getBlock(sx, y + dy, sz) !== AIR || !this.standable(sx, y + dy, sz)) continue;
          this.mobs.add(type, sx + 0.5, y + dy, sz + 0.5);
          this.particles('smoke', sx + 0.5, y + dy + 0.8, sz + 0.5, 6);
          count++;
          break;
        }
        if (this.random() < 0.5) break;
      }
    }
    for (const k of this.guards) {
      const [x, y, z] = keyPos(k);
      if (this.world.getBlockOrUnloaded(x, y, z) !== GUARD_STONE[0]) {
        this.guards.delete(k);
        continue;
      }
      const p = near(x + 0.5, y, z + 0.5, 9);
      if (p) this.codex.find(p, 'o:waechterkammer');
      if (!p || p.mode === 'creative' || this.rules.difficulty === 0) continue;
      this.setBlock(x, y, z, GUARD_STONE[1]);
      this.mobs.add(MobType.Steinhueter, x + 0.5, y + 1, z + 0.5, { persistent: true, home: [x, y + 1, z], target: p.id });
      this.sound('stomp', x + 0.5, y + 1, z + 0.5);
      this.particles('land', x + 0.5, y + 1, z + 0.5, 40, GUARD_STONE[0]);
    }
    for (const k of this.villages) {
      const [x, y, z] = keyPos(k);
      const id = this.world.getBlockOrUnloaded(x, y, z);
      if (id < 0) continue;
      if (id !== VILLAGE_STONE[0] && id !== VILLAGE_STONE[1]) {
        this.villages.delete(k);
        continue;
      }
      for (const p of this.players.values()) {
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < 28) {
          this.goal(p, 'dorf');
          this.codex.find(p, 'o:dorf');
        }
        if (d < 30 && p.greeted !== k) {
          p.greeted = k;
          this.notice(p, `Willkommen in ${villageName(this.seed, x, z)}`);
        } else if (d > 60 && p.greeted === k) p.greeted = 0;
      }
      if (id === VILLAGE_STONE[0]) this.populateVillage(x, y, z);
    }
  }

  /** Lage aller Dorfsteine in der geladenen Umgebung. */
  villageStones(): [number, number, number][] {
    return [...this.villages].map((k) => keyPos(k) as [number, number, number]);
  }

  /** Nächster bekannter Dorfstein im Umkreis (x, z). */
  villageNear(x: number, z: number, range: number): [number, number] | null {
    let best: [number, number] | null = null;
    let bd = range;
    for (const k of this.villages) {
      const [vx, , vz] = keyPos(k);
      const d = Math.hypot(vx - x, vz - z);
      if (d < bd) {
        bd = d;
        best = [vx, vz];
      }
    }
    return best;
  }

  /** Die Dorfglocke ruft Siedler nach Hause und verrät feindliche Kreaturen in der Nähe. */
  ring(x: number, y: number, z: number): void {
    this.sound('bell', x + 0.5, y + 0.6, z + 0.5);
    this.particles('note', x + 0.5, y + 1.1, z + 0.5, 3);
    for (const m of this.mobs.list.values()) {
      const d = Math.hypot(m.x - x, m.y - y, m.z - z);
      if (m.dying > 0 || d > 40) continue;
      if (m.def.type === MobType.Siedler) m.panic = 300;
      else if (m.def.hostile) this.particles('rune', m.x, m.y + m.height + 0.4, m.z, 10);
    }
  }

  private standable(x: number, y: number, z: number): boolean {
    return defs[this.world.getBlock(x, y - 1, z)].solid && !defs[this.world.getBlock(x, y + 1, z)].solid && !defs[this.world.getBlock(x, y, z)].solid;
  }

  /** Besiedelt ein neu entdecktes Dorf, sobald die Umgebung geladen ist. */
  private populateVillage(x: number, y: number, z: number): void {
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (!this.world.hasColumn((x >> 4) + dx, (z >> 4) + dz)) return;
    // Jedes Bett ist das Zuhause eines Siedlers
    const beds: [number, number, number][] = [];
    for (let bz = z - 30; bz <= z + 30; bz++)
      for (let bx = x - 30; bx <= x + 30; bx++)
        for (let by = y - 10; by <= y + 12; by++) {
          const d = defs[this.world.getBlock(bx, by, bz)];
          if (d.kind === 'bed' && d.state < 4) beds.push([bx, by, bz]);
        }
    this.setBlock(x, y, z, VILLAGE_STONE[1]);
    // Jedes Dorf hat eine andere Mischung von Berufen, ein Bauer ist immer dabei
    const jobs = [0];
    const rest = PROFESSIONS.map((_, i) => i).slice(1);
    for (let h = hashInts(this.seed, x, z, 55) >>> 0; rest.length; h = hashInts(h, rest.length) >>> 0) jobs.push(rest.splice(h % rest.length, 1)[0]);
    beds.slice(0, 8).forEach((b, i) => {
      let spot: [number, number, number] | null = null;
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [-1, -1],
        [1, -1],
        [-1, 1],
      ])
        if (!spot && this.standable(b[0] + dx, b[1], b[2] + dz)) spot = [b[0] + dx, b[1], b[2] + dz];
      const s = spot ?? [b[0], b[1] + 1, b[2]];
      this.mobs.add(MobType.Siedler, s[0] + 0.5, s[1], s[2] + 0.5, { home: s, village: [x, z], profession: jobs[i % jobs.length], seed: hashInts(this.seed, b[0], b[1], b[2]) >>> 1 });
    });
  }

  // -------------------------------------------------------------------------
  // Tick
  // -------------------------------------------------------------------------

  tick(): void {
    this.time++;
    this.tickCount++;
    if (this.tickCount % TICKS_PER_SECOND === 0) this.emit({ t: 'time', ticks: this.time });
    this.tickWeather();
    this.water.tick(this.time);
    this.lava.tick(this.time);
    tickRandom(this);
    tickFurnaces(this);
    tickHives(this);
    this.itemManager.tick();
    this.objects.tick();
    this.mobs.tick();
    this.glimm.tick();
    this.builder.tick();
    this.rim.tick();
    this.orders.tick();
    this.codex.tick();
    this.sky.tick();
    this.ropes.tick();
    this.raids.tick();
    this.caravan.tick();
    this.forge.tick();
    this.riddles.tick();
    this.boxes.tick();
    while (this.noises.length && this.tickCount - this.noises[0].tick > 40) this.noises.shift();
    this.tickStructures();
    this.tickSleep();
    for (const p of this.players.values()) this.tickPlayer(p);
    if (this.itemManager.dirty) {
      this.itemManager.dirty = false;
      this.emit({ t: 'items', list: this.itemSnapshots() });
    }
  }

  private tickPlayer(p: PlayerState): void {
    // Friedliche Zeit zählt nicht als überlebt
    if (this.rules.difficulty === 0) p.bornAt++;
    if (!p.dead && this.tickCount % 20 === 0) {
      const days = Math.max(0, Math.floor((this.time - p.bornAt) / this.dayLengthTicks));
      if (days !== p.days) {
        p.days = days;
        p.dirty = true;
      }
    }
    if (!p.dead && p.mode !== 'creative') {
      if (p.inLava) {
        p.fire = 200;
        if (this.tickCount % 10 === 0) this.hurtPlayer(p, 4, 'lava');
      }
      if (p.fire > 0 && this.isRainingAt(p.x, p.y + 1.9, p.z)) p.fire = 0;
      if (this.tickCount % 10 === 0 && this.touchesCactus(AABB.fromFeet(p.x, p.y, p.z, 0.3, 1.8))) this.hurtPlayer(p, 1, 'cactus');
      if (this.tickCount % 10 === 0 && p.onGround && !p.sneaking && this.world.getBlock(Math.floor(p.x), Math.floor(p.y - 0.1), Math.floor(p.z)) === EMBER_STONE) this.hurtPlayer(p, 1, 'fire');
      // Blasen einer Luftquelle füllen die Lunge
      if (this.tickCount % 4 === 0 && p.eyesInWater && p.air < MAX_AIR && ventBelow(this.world, p.x, p.y + 1.5, p.z) >= 0) p.breathe(36);
      // Die warmen Becken im Geysirfeld tun gut
      if (this.tickCount % 50 === 0 && p.inWater && p.health < 20 && p.y > 62 && this.biomeAt(Math.floor(p.x), Math.floor(p.z)) === Biome.Geyser) {
        p.heal(1);
        this.particles('heart', p.x, p.y + 1.9, p.z, 1);
      }
      if (p.sleeping && this.tickCount % 20 === 0 && this.mobs.find({ x: p.x, y: p.y, z: p.z }, 4, (m) => m.def.hostile)) this.wake(p);
    }
    if (this.tickCount % 40 === 0 && p.inventory.armor.slots[0]?.id === MINER_HELMET && (p.effects.get(Effect.Nachtsicht)?.ticks ?? 0) < 400) p.addEffect(Effect.Nachtsicht, 1, 400);
    const before = p.health;
    p.tickSurvival();
    if (p.health < before) this.emit({ t: 'hurt', yaw: p.yaw }, p.id);
    // Jeder Tod wird genau einmal behandelt, egal woher der Schaden kam
    if (p.dead && !p.deathHandled) this.onDeath(p);
    if (!p.dirty && (p.window?.win.kind === 'furnace' || p.window?.win.kind === 'kessel')) this.windows.send(p);
    if (p.window?.mob) {
      const m = this.mobs.list.get(p.window.mob);
      if (!m || m.dying > 0 || Math.hypot(m.x - p.x, m.z - p.z) > 7) this.windows.close(p);
    }
    if (p.dirty) {
      p.dirty = false;
      // Aufgesammeltes und Auftragsfortschritt auch in offenen Fenstern zeigen
      if (p.window) this.windows.send(p);
      this.emit({ t: 'player', state: p.snapshot() }, p.id);
    }
  }

  /** Spalten mit ungespeicherten Änderungen. */
  modifiedColumns(): { cx: number; cz: number }[] {
    const out: { cx: number; cz: number }[] = [];
    for (const col of this.world.columns.values()) if (col.modified) out.push({ cx: col.cx, cz: col.cz });
    return out;
  }
}
