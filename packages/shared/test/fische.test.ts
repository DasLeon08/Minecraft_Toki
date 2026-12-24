import { describe, expect, it } from 'vitest';
import { Biome } from '../src/gen/biomes';
import { AIR, STONE, WATER } from '../src/registry/blocks';
import { FISHING_ROD, getItem, RAW_SILBERLING } from '../src/registry/items';
import { PROFESSIONS, tradesFor } from '../src/mobs/trades';
import { CODEX } from '../src/sim/codexEntries';
import { ingredientOf } from '../src/sim/cooking';
import { FISHES, pickFish, type FishingSpot } from '../src/sim/fish';
import type { ServerEvent } from '../src/sim/protocol';
import { smeltResult } from '../src/sim/recipes';
import { Sim } from '../src/sim/Sim';
import { Rng } from '../src/util/hash';
import { makeWorld } from './helpers';

const spot = (biome: Biome, day: number, weather = 0, cave = false): FishingSpot => ({ biome, day, weather, cave });
const kinds = (s: FishingSpot, n = 600): Set<string> => {
  const rng = new Rng(3);
  return new Set(Array.from({ length: n }, () => pickFish(s, () => rng.next(), 0.5).fish.id));
};

describe('Fischarten', () => {
  it('jede Art ist irgendwo zu fangen, hat Item, Bucheintrag, lässt sich braten und kochen', () => {
    const seen = new Set<string>();
    for (const b of Object.values(Biome).filter((x): x is Biome => typeof x === 'number'))
      for (let d = 0; d < 1; d += 0.02) for (const w of [0, 1, 2]) for (const cave of [false, true]) for (const f of FISHES) if (f.fits(spot(b, d, w, cave))) seen.add(f.id);
    for (const f of FISHES) {
      expect(seen.has(f.id), f.id).toBe(true);
      expect(getItem(f.item)?.food, f.id).toBeDefined();
      expect(CODEX.some((e) => e.fish === f.id && e.id === `f:${f.id}`), f.id).toBe(true);
      expect(smeltResult(f.item), f.id).not.toBeNull();
      expect(ingredientOf(f.item)?.taste, f.id).toBe('fisch');
    }
  });

  it('Ort, Zeit und Wetter entscheiden', () => {
    expect(kinds(spot(Biome.Ocean, 0.75, 0)).has('tiefenaal')).toBe(true);
    expect(kinds(spot(Biome.Ocean, 0.25, 0)).has('tiefenaal')).toBe(false);
    expect(kinds(spot(Biome.Ocean, 0.25, 2)).has('sturmmakrele')).toBe(true);
    expect(kinds(spot(Biome.Ocean, 0.25, 1)).has('sturmmakrele')).toBe(false);
    expect(kinds(spot(Biome.Swamp, 0.75)).has('schlammwels')).toBe(true);
    expect(kinds(spot(Biome.Plains, 0.75, 0)).has('mondkarpfen')).toBe(true);
    expect(kinds(spot(Biome.Plains, 0.75, 1)).has('mondkarpfen')).toBe(false);
    expect([...kinds(spot(Biome.Plains, 0.25, 0, true))]).toEqual(['blindling']);
    // Ohne passende Art beisst immer noch der Silberling
    expect(kinds(spot(Biome.Rim, 0.2)).size).toBeGreaterThan(0);
  });

  it('der Bartkönig ist sehr selten und beisst nur bei Sonnenaufgang', () => {
    const rng = new Rng(11);
    let n = 0;
    for (let i = 0; i < 6000; i++) if (pickFish(spot(Biome.River, 0.01), () => rng.next(), 1).fish.id === 'bartkoenig') n++;
    expect(n).toBeGreaterThan(20);
    expect(n).toBeLessThan(240);
    expect(kinds(spot(Biome.River, 0.3), 3000).has('bartkoenig')).toBe(false);
  });

  it('schnell anhauen bringt grössere Fische, nie ausserhalb der Grenzen', () => {
    const mean = (quick: number): number => {
      const rng = new Rng(5);
      let sum = 0;
      for (let i = 0; i < 1500; i++) {
        const c = pickFish(spot(Biome.Snowfields, 0.2), () => rng.next(), quick);
        expect(c.cm).toBeGreaterThanOrEqual(c.fish.size[0]);
        expect(c.cm).toBeLessThanOrEqual(c.fish.size[1]);
        sum += (c.cm - c.fish.size[0]) / (c.fish.size[1] - c.fish.size[0]);
      }
      return sum / 1500;
    };
    expect(mean(1)).toBeGreaterThan(mean(0) + 0.08);
  });

  it('Fang: Rekord, Meldung, Buch und Speichern', () => {
    const { world, light } = makeWorld(2, (_x, y) => (y < 55 ? STONE : y < 60 ? WATER : AIR));
    const s = new Sim({ world, light, time: 6000, dayLengthTicks: 24000 });
    s.mobs.spawning = false;
    const p = s.addPlayer(1, 'survival');
    [p.x, p.y, p.z, p.pitch] = [0.5, 60, 0.5, -0.5];
    p.inventory.main.slots[0] = { id: FISHING_ROD, count: 1 };
    const got: Extract<ServerEvent, { t: 'catch' }>[] = [];
    s.onEvent((e) => {
      if (e.t === 'catch') got.push(e);
    });
    for (let n = 0; n < 60 && got.length < 12; n++) {
      s.handle({ t: 'useRod' }, 1);
      for (let i = 0; i < 40; i++) s.tick();
      const o = s.objects.list.get(p.bobber)!;
      expect(o.fire).toBe(true);
      o.punch = 30; // Biss
      s.handle({ t: 'useRod' }, 1);
      for (let i = 0; i < 6; i++) s.tick();
      p.inventory.main.slots[0] = { id: FISHING_ROD, count: 1 };
    }
    expect(got.length).toBeGreaterThanOrEqual(12);
    expect(got[0].first && got[0].best).toBe(true);
    for (const c of got) expect(p.fish.get(c.fish)).toBe(Math.max(...got.filter((g) => g.fish === c.fish).map((g) => g.cm)));
    expect(p.codex.has(`f:${got[0].fish}`)).toBe(true);
    const q = s.addPlayer(2, 'survival');
    q.restore({ ...p.persist(), fish: [...p.fish, ['drache', 9000], ['silberling', 1e6]] });
    expect(q.fish.has('drache')).toBe(false);
    expect(q.fish.get('silberling')).toBe(32);
  });

  it('Fischer kaufen eine seltene Art und den Bartkönig', () => {
    const job = PROFESSIONS.indexOf('Fischer');
    const items = new Set<number>();
    for (let seed = 0; seed < 3000; seed += 37) {
      const last = tradesFor(job, seed).slice(5);
      items.add(last[0].cost.id);
      expect(last[1].result.count).toBe(24);
    }
    expect(items.size).toBeGreaterThan(5);
    expect(items.has(RAW_SILBERLING)).toBe(false);
    expect(tradesFor(0, 99)).toHaveLength(5); // andere Berufe unverändert
  });
});
