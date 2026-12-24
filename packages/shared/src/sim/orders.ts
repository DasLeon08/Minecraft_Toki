/**
 * Aufträge und Ansehen in Dörfern (ab Version 0.5).
 * Jeder Siedler hat pro Tag höchstens einen Auftrag; er ergibt sich aus seinem Seed und dem Tag.
 * Fortschritt und Ansehen gehören dem Spieler (`PlayerState`), geprüft wird nur hier in der Simulation.
 */
import { PEDDLER_KEY } from './caravan';
import { LANDMARK_KINDS, LANDMARK_NAMES, type LandmarkKind, type LandmarkPlanner } from '../gen/landmarks';
import type { Mob } from '../mobs/Mob';
import { MOBS, MobType } from '../mobs/registry';
import { PROFESSIONS, settlerName } from '../mobs/trades';
import { CLAY, COBBLESTONE, GLASS, GLIMM_DUST, LAVENDER, LIGHT_CRYSTAL, OAK_LOG, OAK_PLANKS, PUMPKIN, SAND } from '../registry/blocks';
import {
  ARROW,
  BREAD,
  CARROT,
  COAL,
  COMPASS,
  COMPOST,
  COOKED_GRUNZEL,
  COPPER_INGOT,
  EGG,
  FEATHER,
  GOLD_COIN,
  IRON_INGOT,
  isValidItem,
  itemName,
  LEATHER,
  maxStack,
  MOSS_CLUMP,
  PAPER,
  RAW_GOLDBARSCH,
  RAW_SILBERLING,
  RUNE_CRYSTAL,
  THREAD,
  TOOLS,
  WHEAT_ITEM,
} from '../registry/items';
import { hashInts, Rng } from '../util/hash';
import type { PlayerState } from './PlayerState';
import type { Sim } from './Sim';

export type OrderKind = 'bringen' | 'besiegen' | 'finden';
export const MAX_ORDERS = 3;
const IRON_SWORD = TOOLS.schwert[2];

export interface Order {
  kind: OrderKind;
  /** Item (bringen), Kreaturentyp (besiegen) oder Index in `LANDMARK_KINDS` (finden). */
  what: number;
  count: number;
  /** Zielort (finden). */
  x?: number;
  z?: number;
  coins: number;
  xp: number;
  /** Ansehen im Dorf. */
  fame: number;
}

export interface ActiveOrder extends Order {
  /** Auftraggeber: Seed, Anzeigename, Dorf. */
  settler: number;
  who: string;
  village: string;
  progress: number;
}

export interface OrderView {
  text: string;
  /** Kurzform für Listen. */
  title: string;
  icon: number;
  progress: number;
  count: number;
  coins: number;
  xp: number;
  who: string;
  /** offen = angeboten, laeuft, fertig = abgeben, weg = für heute nichts mehr. */
  state: 'offen' | 'laeuft' | 'fertig' | 'voll';
}

export interface VillageView {
  name: string;
  level: number;
  fame: number;
  /** Nächste Schwelle (0 = höchste Stufe erreicht). */
  next: number;
}

export const STANDING_NAMES = ['Fremd', 'Bekannt', 'Geschätzt', 'Ehrengast'] as const;
/** Ansehen, ab dem eine Stufe gilt. */
export const STANDING_FROM = [0, 4, 12, 26];
export function standingOf(fame: number): number {
  let l = 0;
  while (l < 3 && fame >= STANDING_FROM[l + 1]) l++;
  return l;
}

type Bring = [item: number, count: number, coins: number];
const BRING: Record<(typeof PROFESSIONS)[number], Bring[]> = {
  Bauer: [[WHEAT_ITEM, 12, 2], [CARROT, 14, 2], [PUMPKIN, 4, 2], [COMPOST, 8, 2], [EGG, 6, 2]],
  Schmied: [[COAL, 12, 2], [IRON_INGOT, 6, 3], [COPPER_INGOT, 8, 3], [COBBLESTONE, 40, 2], [LEATHER, 4, 2]],
  Gelehrter: [[PAPER, 9, 2], [LAVENDER, 5, 2], [MOSS_CLUMP, 8, 2], [GLASS, 10, 2], [RUNE_CRYSTAL, 2, 4]],
  Jäger: [[FEATHER, 8, 2], [ARROW, 16, 2], [COOKED_GRUNZEL, 4, 2], [LEATHER, 5, 2]],
  Fischer: [[RAW_SILBERLING, 5, 3], [RAW_GOLDBARSCH, 2, 4], [THREAD, 6, 2], [OAK_PLANKS, 24, 2], [CLAY, 8, 2]],
  Glimmtüftler: [[GLIMM_DUST[0], 12, 3], [COPPER_INGOT, 6, 3], [LIGHT_CRYSTAL, 2, 3], [IRON_INGOT, 5, 3], [SAND, 24, 2]],
  Kartenzeichner: [[PAPER, 12, 3], [COMPASS, 1, 4], [BREAD, 5, 2], [OAK_LOG, 12, 2]],
};
/** Anteile je Beruf: bringen, besiegen, finden. */
const MIX: Record<(typeof PROFESSIONS)[number], [number, number, number]> = {
  Bauer: [0.7, 0.3, 0],
  Schmied: [0.75, 0.25, 0],
  Gelehrter: [0.6, 0.1, 0.3],
  Jäger: [0.25, 0.65, 0.1],
  Fischer: [0.8, 0, 0.2],
  Glimmtüftler: [0.8, 0.2, 0],
  Kartenzeichner: [0.35, 0, 0.65],
};
const HUNT: [MobType, number, number][] = [
  [MobType.Moderling, 5, 3],
  [MobType.Dornling, 4, 4],
  [MobType.Krabbler, 4, 4],
  [MobType.Sporling, 2, 4],
];
const PLURAL: Partial<Record<MobType, string>> = { [MobType.Moderling]: 'Moderlinge', [MobType.Dornling]: 'Dornlinge', [MobType.Krabbler]: 'Höhlenkrabbler', [MobType.Sporling]: 'Sporlinge' };

const LINES: Record<OrderKind, string[]> = {
  bringen: ['Mir geht der Vorrat aus. Bringst du mir {n}?', 'Für meine Arbeit brauche ich {n}.', 'Hättest du {n} für mich? Ich zahle gut.'],
  besiegen: ['Nachts ist es hier nicht sicher. Besiege {n}.', 'Wir schlafen erst wieder ruhig, wenn {n} weniger herumschleichen.'],
  finden: ['Reisende erzählen von einem Ort in der Ferne: {n}. Schau für mich nach!', 'Auf meiner Karte ist ein weisser Fleck. Dort soll es etwas geben: {n}.'],
};

/** Auftrag eines Siedlers für einen Tag. */
export function orderFor(profession: number, seed: number, day: number, peaceful: boolean, marks: LandmarkPlanner | undefined, x: number, z: number): Order {
  const job = PROFESSIONS[profession % PROFESSIONS.length];
  const rng = new Rng(hashInts(seed, day, 977));
  const mix = MIX[job];
  const roll = rng.next();
  let kind: OrderKind = roll < mix[0] ? 'bringen' : roll < mix[0] + mix[1] ? 'besiegen' : 'finden';
  if (kind === 'finden') {
    // Ältere Welten kennen die Versunkene Halle nicht, ihre Aufträge bleiben gleich
    const kinds = marks?.knows('halle') ? LANDMARK_KINDS.length : 5;
    const first = rng.int(0, kinds - 1);
    for (let i = 0; marks && i < kinds; i++) {
      const what = (first + i) % kinds;
      const l = marks.find(LANDMARK_KINDS[what], x, z, 2, 90);
      const d = l ? Math.hypot(l.x - x, l.z - z) : Infinity;
      if (l && d < 1100) return { kind, what, count: 1, x: l.x, z: l.z, coins: 4 + Math.round(d / 160), xp: 12, fame: 2 };
    }
    kind = 'bringen';
  }
  if (kind === 'besiegen' && !peaceful) {
    const [what, count, coins] = HUNT[rng.int(0, HUNT.length - 1)];
    return { kind, what, count, coins, xp: 10, fame: 2 };
  }
  const list = BRING[job];
  const [what, count, coins] = list[rng.int(0, list.length - 1)];
  return { kind: 'bringen', what, count, coins, xp: 5, fame: 1 };
}

/** Kurzform, z. B. «12 × Weizen». */
export function orderTitle(o: Order): string {
  if (o.kind === 'bringen') return `${o.count} × ${itemName(o.what)}`;
  if (o.kind === 'besiegen') return `${o.count} ${PLURAL[o.what as MobType] ?? MOBS[o.what]?.name ?? 'Kreaturen'}`;
  return LANDMARK_NAMES[LANDMARK_KINDS[o.what] as LandmarkKind] ?? 'Ein alter Ort';
}

const START = ['Moos', 'Sonnen', 'Linden', 'Ahorn', 'Kiesel', 'Wiesen', 'Hasel', 'Stein', 'Falter', 'Quellen', 'Honig', 'Nebel', 'Silber', 'Korn', 'Raben', 'Apfel'];
const END = ['hausen', 'bach', 'tal', 'hain', 'grund', 'feld', 'winkel', 'furt', 'rain', 'kirch', 'weiler', 'brunn'];
/** Name eines Dorfes aus der Lage seines Dorfsteins. */
export function villageName(seed: number, x: number, z: number): string {
  const h = hashInts(seed, x, z, 4711) >>> 0;
  return START[h % START.length] + END[(h >>> 8) % END.length];
}

export function orderProgress(p: PlayerState, o: ActiveOrder): number {
  return o.kind === 'bringen' ? Math.min(o.count, p.inventory.count(o.what)) : o.progress;
}

const orderIcon = (o: Order): number => (o.kind === 'bringen' ? o.what : o.kind === 'finden' ? COMPASS : IRON_SWORD);

function orderText(o: Order, seed: number): string {
  const lines = LINES[o.kind];
  return lines[seed % lines.length].replace('{n}', orderTitle(o));
}

/** Laufender Auftrag für die Anzeige. */
export function orderView(p: PlayerState, o: ActiveOrder): OrderView {
  const progress = orderProgress(p, o);
  return { text: orderText(o, o.settler), title: orderTitle(o), icon: orderIcon(o), progress, count: o.count, coins: o.coins, xp: o.xp, who: o.who, state: progress >= o.count ? 'fertig' : 'laeuft' };
}

/** Bereinigt gespeicherte Aufträge. */
export function cleanOrders(list: unknown): ActiveOrder[] {
  const out: ActiveOrder[] = [];
  const int = (v: unknown, lo: number, hi: number): number => Math.max(lo, Math.min(hi, Math.floor(Number(v)) || 0));
  for (const o of Array.isArray(list) ? (list as Partial<ActiveOrder>[]) : []) {
    if (!o || out.length >= MAX_ORDERS || !['bringen', 'besiegen', 'finden'].includes(o.kind as string)) continue;
    const kind = o.kind!;
    const what = Number(o.what);
    if (kind === 'bringen' ? !isValidItem(what) : kind === 'besiegen' ? !MOBS[what] : !LANDMARK_KINDS[what]) continue;
    if (kind === 'finden' && !(Number.isFinite(o.x) && Number.isFinite(o.z))) continue;
    const count = int(o.count, 1, 64);
    out.push({
      kind,
      what,
      count,
      x: kind === 'finden' ? Number(o.x) : undefined,
      z: kind === 'finden' ? Number(o.z) : undefined,
      coins: int(o.coins, 0, 32),
      xp: int(o.xp, 0, 50),
      fame: int(o.fame, 0, 3),
      settler: int(o.settler, 0, 0x7fffffff),
      who: String(o.who ?? '').slice(0, 60),
      village: String(o.village ?? '').slice(0, 40),
      progress: int(o.progress, 0, count),
    });
  }
  return out;
}

export class Orders {
  constructor(private readonly sim: Sim) {}

  private day(): number {
    return Math.floor(this.sim.time / this.sim.dayLengthTicks);
  }

  /** Dorfstein in der Nähe eines Siedlers; er merkt ihn sich. */
  village(m: Mob): [number, number] | null {
    if (m.village) return m.village;
    const [hx, hz] = m.home ? [m.home[0], m.home[2]] : [m.x, m.z];
    return (m.village = this.sim.villageNear(hx, hz, 48));
  }

  private key(m: Mob): string {
    if (m.def.brain === 'kraemer') return PEDDLER_KEY;
    const v = this.village(m);
    return v ? `${v[0]},${v[1]}` : `s${m.seed}`;
  }

  standing(p: PlayerState, m: Mob): number {
    return standingOf(p.fame.get(this.key(m)) ?? 0);
  }

  villageView(p: PlayerState, m: Mob): VillageView | undefined {
    const peddler = m.def.brain === 'kraemer';
    const v = peddler ? null : this.village(m);
    if (!v && !peddler) return undefined;
    const fame = p.fame.get(this.key(m)) ?? 0;
    const level = standingOf(fame);
    return { name: v ? villageName(this.sim.seed, v[0], v[1]) : 'Stammkundschaft', level, fame, next: STANDING_FROM[level + 1] ?? 0 };
  }

  private offer(m: Mob): Order {
    const { sim } = this;
    const [x, , z] = m.home ?? [Math.floor(m.x), 0, Math.floor(m.z)];
    return orderFor(m.profession, m.seed, this.day(), sim.rules.difficulty === 0, sim.generator?.landmarks, x, z);
  }

  /** Was ein Siedler diesem Spieler gerade anbietet. */
  offerView(p: PlayerState, m: Mob): OrderView | undefined {
    if (m.def.brain === 'kraemer') return undefined;
    const running = p.orders.find((o) => o.settler === m.seed);
    if (running) return orderView(p, running);
    if (p.ordersDone.get(m.seed) === this.day()) return undefined;
    const o = this.offer(m);
    return { text: orderText(o, m.seed), title: orderTitle(o), icon: orderIcon(o), progress: 0, count: o.count, coins: o.coins, xp: o.xp, who: this.name(m), state: p.orders.length >= MAX_ORDERS ? 'voll' : 'offen' };
  }

  private name(m: Mob): string {
    return `${settlerName(m.seed)}, ${PROFESSIONS[m.profession % PROFESSIONS.length]}`;
  }

  accept(p: PlayerState, m: Mob): void {
    if (m.def.brain === 'kraemer' || p.orders.length >= MAX_ORDERS || p.orders.some((o) => o.settler === m.seed) || p.ordersDone.get(m.seed) === this.day()) return;
    const o = this.offer(m);
    const v = this.villageView(p, m);
    p.orders.push({ ...o, settler: m.seed, who: v ? `${this.name(m)} aus ${v.name}` : this.name(m), village: this.key(m), progress: 0 });
    p.dirty = true;
    this.sim.sound('order', m.x, m.y + 1, m.z);
    if (o.kind === 'finden') this.sim.emit({ t: 'mark', x: o.x!, z: o.z!, name: orderTitle(o) }, p.id);
  }

  deliver(p: PlayerState, m: Mob): void {
    const { sim } = this;
    const i = p.orders.findIndex((o) => o.settler === m.seed);
    const o = p.orders[i];
    if (!o || orderProgress(p, o) < o.count) return;
    if (o.kind === 'bringen') p.inventory.take(o.what, o.count);
    p.orders.splice(i, 1);
    p.ordersDone.set(m.seed, this.day());
    for (const [k, d] of p.ordersDone) if (d < this.day()) p.ordersDone.delete(k);
    for (let left = o.coins; left > 0; left -= maxStack(GOLD_COIN)) {
      const rest = p.inventory.add({ id: GOLD_COIN, count: Math.min(left, maxStack(GOLD_COIN)) });
      if (rest) sim.throwItem(p, rest);
    }
    sim.dropXp(o.xp, p.x, p.y + 0.6, p.z);
    p.dirty = true;
    sim.goal(p, 'auftrag');
    sim.sound('order', m.x, m.y + 1, m.z, undefined, 1.3);
    sim.particles('heart', m.x, m.y + 1.9, m.z, 6);
    this.praise(p, o.village, o.fame);
  }

  /** Ansehen in einem Dorf ändern (`key` = Lage des Dorfsteins); eine neue Stufe wird gemeldet. */
  praise(p: PlayerState, key: string, fame: number): void {
    const old = p.fame.get(key) ?? 0;
    p.fame.set(key, Math.max(0, Math.min(999, old + fame)));
    p.dirty = true;
    const after = standingOf(p.fame.get(key)!);
    if (after <= standingOf(old)) return;
    const [x, z] = key.split(',').map(Number);
    this.sim.notice(p, `Dein Ansehen${Number.isFinite(z) ? ` in ${villageName(this.sim.seed, x, z)}` : ' beim Wanderkrämer'} steigt: ${STANDING_NAMES[after]}. ${Number.isFinite(z) ? 'Die Siedler machen' : 'Er macht'} dir bessere Angebote.`);
    if (after === 3) this.sim.goal(p, 'ehrengast');
  }

  drop(p: PlayerState, index: number): void {
    if (!Number.isInteger(index) || !p.orders[index]) return;
    p.orders.splice(index, 1);
    p.dirty = true;
  }

  private advance(p: PlayerState, o: ActiveOrder): void {
    o.progress++;
    p.dirty = true;
    if (o.progress < o.count) return;
    this.sim.notice(p, `Auftrag erfüllt: ${orderTitle(o)}. Kehre zurück zu ${o.who.split(' aus ')[0]}.`);
    this.sim.sound('order', p.x, p.y + 1, p.z, undefined, 1.15);
  }

  killed(p: PlayerState, type: MobType): void {
    for (const o of p.orders) if (o.kind === 'besiegen' && o.what === type && o.progress < o.count) this.advance(p, o);
  }

  /** Einmal pro Sekunde: Ist jemand am gesuchten Ort? */
  tick(): void {
    if (this.sim.tickCount % 20 !== 7) return;
    for (const p of this.sim.players.values()) for (const o of p.orders) if (!p.dead && o.kind === 'finden' && o.progress === 0 && Math.hypot(p.x - o.x!, p.z - o.z!) < 26) this.advance(p, o);
  }
}
