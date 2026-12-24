/** Naturkundebuch: erkennt, was Spieler betrachten, abbauen oder betreten, und belohnt volle Kapitel. */
import { inRim } from '../gen/rim';
import { CaveZone } from '../gen/caves';
import { BIOME_NAMES } from '../gen/biomes';
import type { MobType } from '../mobs/registry';
import { PLAYER_EYE, PLAYER_SNEAK_EYE } from '../physics/player';
import { defs } from '../registry/blocks';
import { getItem, GOLD_APPLE, GOLD_COIN, LUMIT, RUNE_CRYSTAL, SKETCH, SPYGLASS, STAR_SHARD } from '../registry/items';
import { rayBox, raycast } from '../world/raycast';
import { CHAPTERS, CODEX, type ChapterId, type CodexEntry } from './codexEntries';
import type { ItemStack } from './inventory';
import type { PlayerState } from './PlayerState';
import type { Sim } from './Sim';

const byId = new Map(CODEX.map((e) => [e.id, e]));
const byMob = new Map(CODEX.filter((e) => e.mob !== undefined).map((e) => [e.mob!, e]));
const byBiome = new Map(CODEX.filter((e) => e.biome !== undefined).map((e) => [e.biome!, e]));
const byCave = new Map(CODEX.filter((e) => e.cave !== undefined).map((e) => [e.cave!, e]));
const landmarks = CODEX.filter((e) => e.landmark);

/** Block-ID → Eintrag (alle Zustände eines Blocks). */
const byBlock: (CodexEntry | undefined)[] = [];
{
  const keys = new Map<string, CodexEntry>(CODEX.flatMap((e) => (e.blocks ?? []).map((k) => [`bc:${k}`, e] as const)));
  for (const d of defs) if (d) byBlock[d.id] = keys.get(d.key.split('#')[0]);
}

export const codexEntry = (id: string): CodexEntry | undefined => byId.get(id);
/** Zusatzwissen über eine Kreatur, mit der man zu tun hatte. */
export const knows = (id: string): string => `${id}+`;
export const isCodexId = (id: string): boolean => byId.has(id.replace(/\+$/, ''));

/** Einträge, die es in einer Welt dieser Generator-Version gibt. */
export const codexFor = (version: number): CodexEntry[] => CODEX.filter((e) => (e.gen ?? 0) <= version);

/** So viele Einträge braucht es für die drei Belohnungen eines Kapitels. */
export const steps = (total: number): [number, number, number] => [Math.ceil(total / 3), Math.ceil((total * 2) / 3), total];

export interface CodexReward {
  xp: number;
  items: ItemStack[];
}
const LAST: Record<ChapterId, ItemStack> = {
  kreaturen: { id: GOLD_APPLE, count: 3 },
  pflanzen: { id: RUNE_CRYSTAL, count: 8 },
  gestein: { id: LUMIT, count: 4 },
  orte: { id: SKETCH, count: 3 },
  kueche: { id: GOLD_APPLE, count: 2 },
  fische: { id: RUNE_CRYSTAL, count: 10 },
  himmel: { id: STAR_SHARD, count: 6 },
};
export function codexReward(chapter: ChapterId, step: number): CodexReward {
  if (step === 0) return { xp: 20, items: [{ id: GOLD_COIN, count: 4 }] };
  if (step === 1) return { xp: 45, items: [{ id: GOLD_COIN, count: 6 }, { id: RUNE_CRYSTAL, count: 2 }] };
  return { xp: 100, items: [{ id: GOLD_COIN, count: 12 }, LAST[chapter]] };
}

/** Blickweite in Blöcken: von Auge, mit dem Fernglas in der Hand viel weiter. */
const SIGHT = { block: 7, mob: 16 };
const SPYGLASS_SIGHT = { block: 40, mob: 72 };
/** Alle so viele Ticks wird nachgesehen; zweimal hintereinander dasselbe zählt als betrachtet. */
const EVERY = 8;

export class Codex {
  /** Aus in der Tagesaufgabe und im Benchmark. */
  enabled = true;

  constructor(private readonly sim: Sim) {}

  tick(): void {
    if (!this.enabled) return;
    for (const p of this.sim.players.values()) {
      if (p.codexNew) {
        p.codexNew = false;
        this.sim.emit({ t: 'codex', ids: [...p.codex], fish: Object.fromEntries(p.fish) }, p.id);
      }
      if (p.dead || p.sleeping || (this.sim.tickCount + p.id) % EVERY !== 0) continue;
      const seen = this.lookingAt(p);
      if (seen && seen === p.gaze) this.find(p, seen);
      p.gaze = seen;
      if ((this.sim.tickCount + p.id) % (EVERY * 5) === 0) this.where(p);
    }
  }

  /** Was hat ein Spieler gerade im Blick? */
  private lookingAt(p: PlayerState): string | null {
    const sight = p.heldId() === SPYGLASS ? SPYGLASS_SIGHT : SIGHT;
    const y = p.y + (p.sneaking ? PLAYER_SNEAK_EYE : PLAYER_EYE);
    const c = Math.cos(p.pitch);
    const [dx, dy, dz] = [-Math.sin(p.yaw) * c, Math.sin(p.pitch), -Math.cos(p.yaw) * c];
    const hit = raycast(this.sim.world, p.x, y, p.z, dx, dy, dz, sight.mob);
    let far = Math.min(sight.mob, hit?.distance ?? Infinity);
    let mob: MobType | null = null;
    for (const m of this.sim.mobs.list.values()) {
      if (m.dying > 0 || Math.abs(m.x - p.x) > far + 3 || Math.abs(m.z - p.z) > far + 3) continue;
      // Etwas grosszügiger als der Körper: Es geht ums Hinsehen, nicht ums Treffen
      const w = m.def.width / 2 + 0.25;
      const h = rayBox(p.x, y, p.z, dx, dy, dz, m.x - w, m.y - 0.1, m.z - w, m.x + w, m.y + m.height + 0.25, m.z + w);
      if (h && h.t <= far) {
        far = h.t;
        mob = m.def.type;
      }
    }
    if (mob !== null) return byMob.get(mob)?.id ?? null;
    return hit && hit.distance <= sight.block ? (byBlock[hit.id]?.id ?? null) : null;
  }

  /** Landschaft und Bauwerke am Standort. */
  private where(p: PlayerState): void {
    const { sim } = this;
    const [x, y, z] = [Math.floor(p.x), Math.floor(p.y + 1), Math.floor(p.z)];
    const dark = sim.world.getLight(x, y, z) >> 4 < 3;
    const zone = dark && y < 62 ? sim.caveZone(x, y, z) : CaveZone.Keine;
    if (zone) this.find(p, byCave.get(zone)?.id);
    // Unter der Erde zählt die Landschaft darüber nicht
    if (!dark || inRim(p.x)) {
      const b = sim.biomeAt(x, z);
      if (b !== null) this.find(p, byBiome.get(b)?.id);
    }
    const marks = sim.generator?.landmarks;
    if (marks && !inRim(p.x))
      for (const e of landmarks) {
        if (p.codex.has(e.id)) continue;
        const l = marks.find(e.landmark!, p.x, p.z, 1);
        if (l && Math.hypot(l.x - p.x, l.z - p.z) < 20) this.find(p, e.id);
      }
  }

  /** Block abgebaut. */
  block(p: PlayerState, id: number): void {
    this.find(p, byBlock[id]?.id);
  }

  /** Mit einer Kreatur zu tun gehabt: gefüttert, gehandelt, gekämpft. */
  met(p: PlayerState, type: MobType): void {
    const e = byMob.get(type);
    if (!e) return;
    this.find(p, e.id);
    this.add(p, knows(e.id));
  }

  private add(p: PlayerState, id: string): boolean {
    if (!this.enabled || p.codex.has(id)) return false;
    p.codex.add(id);
    this.sim.emit({ t: 'found', id }, p.id);
    return true;
  }

  /** Trägt etwas ein und vergibt fällige Belohnungen. */
  find(p: PlayerState, id: string | undefined): void {
    if (!id || !this.add(p, id)) return;
    const { sim } = this;
    if (p.mode === 'creative') return;
    p.addXp(2);
    const chapter = byId.get(id)!.chapter;
    const all = codexFor(sim.generator?.version ?? 99).filter((e) => e.chapter === chapter);
    const have = all.filter((e) => p.codex.has(e.id)).length;
    const step = steps(all.length).indexOf(have);
    if (step >= 0) {
      const r = codexReward(chapter, step);
      p.addXp(r.xp);
      for (const s of r.items) {
        const rest = p.inventory.add({ ...s });
        if (rest) sim.throwItem(p, rest);
      }
      sim.emit({ t: 'chapter', chapter, step }, p.id);
      if (step === 2) sim.goal(p, 'kapitel');
    }
    if ([...p.codex].filter((k) => !k.endsWith('+')).length >= 40) sim.goal(p, 'forscher');
    p.dirty = true;
  }
}

/** Kurzer Steckbrief einer Kreatur: Werte, Futter und mögliche Beute (aus den Spieldaten gewürfelt). */
export function lootOf(loot: (rand: () => number, ctx: { burning: boolean; sheared: boolean; variant: number }) => ItemStack[]): number[] {
  const out = new Set<number>();
  let seed = 1;
  const rand = (): number => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 160; i++) for (const s of loot(rand, { burning: false, sheared: false, variant: 0 })) if (getItem(s.id)) out.add(s.id);
  return [...out];
}

export const chapterName = (id: ChapterId): string => CHAPTERS.find((c) => c.id === id)!.name;
export const biomeName = (b: number): string => BIOME_NAMES[b as keyof typeof BIOME_NAMES] ?? '';
