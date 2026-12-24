/**
 * Himmelsereignisse: Sternschnuppennacht, Nebelmorgen und Sandsturm.
 * Der Fahrplan folgt allein aus Seed und Uhrzeit. So sehen alle Spieler dasselbe, und es gibt nichts zu speichern.
 */
import { Biome, isDry, isSandy, isSnowy } from '../gen/biomes';
import { inRim } from '../gen/rim';
import { MobType } from '../mobs/registry';
import type { Mob } from '../mobs/Mob';
import { AIR, CLAY, defs, DIRT, GRASS, GRAVEL, SAND, SNOWY_GRASS, STONE, Shape } from '../registry/blocks';
import { ASH, BASALT, FIND_SPOT, SINTER, STAR_ROCK } from '../registry/blocksNacht';
import { isLeaves } from '../registry/mining';
import { hashInts } from '../util/hash';
import type { PlayerState } from './PlayerState';
import type { Sim } from './Sim';

/** Stärke der Ereignisse von 0 bis 1 (weich ein- und ausgeblendet). */
export interface Sky {
  meteors: number;
  fog: number;
  storm: number;
  aurora: number;
}
export const CALM: Readonly<Sky> = { meteors: 0, fog: 0, storm: 0, aurora: 0 };

const bump = (t: number, from: number, to: number, soft: number): number => Math.max(0, Math.min(1, Math.min(t - from, to - t) / soft));

/** Fahrplan: Was ist um diese Zeit los? Tag 0 beginnt mit dem ersten Sonnenaufgang. */
export function skyAt(seed: number, time: number, dayLength: number): Sky {
  const t = time / dayLength;
  const day = Math.floor(t);
  const f = t - day;
  const chance = (d: number, salt: number, n: number): boolean => hashInts(seed, d, salt) % n === 0;
  // Nebel liegt rund um den Sonnenaufgang, also über der Tagesgrenze
  const morning = Math.round(t);
  const fog = morning > 0 && chance(morning, 7101, 4) ? bump(t - morning, -0.06, 0.12, 0.025) : 0;
  return {
    fog,
    storm: chance(day, 7102, 3) ? bump(f, 0.24, 0.45, 0.02) : 0,
    // Die zweite Nacht einer Welt ist immer eine Sternschnuppennacht
    meteors: day === 1 || (day > 1 && chance(day, 7103, 6)) ? bump(f, 0.56, 0.92, 0.02) : 0,
    aurora: chance(day, 7104, 2) ? bump(f, 0.55, 0.94, 0.04) : 0,
  };
}

/** Windrichtung des Sandsturms an diesem Tag (Einheitsvektor). */
export function windAt(seed: number, time: number, dayLength: number): [number, number] {
  const a = ((hashInts(seed, Math.floor(time / dayLength), 7105) % 360) / 180) * Math.PI;
  return [Math.cos(a), Math.sin(a)];
}

/** Flugzeit eines Brockens von der Ankündigung bis zum Einschlag (Ticks). */
export const FALL_TICKS = 50;
/** So lange steht nach dem Regen ein Regenbogen am Himmel (Ticks). */
export const RAINBOW_TICKS = 1200;

const GROUND = new Set<number>([GRASS, SNOWY_GRASS, DIRT, SAND, GRAVEL, STONE, CLAY, ASH, BASALT, SINTER[0]]);
/** Gewachsenes: darf im Krater verschwinden, Gebautes nicht. */
const wild = (id: number): boolean => id === AIR || GROUND.has(id) || isLeaves(id) || (defs[id].shape === Shape.Cross && defs[id].kind !== 'crop' && defs[id].kind !== 'sapling');

interface Strike {
  x: number;
  y: number;
  z: number;
  ticks: number;
}

export class SkyEvents {
  /** Aus in Tagesaufgabe und Benchmark. */
  enabled = true;
  now: Sky = { ...CALM };
  /** Erzwingt Werte (Tests). */
  force: Partial<Sky> | null = null;
  private rainbowUntil = 0;
  private nextStrike = 200;
  private readonly strikes: Strike[] = [];
  /** Spieler → Morgen, an dem ihm schon ein Irrlicht erschienen ist. */
  private readonly led = new Map<number, number>();

  constructor(private readonly sim: Sim) {}

  tick(): void {
    if (!this.enabled) return;
    if (this.sim.tickCount % 20 === 0) this.update();
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      if (--this.strikes[i].ticks > 0) continue;
      this.land(this.strikes[i]);
      this.strikes.splice(i, 1);
    }
  }

  /** Nach dem Regen: Regenbogen, solange es hell ist. */
  cleared(): void {
    if (!this.sim.isNight()) this.rainbowUntil = this.sim.time + RAINBOW_TICKS;
  }

  get rainbow(): boolean {
    return this.sim.time < this.rainbowUntil;
  }

  private update(): void {
    const { sim } = this;
    const old = this.now;
    this.now = this.force ? { ...CALM, ...this.force } : skyAt(sim.seed, sim.time, sim.dayLengthTicks);
    const { meteors, fog, storm, aurora } = this.now;
    // Sternschnuppen brauchen einen klaren Himmel
    if (meteors > 0 && sim.weather) sim.setWeather(0);
    const starts = (k: keyof Sky): boolean => old[k] < 0.4 && this.now[k] >= 0.4;
    for (const p of sim.players.values()) {
      if (p.dead || inRim(p.x) || !this.outdoors(p)) continue;
      const biome = sim.biomeAt(Math.floor(p.x), Math.floor(p.z));
      const dry = biome !== null && isDry(biome);
      const sandy = biome !== null && isSandy(biome);
      const snowy = biome !== null && isSnowy(biome, p.y);
      if (starts('meteors')) sim.notice(p, 'Heute Nacht fallen Sterne vom Himmel. Achte auf die Einschläge!');
      if (starts('fog')) sim.notice(p, 'Dichter Nebel liegt über dem Land. Irgendwo flackert ein Licht …');
      if (starts('storm') && sandy) sim.notice(p, 'Ein Sandsturm zieht auf. Er deckt zu und legt frei.');
      const see = (id: string, ok: boolean): void => {
        if (ok) sim.codex.find(p, `h:${id}`);
      };
      see('regen', sim.weather === 1 && !dry && !snowy);
      see('schnee', sim.weather > 0 && snowy);
      see('gewitter', sim.weather === 2 && !dry);
      see('regenbogen', this.rainbow && !dry && !snowy);
      see('nebel', fog > 0.6);
      see('sandsturm', storm > 0.6 && sandy);
      see('sternschnuppen', meteors > 0.6);
      see('polarlicht', aurora > 0.6 && snowy && sim.weather === 0);
      see('vollmond', sim.isNight() && sim.weather === 0 && Math.floor(sim.time / sim.dayLengthTicks) % 8 === 0);
      if (fog > 0.5) this.wisp(p);
      if (storm > 0.5 && biome === Biome.Desert) this.drift(p);
    }
    if (meteors > 0.5) this.shower();
  }

  private outdoors(p: PlayerState): boolean {
    return this.sim.world.getLight(Math.floor(p.x), Math.floor(p.y + 1), Math.floor(p.z)) >> 4 >= 13;
  }

  /** Höhe des obersten Bodens, wenn dort nur Gewachsenes steht; sonst −1. */
  private ground(x: number, z: number): number {
    const { world, mobs } = this.sim;
    let y = mobs.surface(x, z);
    while (y > 0 && isLeaves(world.getBlock(x, y, z))) y--;
    return y > 0 && GROUND.has(world.getBlock(x, y, z)) && wild(world.getBlock(x, y + 1, z)) ? y : -1;
  }

  /** Naturbelassener Fleck ohne Bauwerke, Wasser und Baumstämme. */
  private untouched(x: number, y: number, z: number, r: number): boolean {
    const { world } = this.sim;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) for (let dy = -2; dy <= 3; dy++) if (!wild(world.getBlock(x + dx, y + dy, z + dz))) return false;
    return true;
  }

  // --- Sternschnuppen ------------------------------------------------------

  private shower(): void {
    const { sim } = this;
    if ((this.nextStrike -= 20) > 0) return;
    this.nextStrike = 420 + sim.rand(560);
    const list = [...sim.players.values()].filter((p) => !p.dead && !inRim(p.x) && this.outdoors(p));
    if (list.length) this.aim(list[sim.rand(list.length)]);
  }

  /** Lässt einen Brocken in Sichtweite eines Spielers fallen. */
  aim(p: { x: number; z: number }): boolean {
    const { sim } = this;
    for (let i = 0; i < 16; i++) {
      const a = sim.random() * Math.PI * 2;
      const r = 20 + sim.random() * 34;
      const [x, z] = [Math.floor(p.x + Math.cos(a) * r), Math.floor(p.z + Math.sin(a) * r)];
      const y = this.ground(x, z);
      if (y < 0 || !this.untouched(x, y, z, 3)) continue;
      if ([...sim.players.values()].some((q) => Math.hypot(q.x - x, q.z - z) < 12)) continue;
      const b = sim.random() * Math.PI * 2;
      this.strikes.push({ x, y, z, ticks: FALL_TICKS });
      sim.emit({ t: 'star', x: x + 0.5, y: y + 1, z: z + 0.5, dx: Math.cos(b), dz: Math.sin(b), ticks: FALL_TICKS });
      return true;
    }
    return false;
  }

  private land(s: Strike): void {
    const { sim } = this;
    const { x, y, z } = s;
    if (!sim.world.hasColumn(x >> 4, z >> 4)) return;
    sim.emit({ t: 'explosion', x: x + 0.5, y: y + 1, z: z + 0.5, power: 2 });
    sim.sound('explosion', x + 0.5, y + 1, z + 0.5);
    sim.noise(x + 0.5, y + 1, z + 0.5, 30);
    // Inzwischen gebaut? Dann verglüht der Brocken knapp darüber
    if (!this.untouched(x, y, z, 2)) return;
    let floor = y + 1;
    if (sim.rules.blastBlocks) {
      floor = y - 1;
      for (let dz = -3; dz <= 3; dz++)
        for (let dx = -3; dx <= 3; dx++) {
          const d = Math.hypot(dx, dz) + sim.random() * 0.5;
          const deep = d < 1.5 ? 2 : d < 2.4 ? 1 : 0;
          for (let dy = 2; dy > -deep; dy--) if (deep || defs[sim.world.getBlock(x + dx, y + dy, z + dz)].shape === Shape.Cross) if (wild(sim.world.getBlock(x + dx, y + dy, z + dz))) sim.setBlock(x + dx, y + dy, z + dz, AIR);
          // Angesengter Boden rund um den Brocken
          if (deep === 1 && sim.random() < 0.7 && GROUND.has(sim.world.getBlock(x + dx, y - 1, z + dz))) sim.setBlock(x + dx, y - 1, z + dz, GRAVEL);
        }
    }
    sim.setBlock(x, floor, z, STAR_ROCK[0]);
    if (sim.random() < 0.6) sim.setBlock(x + (sim.random() < 0.5 ? 1 : -1), floor, z, STAR_ROCK[0]);
    if (sim.random() < 0.35) sim.setBlock(x, floor, z + (sim.random() < 0.5 ? 1 : -1), STAR_ROCK[0]);
    for (const p of sim.players.values()) {
      const d = Math.hypot(p.x - x - 0.5, p.y - y, p.z - z - 0.5);
      if (d < 4.5) sim.hurtPlayer(p, 7 * (1 - d / 5), 'explosion');
    }
  }

  // --- Nebel: Irrlicht -----------------------------------------------------

  /** Jedem Spieler erscheint an einem Nebelmorgen höchstens ein Irrlicht. */
  private wisp(p: PlayerState): void {
    const { sim } = this;
    const morning = Math.round(sim.time / sim.dayLengthTicks);
    if (this.led.get(p.id) === morning || sim.rand(8) !== 0) return;
    const a = sim.random() * Math.PI * 2;
    const spot = (angle: number, r: number): [number, number, number] | null => {
      const [x, z] = [Math.floor(p.x + Math.cos(angle) * r), Math.floor(p.z + Math.sin(angle) * r)];
      const y = this.ground(x, z);
      return y < 0 ? null : [x, y, z];
    };
    const from = spot(a, 9 + sim.random() * 5);
    const goal = spot(a + (sim.random() - 0.5) * 1.1, 42 + sim.random() * 22);
    if (!from || !goal || Math.abs(from[1] - p.y) > 7 || !this.untouched(...goal, 1)) return;
    this.led.set(p.id, morning);
    sim.mobs.add(MobType.Irrlicht, from[0] + 0.5, from[1] + 2.4, from[2] + 0.5, { home: goal, owner: p.id });
    sim.sound('wisp', from[0] + 0.5, from[1] + 2.4, from[2] + 0.5);
  }

  /** Das Irrlicht ist am Ziel: Es zeigt, wo etwas vergraben liegt. */
  reveal(m: Mob): void {
    const { sim } = this;
    sim.mobs.list.delete(m.id);
    const [x, y, z] = m.home!;
    sim.particles('rune', x + 0.5, y + 1.6, z + 0.5, 24);
    sim.sound('wisp', x + 0.5, y + 1.5, z + 0.5, undefined, 1.5);
    if (!this.untouched(x, y, z, 1)) return;
    if (sim.world.getBlock(x, y + 1, z) !== AIR) sim.setBlock(x, y + 1, z, AIR);
    sim.setBlock(x, y, z, FIND_SPOT[0]);
    for (const p of sim.players.values()) if (Math.hypot(p.x - x, p.z - z) < 14) sim.goal(p, 'irrlicht');
  }

  // --- Sandsturm -----------------------------------------------------------

  private drift(p: PlayerState): void {
    const { sim } = this;
    if (sim.rand(14) !== 0) return;
    const a = sim.random() * Math.PI * 2;
    const r = 5 + sim.random() * 9;
    const [x, z] = [Math.floor(p.x + Math.cos(a) * r), Math.floor(p.z + Math.sin(a) * r)];
    const y = this.ground(x, z);
    if (y < 0 || sim.world.getBlock(x, y, z) !== SAND || sim.world.getBlock(x, y + 1, z) !== AIR) return;
    // Nicht mehr als ein paar auf einmal
    let near = 0;
    for (let dz = -12; dz <= 12; dz++) for (let dx = -12; dx <= 12; dx++) for (let dy = -3; dy <= 4; dy++) if (sim.world.getBlock(x + dx, y + dy, z + dz) === FIND_SPOT[1]) near++;
    if (near < 4) sim.setBlock(x, y + 1, z, FIND_SPOT[1]);
  }
}
