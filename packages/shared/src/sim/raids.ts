/**
 * Nachtansturm: In manchen Nächten greifen Gegner ein Dorf an, in dem man bekannt ist. Sie wollen zum Dorfstein.
 * Solange sie bei ihm stehen, schwindet der Mut des Dorfes. Drei Wellen lang halten – oder bis zum Morgen.
 */
import { MobType } from '../mobs/registry';
import type { Mob } from '../mobs/Mob';
import { canStand } from '../mobs/pathfind';
import { FLUID_KIND } from '../registry/blocks';
import { GOLD_COIN, RUNE_CRYSTAL } from '../registry/items';
import { hashInts } from '../util/hash';
import { STANDING_FROM, villageName } from './orders';
import type { PlayerState } from './PlayerState';
import type { Sim } from './Sim';

export type RaidPhase = 'warnung' | 'welle' | 'pause';

export interface Raid {
  key: string;
  x: number;
  y: number;
  z: number;
  name: string;
  wave: number;
  phase: RaidPhase;
  /** Verbleibende Ticks der Phase. */
  timer: number;
  /** Mut des Dorfes, 0–100. */
  courage: number;
  /** Himmelsrichtung des Angriffs (Bogenmass). */
  dir: number;
  /** Wer mitgeholfen hat. */
  helpers: Set<number>;
  /** Ticks, seit niemand mehr in der Nähe ist. */
  alone: number;
}

export interface RaidView {
  village: string;
  phase: RaidPhase;
  wave: number;
  waves: number;
  left: number;
  courage: number;
  seconds: number;
}

/** Zusammensetzung der Wellen bei normaler Schwierigkeit für eine Person. */
const WAVES: readonly (readonly [MobType, number][])[] = [
  [
    [MobType.Moderling, 4],
    [MobType.Krabbler, 2],
  ],
  [
    [MobType.Moderling, 2],
    [MobType.Dornling, 2],
    [MobType.Schattling, 4],
  ],
  [
    [MobType.Moderling, 2],
    [MobType.Schattling, 3],
    [MobType.Dornling, 1],
    [MobType.Nachtvogt, 1],
  ],
];
const STRENGTH = [0, 0.7, 1, 1.35];
const NEAR = 48;
const WARN_TICKS = 200;
const PAUSE_TICKS = 180;
/** Nach dieser Zeit kommt die nächste Welle auch dann, wenn noch jemand übrig ist. */
const WAVE_TICKS = 2400;
const COMPASS = ['Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten', 'Norden', 'Nordosten'];

/** Greift in dieser Nacht jemand dieses Dorf an? (rund jede fünfte Nacht, frühestens in der dritten) */
export const raidNight = (seed: number, x: number, z: number, day: number): boolean => day >= 2 && hashInts(seed, x, z, day, 6151) % 5 === 0;

/** Mut, den ein Angreifer am Stein pro Sekunde kostet; zusammen höchstens `DRAIN_MAX`. */
const drain = (m: Mob): number => (m.def.type === MobType.Schattling ? 0.7 : m.def.type === MobType.Nachtvogt ? 1.4 : 0.4);
const DRAIN_MAX = 3.2;

export class Raids {
  enabled = true;
  active: Raid | null = null;
  /** Dorf → Tag, an dem zuletzt gewarnt bzw. angegriffen wurde. */
  private readonly warned = new Map<string, number>();
  private readonly fought = new Map<string, number>();
  private readonly shown = new Map<number, string>();

  constructor(private readonly sim: Sim) {}

  tick(): void {
    const { sim } = this;
    if (!this.enabled || sim.tickCount % 10) return;
    if (this.active) this.run(this.active);
    else if (sim.tickCount % 100 === 0) this.watch();
    this.show();
  }

  private people(x: number, z: number, range: number): PlayerState[] {
    return [...this.sim.players.values()].filter((p) => !p.dead && p.mode !== 'creative' && Math.hypot(p.x - x, p.z - z) < range);
  }

  /** Abends warnen, nachts angreifen. */
  private watch(): void {
    const { sim } = this;
    if (sim.rules.difficulty === 0) return;
    const day = Math.floor(sim.time / sim.dayLengthTicks);
    const f = sim.dayFraction();
    if (f < 0.36 || f > 0.78) return;
    for (const [x, y, z] of sim.villageStones()) {
      const key = `${x},${z}`;
      if (!raidNight(sim.seed, x, z, day) || this.fought.get(key) === day) continue;
      const known = this.people(x, z, NEAR).filter((p) => (p.fame.get(key) ?? 0) >= STANDING_FROM[1]);
      if (!known.length) continue;
      if (f < 0.5) {
        if (this.warned.get(key) === day) continue;
        this.warned.set(key, day);
        sim.sound('bell', x + 0.5, y + 3, z + 0.5);
        for (const p of known) sim.notice(p, `Die Siedler von ${villageName(sim.seed, x, z)} verriegeln ihre Türen. Heute Nacht kommt ein Ansturm. Schütze den Dorfstein!`);
      } else if (sim.isNight()) {
        this.begin(x, y, z);
        return;
      }
    }
  }

  begin(x: number, y: number, z: number): void {
    const { sim } = this;
    const key = `${x},${z}`;
    this.fought.set(key, Math.floor(sim.time / sim.dayLengthTicks));
    const dir = sim.random() * Math.PI * 2;
    this.active = { key, x, y, z, name: villageName(sim.seed, x, z), wave: 0, phase: 'warnung', timer: WARN_TICKS, courage: 100, dir, helpers: new Set(), alone: 0 };
    sim.sound('bell', x + 0.5, y + 3, z + 0.5);
    const from = COMPASS[Math.round(dir / (Math.PI / 4)) & 7];
    for (const p of this.people(x, z, NEAR)) sim.notice(p, `Nachtansturm auf ${this.active.name}! Sie kommen aus dem ${from}.`);
    this.hide(WARN_TICKS + WAVE_TICKS);
  }

  /** Siedler laufen nach Hause und bleiben dort. */
  private hide(ticks: number): void {
    const r = this.active!;
    for (const m of this.sim.mobs.list.values()) if (m.def.type === MobType.Siedler && Math.hypot(m.x - r.x, m.z - r.z) < NEAR + 16) m.panic = Math.max(m.panic, ticks);
  }

  private raiders(): Mob[] {
    return [...this.sim.mobs.list.values()].filter((m) => m.raid && m.dying === 0);
  }

  private run(r: Raid): void {
    const { sim } = this;
    const here = this.people(r.x, r.z, NEAR + 16);
    for (const p of here) r.helpers.add(p.id);
    r.alone = here.length ? 0 : r.alone + 10;
    if (r.alone > 900 || sim.rules.difficulty === 0) return this.stop(null);
    r.timer -= 10;
    if (sim.tickCount % 40 === 0 && r.phase !== 'welle' && r.timer > 20) sim.sound('bell', r.x + 0.5, r.y + 3, r.z + 0.5);
    if (r.phase !== 'welle') {
      if (r.timer <= 0) this.spawn(r);
      return;
    }
    const foes = this.raiders();
    if (sim.tickCount % 20 === 0) {
      // Wer beim Stein steht, macht den Siedlern Angst
      const n = foes.filter((m) => Math.hypot(m.x - r.x - 0.5, m.z - r.z - 0.5) < 4.5 && Math.abs(m.y - r.y) < 5).reduce((a, m) => a + drain(m), 0);
      if (n) {
        r.courage = Math.max(0, r.courage - Math.min(DRAIN_MAX, n) * STRENGTH[sim.rules.difficulty]);
        sim.particles('smoke', r.x + 0.5, r.y + 1.3, r.z + 0.5, 4 + n);
        if (sim.tickCount % 60 === 0) sim.sound('bell', r.x + 0.5, r.y + 1, r.z + 0.5, undefined, 0.7);
      }
      if (r.courage <= 0) return this.stop(false);
      // Nachzügler verraten sich
      if (foes.length <= 2 && sim.tickCount % 80 === 0) for (const m of foes) sim.particles('rune', m.x, m.y + m.height + 0.4, m.z, 8);
    }
    if (!sim.isNight()) {
      for (const p of here) sim.notice(p, 'Das erste Licht! Die Angreifer fliehen.');
      return this.stop(true);
    }
    if (foes.length && r.timer > 0) return;
    if (r.wave >= WAVES.length) {
      if (!foes.length) this.stop(true);
      return;
    }
    r.phase = 'pause';
    r.timer = PAUSE_TICKS;
    r.courage = Math.min(100, r.courage + 20);
    sim.sound('order', r.x + 0.5, r.y + 1, r.z + 0.5);
    for (const p of here) sim.notice(p, r.wave === WAVES.length - 1 ? 'Diese Welle ist überstanden. Aus der Ferne ertönt ein Horn …' : 'Diese Welle ist überstanden. Atme durch, es kommen mehr.');
  }

  private spawn(r: Raid): void {
    const { sim } = this;
    r.wave++;
    r.phase = 'welle';
    r.timer = WAVE_TICKS;
    const crowd = 1 + 0.4 * Math.max(0, this.people(r.x, r.z, NEAR + 16).length - 1);
    let n = 0;
    for (const [type, count] of WAVES[r.wave - 1]) {
      const many = type === MobType.Nachtvogt ? 1 : Math.max(1, Math.round(count * STRENGTH[sim.rules.difficulty] * crowd));
      for (let i = 0; i < many; i++) if (this.place(r, type)) n++;
    }
    if (r.wave > 1) r.dir += (sim.random() - 0.5) * 2;
    if (r.wave === WAVES.length) sim.sound('horn', r.x + 0.5, r.y + 2, r.z + 0.5);
    this.hide(WAVE_TICKS);
    // Nirgends Platz (Insel, Mauerring bis zum Horizont): Die Welle fällt aus
    if (!n) r.timer = 0;
  }

  private place(r: Raid, type: MobType): boolean {
    const { sim } = this;
    for (let i = 0; i < 28; i++) {
      const a = r.dir + (sim.random() - 0.5) * (i < 14 ? 1 : 6.2);
      const d = 26 + sim.random() * 12;
      const [x, z] = [Math.floor(r.x + Math.cos(a) * d), Math.floor(r.z + Math.sin(a) * d)];
      const y = sim.mobs.surface(x, z) + 1;
      if (y < 1 || Math.abs(y - r.y) > 16 || FLUID_KIND[sim.world.getBlock(x, y, z)] || !canStand(sim.world, x, y, z, type === MobType.Nachtvogt ? 3 : 2)) continue;
      if ([...sim.players.values()].some((p) => Math.hypot(p.x - x, p.z - z) < 9)) continue;
      sim.mobs.add(type, x + 0.5, y, z + 0.5, { raid: true });
      sim.particles('smoke', x + 0.5, y + 0.8, z + 0.5, 8);
      return true;
    }
    return false;
  }

  /** Ende: gewonnen, verloren oder (null) weil niemand mehr da ist. */
  private stop(won: boolean | null): void {
    const { sim } = this;
    const r = this.active!;
    this.active = null;
    for (const m of this.raiders()) {
      m.raid = false;
      if (won === null) continue;
      sim.particles('smoke', m.x, m.y + m.height / 2, m.z, 10);
      sim.mobs.list.delete(m.id);
    }
    const settlers = [...sim.mobs.list.values()].filter((m) => m.def.type === MobType.Siedler && Math.hypot(m.x - r.x, m.z - r.z) < NEAR + 16);
    for (const m of settlers) {
      m.panic = won ? 0 : won === false ? 2400 : 100;
      if (won) sim.particles('heart', m.x, m.y + 2, m.z, 4);
    }
    if (won === null) return;
    for (const id of r.helpers) {
      const p = sim.players.get(id);
      if (!p || Math.hypot(p.x - r.x, p.z - r.z) > NEAR * 2) continue;
      if (!won) {
        sim.notice(p, `Der Dorfstein von ${r.name} ist verstummt. Die Angreifer ziehen mit der Beute ab. Beim nächsten Mal!`);
        sim.orders.praise(p, r.key, -2);
        continue;
      }
      const cleared = r.wave >= WAVES.length;
      const coins = (cleared ? 10 : 5) + Math.round((r.courage / 100) * 6) + sim.rules.difficulty * 2;
      for (const s of [{ id: GOLD_COIN, count: coins }, ...(cleared ? [{ id: RUNE_CRYSTAL, count: 4 }] : [])]) {
        const rest = p.inventory.add(s);
        if (rest) sim.throwItem(p, rest);
      }
      p.dirty = true;
      sim.dropXp(cleared ? 40 : 15, p.x, p.y + 0.6, p.z);
      sim.notice(p, `${r.name} ist gerettet! Die Siedler danken dir mit ${coins} Goldmünzen.`);
      sim.orders.praise(p, r.key, cleared ? 6 : 3);
      sim.goal(p, 'ansturm');
    }
    if (won) for (let i = 0; i < 3; i++) sim.sound('levelUp', r.x + 0.5, r.y + 2, r.z + 0.5, undefined, 0.8 + i * 0.2);
  }

  /** Horn des Nachtvogts: vertreibt Gegner – oder ruft nachts im Dorf den Ansturm herbei. */
  blow(p: PlayerState): void {
    const { sim } = this;
    const wait = p.hornAt + 1200 - sim.tickCount;
    if (wait > 0) return sim.notice(p, `Dir fehlt noch die Luft. Warte ${Math.ceil(wait / 20)} Sekunden.`);
    p.hornAt = sim.tickCount;
    sim.emit({ t: 'cooldown', item: p.heldId() ?? 0, ticks: 1200 }, p.id);
    sim.sound('horn', p.x, p.y + 1.6, p.z);
    sim.noise(p.x, p.y, p.z, 40, p.id);
    if (!this.active && this.enabled && sim.isNight() && sim.rules.difficulty > 0)
      for (const [x, y, z] of sim.villageStones())
        if (Math.hypot(p.x - x, p.z - z) < 40) {
          this.begin(x, y, z);
          return;
        }
    let n = 0;
    for (const m of sim.mobs.list.values()) {
      if (!m.def.hostile || m.dying > 0 || m.def.brain === 'motte' || m.def.brain === 'koloss' || m.def.brain === 'vogt' || Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z) > 18) continue;
      m.panic = 140;
      m.lastPlayer = p.id;
      m.target = 0;
      m.path = null;
      n++;
    }
    if (n) sim.notice(p, n === 1 ? 'Ein Gegner ergreift die Flucht.' : `${n} Gegner ergreifen die Flucht.`);
  }

  private view(): RaidView | null {
    const r = this.active;
    if (!r) return null;
    return { village: r.name, phase: r.phase, wave: r.wave, waves: WAVES.length, left: r.phase === 'welle' ? this.raiders().length : 0, courage: Math.round(r.courage), seconds: r.phase === 'welle' ? 0 : Math.ceil(r.timer / 20) };
  }

  /** Anzeige nur für Leute in der Umgebung. */
  private show(): void {
    const { sim } = this;
    if (!this.active && !this.shown.size) return;
    const v = this.view();
    for (const p of sim.players.values()) {
      const r = this.active;
      const near = v && r && Math.hypot(p.x - r.x, p.z - r.z) < NEAR * 2 ? v : null;
      const key = near ? JSON.stringify(near) : '';
      if ((this.shown.get(p.id) ?? '') === key) continue;
      if (key) this.shown.set(p.id, key);
      else this.shown.delete(p.id);
      sim.emit({ t: 'raid', raid: near }, p.id);
    }
    for (const id of this.shown.keys()) if (!sim.players.has(id)) this.shown.delete(id);
  }
}
