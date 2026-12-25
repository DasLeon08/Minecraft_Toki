/**
 * Rätsel der Ruinen (Bauplan in gen/ruins.ts).
 * Eisturm: Ein Frostlicht zu berühren schaltet auch seine beiden Nachbarn um; brennt der ganze Ring, schmilzt das Siegel.
 * Echotempel: Der Lauschstein gibt eine Melodie vor, die Spieler geben sie mit den fünf Echosteinen zurück.
 * Der Fortschritt steht in den Blöcken selbst; nur die laufende Melodie lebt im Speicher.
 */
import { TEMPLE_CHEST, TEMPLE_LISTENER, TEMPLE_NICHE, TEMPLE_STONES, TEMPLE_WALLS, TOWER_LADDER, TOWER_RINGS, TOWER_STOREY, ruinAt, type RuinSite } from '../gen/ruins';
import type { LandmarkKind } from '../gen/landmarks';
import { AIR, defs, GLASS, LADDER, LANTERN, LOOT_CHEST } from '../registry/blocks';
import { RIDDLE, Riddle } from '../registry/blocksNacht';
import { FROST_STAFF, SINGING_BOWL } from '../registry/items';
import { hashInts, Rng } from '../util/hash';
import { posKey } from './fluids';
import type { PlayerState } from './PlayerState';
import type { Sim } from './Sim';

type Pos = readonly [number, number, number];

/** Tonhöhe der fünf Steine (Halbtöne über dem tiefsten Klangstein): ein Dreiklang über zwei Oktaven. */
export const ECHO_PITCH = [3, 7, 10, 15, 19];
/** So viele Töne lang sind die drei Melodien. */
export const ECHO_LENGTHS = [3, 4, 5];
const NOTE_TICKS = 13;
const GLOW_TICKS = 9;
const NEAR = 24;

interface Song {
  site: RuinSite;
  round: number;
  /** Nächster Ton, den die Spieler treffen müssen. */
  at: number;
  /** Tick, an dem die Vorgabe zu Ende ist. */
  until: number;
}

/** Melodie einer Runde; kein Ton erklingt dreimal hintereinander. */
export function echoSong(seed: number, round: number): number[] {
  const rng = new Rng(hashInts(seed, round, 733));
  const out: number[] = [];
  while (out.length < ECHO_LENGTHS[round]) {
    const n = rng.int(0, TEMPLE_STONES.length - 1);
    if (out.at(-1) !== n || out.at(-2) !== n) out.push(n);
  }
  return out;
}

export class Riddles {
  private readonly songs = new Map<number, Song>();
  /** Geplantes: Steine erklingen lassen, Steine verstummen, die nächste Runde beginnen. */
  private queue: { at: number; run: () => void }[] = [];
  /** Klingende Steine und wann sie verstummen. */
  private readonly glowing = new Map<number, { x: number; y: number; z: number; until: number }>();
  private readonly told = new Set<string>();

  constructor(private readonly sim: Sim) {}

  private site(kind: LandmarkKind, x: number, z: number): RuinSite | null {
    const l = this.sim.generator?.landmarks?.at(x, z);
    return l?.kind === kind ? l : null;
  }

  private state(at: Pos): number {
    const d = defs[this.sim.world.getBlockOrUnloaded(...at)];
    return d?.kind === 'raetsel' ? d.state : -1;
  }

  private later(ticks: number, run: () => void): void {
    this.queue.push({ at: this.sim.tickCount + ticks, run });
  }

  /** Hinweis, den jeder nur einmal bekommt. */
  private tell(p: PlayerState, text: string): void {
    const key = `${p.id}:${text}`;
    if (this.told.has(key)) return;
    this.told.add(key);
    this.sim.notice(p, text);
  }

  use(p: PlayerState, x: number, y: number, z: number, s: number): void {
    const { sim } = this;
    if (s === Riddle.Siegel) return sim.notice(p, 'Ein Siegel aus Eis versperrt die Leiter. Erst muss der ganze Lichterkreis brennen.');
    if (s === Riddle.LampeAus || s === Riddle.LampeAn) {
      sim.setBlock(x, y, z, RIDDLE[s === Riddle.LampeAus ? Riddle.LampeAn : Riddle.LampeAus]);
      return sim.sound('wisp', x + 0.5, y + 0.5, z + 0.5);
    }
    if (s < Riddle.LampeAus) return this.touchLight(p, x, y, z);
    if (s >= Riddle.Klang) return this.ring(x, y, z);
    if (s >= Riddle.Lauschstein && s <= Riddle.LauschGeloest) return this.listen(p, x, y, z, s);
    this.answer(p, x, y, z, (s - Riddle.Echo) % 5);
  }

  // -------------------------------------------------------------------------
  // Eisturm
  // -------------------------------------------------------------------------

  private touchLight(p: PlayerState, x: number, y: number, z: number): void {
    const { sim } = this;
    const site = this.site('eisturm', x, z);
    const storey = site ? Math.floor((y - site.y) / TOWER_STOREY) : -1;
    const ring = site && TOWER_RINGS[storey]?.map(([u, t]) => ruinAt(site, u, storey * TOWER_STOREY + 1, t));
    const i = ring ? ring.findIndex((q) => q[0] === x && q[1] === y && q[2] === z) : -1;
    const flip = (at: Pos): void => {
      const s = this.state(at);
      if (s !== Riddle.LichtAus && s !== Riddle.LichtAn) return;
      sim.setBlock(...at, RIDDLE[1 - s]);
      sim.particles('frost', at[0] + 0.5, at[1] + 0.8, at[2] + 0.5, 5);
    };
    sim.sound('wisp', x + 0.5, y + 0.5, z + 0.5);
    if (!site || !ring || i < 0) return flip([x, y, z]);
    const n = ring.length;
    for (const k of [i, i + 1, i + n - 1]) flip(ring[k % n]);
    this.tell(p, 'Jedes Frostlicht weckt oder löscht auch seine beiden Nachbarn. Bring den ganzen Kreis zum Leuchten.');
    if (ring.some((q) => this.state(q) !== Riddle.LichtAn)) return;
    for (const q of ring) {
      sim.setBlock(...q, RIDDLE[Riddle.LampeAn]);
      sim.particles('frost', q[0] + 0.5, q[1] + 1, q[2] + 0.5, 12);
    }
    const middle = ruinAt(site, 0, storey * TOWER_STOREY + 1, 0);
    sim.sound('chime', middle[0] + 0.5, middle[1] + 1, middle[2] + 0.5);
    if (storey < TOWER_RINGS.length - 1) {
      const seal = ruinAt(site, TOWER_LADDER[0], (storey + 1) * TOWER_STOREY, TOWER_LADDER[1]);
      if (this.state(seal) === Riddle.Siegel) {
        sim.setBlock(...seal, LADDER[(site.rot + 2) & 3]);
        sim.particles('frost', seal[0] + 0.5, seal[1], seal[2] + 0.5, 30);
        sim.sound('burst', seal[0] + 0.5, seal[1], seal[2] + 0.5);
      }
      return this.shout(middle, 'Das Eissiegel zerspringt. Der Weg nach oben ist frei.');
    }
    this.treasure(p, middle, FROST_STAFF);
    this.shout(middle, 'Der Turm erstrahlt, und aus dem Licht tritt eine Truhe hervor.', 'eisturm');
  }

  // -------------------------------------------------------------------------
  // Echotempel
  // -------------------------------------------------------------------------

  /** Lässt einen Stein erklingen und kurz aufleuchten. */
  private ring(x: number, y: number, z: number): void {
    const { sim } = this;
    const s = this.state([x, y, z]);
    if (s < Riddle.Echo || (s >= Riddle.Lauschstein && s <= Riddle.LauschGeloest) || s === Riddle.Siegel) return;
    const free = s >= Riddle.Klang;
    const i = (s - (free ? Riddle.Klang : Riddle.Echo)) % 5;
    sim.setBlock(x, y, z, RIDDLE[(free ? Riddle.KlangKlingt : Riddle.EchoKlingt) + i]);
    this.glowing.set(posKey(x, y, z), { x, y, z, until: sim.tickCount + GLOW_TICKS });
    sim.sound('note', x + 0.5, y + 0.5, z + 0.5, GLASS, ECHO_PITCH[i]);
    sim.particles('note', x + 0.5, y + 1.2, z + 0.5, 3, ECHO_PITCH[i]);
  }

  /** Verstummt; auch nach dem Laden einer Welt, wenn niemand mehr weiss, seit wann er klingt (Zufallstick). */
  hush(x: number, y: number, z: number): void {
    const s = this.state([x, y, z]);
    const i = s >= Riddle.KlangKlingt && s < Riddle.Siegel ? Riddle.Klang + s - Riddle.KlangKlingt : s >= Riddle.EchoKlingt && s < Riddle.Lauschstein ? Riddle.Echo + s - Riddle.EchoKlingt : -1;
    if (i >= 0 && !this.glowing.has(posKey(x, y, z))) this.sim.setBlock(x, y, z, RIDDLE[i]);
  }

  private stones(site: RuinSite): Pos[] {
    return TEMPLE_STONES.map(([u, t]) => ruinAt(site, u, 2, t));
  }

  /** Lauschstein berührt: Die Melodie beginnt oder erklingt noch einmal. */
  private listen(p: PlayerState, x: number, y: number, z: number, s: number): void {
    const { sim } = this;
    if (s === Riddle.LauschGeloest) return sim.notice(p, 'Der Lauschstein summt zufrieden vor sich hin.');
    const site = this.site('echotempel', x, z);
    if (!site) return sim.sound('chime', x + 0.5, y + 0.5, z + 0.5);
    const key = posKey(x, y, z);
    const song = this.songs.get(key) ?? { site, round: 0, at: 0, until: 0 };
    if (sim.tickCount < song.until) return;
    this.songs.set(key, song);
    this.tell(p, 'Der Lauschstein singt dir etwas vor. Hör und schau genau hin, dann berühre die Echosteine in derselben Reihenfolge.');
    this.play(key);
  }

  private play(key: number): void {
    const { sim } = this;
    const song = this.songs.get(key);
    if (!song) return;
    const at = ruinAt(song.site, ...TEMPLE_LISTENER);
    if (this.state(at) < Riddle.Lauschstein || this.state(at) >= Riddle.LauschGeloest) return void this.songs.delete(key);
    const notes = echoSong(song.site.seed, song.round);
    const stones = this.stones(song.site);
    song.at = 0;
    song.until = sim.tickCount + 10 + notes.length * NOTE_TICKS;
    sim.setBlock(...at, RIDDLE[Riddle.LauschtVor]);
    notes.forEach((n, i) => this.later(10 + i * NOTE_TICKS, () => this.ring(...stones[n])));
    this.later(song.until - sim.tickCount, () => this.state(at) === Riddle.LauschtVor && sim.setBlock(...at, RIDDLE[Riddle.Lauschstein]));
  }

  /** Ein Spieler berührt Echostein `i`. */
  private answer(p: PlayerState, x: number, y: number, z: number, i: number): void {
    const { sim } = this;
    const site = this.site('echotempel', x, z);
    const at = site ? ruinAt(site, ...TEMPLE_LISTENER) : null;
    const key = at ? posKey(...at) : -1;
    const song = this.songs.get(key);
    if (song && sim.tickCount < song.until) return; // Erst zuhören
    this.ring(x, y, z);
    if (!site || !at) return;
    if (!song) return this.tell(p, 'Der Stein klingt nach. In der Mitte des Tempels scheint jemand zuzuhören.');
    const notes = echoSong(site.seed, song.round);
    if (notes[song.at] !== i) {
      song.at = 0;
      song.until = sim.tickCount + 34;
      sim.sound('fizz', at[0] + 0.5, at[1] + 1, at[2] + 0.5);
      sim.particles('smoke', at[0] + 0.5, at[1] + 1.1, at[2] + 0.5, 8);
      this.later(34, () => this.play(key));
      return sim.notice(p, 'Das war ein anderer Ton. Hör noch einmal zu.');
    }
    if (++song.at < notes.length) return;
    sim.particles('growth', at[0] + 0.5, at[1] + 1.2, at[2] + 0.5, 14);
    if (++song.round < ECHO_LENGTHS.length) {
      song.at = 0;
      song.until = sim.tickCount + 32;
      this.later(12, () => sim.sound('chime', at[0] + 0.5, at[1] + 1, at[2] + 0.5));
      this.later(32, () => this.play(key));
      return this.shout(at, song.round === 1 ? 'Richtig! Der Stein kennt noch zwei Lieder.' : 'Richtig! Noch ein letztes Lied.');
    }
    this.songs.delete(key);
    sim.setBlock(...at, RIDDLE[Riddle.LauschGeloest]);
    this.later(16, () => this.openTemple(p, site));
  }

  private openTemple(p: PlayerState, site: RuinSite): void {
    const { sim } = this;
    for (const q of this.stones(site)) {
      const s = this.state(q);
      if (s < Riddle.Echo || s >= Riddle.Lauschstein) continue;
      this.glowing.delete(posKey(...q));
      sim.setBlock(...q, RIDDLE[Riddle.Klang + ((s - Riddle.Echo) % 5)]);
    }
    for (const n of TEMPLE_NICHE) {
      const q = ruinAt(site, ...n);
      const id = sim.world.getBlockOrUnloaded(...q);
      if (!TEMPLE_WALLS.has(id) || id === AIR) continue;
      sim.setBlock(...q, AIR);
      sim.particles('break', q[0] + 0.5, q[1] + 0.5, q[2] + 0.5, 8, id);
    }
    const chest = ruinAt(site, ...TEMPLE_CHEST);
    for (const u of [-1, 1]) {
      const q = ruinAt(site, u, 1, TEMPLE_CHEST[2]);
      if (sim.world.getBlockOrUnloaded(...q) === AIR) sim.setBlock(...q, LANTERN);
    }
    sim.sound('stomp', chest[0] + 0.5, chest[1], chest[2] + 0.5);
    this.treasure(p, chest, SINGING_BOWL);
    this.shout(chest, 'Die Rückwand des Tempels gleitet auf. Dahinter schimmert etwas.', 'echotempel');
  }

  // -------------------------------------------------------------------------

  /** Stellt die Schatztruhe hin. Steht dort schon etwas anderes, liegt wenigstens das Fundstück bereit. */
  private treasure(p: PlayerState, at: Pos, relic: number): void {
    const { sim } = this;
    if (sim.world.getBlockOrUnloaded(...at) === AIR) sim.setBlock(...at, LOOT_CHEST);
    else sim.spawnItem({ id: relic, count: 1 }, p.x, p.y + 1, p.z);
    sim.particles('rune', at[0] + 0.5, at[1] + 0.8, at[2] + 0.5, 24);
    sim.sound('levelUp', at[0] + 0.5, at[1] + 0.5, at[2] + 0.5);
  }

  /** Allen in der Nähe etwas mitteilen: Rätsel löst man auch gemeinsam. */
  private shout(at: Pos, text: string, goal?: string): void {
    for (const q of this.sim.players.values()) {
      if (Math.hypot(q.x - at[0], q.y - at[1], q.z - at[2]) > NEAR) continue;
      this.sim.notice(q, text);
      if (goal) this.sim.goal(q, goal);
    }
  }

  tick(): void {
    const now = this.sim.tickCount;
    if (this.queue.length) {
      const due = this.queue.filter((e) => e.at <= now);
      if (due.length) {
        this.queue = this.queue.filter((e) => e.at > now);
        for (const e of due) e.run();
      }
    }
    for (const [k, g] of this.glowing) {
      if (g.until > now) continue;
      this.glowing.delete(k);
      this.hush(g.x, g.y, g.z);
    }
  }
}
