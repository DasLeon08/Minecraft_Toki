/** Was Spieler mit Blöcken tun: abbauen, platzieren, benutzen, Items auf Blöcke anwenden. */
import { CANDLE, CLAM, clamState, EXHIBIT_KINDS, FLAG, MAPLE_LOG, ROPE, STAR_ROCK } from '../registry/blocksNacht';
import { useHive } from '../mobs/brummel';
import { useKitchen } from './cooking';
import { REACH_CREATIVE, REACH_SURVIVAL, WORLD_HEIGHT } from '../constants';
import {
  AIR,
  BLAST_BARREL,
  DAISY,
  defs,
  DIRT,
  EMBER_GLASS,
  EMBER_POPPY,
  FARMLAND,
  FERN,
  FLOWER_POT,
  FLUID_KIND,
  getBlock,
  GRASS,
  isValidBlock,
  isSeaBlock,
  isWater,
  Shape,
  TORCH,
  SAND,
  LAVA,
  LAVA_LEVEL,
  PATH,
  POT_PLANTS,
  SIGN,
  STAR_FLOWER,
  SUNCUP,
  TALL_GRASS,
  VINE,
  WATER,
  WATER_LEVEL,
} from '../registry/blocks';
import { BOTTLE, PEARL, SYRUP, COMPOST, FIRE_STEEL, getItem, GLOW_BERRY, LAVA_BUCKET, WATER_BOTTLE, WATER_BUCKET } from '../registry/items';
import type { ItemStack } from './inventory';
import { blockDrops, blockXp, breakTicks, canHarvest } from '../registry/mining';
import { collisionBoxes } from '../world/shapes';
import { AABB } from '../physics/aabb';
import type { PlayerState } from './PlayerState';
import { canStay, resolvePlacement, type Cell, type PlaceHit } from './placement';
import { posKey } from './fluids';
import { fertilizeGrass, growCrop, growSapling, TILLED_TICKS } from './randomTicks';
import { Rune, runeLevel } from './runes';
import type { Sim } from './Sim';

const GRASS_PLANTS = [TALL_GRASS, FERN, SUNCUP, EMBER_POPPY, DAISY, STAR_FLOWER];

export function inReach(p: PlayerState, x: number, y: number, z: number, extra = 0): boolean {
  const reach = (p.mode === 'creative' ? REACH_CREATIVE : REACH_SURVIVAL) + 2.5 + extra;
  return Math.hypot(x + 0.5 - p.x, y + 0.5 - (p.y + 1.6), z + 0.5 - p.z) <= reach;
}

function validHit(h: PlaceHit | undefined): h is PlaceHit {
  return (
    !!h &&
    [h.x, h.y, h.z].every(Number.isInteger) &&
    [h.nx, h.ny, h.nz].every((v) => v === 0 || v === 1 || v === -1) &&
    Math.abs(h.nx) + Math.abs(h.ny) + Math.abs(h.nz) <= 1 &&
    [h.hx, h.hy, h.hz].every((v) => Number.isFinite(v) && v >= -0.01 && v <= 1.6)
  );
}

/** Düngt eine Pflanze oder Wiese. Gibt false zurück, wenn hier nichts wächst. */
export function fertilize(sim: Sim, x: number, y: number, z: number): boolean {
  const id = sim.world.getBlock(x, y, z);
  const d = getBlock(id);
  if (d.kind === 'crop') {
    if (!growCrop(sim, x, y, z, 2 + sim.rand(3))) return false;
  } else if (d.kind === 'sapling') {
    if (sim.random() < 0.45) growSapling(sim, x, y, z);
  } else if (id === GRASS && y + 1 < WORLD_HEIGHT && sim.world.getBlock(x, y + 1, z) === AIR) fertilizeGrass(sim, x, y, z, GRASS_PLANTS);
  else return false;
  sim.particles('growth', x + 0.5, y + (d.kind === 'normal' ? 1.1 : 0.5), z + 0.5, 12);
  sim.sound('place', x + 0.5, y + 0.5, z + 0.5, GRASS);
  return true;
}

export class BlockActions {
  constructor(private readonly sim: Sim) {}

  private reject(p: PlayerState, seq: number, reason: string, x: number, y: number, z: number): void {
    const { sim } = this;
    sim.emit({ t: 'rejected', seq, reason }, p.id);
    // Vorhersage des Clients zurücksetzen (auch der Partnerhälfte darüber/darunter und der Nachbarn)
    for (const [dx, dy, dz] of [
      [0, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [1, 0, 0],
      [-1, 0, 0],
      [0, 0, 1],
      [0, 0, -1],
    ])
      if (y + dy >= 0 && y + dy < WORLD_HEIGHT) sim.emit({ t: 'blockChanged', x: x + dx, y: y + dy, z: z + dz, id: sim.world.getBlock(x + dx, y + dy, z + dz) }, p.id);
  }

  /** Direktes Setzen (Kreativ/Tests). */
  set(p: PlayerState, seq: number, x: number, y: number, z: number, id: number): void {
    const reason = p.mode === 'creative' ? this.validate(x, y, z, id) : 'Nur im Kreativmodus';
    if (reason) return this.reject(p, seq, reason, x, y, z);
    this.sim.setBlock(x, y, z, id);
  }

  private validate(x: number, y: number, z: number, id: number): string | null {
    const w = this.sim.world;
    if (![x, y, z].every(Number.isInteger)) return 'Ungültige Position';
    if (y < 0 || y >= WORLD_HEIGHT) return 'Ausserhalb der Welt';
    if (!isValidBlock(id)) return 'Unbekannter Block';
    if (!w.hasColumn(x >> 4, z >> 4)) return 'Chunk nicht geladen';
    if (id !== AIR) {
      if (!getBlock(w.getBlock(x, y, z)).replaceable) return 'Platz belegt';
      if (!canStay((a, b, c) => w.getBlock(a, b, c), x, y, z, id)) return 'Braucht passenden Boden';
    }
    return null;
  }

  break(p: PlayerState, seq: number, x: number, y: number, z: number): void {
    const { sim } = this;
    const w = sim.world;
    if (![x, y, z].every(Number.isInteger) || !w.hasColumn(x >> 4, z >> 4) || y < 0 || y >= WORLD_HEIGHT) return this.reject(p, seq, 'Ungültig', x | 0, y | 0, z | 0);
    const id = w.getBlock(x, y, z);
    if (id === AIR || FLUID_KIND[id]) return;
    if (!inReach(p, x, y, z)) return this.reject(p, seq, 'Zu weit entfernt', x, y, z);
    const creative = p.mode === 'creative';
    const held = p.held();
    const tool = held?.id ?? null;
    if (!creative) {
      const need = breakTicks(id, tool, { haste: runeLevel(held, Rune.Flinkheit) });
      if (!Number.isFinite(need)) return this.reject(p, seq, 'Unzerstörbar', x, y, z);
      const bs = p.breakStart;
      const elapsed = bs && bs.x === x && bs.y === y && bs.z === z ? sim.time - bs.tick : 0;
      if (need > 1 && elapsed < need * 0.7 - 2) return this.reject(p, seq, 'Zu schnell abgebaut', x, y, z);
    }
    p.breakStart = null;
    const def = getBlock(id);
    // Inhalt von Truhe/Schmelze fällt heraus
    const be = sim.getBlockEntity(x, y, z);
    // Fertiges Essen ist keine Zutat mehr: beim Abbauen geht es verloren
    if (be?.type === 'kochstelle' && be.ready) be.container.slots.fill(null);
    if (be && !(be.type === 'fahne' && creative)) {
      for (const s of be.container.slots) if (s) sim.spawnItem(s, x + 0.5, y + 0.5, z + 0.5);
      if (be.type === 'furnace' && be.xp >= 1 && !creative) sim.dropXp(Math.floor(be.xp), x + 0.5, y + 0.5, z + 0.5);
    }
    sim.withoutDrops(creative, () => sim.setBlock(x, y, z, AIR));
    if (getItem(tool ?? 0)?.area && !p.sneaking) this.breakAround(p, x, y, z, id, creative);
    if (def.kind === 'seil') sim.ropes.cut(x, y, z);
    sim.sound('break', x + 0.5, y + 0.5, z + 0.5, id);
    sim.particles('break', x + 0.5, y + 0.5, z + 0.5, 24, id);
    sim.codex.block(p, id);
    if (creative) return;
    const silk = runeLevel(held, Rune.SanfteHand) > 0;
    const rand = (): number => sim.random();
    for (const drop of blockDrops(id, tool, rand, { fortune: runeLevel(held, Rune.Gluecksgriff), silk })) sim.spawnItem(drop, x + 0.5, y + 0.3, z + 0.5);
    if (canHarvest(id, tool)) {
      const xp = blockXp(id, rand, silk);
      if (xp > 0) sim.dropXp(xp, x + 0.5, y + 0.5, z + 0.5);
      if (id === EMBER_GLASS) sim.goal(p, 'glutglas');
      if (id === STAR_ROCK[0]) sim.goal(p, 'sternenbrocken');
    }
    p.addExhaustion(0.005);
    if (def.hardness > 0 && getItem(tool ?? 0)?.tool?.type !== 'bogen' && p.damageHeldTool(getItem(tool ?? 0)?.tool?.type === 'schwert' ? 2 : 1)) sim.sound('toolBreak', p.x, p.y, p.z);
  }

  place(p: PlayerState, seq: number, m: { x: number; y: number; z: number; id: number; hit?: PlaceHit; yaw?: number; pitch?: number; off?: boolean }): void {
    const { sim } = this;
    const { x, y, z, id } = m;
    if (![x, y, z].every(Number.isInteger)) return;
    const off = !!m.off;
    const held = p.inHand(off);
    const blockId = held ? getItem(held.id)?.block : undefined;
    if (blockId === undefined ? p.mode !== 'creative' : blockId !== id && p.mode !== 'creative') return this.reject(p, seq, 'Block nicht in der Hand', x, y, z);
    if (!isValidBlock(id) || id === AIR || (FLUID_KIND[id] && !isSeaBlock(id))) return this.reject(p, seq, 'Unbekannter Block', x, y, z);
    if (!inReach(p, x, y, z)) return this.reject(p, seq, 'Zu weit entfernt', x, y, z);
    let hit = m.hit;
    if (!validHit(hit) || Math.max(Math.abs(hit.x - x), Math.abs(hit.y - y), Math.abs(hit.z - z)) > 1) hit = { x, y, z, nx: 0, ny: 1, nz: 0, hx: 0.5, hy: 0, hz: 0.5 };
    const get = (a: number, b: number, c: number): number => (b < 0 || b >= WORLD_HEIGHT ? AIR : sim.world.getBlockOrUnloaded(a, b, c));
    const cells = resolvePlacement(get, id, hit, Number.isFinite(m.yaw) ? m.yaw! : p.yaw, Number.isFinite(m.pitch) ? m.pitch! : p.pitch);
    if (typeof cells === 'string') return this.reject(p, seq, cells, x, y, z);
    if (this.blocked(cells)) return this.reject(p, seq, 'Da steht jemand im Weg', x, y, z);
    sim.placing = true;
    for (const c of cells) sim.setBlock(c.x, c.y, c.z, c.id);
    sim.placing = false;
    for (const c of cells) sim.afterChange(c.x, c.y, c.z);
    if (held && blockId === FLAG[0]) {
      sim.exhibits.raise(cells[0].x, cells[0].y, cells[0].z, held);
      if (held.design) sim.goal(p, 'fahne');
    }
    p.consumeHeld(1, off);
    if (cells[0].id >= 0 && getBlock(cells[0].id).kind === 'seil') {
      // Das bisherige Ende geht ins neue Stück über
      if (sim.world.getBlock(cells[0].x, cells[0].y + 1, cells[0].z) === ROPE[6]) sim.swapState(cells[0].x, cells[0].y + 1, cells[0].z, ROPE[5]);
      sim.ropes.unroll(p, cells[0].x, cells[0].y, cells[0].z);
    }
    if (SIGN.includes(cells[0].id)) sim.windows.openBlock(p, cells[0].x, cells[0].y, cells[0].z);
    sim.sound('place', cells[0].x + 0.5, cells[0].y + 0.5, cells[0].z + 0.5, cells[0].id);
  }

  /** Steht ein Spieler oder eine Kreatur in den neuen Blöcken? */
  blocked(cells: readonly Cell[]): boolean {
    const boxes: AABB[] = [];
    for (const c of cells)
      for (const b of collisionBoxes(c.id, () => 0, c.x, c.y, c.z)) boxes.push(new AABB(c.x + b[0] / 16, c.y + b[1] / 16, c.z + b[2] / 16, c.x + b[3] / 16, c.y + Math.min(16, b[4]) / 16, c.z + b[5] / 16));
    if (!boxes.length) return false;
    for (const m of this.sim.mobs.list.values()) if (m.dying === 0 && boxes.some((b) => b.intersects(m.box()))) return true;
    for (const p of this.sim.players.values()) {
      if (p.dead) continue;
      const pb = AABB.fromFeet(p.x, p.y + 0.01, p.z, 0.29, 1.4);
      if (boxes.some((b) => b.intersects(pb))) return true;
    }
    return false;
  }

  /** Rechtsklick auf einen Block mit eigener Funktion. */
  use(p: PlayerState, x: number, y: number, z: number, hy = 0.5): void {
    const { sim } = this;
    if (![x, y, z].every(Number.isInteger) || !inReach(p, x, y, z)) return;
    const id = sim.world.getBlock(x, y, z);
    const d = getBlock(id);
    if (d.kind === 'riesenmuschel') {
      this.useClam(p, x, y, z, d.state);
      return;
    }
    if (d.kind === 'kochstelle') {
      const k = sim.ensureBlockEntity(x, y, z, id);
      if (k?.type === 'kochstelle') useKitchen(sim, p, k, x, y, z);
      return;
    }
    if (EXHIBIT_KINDS.has(d.kind)) {
      sim.exhibits.use(p, x, y, z, hy);
      return;
    }
    if (sim.windows.openBlock(p, x, y, z)) return;
    if (d.kind === 'door') {
      if (d.interactive) sim.toggleDoor(x, y, z);
      return;
    }
    if (d.kind === 'gate') {
      sim.toggleFlap(x, y, z);
      return;
    }
    if (sim.glimm.use(p, x, y, z, d)) return;
    if (d.kind === 'linse') {
      if (!sim.rim.useLens(p, x, y, z, d.state)) sim.lookThroughLens(p, x, y, z);
      return;
    }
    if (d.kind === 'kokon') {
      sim.rim.useCocoon(p, x, y, z, d.state);
      return;
    }
    if (d.kind === 'esse') {
      sim.forge.useHearth(p, x, y, z, d.state);
      return;
    }
    if (d.kind === 'wabenkorb') {
      useHive(sim, p, x, y, z);
      return;
    }
    if (d.kind === 'raetsel') {
      sim.riddles.use(p, x, y, z, d.state);
      return;
    }
    if (d.kind === 'kerze') {
      this.useCandle(p, x, y, z, id);
      return;
    }
    if (d.kind === 'spieldose') {
      sim.boxes.use(p, x, y, z);
      return;
    }
    if (d.kind === 'webstuhl') {
      sim.emit({ t: 'loom', x, y, z }, p.id);
      return;
    }
    if (d.kind === 'loeschkuebel') {
      sim.forge.useBucket(p, x, y, z, d.state);
      return;
    }
    if (d.kind === 'sternlaterne') {
      sim.rim.useLantern(x, y, z, d.state);
      return;
    }
    if (d.kind === 'ranke') {
      if (d.state < 2) return;
      sim.setBlock(x, y, z, VINE[d.state - 2]);
      sim.spawnItem({ id: GLOW_BERRY, count: 1 + sim.rand(2) }, x + 0.5, y + 0.2, z + 0.5);
      sim.sound('pickup', x + 0.5, y + 0.4, z + 0.5);
      return;
    }
    if (d.kind === 'seilrolle') {
      sim.ropes.use(p, x, y, z);
      return;
    }
    if (d.kind === 'glocke') {
      sim.ring(x, y, z);
      return;
    }
    if (d.kind === 'topf') {
      this.usePot(p, x, y, z, d.state);
      return;
    }
    if (d.kind === 'bed') {
      sim.sleep(p, x, y, z);
      return;
    }
    if (id === BLAST_BARREL && p.heldId() === FIRE_STEEL) this.ignite(p, x, y, z);
  }

  /** Kerze: mit gleicher Farbe dazustellen, mit Feuer anzünden, mit leerer Hand löschen. */
  private useCandle(p: PlayerState, x: number, y: number, z: number, id: number): void {
    const { sim } = this;
    const s = defs[id].state;
    const [count, lit] = [s % 3, s % 6 >= 3];
    const held = p.heldId() ?? 0;
    if (held === defs[id].item && count < 2) {
      sim.setBlock(x, y, z, CANDLE[s + 1]);
      p.consumeHeld();
      sim.sound('place', x + 0.5, y + 0.3, z + 0.5, id);
      return;
    }
    if (!lit && (held === FIRE_STEEL || held === TORCH)) {
      sim.setBlock(x, y, z, CANDLE[s + 3]);
      if (held === FIRE_STEEL) p.damageHeldTool();
      sim.sound('fizz', x + 0.5, y + 0.4, z + 0.5);
      sim.particles('flame', x + 0.5, y + 0.55, z + 0.5, 2);
      return;
    }
    if (lit) {
      sim.setBlock(x, y, z, CANDLE[s - 3]);
      sim.sound('fizz', x + 0.5, y + 0.4, z + 0.5);
      sim.particles('smoke', x + 0.5, y + 0.6, z + 0.5, 3);
    } else sim.notice(p, 'Mit Feuerstahl oder einer Fackel zündest du sie an.');
  }

  /** Blumentopf: Pflanze aus der Hand einsetzen oder herausnehmen. */
  private usePot(p: PlayerState, x: number, y: number, z: number, state: number): void {
    const { sim } = this;
    const i = POT_PLANTS.indexOf(p.heldId() ?? -1);
    if (state === 0) {
      if (i < 0) return;
      sim.setBlock(x, y, z, FLOWER_POT[i + 1]);
      p.consumeHeld();
      sim.sound('place', x + 0.5, y + 0.4, z + 0.5, POT_PLANTS[i]);
      return;
    }
    sim.setBlock(x, y, z, FLOWER_POT[0]);
    const plant: ItemStack = { id: POT_PLANTS[state - 1], count: 1 };
    if (p.mode !== 'creative') {
      const rest = p.inventory.add(plant);
      if (rest) sim.throwItem(p, rest);
      p.dirty = true;
    }
    sim.sound('pickup', x + 0.5, y + 0.4, z + 0.5);
  }

  private ignite(p: PlayerState, x: number, y: number, z: number): void {
    this.sim.setBlock(x, y, z, AIR);
    this.sim.objects.barrel(x, y, z, 70);
    p.damageHeldTool();
  }

  /** Item aus der Hand auf einen Block anwenden. */
  useItem(p: PlayerState, hit: PlaceHit): void {
    const { sim } = this;
    if (!validHit(hit) || !inReach(p, hit.x, hit.y, hit.z)) return;
    const w = sim.world;
    const held = p.held();
    const def = held ? getItem(held.id) : undefined;
    if (!held || !def) return;
    const { x, y, z } = hit;
    const id = w.getBlock(x, y, z);
    const above = y + 1 < WORLD_HEIGHT ? w.getBlock(x, y + 1, z) : AIR;
    const clearAbove = above === AIR || (defs[above].replaceable && !FLUID_KIND[above]);
    if (def.tool?.type === 'hacke' && hit.ny >= 0 && clearAbove && (id === GRASS || id === DIRT || id === PATH)) {
      if (above !== AIR) sim.setBlock(x, y + 1, z, AIR);
      sim.setBlock(x, y, z, id === PATH ? DIRT : FARMLAND[0]);
      if (id !== PATH) {
        // Längst Vergangenes vergessen, bevor sich etwas ansammelt
        if (sim.tilled.size > 2000) for (const [k, t] of sim.tilled) if (sim.tickCount - t > TILLED_TICKS) sim.tilled.delete(k);
        sim.tilled.set(posKey(x, y, z), sim.tickCount);
      }
      if (id !== PATH) sim.goal(p, 'acker');
      sim.sound('hoe', x + 0.5, y + 1, z + 0.5, DIRT);
      p.damageHeldTool();
      return;
    }
    if (def.tool?.type === 'schaufel' && hit.ny >= 0 && clearAbove && id === GRASS) {
      if (above !== AIR) sim.setBlock(x, y + 1, z, AIR);
      sim.setBlock(x, y, z, PATH);
      sim.sound('hoe', x + 0.5, y + 1, z + 0.5, DIRT);
      p.damageHeldTool();
      return;
    }
    if (held.id === COMPOST) {
      if (fertilize(sim, x, y, z)) p.consumeHeld();
      return;
    }
    if (held.id === BOTTLE) {
      if (id === MAPLE_LOG[0]) {
        this.swapBucket(p, SYRUP);
        sim.setBlock(x, y, z, MAPLE_LOG[1]);
        sim.sound('bucket', x + 0.5, y + 0.5, z + 0.5, WATER);
        sim.goal(p, 'sirup');
        return;
      }
      if (id === MAPLE_LOG[1]) return sim.notice(p, 'Dieser Stamm ist angezapft. Der Saft muss erst nachfliessen.');
      if (!isWater(id)) return;
      this.swapBucket(p, WATER_BOTTLE);
      sim.sound('bucket', x + 0.5, y + 0.5, z + 0.5, WATER);
      return;
    }
    if (def.boat) {
      if (!p.vehicle) sim.vehicles.place(p, hit);
      return;
    }
    if (def.cart) {
      if (!p.vehicle) sim.vehicles.placeCart(p, hit);
      return;
    }
    if (def.bucket) this.useBucket(p, hit, def.bucket);
  }

  private useBucket(p: PlayerState, hit: PlaceHit, kind: 'leer' | 'wasser' | 'lava' | 'milch'): void {
    const { sim } = this;
    const w = sim.world;
    const id = w.getBlock(hit.x, hit.y, hit.z);
    if (kind === 'leer') {
      const water = isWater(id) && WATER_LEVEL[id] === 0;
      const lava = FLUID_KIND[id] === 2 && LAVA_LEVEL[id] === 0;
      if (!water && !lava) return;
      sim.setBlock(hit.x, hit.y, hit.z, AIR);
      this.swapBucket(p, water ? WATER_BUCKET : LAVA_BUCKET);
      sim.sound('bucket', hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, water ? WATER : LAVA);
      return;
    }
    if (kind === 'milch') return;
    const direct = getBlock(id).replaceable;
    const x = hit.x + (direct ? 0 : hit.nx);
    const y = hit.y + (direct ? 0 : hit.ny);
    const z = hit.z + (direct ? 0 : hit.nz);
    if (y < 0 || y >= WORLD_HEIGHT || !w.hasColumn(x >> 4, z >> 4)) return;
    const target = getBlock(w.getBlock(x, y, z));
    if (!target.replaceable && target.solid) return;
    if (target.id !== AIR && !FLUID_KIND[target.id]) sim.breakNaturally(x, y, z, target.id);
    sim.setBlock(x, y, z, kind === 'wasser' ? WATER : LAVA);
    sim.sound('bucket', x + 0.5, y + 0.5, z + 0.5, kind === 'wasser' ? WATER : LAVA);
    this.swapBucket(p, getItem(p.heldId() ?? 0)?.craftRemainder ?? 0);
  }

  /**
   * Kolosshammer: nimmt die acht Nachbarn in der Fläche quer zur Blickrichtung mit. Nur Gestein, das nicht
   * härter ist als der getroffene Block, und nie etwas mit Inhalt oder Funktion.
   */
  private breakAround(p: PlayerState, x: number, y: number, z: number, hit: number, creative: boolean): void {
    const { sim } = this;
    const main = getBlock(hit);
    if (main.tool !== 'spitzhacke') return;
    const c = Math.cos(p.pitch);
    const [ax, ay, az] = [Math.abs(Math.sin(p.yaw) * c), Math.abs(Math.sin(p.pitch)), Math.abs(Math.cos(p.yaw) * c)];
    const axis = ay >= ax && ay >= az ? 1 : ax >= az ? 0 : 2;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        if (!a && !b) continue;
        const [bx, by, bz] = axis === 1 ? [x + a, y, z + b] : axis === 0 ? [x, y + a, z + b] : [x + a, y + b, z];
        if (by < 0 || by >= WORLD_HEIGHT || !sim.world.hasColumn(bx >> 4, bz >> 4)) continue;
        const id = sim.world.getBlock(bx, by, bz);
        const d = getBlock(id);
        const held = p.held();
        const tool = held?.id ?? null;
        if (id === AIR || d.tool !== 'spitzhacke' || d.hardness <= 0 || d.hardness > main.hardness || d.interactive || d.shape !== Shape.Cube || sim.getBlockEntity(bx, by, bz)) continue;
        if (!creative && (!getItem(tool ?? 0)?.area || !canHarvest(id, tool))) continue;
        sim.withoutDrops(creative, () => sim.setBlock(bx, by, bz, AIR));
        sim.particles('break', bx + 0.5, by + 0.5, bz + 0.5, 6, id);
        if (creative) continue;
        const silk = runeLevel(held, Rune.SanfteHand) > 0;
        const rand = (): number => sim.random();
        for (const drop of blockDrops(id, tool, rand, { fortune: runeLevel(held, Rune.Gluecksgriff), silk })) sim.spawnItem(drop, bx + 0.5, by + 0.3, bz + 0.5);
        const xp = blockXp(id, rand, silk);
        if (xp > 0) sim.dropXp(xp, bx + 0.5, by + 0.5, bz + 0.5);
        if (p.damageHeldTool(1)) sim.sound('toolBreak', p.x, p.y, p.z);
      }
  }

  /** Riesenmuschel: Perle herausnehmen (schleichend, sonst schnappt sie zu) oder ein Sandkorn hineinlegen. */
  private useClam(p: PlayerState, x: number, y: number, z: number, state: number): void {
    const { sim } = this;
    const content = state >> 1;
    const [cx, cy, cz] = [x + 0.5, y + 0.5, z + 0.5];
    if (!(state & 1)) return sim.notice(p, 'Die Muschel ist fest verschlossen. Sie öffnet sich von selbst.');
    if (content === 2) {
      sim.setBlock(x, y, z, CLAM[clamState(false, 0)]);
      sim.spawnItem({ id: PEARL, count: 1 }, cx, cy + 0.4, cz);
      sim.sound('click', cx, cy, cz);
      sim.goal(p, 'perle');
      if (!p.sneaking && sim.random() < 0.6) {
        sim.hurtPlayer(p, 3, 'clam');
        sim.notice(p, 'Zugeschnappt! Schleichend greift man vorsichtiger zu.');
      }
      return;
    }
    if (content === 1) return sim.notice(p, 'Im Innern wächst schon eine Perle heran.');
    if (p.heldId() !== SAND) return sim.notice(p, 'Leer. Ein Sandkorn würde die Muschel dazu bringen, eine Perle zu bilden.');
    p.consumeHeld();
    sim.setBlock(x, y, z, CLAM[clamState(false, 1)]);
    sim.sound('click', cx, cy, cz);
    sim.particles('splash', cx, cy + 0.5, cz, 4);
  }

  /** Tauscht einen Eimer in der Hand gegen einen anderen. */
  swapBucket(p: PlayerState, to: number): void {
    if (p.mode === 'creative' || !to) return;
    p.consumeHeld();
    const s = { id: to, count: 1 };
    if (!p.held()) p.inventory.main.slots[p.selected] = s;
    else {
      const rest = p.inventory.add(s);
      if (rest) this.sim.throwItem(p, rest);
    }
    p.dirty = true;
  }
}

