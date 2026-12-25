/** Spielerzustand in der Simulation: Inventar, Leben, Hunger, Luft. */
import { getItem, maxDurability, DIVE_HELMET } from '../registry/items';
import { addToSlots, cloneStack, PlayerInventory, type ItemStack, type Slot, type Window, Container } from './inventory';
import { Effect, EFFECTS, type ActiveEffect } from './effects';
import { isCodexId } from './codex';
import { unpackMeal } from './cooking';
import { fishDef } from './fish';
import { GOALS } from './goals';
import { cleanOrders, orderView, type ActiveOrder, type OrderView } from './orders';
import { Rune, runeLevel } from './runes';

export type GameMode = 'creative' | 'survival';
export type DamageCause = 'fall' | 'drown' | 'starve' | 'void' | 'generic' | 'mob' | 'arrow' | 'explosion' | 'fire' | 'lava' | 'cactus' | 'spores' | 'cone' | 'clam';

/** Schaden, den Rüstung verringert. */
const ARMORED = new Set<DamageCause>(['generic', 'mob', 'arrow', 'explosion', 'cactus', 'lava', 'cone']);
/** Schaden, der die kurze Unverwundbarkeit ignoriert. */
const PIERCING = new Set<DamageCause>(['void', 'starve', 'drown', 'fire', 'spores']);

export const MAX_HEALTH = 20;
export const MAX_HUNGER = 20;
export const MAX_AIR = 300;

export interface PlayerSnapshot {
  main: Slot[];
  armor: Slot[];
  offhand: Slot;
  cursor: Slot;
  selected: number;
  health: number;
  hunger: number;
  saturation: number;
  air: number;
  armorPoints: number;
  mode: GameMode;
  dead: boolean;
  /** Erfahrungsstufe und Fortschritt zur nächsten (0–1). */
  level: number;
  xp: number;
  fire: boolean;
  /** Verlangsamt durch Sporen. */
  slow: boolean;
  /** Regeneriert gerade (Goldapfel). */
  regen: boolean;
  sleeping: boolean;
  goals: string[];
  /** Punkte und überlebte Tage in diesem Leben. */
  score: number;
  days: number;
  /** Zählt für Bestenlisten (nie im Kreativmodus gewesen). */
  ranked: boolean;
  /** Aktive Elixiere: [Wirkung, Stufe, Restzeit in Ticks]. */
  effects: ActiveEffect[];
  /** Eigenes Bett (Wiedereinstieg) – für Karte und Kompass. */
  home: { x: number; y: number; z: number } | null;
  /** Laufende Aufträge. */
  orders: OrderView[];
}

export interface PlayerPersist {
  main: Slot[];
  armor: Slot[];
  offhand?: Slot;
  effects?: ActiveEffect[];
  selected: number;
  health: number;
  hunger: number;
  saturation: number;
  air: number;
  spawn?: { x: number; y: number; z: number };
  level?: number;
  xpPoints?: number;
  runeSeed?: number;
  goals?: string[];
  codex?: string[];
  /** Rekorde: [Fischart, Zentimeter]. */
  fish?: [string, number][];
  score?: number;
  bornAt?: number;
  cheated?: boolean;
  /** Hierhin führt die Linse vom Sternenrand zurück. */
  rimReturn?: { x: number; y: number; z: number };
  orders?: ActiveOrder[];
  /** Heute schon erledigt: [Siedler-Seed, Tag]. */
  ordersDone?: [number, number][];
  /** Ansehen je Dorf. */
  fame?: [string, number][];
}

export interface OpenWindow {
  win: Window;
  /** Temporäres Crafting-Raster (wird beim Schliessen geleert). */
  grid?: Container;
  output?: Container;
  /** Rastergrösse (2 oder 3) für das Rezeptbuch. */
  gridSize?: number;
  /** Siedler, mit dem gehandelt wird. */
  mob?: number;
  shelves?: number;
  anvilCost?: number;
  /** Position des Blocks (Werktisch, Schmelze, Truhe). */
  pos?: { x: number; y: number; z: number };
}

/** Punkte, die für den Aufstieg von `level` auf die nächste Stufe nötig sind. */
export function xpForLevel(level: number): number {
  return level < 15 ? 7 + level * 2 : level < 30 ? 37 + (level - 15) * 5 : 112 + (level - 30) * 9;
}

export class PlayerState {
  readonly inventory = new PlayerInventory();
  cursor: Slot = null;
  selected = 0;
  health = MAX_HEALTH;
  hunger = MAX_HUNGER;
  saturation = 5;
  exhaustion = 0;
  air = MAX_AIR;
  private breath = 0;

  /** Luft holen (Blasen einer Luftquelle). */
  breathe(ticks: number): void {
    this.air = Math.min(MAX_AIR, Math.max(0, this.air) + ticks);
    this.dirty = true;
  }
  dead = false;
  hurtCooldown = 0;
  foodTimer = 0;
  voidTimer = 0;
  // Zuletzt gemeldete Position (vom Client)
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  eyesInWater = false;
  inWater = false;
  spawn: { x: number; y: number; z: number } | null = null;
  window: OpenWindow | null = null;
  breakStart: { x: number; y: number; z: number; tick: number } | null = null;
  /** Zustand hat sich geändert → Snapshot senden. */
  dirty = true;
  lastDeath: DamageCause | null = null;
  /** Die Sim hat diesen Tod bereits behandelt (Drops, Fenster, Meldung). */
  deathHandled = false;
  level = 0;
  xpPoints = 0;
  runeSeed = Math.floor(Math.random() * 0x7fffffff);
  readonly goals = new Set<string>();
  /** Naturkundebuch: entdeckte Einträge, und ob der Client den ganzen Stand noch braucht. */
  readonly codex = new Set<string>();
  codexNew = true;
  /** Grösster Fang je Fischart (Zentimeter). */
  readonly fish = new Map<string, number>();
  /** Was gerade im Blick ist (Naturkundebuch). */
  gaze: string | null = null;
  orders: ActiveOrder[] = [];
  readonly ordersDone = new Map<number, number>();
  readonly fame = new Map<string, number>();
  /** Schub in der Lore (−1 … 1) und zurückgelegte Strecke dieser Fahrt. */
  drive = 0;
  ridden = 0;
  /** Dorf, in dem der Spieler gerade ist (für die Begrüssung). */
  greeted = 0;
  /** Besiegte feindliche Kreaturen seit dem Laden (Tagesaufgabe). */
  kills = 0;
  lastStep = -100;
  /** Punkte in diesem Leben: gesammelte Erfahrung und erreichte Ziele. */
  score = 0;
  /** Weltzeit, zu der dieses Leben begann, und volle Tage seither. */
  bornAt = 0;
  days = 0;
  /** War in dieser Welt schon einmal im Kreativmodus: Punkte zählen dann nicht mehr für Bestenlisten. */
  cheated = false;
  /** Restliche Ticks: Brand, Verlangsamung, Regeneration. */
  fire = 0;
  slow = 0;
  /** Kreatur, mit der zuletzt gekämpft wurde (für Begleiter). */
  foe = 0;
  rimReturn: { x: number; y: number; z: number } | null = null;
  regen = 0;
  /** Aktive Elixiere: Wirkung → Stufe und Restzeit (Ticks). */
  readonly effects = new Map<Effect, { level: number; ticks: number }>();
  /** Schild oben seit diesem Tick (−1 = unten). */
  blockStart = -1;
  /** Bett, in dem der Spieler gerade liegt. */
  sleeping: { x: number; y: number; z: number } | null = null;
  sleepTicks = 0;
  /** Zeitpunkt des Bogenspannens (−1 = nicht gespannt). */
  drawStart = -1;
  lastAttack = -100;
  /** Zähler der Armschläge (für die Figur bei Mitspielern). */
  swings = 0;
  lastThrow = -100;
  /** Kahn, in dem der Spieler sitzt (Kreaturen-ID, 0 = keiner) und Platz darin. */
  vehicle = 0;
  seat = 0;
  /** Eigener Schwimmer beim Angeln (Objekt-ID, 0 = keiner). */
  bobber = 0;
  onGround = true;
  sneaking = false;
  sprinting = false;
  inLava = false;
  onLadder = false;
  /** Hängt an einer Seilrutsche; seither zurückgelegte Blöcke. */
  zip = false;
  zipped = 0;
  /** Tick, in dem zuletzt das Horn geblasen wurde. */
  hornAt = -10000;
  /** Fundstücke: Item → Tick, ab dem sie wieder wirken. */
  readonly cooldowns = new Map<number, number>();
  /** Seilrolle, an der ein angefangenes Seil festgemacht ist. */
  ropeFrom: [number, number, number] | null = null;
  /** Senkrechte Bewegung im letzten Tick (für kritische Treffer). */
  fallSpeed = 0;
  /** Letzte Schadensquelle für die Todesmeldung. */
  lastKiller = '';
  /** Friedlich: kein Hunger, schnelle Heilung. */
  peaceful = false;
  lastDamage = 0;

  constructor(
    readonly id: number,
    public mode: GameMode,
  ) {}

  held(): Slot {
    return this.inventory.main.slots[this.selected];
  }

  heldId(): number | null {
    return this.held()?.id ?? null;
  }

  /** Stapel in der Haupt- bzw. Nebenhand. */
  inHand(off: boolean): Slot {
    return off ? this.inventory.offhand.slots[0] : this.held();
  }

  private setHand(off: boolean, s: Slot): void {
    if (off) this.inventory.offhand.slots[0] = s;
    else this.inventory.main.slots[this.selected] = s;
  }

  swapHands(): void {
    const a = this.held();
    this.inventory.main.slots[this.selected] = this.inventory.offhand.slots[0];
    this.inventory.offhand.slots[0] = a;
    this.blockStart = -1;
    this.dirty = true;
  }

  /** In welcher Hand steckt ein Schild? */
  shieldHand(): 'haupt' | 'neben' | null {
    return getItem(this.held()?.id ?? 0)?.shield ? 'haupt' : getItem(this.inventory.offhand.slots[0]?.id ?? 0)?.shield ? 'neben' : null;
  }

  effect(e: Effect): number {
    return this.effects.get(e)?.level ?? 0;
  }

  /** Startet eine Wirkung; eine stärkere oder längere wird nicht durch eine schwächere ersetzt. */
  addEffect(e: Effect, level: number, ticks: number): void {
    const cur = this.effects.get(e);
    if (cur && (cur.level > level || (cur.level === level && cur.ticks > ticks))) return;
    this.effects.set(e, { level, ticks });
    this.dirty = true;
  }

  /** Verbraucht ein Item aus der Hand (nicht im Kreativmodus). */
  consumeHeld(n = 1, off = false): void {
    if (this.mode === 'creative') return;
    const s = this.inHand(off);
    if (!s) return;
    s.count -= n;
    if (s.count <= 0) this.setHand(off, null);
    this.dirty = true;
  }

  /** Nutzt das gehaltene Werkzeug ab. Gibt true zurück, wenn es zerbricht. */
  damageHeldTool(n = 1, off = false): boolean {
    if (this.mode === 'creative') return false;
    const s = this.inHand(off);
    if (!s || !getItem(s.id)?.tool) return false;
    this.dirty = true;
    // Zähigkeit: Abnutzung wird mit steigender Stufe seltener
    for (let i = 0; i < n; i++) if (Math.random() < 1 / (1 + runeLevel(s, Rune.Zaehigkeit))) s.damage = (s.damage ?? 0) + 1;
    if ((s.damage ?? 0) >= maxDurability(s.id)) {
      this.setHand(off, null);
      return true;
    }
    return false;
  }

  addExhaustion(v: number): void {
    if (this.mode === 'creative' || this.peaceful) return;
    this.exhaustion = Math.min(40, this.exhaustion + v);
  }

  /** Summe der Schutz-Runen auf der Rüstung. */
  private protection(): number {
    let p = 0;
    for (const a of this.inventory.armor.slots) p += runeLevel(a, Rune.Schutz);
    return Math.min(16, p);
  }

  /** Fügt Schaden zu. Gibt true zurück, wenn der Spieler dadurch stirbt. */
  damage(amount: number, cause: DamageCause): boolean {
    this.lastDamage = 0;
    if ((this.mode === 'creative' && cause !== 'void') || this.dead || amount <= 0) return false;
    if ((cause === 'fire' || cause === 'lava') && this.effect(Effect.Feuerschutz)) return false;
    if (cause === 'fall' && this.effect(Effect.Federleicht)) return false;
    if (this.hurtCooldown > 0 && !PIERCING.has(cause)) return false;
    let dmg = amount;
    if (ARMORED.has(cause)) {
      const armor = this.inventory.armorPoints();
      dmg *= 1 - Math.min(20, armor) / 25;
      for (let i = 0; i < 4; i++) {
        const a = this.inventory.armor.slots[i];
        if (!a) continue;
        if (Math.random() < 1 / (1 + runeLevel(a, Rune.Zaehigkeit))) a.damage = (a.damage ?? 0) + 1;
        if ((a.damage ?? 0) >= maxDurability(a.id)) this.inventory.armor.slots[i] = null;
      }
    }
    if (cause === 'fall') dmg *= 1 - 0.12 * runeLevel(this.inventory.armor.slots[3], Rune.Federfall);
    if (!PIERCING.has(cause) || cause === 'fire') dmg *= 1 - 0.04 * this.protection();
    this.health = Math.max(0, this.health - dmg);
    this.lastDamage = dmg;
    if (!PIERCING.has(cause)) this.hurtCooldown = 10;
    this.sleeping = null;
    this.addExhaustion(0.1);
    this.dirty = true;
    if (this.health <= 0) {
      this.dead = true;
      this.lastDeath = cause;
      return true;
    }
    return false;
  }

  /** Fügt Erfahrung hinzu und gibt zurück, ob eine neue Stufe erreicht wurde. */
  addXp(points: number): boolean {
    this.xpPoints += points;
    if (this.mode === 'survival') this.score += points;
    let up = false;
    while (this.xpPoints >= xpForLevel(this.level)) {
      this.xpPoints -= xpForLevel(this.level);
      this.level++;
      up = true;
    }
    this.dirty = true;
    return up;
  }

  /** Bezahlt mit Stufen (Runentisch, Amboss). */
  spendLevels(n: number): boolean {
    if (this.mode === 'creative') return true;
    if (this.level < n) return false;
    this.level -= n;
    this.xpPoints = Math.min(this.xpPoints, xpForLevel(this.level) - 1);
    this.dirty = true;
    return true;
  }

  heal(amount: number): void {
    if (this.dead) return;
    const h = Math.min(MAX_HEALTH, this.health + amount);
    if (h !== this.health) {
      this.health = h;
      this.dirty = true;
    }
  }

  /** Hunger, Regeneration und Verhungern (ein Tick). Gibt eine Todesursache zurück, falls tödlich. */
  tickSurvival(): DamageCause | null {
    if (this.hurtCooldown > 0) this.hurtCooldown--;
    if (this.slow > 0 && --this.slow === 0) this.dirty = true;
    for (const [e, a] of this.effects) {
      a.ticks--;
      if (a.ticks <= 0) this.effects.delete(e);
      // Restzeit nur ab und zu melden, der Client zählt selbst herunter
      if (a.ticks <= 0 || a.ticks % 100 === 0) this.dirty = true;
    }
    if (this.mode === 'creative' || this.dead) {
      this.fire = 0;
      return null;
    }
    if (this.regen > 0) {
      if (this.regen % 25 === 0) this.heal(1);
      if (--this.regen === 0) this.dirty = true;
    }
    if (this.fire > 0) {
      if (this.inWater) this.fire = 0;
      else {
        if (this.fire % 20 === 0 && !this.inLava && this.damage(1, 'fire')) return 'fire';
        this.fire--;
      }
      if (this.fire === 0) this.dirty = true;
    }
    if (this.peaceful) {
      if (this.hunger < MAX_HUNGER && this.foodTimer % 20 === 0) {
        this.hunger++;
        this.dirty = true;
      }
      if (this.health < MAX_HEALTH && this.foodTimer % 20 === 10) this.heal(1);
    }
    if (this.exhaustion >= 4) {
      this.exhaustion -= 4;
      if (this.saturation > 0) this.saturation = Math.max(0, this.saturation - 1);
      else this.hunger = Math.max(0, this.hunger - 1);
      this.dirty = true;
    }
    this.foodTimer++;
    if (this.hunger >= MAX_HUNGER && this.saturation > 0 && this.health < MAX_HEALTH) {
      // Satt: schnelle Heilung auf Kosten der Sättigung
      if (this.foodTimer >= 15) {
        this.heal(1);
        this.addExhaustion(3);
        this.foodTimer = 0;
      }
    } else if (this.hunger >= 18 && this.health < MAX_HEALTH) {
      if (this.foodTimer >= 80) {
        this.heal(1);
        this.addExhaustion(3);
        this.foodTimer = 0;
      }
    } else if (this.hunger <= 0) {
      if (this.foodTimer >= 80) {
        this.foodTimer = 0;
        if (this.health > 1 && this.damage(1, 'starve')) return 'starve';
      }
    } else this.foodTimer = 0;

    // Luft
    if (this.eyesInWater && !this.effect(Effect.Wasseratmung)) {
      // Taucherhelm: viermal so lange, am Rochen: doppelt so lange
      this.breath += (this.inventory.armor.slots[0]?.id === DIVE_HELMET ? 0.25 : 1) * (this.vehicle ? 0.5 : 1);
      if (this.breath >= 1) {
        this.breath -= 1;
        this.air--;
        this.dirty = true;
        if (this.air <= -20) {
          this.air = 0;
          if (this.damage(2, 'drown')) return 'drown';
        }
      }
    } else if (this.air < MAX_AIR) {
      this.air = Math.min(MAX_AIR, this.air + 5);
      this.dirty = true;
    }

    // Leere
    if (this.y < -10) {
      if (++this.voidTimer >= 10) {
        this.voidTimer = 0;
        if (this.damage(4, 'void')) return 'void';
      }
    }
    return null;
  }

  eat(off = false): boolean {
    const s = this.inHand(off);
    const food = s ? getItem(s.id)?.food : undefined;
    if (!s || !food || (this.hunger >= 20 && this.mode !== 'creative' && !food.always)) return false;
    if (food.regen) this.regen = Math.max(this.regen, food.regen);
    // Milch hilft gegen Sporen und hebt Elixiere auf
    if (getItem(s.id)?.bucket === 'milch') {
      this.slow = 0;
      this.effects.clear();
    }
    const elixir = getItem(s.id)?.elixir;
    if (elixir) {
      if (elixir.effect < 0) this.heal(elixir.level * 6);
      else this.addEffect(elixir.effect, elixir.level, elixir.ticks);
    }
    let { hunger, saturation } = food;
    if (s.meal !== undefined) {
      const m = unpackMeal(s.meal);
      hunger = m.hunger;
      saturation = m.hunger * 0.8;
      if (m.effect >= 0 && m.ticks > 0) this.addEffect(m.effect as Effect, 1, m.ticks);
      if (getItem(s.id)?.key === 'bc:festmahl') this.regen = Math.max(this.regen, 200);
      if (getItem(s.id)?.key === 'bc:bruehe') this.slow = Math.max(this.slow, 160);
    }
    this.hunger = Math.min(MAX_HUNGER, this.hunger + hunger);
    this.saturation = Math.min(this.hunger, this.saturation + saturation);
    const leftover = food.leftover;
    this.consumeHeld(1, off);
    if (leftover !== undefined && this.mode !== 'creative') {
      const back: ItemStack = { id: leftover, count: 1 };
      if (!this.inHand(off)) this.setHand(off, back);
      else this.inventory.add(back);
    }
    this.dirty = true;
    return true;
  }

  respawn(): void {
    this.health = MAX_HEALTH;
    this.hunger = MAX_HUNGER;
    this.saturation = 5;
    this.exhaustion = 0;
    this.air = MAX_AIR;
    this.dead = false;
    this.deathHandled = false;
    this.lastDeath = null;
    this.hurtCooldown = 20;
    this.fire = this.slow = this.regen = 0;
    this.effects.clear();
    this.blockStart = -1;
    this.sleeping = null;
    this.drawStart = -1;
    this.lastKiller = '';
    this.score = this.days = 0;
    this.dirty = true;
  }

  snapshot(): PlayerSnapshot {
    return {
      main: this.inventory.main.toJSON(),
      armor: this.inventory.armor.toJSON(),
      offhand: cloneStack(this.inventory.offhand.slots[0]),
      cursor: this.cursor ? { ...this.cursor } : null,
      selected: this.selected,
      health: this.health,
      hunger: this.hunger,
      saturation: this.saturation,
      air: this.air,
      armorPoints: this.inventory.armorPoints(),
      mode: this.mode,
      dead: this.dead,
      level: this.level,
      xp: Math.min(1, this.xpPoints / xpForLevel(this.level)),
      fire: this.fire > 0,
      slow: this.slow > 0,
      regen: this.regen > 0,
      sleeping: this.sleeping !== null,
      goals: [...this.goals],
      score: this.score,
      days: this.days,
      ranked: !this.cheated && this.mode === 'survival',
      home: this.spawn ? { ...this.spawn } : null,
      orders: this.orders.map((o) => orderView(this, o)),
      effects: [...this.effects].map(([e, a]) => [e, a.level, a.ticks]),
    };
  }

  persist(): PlayerPersist {
    // Items im offenen Crafting-Raster und am Mauszeiger gehören dem Spieler –
    // sie werden beim Speichern ins Inventar gerechnet, damit nichts verloren geht.
    const main = this.inventory.main.toJSON();
    const pending: Slot[] = [cloneStack(this.cursor), ...(this.window?.grid?.slots.map(cloneStack) ?? [])];
    for (const s of pending) if (s) addToSlots(main, s);
    return {
      main,
      armor: this.inventory.armor.toJSON(),
      offhand: cloneStack(this.inventory.offhand.slots[0]) ?? undefined,
      effects: this.effects.size ? [...this.effects].map(([e, a]) => [e, a.level, a.ticks]) : undefined,
      selected: this.selected,
      health: this.health,
      hunger: this.hunger,
      saturation: this.saturation,
      air: this.air,
      spawn: this.spawn ?? undefined,
      level: this.level,
      xpPoints: this.xpPoints,
      runeSeed: this.runeSeed,
      goals: [...this.goals],
      codex: this.codex.size ? [...this.codex] : undefined,
      fish: this.fish.size ? [...this.fish] : undefined,
      score: this.score,
      bornAt: this.bornAt,
      cheated: this.cheated || undefined,
      rimReturn: this.rimReturn ?? undefined,
      orders: this.orders.length ? this.orders.map((o) => ({ ...o })) : undefined,
      ordersDone: this.ordersDone.size ? [...this.ordersDone] : undefined,
      fame: this.fame.size ? [...this.fame] : undefined,
    };
  }

  restore(p: Partial<PlayerPersist>): void {
    this.inventory.main.load(p.main);
    this.inventory.armor.load(p.armor);
    this.inventory.offhand.load([p.offhand ?? null]);
    const r = p.rimReturn;
    this.rimReturn = r && [r.x, r.y, r.z].every(Number.isFinite) ? { x: r.x, y: r.y, z: r.z } : null;
    this.orders = cleanOrders(p.orders);
    this.ordersDone.clear();
    for (const e of Array.isArray(p.ordersDone) ? p.ordersDone.slice(0, 200) : []) if (Array.isArray(e) && Number.isFinite(e[0]) && Number.isFinite(e[1])) this.ordersDone.set(e[0], e[1]);
    this.fame.clear();
    for (const e of Array.isArray(p.fame) ? p.fame.slice(0, 200) : []) if (Array.isArray(e) && Number.isFinite(e[1])) this.fame.set(String(e[0]).slice(0, 40), Math.max(0, Math.min(999, Math.floor(e[1]))));
    this.effects.clear();
    for (const e of Array.isArray(p.effects) ? p.effects : []) if (Array.isArray(e) && EFFECTS[e[0]] && e[2] > 0) this.addEffect(e[0], Math.max(1, Math.min(2, Math.floor(e[1]) || 1)), Math.min(12000, Math.floor(e[2]) || 0));
    this.selected = Math.max(0, Math.min(8, p.selected ?? 0));
    this.health = p.health ?? MAX_HEALTH;
    this.hunger = p.hunger ?? MAX_HUNGER;
    this.saturation = p.saturation ?? 5;
    this.air = p.air ?? MAX_AIR;
    this.spawn = p.spawn && [p.spawn.x, p.spawn.y, p.spawn.z].every(Number.isFinite) ? p.spawn : null;
    this.level = Math.max(0, Math.min(1000, Math.floor(p.level ?? 0) || 0));
    this.xpPoints = Math.max(0, Math.min(xpForLevel(this.level) - 1, Math.floor(p.xpPoints ?? 0) || 0));
    if (Number.isFinite(p.runeSeed)) this.runeSeed = p.runeSeed! | 0;
    this.goals.clear();
    for (const g of Array.isArray(p.goals) ? p.goals : []) if (GOALS.some((d) => d.id === g)) this.goals.add(g);
    this.codex.clear();
    for (const id of Array.isArray(p.codex) ? p.codex.slice(0, 1000) : []) if (typeof id === 'string' && isCodexId(id)) this.codex.add(id);
    this.fish.clear();
    for (const e of Array.isArray(p.fish) ? p.fish.slice(0, 100) : []) {
      const def = Array.isArray(e) ? fishDef(String(e[0])) : undefined;
      if (def && Number.isFinite(e[1])) this.fish.set(def.id, Math.max(1, Math.min(def.size[1], Math.round(e[1]))));
    }
    this.codexNew = true;
    this.score = Math.max(0, Math.floor(Number(p.score) || 0));
    if (Number.isFinite(p.bornAt)) this.bornAt = p.bornAt!;
    this.cheated = !!p.cheated || this.mode === 'creative';
    this.dead = this.health <= 0;
    // Ein als tot gespeicherter Spieler wurde bereits behandelt (Items lagen schon in der Welt)
    this.deathHandled = this.dead;
    this.dirty = true;
  }
}
