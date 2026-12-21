/** Schmelzen aller geladenen Spalten. */
import { maxStack } from '../registry/items';
import { furnaceLit, type FurnaceEntity } from './blockEntities';
import { fuelTicks, smeltResult, SMELT_TICKS, smeltXp } from './recipes';
import { getItem } from '../registry/items';
import type { Sim } from './Sim';

export function tickFurnaces(sim: Sim): void {
  for (const col of sim.world.columns.values()) {
    if (col.blockEntities.size === 0) continue;
    for (const [key, be] of col.blockEntities) {
      if (be.type !== 'furnace' || !tickFurnace(be)) continue;
      col.modified = true;
      const x = col.cx * 16 + (key & 15);
      const z = col.cz * 16 + ((key >> 4) & 15);
      const y = key >> 8;
      const cur = sim.world.getBlock(x, y, z);
      const want = furnaceLit(cur, be.burn > 0);
      if (want !== cur) sim.setBlock(x, y, z, want);
      if (be.burn > 0 && sim.rand(12) === 0) sim.particles('smoke', x + 0.5, y + 1.05, z + 0.5, 1);
    }
  }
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
