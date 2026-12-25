/** Fenster: Inventar, Werktisch, Schmelze, Truhe, Runentisch, Amboss und Handel. */
import { ANVIL, BOOKSHELF, CRAFTING_TABLE, LOOT_CHEST, RUNE_TABLE, SIGN } from '../registry/blocks';
import { getItem, IRON_INGOT, maxDurability, maxStack, repairMaterial, TOOLS } from '../registry/items';
import { peddlerName, peddlerTrades } from '../mobs/peddler';
import { PEDDLER_KEY } from './caravan';
import { settlerName, PROFESSIONS, tradesFor, type TradeOffer, type TradeView } from '../mobs/trades';
import type { Mob } from '../mobs/Mob';
import { blockEntityTypeFor } from './blockEntities';
import { clickWindow, cloneStack, Container, sameItem, stackLimit, swapWithHotbar, Window, type ItemStack, type Slot } from './inventory';
import type { PlayerState } from './PlayerState';
import type { WindowSnapshot } from './protocol';
import { matchRecipe, planRecipe, recipeFits, RECIPES } from './recipes';
import { runeOffers, RUNES, type RuneList } from './runes';
import type { Sim } from './Sim';

/** Ziele, die mit dem Herstellen bestimmter Items verbunden sind. */
const CRAFT_GOALS: Record<string, string> = {
  'bc:werktisch': 'werktisch',
  'bc:fackel': 'licht',
  'bc:stein_spitzhacke': 'stein',
  'bc:eisen_spitzhacke': 'eisen',
  'bc:brot': 'brot',
};

export class WindowManager {
  private nextId = 1;

  constructor(private readonly sim: Sim) {}

  // -------------------------------------------------------------------------
  // Öffnen
  // -------------------------------------------------------------------------

  openInventory(p: PlayerState): void {
    this.close(p);
    const win = new Window('inventory', this.nextId++);
    const grid = new Container(4);
    const output = new Container(1);
    win.add(output, 0, 'output', 'other');
    for (let i = 0; i < 4; i++) win.add(grid, i, 'normal', 'other');
    for (let i = 0; i < 4; i++) win.add(p.inventory.armor, i, 'armor', 'other', i as 0 | 1 | 2 | 3);
    win.addPlayer(p.inventory);
    // Nebenhand am Schluss: ältere Platznummern bleiben gleich
    win.add(p.inventory.offhand, 0, 'offhand', 'other');
    this.setupCrafting(p, win, grid, output, 2);
    p.window = { win, grid, output, gridSize: 2 };
    this.send(p);
  }

  /** Öffnet das Fenster eines Blocks. Gibt false zurück, wenn der Block keines hat. */
  openBlock(p: PlayerState, x: number, y: number, z: number): boolean {
    const id = this.sim.world.getBlock(x, y, z);
    const pos = { x, y, z };
    this.close(p);
    if (id === CRAFTING_TABLE) {
      const win = new Window('crafting', this.nextId++);
      const grid = new Container(9);
      const output = new Container(1);
      win.add(output, 0, 'output', 'other');
      for (let i = 0; i < 9; i++) win.add(grid, i, 'normal', 'other');
      win.addPlayer(p.inventory);
      this.setupCrafting(p, win, grid, output, 3);
      p.window = { win, grid, output, pos, gridSize: 3 };
    } else if (SIGN.includes(id)) {
      const be = this.sim.ensureBlockEntity(x, y, z, id);
      if (be?.type !== 'tafel') return false;
      this.sim.emit({ t: 'editText', x, y, z, lines: be.lines }, p.id);
      return true;
    } else if (blockEntityTypeFor(id)) {
      const be = this.sim.getBlockEntity(x, y, z) ?? this.sim.ensureBlockEntity(x, y, z, id);
      if (!be || be.type === 'tafel' || be.type === 'kochstelle' || be.type === 'seilrolle' || be.type === 'rahmen' || be.type === 'vitrine' || be.type === 'staender' || be.type === 'fahne' || be.type === 'spieldose' || be.type === 'wabenkorb') return false;
      if (id === LOOT_CHEST) this.sim.goal(p, 'schatz');
      const win = new Window(be.type, this.nextId++);
      if (be.type === 'kessel') (['plant', 'agent', 'fuel', 'bottle', 'bottle', 'bottle'] as const).forEach((kind, i) => win.add(be.container, i, kind, 'other'));
      else if (be.type !== 'furnace') for (let i = 0; i < be.container.size; i++) win.add(be.container, i, 'normal', 'other');
      else {
        win.add(be.container, 0, 'input', 'other');
        win.add(be.container, 1, 'fuel', 'other');
        win.add(be.container, 2, 'output', 'other');
        // Beim Entnehmen gibt es die angesammelte Erfahrung
        const furnace = be;
        win.onTakeOutput = () => {
          const out = furnace.container.slots[2];
          if (out?.id === IRON_INGOT) this.sim.goal(p, 'schmelze');
          furnace.container.slots[2] = null;
          const whole = Math.floor(furnace.xp) + (this.sim.random() < furnace.xp % 1 ? 1 : 0);
          furnace.xp = 0;
          if (whole > 0) this.sim.dropXp(whole, p.x, p.y + 0.5, p.z);
        };
      }
      win.addPlayer(p.inventory);
      p.window = { win, pos };
      if (be.type === 'chest') this.sim.emit({ t: 'lid', x, y, z, open: true });
      if (be.type === 'chest' || be.type === 'furnace' || be.type === 'kessel') this.sim.sound('open', x + 0.5, y + 0.5, z + 0.5, id);
    } else if (id === RUNE_TABLE) {
      const win = new Window('runes', this.nextId++);
      const grid = new Container(2);
      win.add(grid, 0, 'rune', 'other');
      win.add(grid, 1, 'crystal', 'other');
      win.addPlayer(p.inventory);
      p.window = { win, grid, pos, shelves: this.countShelves(x, y, z) };
    } else if (id === ANVIL) {
      const win = new Window('anvil', this.nextId++);
      const grid = new Container(2);
      const output = new Container(1);
      win.add(grid, 0, 'normal', 'other');
      win.add(grid, 1, 'normal', 'other');
      win.add(output, 0, 'output', 'other');
      win.addPlayer(p.inventory);
      p.window = { win, grid, output, pos, anvilCost: 0 };
      this.setupAnvil(p, win, grid, output);
    } else return false;
    this.send(p);
    return true;
  }

  openTrade(p: PlayerState, m: Mob): void {
    this.close(p);
    const win = new Window('trade', this.nextId++);
    win.addPlayer(p.inventory);
    p.window = { win, mob: m.id };
    m.busyWith = p.id;
    this.send(p);
  }

  close(p: PlayerState): void {
    const w = p.window;
    if (!w && !p.cursor) return;
    const giveBack = (s: Slot): void => {
      if (!s) return;
      const rest = p.inventory.add(s);
      if (rest) this.sim.throwItem(p, rest);
    };
    if (w?.grid)
      for (let i = 0; i < w.grid.size; i++) {
        giveBack(w.grid.slots[i]);
        w.grid.slots[i] = null;
      }
    giveBack(p.cursor);
    p.cursor = null;
    p.window = null;
    p.dirty = true;
    if (w?.win.kind === 'chest' && w.pos) {
      // Der Deckel fällt zu, sobald niemand mehr hineinschaut
      const { x, y, z } = w.pos;
      const busy = [...this.sim.players.values()].some((o) => o.window?.win.kind === 'chest' && o.window.pos?.x === x && o.window.pos.y === y && o.window.pos.z === z);
      if (!busy) {
        this.sim.emit({ t: 'lid', x, y, z, open: false });
        this.sim.sound('open', x + 0.5, y + 0.5, z + 0.5, undefined, 0);
      }
    }
    if (w) this.sim.emit({ t: 'window', window: null }, p.id);
  }

  // -------------------------------------------------------------------------
  // Klicks
  // -------------------------------------------------------------------------

  click(p: PlayerState, slot: number, button: 0 | 1, shift: boolean): void {
    if (!p.window || !Number.isInteger(slot)) return;
    clickWindow(p.window.win, p, slot, button, shift);
    this.changed(p);
  }

  swap(p: PlayerState, slot: number, hotbar: number): void {
    if (!p.window || !Number.isInteger(slot) || !(hotbar >= 0 && hotbar < 9)) return;
    swapWithHotbar(p.window.win, slot, hotbar);
    this.changed(p);
  }

  /** Doppelklick: gleiche Items aus dem Fenster an den Mauszeiger holen. */
  collect(p: PlayerState): void {
    const w = p.window?.win;
    const c = p.cursor;
    if (!w || !c) return;
    const limit = stackLimit(c);
    for (let i = 0; i < w.refs.length && c.count < limit; i++) {
      const s = w.get(i);
      if (!s || w.refs[i].kind === 'output' || !sameItem(s, c)) continue;
      const n = Math.min(s.count, limit - c.count);
      s.count -= n;
      c.count += n;
      w.set(i, s.count > 0 ? s : null);
    }
    w.onChange?.();
    this.changed(p);
  }

  private changed(p: PlayerState): void {
    const pos = p.window?.pos;
    if (pos) {
      const col = this.sim.world.getColumn(pos.x >> 4, pos.z >> 4);
      if (col) col.modified = true;
    }
    p.dirty = true;
    this.sim.checkArmorGoals(p);
    this.send(p);
  }

  send(p: PlayerState): void {
    const w = p.window;
    if (!w) return;
    const snap: WindowSnapshot = { id: w.win.id, kind: w.win.kind, slots: w.win.snapshot() };
    if ((w.win.kind === 'furnace' || w.win.kind === 'kessel') && w.pos) {
      const be = this.sim.getBlockEntity(w.pos.x, w.pos.y, w.pos.z);
      if (be?.type === 'furnace' || be?.type === 'kessel') {
        snap.burn = be.burn;
        snap.burnMax = be.burnMax;
        snap.cook = be.cook;
      }
    }
    if (w.win.kind === 'runes') {
      const item = w.grid!.slots[0];
      snap.offers = item ? runeOffers(item, p.runeSeed, w.shelves ?? 0) : [null, null, null];
      snap.shelves = w.shelves;
    }
    if (w.win.kind === 'anvil') snap.anvilCost = w.anvilCost;
    if (w.win.kind === 'trade') {
      const m = this.sim.mobs.list.get(w.mob ?? 0);
      if (m) {
        snap.trades = this.trades(p, m);
        snap.order = this.sim.orders.offerView(p, m);
        snap.village = this.sim.orders.villageView(p, m);
        snap.title = m.def.brain === 'kraemer' ? peddlerName(m.seed) : `${settlerName(m.seed)}, ${PROFESSIONS[m.profession % PROFESSIONS.length]}`;
      }
    }
    this.sim.emit({ t: 'window', window: snap }, p.id);
  }

  // -------------------------------------------------------------------------
  // Herstellen
  // -------------------------------------------------------------------------

  private setupCrafting(p: PlayerState, win: Window, grid: Container, output: Container, size: number): void {
    const recompute = (): void => {
      output.slots[0] = matchRecipe(grid.slots, size, size);
    };
    win.onChange = recompute;
    win.onTakeOutput = () => {
      const made = output.slots[0];
      for (let i = 0; i < grid.size; i++) {
        const s = grid.slots[i];
        if (!s) continue;
        const rest = getItem(s.id)?.craftRemainder;
        s.count--;
        if (s.count <= 0) grid.slots[i] = rest !== undefined ? { id: rest, count: 1 } : null;
        else if (rest !== undefined) {
          const over = p.inventory.add({ id: rest, count: 1 });
          if (over) this.sim.throwItem(p, over);
        }
      }
      if (made) this.crafted(p, made);
      recompute();
    };
    recompute();
  }

  private crafted(p: PlayerState, s: ItemStack): void {
    const def = getItem(s.id);
    if (!def) return;
    const g = CRAFT_GOALS[def.key];
    if (g) this.sim.goal(p, g);
    if (TOOLS.spitzhacke.includes(s.id)) this.sim.goal(p, 'spitzhacke');
  }

  /** Rezeptbuch: Zutaten für ein Rezept aus dem Inventar ins Raster legen. */
  placeRecipe(p: PlayerState, index: number, all: boolean): void {
    const w = p.window;
    const r = RECIPES[index];
    if (!w?.grid || !w.gridSize || !r || !recipeFits(r, w.gridSize)) return;
    // Raster leeren
    for (let i = 0; i < w.grid.size; i++) {
      const s = w.grid.slots[i];
      if (!s) continue;
      const rest = p.inventory.add(s);
      w.grid.slots[i] = rest;
      if (rest) return this.afterRecipe(p);
    }
    const plan = planRecipe(r, (id) => p.inventory.count(id), w.gridSize);
    if (plan) {
      let times = 1;
      if (all) {
        const need = new Map<number, number>();
        for (const id of plan) if (id !== null) need.set(id, (need.get(id) ?? 0) + 1);
        times = 64;
        for (const [id, n] of need) times = Math.min(times, Math.floor(p.inventory.count(id) / n), maxStack(id));
      }
      plan.forEach((id, i) => {
        if (id === null) return;
        const got = p.inventory.take(id, times);
        w.grid!.slots[i] = got > 0 ? { id, count: got } : null;
      });
    }
    this.afterRecipe(p);
  }

  private afterRecipe(p: PlayerState): void {
    p.window?.win.onChange?.();
    this.changed(p);
  }

  // -------------------------------------------------------------------------
  // Runentisch
  // -------------------------------------------------------------------------

  /** Bücherregale im Umkreis von zwei Blöcken mit freiem Weg dazwischen (max. 15). */
  private countShelves(x: number, y: number, z: number): number {
    let n = 0;
    for (let dy = 0; dy <= 1; dy++)
      for (let dz = -2; dz <= 2; dz++)
        for (let dx = -2; dx <= 2; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== 2 || this.sim.world.getBlock(x + dx, y + dy, z + dz) !== BOOKSHELF) continue;
          if (this.sim.world.getBlock(x + Math.trunc(dx / 2), y + dy, z + Math.trunc(dz / 2)) === 0) n++;
        }
    return Math.min(15, n);
  }

  chooseRune(p: PlayerState, index: number): void {
    const w = p.window;
    if (w?.win.kind !== 'runes' || !w.grid) return;
    const item = w.grid.slots[0];
    const crystals = w.grid.slots[1];
    if (!item) return;
    const offer = runeOffers(item, p.runeSeed, w.shelves ?? 0)[index];
    if (!offer) return;
    const creative = p.mode === 'creative';
    if (!creative && (p.level < offer.level || (crystals?.count ?? 0) < offer.cost)) return;
    p.spendLevels(offer.cost);
    if (!creative && crystals) {
      crystals.count -= offer.cost;
      if (crystals.count <= 0) w.grid.slots[1] = null;
    }
    item.runes = offer.runes;
    p.runeSeed = (Math.imul(p.runeSeed, 1103515245) + 12345) & 0x7fffffff;
    this.sim.goal(p, 'runen');
    if (w.pos) {
      this.sim.sound('rune', w.pos.x + 0.5, w.pos.y + 0.5, w.pos.z + 0.5);
      this.sim.particles('rune', w.pos.x + 0.5, w.pos.y + 1, w.pos.z + 0.5, 16);
    }
    this.changed(p);
  }

  // -------------------------------------------------------------------------
  // Amboss
  // -------------------------------------------------------------------------

  private setupAnvil(p: PlayerState, win: Window, grid: Container, output: Container): void {
    let used = 0;
    const recompute = (): void => {
      const r = combineAnvil(grid.slots[0], grid.slots[1]);
      output.slots[0] = r?.result ?? null;
      used = r?.used ?? 0;
      if (p.window) p.window.anvilCost = r?.cost ?? 0;
    };
    win.onChange = recompute;
    win.canTakeOutput = () => p.mode === 'creative' || p.level >= (p.window?.anvilCost ?? 0);
    win.onTakeOutput = () => {
      p.spendLevels(p.window?.anvilCost ?? 0);
      grid.slots[0] = null;
      const b = grid.slots[1];
      if (b) {
        b.count -= used;
        if (b.count <= 0) grid.slots[1] = null;
      }
      const pos = p.window?.pos;
      if (pos) this.sim.sound('anvil', pos.x + 0.5, pos.y + 0.5, pos.z + 0.5);
      recompute();
    };
    recompute();
  }

  // -------------------------------------------------------------------------
  // Handel
  // -------------------------------------------------------------------------

  private offers(p: PlayerState, m: Mob): TradeOffer[] {
    const day = Math.floor(this.sim.time / this.sim.dayLengthTicks);
    if (m.tradeDay !== day) {
      m.tradeDay = day;
      m.tradesUsed = [];
    }
    const standing = this.sim.orders.standing(p, m);
    return m.def.brain === 'kraemer' ? peddlerTrades(m.seed, day, standing) : tradesFor(m.profession, m.seed, standing);
  }

  private trades(p: PlayerState, m: Mob): TradeView[] {
    return this.offers(p, m).map((o, i) => ({ ...o, left: Math.max(0, o.stock - (m.tradesUsed[i] ?? 0)) }));
  }

  /** Auftrag im offenen Handelsfenster annehmen oder abgeben. */
  order(p: PlayerState, act: unknown): void {
    const m = this.sim.mobs.list.get(p.window?.mob ?? 0);
    if (p.window?.win.kind !== 'trade' || !m || m.dying > 0) return;
    if (act === 'accept') this.sim.orders.accept(p, m);
    else if (act === 'deliver') this.sim.orders.deliver(p, m);
    this.changed(p);
  }

  trade(p: PlayerState, index: number): void {
    const w = p.window;
    const m = this.sim.mobs.list.get(w?.mob ?? 0);
    if (w?.win.kind !== 'trade' || !m || m.dying > 0) return;
    const o = this.offers(p, m)[index];
    if (!o || (m.tradesUsed[index] ?? 0) >= o.stock) return;
    if (p.inventory.count(o.cost.id) < o.cost.count) return;
    p.inventory.take(o.cost.id, o.cost.count);
    const rest = p.inventory.add(cloneStack(o.result)!);
    if (rest) this.sim.throwItem(p, rest);
    m.tradesUsed[index] = (m.tradesUsed[index] ?? 0) + 1;
    this.sim.goal(p, 'handel');
    if (m.def.brain === 'kraemer') {
      this.sim.goal(p, 'kraemer');
      this.sim.orders.praise(p, PEDDLER_KEY, 1);
    }
    this.sim.sound('trade', m.x, m.y + 1, m.z);
    if (this.sim.rand(3) === 0) this.sim.dropXp(1 + this.sim.rand(3), m.x, m.y + 0.5, m.z);
    this.changed(p);
  }
}

/** Ergebnis am Amboss: zwei gleiche Items verbinden oder mit Material reparieren. */
export function combineAnvil(a: Slot, b: Slot): { result: ItemStack; cost: number; used: number } | null {
  if (!a || !b || a.count !== 1) return null;
  const max = maxDurability(a.id);
  if (!max) return null;
  if (a.id === b.id) {
    const runes: RuneList = (a.runes ?? []).map((r) => [...r]);
    let cost = 1;
    for (const [id, lvl] of b.runes ?? []) {
      const def = RUNES[id];
      if (runes.some(([o]) => def.excludes === o)) continue;
      const mine = runes.find((r) => r[0] === id);
      if (!mine) runes.push([id, lvl]);
      else mine[1] = mine[1] === lvl ? Math.min(def.max, lvl + 1) : Math.max(mine[1], lvl);
    }
    runes.sort((x, y) => x[0] - y[0]);
    for (const [, lvl] of runes) cost += lvl;
    const left = max - (a.damage ?? 0) + (max - (b.damage ?? 0)) + Math.floor(max * 0.12);
    const damage = Math.max(0, max - left);
    if (damage === (a.damage ?? 0) && runes.length === (a.runes?.length ?? 0) && runes.every((r, i) => r[1] === a.runes![i][1])) return null;
    const result: ItemStack = { id: a.id, count: 1 };
    if (damage) result.damage = damage;
    if (runes.length) result.runes = runes;
    if (a.design ?? b.design) result.design = a.design ?? b.design;
    return { result, cost, used: 1 };
  }
  if (repairMaterial(a.id) !== b.id || !a.damage) return null;
  const per = Math.ceil(max / 4);
  const used = Math.min(b.count, Math.ceil(a.damage / per));
  const result: ItemStack = { ...a };
  const damage = Math.max(0, a.damage - used * per);
  if (damage) result.damage = damage;
  else delete result.damage;
  return { result, cost: used + (a.runes?.length ?? 0), used };
}
