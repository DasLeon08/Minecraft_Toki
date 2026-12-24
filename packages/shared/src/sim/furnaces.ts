/** Schmelzen und Kräuterkessel aller geladenen Spalten. */
import { maxStack } from '../registry/items';
import { DIR_X, DIR_Y, DIR_Z, KETTLE } from '../registry/blocks';
import { EMBER_HEART } from '../registry/blocksNacht';
import { furnaceLit, type FurnaceEntity, type KettleEntity } from './blockEntities';
import { tickKitchen } from './cooking';
import { BREW_TICKS, brewResult } from './effects';
import { fuelTicks, smeltResult, SMELT_TICKS, smeltXp } from './recipes';
import { getItem } from '../registry/items';
import type { Sim } from './Sim';

/** So lange reicht eine Portion Hitze aus einem Glutherz. */
const HEAT_TICKS = 40;

/** Grenzt ein Glutherz an? Dann braucht es keinen Brennstoff. */
function heated(sim: Sim, x: number, y: number, z: number): boolean {
  for (let d = 0; d < 6; d++) if (sim.world.getBlock(x + DIR_X[d], y + DIR_Y[d], z + DIR_Z[d]) === EMBER_HEART) return true;
  return false;
}

export function tickFurnaces(sim: Sim): void {
  for (const col of sim.world.columns.values()) {
    if (col.blockEntities.size === 0) continue;
    for (const [key, be] of col.blockEntities) {
      const x = col.cx * 16 + (key & 15);
      const z = col.cz * 16 + ((key >> 4) & 15);
      const y = key >> 8;
      if (be.type === 'kessel') {
        if (be.burn <= 1 && be.container.slots.slice(3).some(Boolean) && heated(sim, x, y, z)) be.burn = be.burnMax = HEAT_TICKS;
        tickKettle(sim, be, x, y, z);
        continue;
      }
      if (be.type === 'kochstelle') {
        if (be.burn <= 1 && !be.ready && be.container.slots.some(Boolean) && heated(sim, x, y, z)) {
          be.changed ||= be.burn === 0;
          be.burn = HEAT_TICKS;
        }
        tickKitchen(sim, be, x, y, z);
        continue;
      }
      if (be.type !== 'furnace') continue;
      if (be.burn <= 1 && be.container.slots[0] && heated(sim, x, y, z)) be.burn = be.burnMax = HEAT_TICKS;
      if (!tickFurnace(be)) continue;
      col.modified = true;
      const cur = sim.world.getBlock(x, y, z);
      const want = furnaceLit(cur, be.burn > 0);
      if (want !== cur) sim.setBlock(x, y, z, want);
      if (be.burn > 0 && sim.rand(12) === 0) sim.particles('smoke', x + 0.5, y + 1.05, z + 0.5, 1);
    }
  }
}

/** Brauen: Pflanze und/oder Zutat verwandeln alle passenden Flaschen auf einmal. */
function tickKettle(sim: Sim, k: KettleEntity, x: number, y: number, z: number): void {
  const s = k.container.slots;
  const [plant, agent, fuel] = s;
  const out = [3, 4, 5].map((i) => (s[i] && (plant || agent) ? brewResult(s[i]!.id, plant?.id ?? null, agent?.id ?? null) : null));
  const ready = out.some((r) => r !== null);
  let changed = false;
  if (k.burn > 0) {
    k.burn--;
    changed = true;
  } else if (ready && fuel && fuelTicks(fuel.id) > 0) {
    k.burn = k.burnMax = fuelTicks(fuel.id);
    const rest = getItem(fuel.id)?.craftRemainder;
    if (--fuel.count <= 0) s[2] = rest !== undefined ? { id: rest, count: 1 } : null;
    changed = true;
  }
  const brewing = ready && k.burn > 0;
  if (brewing) {
    changed = true;
    if (sim.rand(10) === 0) sim.particles('spores', x + 0.5, y + 1, z + 0.5, 1);
    if (k.cook % 40 === 0) sim.sound('bucket', x + 0.5, y + 0.9, z + 0.5);
    if (++k.cook >= BREW_TICKS) {
      k.cook = 0;
      out.forEach((id, i) => {
        if (id !== null) s[3 + i] = { id, count: 1 };
      });
      for (const i of [0, 1]) if (s[i] && --s[i]!.count <= 0) s[i] = null;
      sim.sound('rune', x + 0.5, y + 1, z + 0.5);
      sim.particles('rune', x + 0.5, y + 1.1, z + 0.5, 12);
      for (const p of sim.players.values()) if (Math.hypot(p.x - x, p.y - y, p.z - z) < 12) sim.goal(p, 'elixier');
    }
  } else if (k.cook > 0) {
    k.cook = 0;
    changed = true;
  }
  if (!changed) return;
  const col = sim.world.getColumn(x >> 4, z >> 4);
  if (col) col.modified = true;
  const want = KETTLE[brewing ? 1 : 0];
  const cur = sim.world.getBlock(x, y, z);
  if (cur !== want && KETTLE.includes(cur)) sim.setBlock(x, y, z, want);
}

/** Ein Schmelze-Tick. Gibt true zurück, wenn sich der Zustand geändert hat. */
function tickFurnace(f: FurnaceEntity): boolean {
  const [input, fuel, output] = f.container.slots;
  const wasBurning = f.burn > 0;
  let changed = false;
  if (f.burn > 0) {
    f.burn--;
    changed = true;
  }
  const result = input ? smeltResult(input.id) : null;
  const fits = !!result && (!output || (output.id === result.id && output.count + result.count <= maxStack(output.id)));
  if (result && fits) {
    if (f.burn === 0 && fuel) {
      const t = fuelTicks(fuel.id);
      if (t > 0) {
        f.burn = f.burnMax = t;
        const rest = getItem(fuel.id)?.craftRemainder;
        fuel.count--;
        if (fuel.count <= 0) f.container.slots[1] = rest !== undefined ? { id: rest, count: 1 } : null;
        changed = true;
      }
    }
    if (f.burn > 0) {
      f.cook++;
      changed = true;
      if (f.cook >= SMELT_TICKS) {
        f.cook = 0;
        input!.count--;
        if (input!.count <= 0) f.container.slots[0] = null;
        if (output) output.count += result.count;
        else f.container.slots[2] = { ...result };
        f.xp += smeltXp(result.id);
      }
    } else if (f.cook > 0) {
      f.cook = Math.max(0, f.cook - 2);
      changed = true;
    }
  } else if (f.cook > 0) {
    f.cook = 0;
    changed = true;
  }
  return changed || wasBurning !== f.burn > 0;
}
