/**
 * Spieldose: spielt die eingelegte Notenrolle. Der Server nennt nur den Beginn jedes Durchgangs, die Töne entstehen
 * bei den Spielenden. Wer dazukommt, hört spätestens ab dem nächsten Durchgang mit.
 */
import { MUSIC_BOX } from '../registry/blocksNacht';
import { defs } from '../registry/blocks';
import { NOTE_ROLL } from '../registry/items';
import { exhibitAt } from './exhibits';
import { keyPos, posKey } from './fluids';
import type { ItemStack } from './inventory';
import type { PlayerState } from './PlayerState';
import type { Sim } from './Sim';
import { decodeTune, isTune, tuneIsEmpty, tuneTicks } from './tunes';

/** So oft läuft eine Melodie, bis das Federwerk abgelaufen ist (mit Glimmwerk-Signal endlos). */
export const WINDINGS = 8;
const RANGE = 72;

interface Playing {
  tune: string;
  ticks: number;
  /** Tick, an dem der nächste Durchgang beginnt. */
  next: number;
  left: number;
}

export class MusicBoxes {
  private readonly playing = new Map<number, Playing>();

  constructor(private readonly sim: Sim) {}

  private tell(x: number, y: number, z: number, tune: string): void {
    for (const p of this.sim.players.values()) if (Math.hypot(p.x - x, p.y - y, p.z - z) < RANGE) this.sim.emit({ t: 'tune', x, y, z, tune }, p.id);
  }

  private light(x: number, y: number, z: number, on: boolean): void {
    const d = defs[this.sim.world.getBlock(x, y, z)];
    const want = MUSIC_BOX[(d.state & 3) + (on ? 4 : 0)];
    if (d.kind === 'spieldose' && d.id !== want) this.sim.swapState(x, y, z, want);
  }

  /** Beginnt von vorn. Gibt false zurück, wenn keine (bespielte) Rolle darin liegt. */
  play(x: number, y: number, z: number): boolean {
    const text = exhibitAt(this.sim.world, x, y, z)?.container.slots[0]?.tune;
    const t = decodeTune(text);
    if (!text || tuneIsEmpty(t)) return false;
    const ticks = tuneTicks(t);
    this.playing.set(posKey(x, y, z), { tune: text, ticks, next: this.sim.tickCount + ticks, left: WINDINGS - 1 });
    this.light(x, y, z, true);
    this.tell(x, y, z, text);
    return true;
  }

  stop(x: number, y: number, z: number): void {
    if (this.playing.delete(posKey(x, y, z))) this.tell(x, y, z, '');
    this.light(x, y, z, false);
  }

  isPlaying(x: number, y: number, z: number): boolean {
    return this.playing.has(posKey(x, y, z));
  }

  /** Rechtsklick: Rolle einlegen, abspielen und anhalten, schleichend mit leerer Hand herausnehmen. */
  use(p: PlayerState, x: number, y: number, z: number): void {
    const { sim } = this;
    const be = sim.ensureBlockEntity(x, y, z, sim.world.getBlock(x, y, z));
    if (be?.type !== 'spieldose') return;
    const inside = be.container.slots[0];
    const held = p.held();
    if (held?.id === NOTE_ROLL) {
      if (!held.tune) return sim.notice(p, 'Diese Rolle ist noch leer. Nimm sie in die Hand und klick in die Luft, um eine Melodie zu stanzen.');
      this.stop(x, y, z);
      be.container.slots[0] = { ...held, count: 1 };
      p.consumeHeld();
      if (inside) this.give(p, inside);
      sim.sound('click', x + 0.5, y + 0.5, z + 0.5);
      sim.exhibits.changed(x, y, z, be);
      if (this.play(x, y, z)) sim.goal(p, 'melodie');
      return;
    }
    if (!inside) return sim.notice(p, 'Leg eine Notenrolle ein.');
    if (p.sneaking && !held) {
      this.stop(x, y, z);
      be.container.slots[0] = null;
      this.give(p, inside);
      sim.sound('pickup', x + 0.5, y + 0.5, z + 0.5);
      sim.exhibits.changed(x, y, z, be);
      return;
    }
    if (this.isPlaying(x, y, z)) this.stop(x, y, z);
    else this.play(x, y, z);
    sim.sound('click', x + 0.5, y + 0.5, z + 0.5);
  }

  private give(p: PlayerState, s: ItemStack): void {
    if (p.mode === 'creative') return;
    const rest = p.inventory.add(s);
    if (rest) this.sim.throwItem(p, rest);
    p.dirty = true;
  }

  /** Stanzt eine Melodie in eine Rolle im Inventar. Leer gestanzt wird sie wieder glatt. */
  punch(p: PlayerState, slot: number, tune: string): void {
    const slots = p.inventory.main.slots;
    const s = Number.isInteger(slot) ? slots[slot] : null;
    if (!s || s.id !== NOTE_ROLL || !isTune(tune) || (s.tune ?? '') === tune) return;
    const one: ItemStack = { ...s, count: 1, tune };
    if (tuneIsEmpty(decodeTune(tune))) delete one.tune;
    if (s.count > 1) {
      s.count--;
      const rest = p.inventory.add(one);
      if (rest) this.sim.throwItem(p, rest);
    } else slots[slot] = one;
    p.dirty = true;
    this.sim.sound('click', p.x, p.y + 1, p.z);
  }

  tick(): void {
    const { sim } = this;
    for (const [k, b] of this.playing) {
      const [x, y, z] = keyPos(k);
      if (!sim.world.hasColumn(x >> 4, z >> 4)) {
        this.playing.delete(k);
        continue;
      }
      // Abgebaut oder Rolle herausgeschlagen
      if (exhibitAt(sim.world, x, y, z)?.container.slots[0]?.tune !== b.tune) {
        this.stop(x, y, z);
        continue;
      }
      if (sim.tickCount < b.next) continue;
      if (b.left <= 0 && sim.glimm.signal(x, y, z) <= 0) {
        this.stop(x, y, z);
        continue;
      }
      b.left--;
      b.next += b.ticks;
      this.tell(x, y, z, b.tune);
    }
    if (sim.tickCount % 40 === 0) this.resume();
  }

  /** Nach dem Laden einer Welt spielen laufende Spieldosen weiter. */
  private resume(): void {
    for (const col of this.sim.world.columns.values()) {
      if (!col.blockEntities.size) continue;
      for (const [i, be] of col.blockEntities) {
        if (be.type !== 'spieldose') continue;
        const [x, y, z] = [col.cx * 16 + (i & 15), i >> 8, col.cz * 16 + ((i >> 4) & 15)];
        const d = defs[this.sim.world.getBlock(x, y, z)];
        if (d.kind === 'spieldose' && d.state >= 4 && !this.isPlaying(x, y, z) && !this.play(x, y, z)) this.light(x, y, z, false);
      }
    }
  }
}
