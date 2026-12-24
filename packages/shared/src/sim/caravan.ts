/** Wanderkrämer: An manchen Tagen zieht er mit seiner Marktkröte vorbei, schlägt sein Lager auf und geht am Abend wieder. */
import { inRim } from '../gen/rim';
import { canStand } from '../mobs/pathfind';
import { MobType } from '../mobs/registry';
import type { Mob } from '../mobs/Mob';
import { rollFinds } from '../registry/finds';
import { FLUID_KIND } from '../registry/blocks';
import { getItem } from '../registry/items';
import { hashInts } from '../util/hash';
import type { PlayerState } from './PlayerState';
import type { Sim } from './Sim';

/** Unter diesem Schlüssel merkt sich der Krämer seine Stammkundschaft (wie das Ansehen in einem Dorf). */
export const PEDDLER_KEY = 'kraemer';

/** Kommt an diesem Tag ein Krämer? (rund jeder dritte Tag, der zweite Tag immer) */
export const caravanDay = (seed: number, day: number): boolean => day === 1 || (day > 1 && hashInts(seed, day, 8101) % 3 === 0);

export class Caravan {
  enabled = true;
  /** Tag des letzten Besuchs. */
  private visited = -1;

  constructor(private readonly sim: Sim) {}

  /** Der Krämer, falls gerade einer unterwegs ist. */
  peddler(): Mob | null {
    for (const m of this.sim.mobs.list.values()) if (m.def.type === MobType.Kraemer && m.dying === 0) return m;
    return null;
  }

  tick(): void {
    const { sim } = this;
    if (!this.enabled || sim.tickCount % 20 !== 3) return;
    const day = Math.floor(sim.time / sim.dayLengthTicks);
    const f = sim.dayFraction();
    const m = this.peddler();
    if (m) {
      this.visited = Math.max(this.visited, day);
      const near = [...sim.players.values()].some((p) => Math.hypot(p.x - m.x, p.z - m.z) < 40);
      if (m.mode === 0 && f > 0.47) {
        m.mode = 1;
        m.modeTicks = 60;
        for (const p of sim.players.values()) if (Math.hypot(p.x - m.x, p.z - m.z) < 40) sim.notice(p, 'Der Wanderkrämer packt zusammen und zieht weiter. Bis bald!');
      } else if (m.mode === 1 && (!near || --m.modeTicks <= 0)) this.vanish(m);
      return;
    }
    if (this.visited === day || !caravanDay(sim.seed, day) || f < 0.03 || f > 0.3) return;
    const list = [...sim.players.values()].filter((p) => !p.dead && !inRim(p.x) && sim.world.getLight(Math.floor(p.x), Math.floor(p.y + 1), Math.floor(p.z)) >> 4 >= 12);
    if (list.length && this.arrive(list[sim.rand(list.length)])) this.visited = day;
  }

  /** Lässt den Krämer in der Nähe auftauchen. */
  arrive(p: PlayerState): boolean {
    const { sim } = this;
    const spot = (a: number, r: number): [number, number, number] | null => {
      const [x, z] = [Math.floor(p.x + Math.cos(a) * r), Math.floor(p.z + Math.sin(a) * r)];
      const y = sim.mobs.surface(x, z) + 1;
      return y > 0 && Math.abs(y - p.y) < 10 && !FLUID_KIND[sim.world.getBlock(x, y, z)] && canStand(sim.world, x, y, z, 2) ? [x, y, z] : null;
    };
    for (let i = 0; i < 20; i++) {
      const a = sim.random() * Math.PI * 2;
      const from = spot(a, 24 + sim.random() * 8);
      const camp = spot(a + (sim.random() - 0.5) * 0.5, 8 + sim.random() * 4);
      if (!from || !camp) continue;
      const seed = sim.rand(0x7fffffff);
      const m = sim.mobs.add(MobType.Kraemer, from[0] + 0.5, from[1], from[2] + 0.5, { home: camp, seed });
      sim.mobs.add(MobType.Marktkroete, from[0] + 1.5, from[1], from[2] + 1.5, { home: camp, seed: seed ^ 1, target: m.id });
      sim.sound('chime', m.x, m.y + 1, m.z);
      for (const q of sim.players.values()) if (Math.hypot(q.x - m.x, q.z - m.z) < 60) sim.notice(q, 'Ein Glöckchen bimmelt: Ein Wanderkrämer ist in der Nähe. Er bleibt bis zum Abend.');
      return true;
    }
    return false;
  }

  /** Krämer und Kröte verschwinden. */
  vanish(m: Mob): void {
    const { sim } = this;
    for (const o of [...sim.mobs.list.values()]) {
      if (o !== m && o.def.type !== MobType.Marktkroete) continue;
      sim.particles('smoke', o.x, o.y + o.height / 2, o.z, 14);
      sim.mobs.list.delete(o.id);
    }
    for (const p of sim.players.values()) if (p.window?.mob === m.id) sim.windows.close(p);
  }

  /** Wer zuschlägt, macht keine Geschäfte. */
  insulted(m: Mob, by: PlayerState | null): void {
    const { sim } = this;
    const boss = this.peddler();
    if (boss) this.vanish(boss);
    else sim.mobs.list.delete(m.id);
    if (!by) return;
    sim.notice(by, '«So nicht!» Der Wanderkrämer verschwindet samt Kröte in einer Rauchwolke.');
    sim.orders.praise(by, PEDDLER_KEY, -3);
  }

  /** Wundertüte öffnen. */
  openBag(p: PlayerState): void {
    const { sim } = this;
    p.consumeHeld();
    const loot = rollFinds(2, () => sim.random());
    for (const s of loot) {
      const rest = p.inventory.add({ ...s });
      if (rest) sim.throwItem(p, rest);
    }
    p.dirty = true;
    sim.sound('order', p.x, p.y + 1.4, p.z, undefined, 1.4);
    sim.particles('crit', p.x - Math.sin(p.yaw) * 0.8, p.y + 1.3, p.z - Math.cos(p.yaw) * 0.8, 14);
    sim.notice(p, `In der Wundertüte: ${loot.map((s) => `${s.count} × ${getItem(s.id)?.name}`).join(' und ')}.`);
  }
}
