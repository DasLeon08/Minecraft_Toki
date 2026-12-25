/** Weben: legt ein selbst gemaltes Muster auf eine Fahne oder einen Schild. Kostet einen Faden. */
import { defs } from '../registry/blocks';
import { THREAD } from '../registry/items';
import { inReach } from './blockActions';
import { BLANK_DESIGN, isDesign } from './design';
import { weavable, type ItemStack } from './inventory';
import type { PlayerState } from './PlayerState';
import type { Sim } from './Sim';

export function weave(sim: Sim, p: PlayerState, x: number, y: number, z: number, slot: number, design: string): void {
  if (![x, y, z, slot].every(Number.isInteger) || !isDesign(design) || !inReach(p, x, y, z, 3)) return;
  if (defs[sim.world.getBlock(x, y, z)]?.kind !== 'webstuhl') return;
  const slots = p.inventory.main.slots;
  const s = slots[slot];
  if (!s || !weavable(s.id) || s.design === design) return;
  const creative = p.mode === 'creative';
  if (!creative && p.inventory.count(THREAD) < 1) return sim.notice(p, 'Zum Weben brauchst du einen Faden.');
  const one: ItemStack = { ...s, count: 1, design };
  // Weiss gewebt ist wieder die schlichte Fahne
  if (design === BLANK_DESIGN) delete one.design;
  if (!creative) p.inventory.take(THREAD, 1);
  if (s.count > 1) {
    s.count--;
    const rest = p.inventory.add(one);
    if (rest) sim.throwItem(p, rest);
  } else slots[slot] = one;
  p.dirty = true;
  sim.sound('order', x + 0.5, y + 1, z + 0.5);
}
