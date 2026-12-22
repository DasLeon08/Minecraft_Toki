import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getItemByKey } from '../src/registry/items';
import { GOALS } from '../src/sim/goals';

describe('Ziele', () => {
  it('haben eindeutige IDs, gültige Symbole und bekannte Vorgänger', () => {
    const ids = GOALS.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const g of GOALS) {
      expect(getItemByKey(g.icon), `Symbol von ${g.id}`).toBeDefined();
      if (g.needs) expect(ids).toContain(g.needs);
    }
  });

  it('stehen vollständig und innerhalb der Toki-Grenzen in toki.json', () => {
    const toki = JSON.parse(readFileSync(new URL('../../../apps/client/toki.json', import.meta.url), 'utf8')) as {
      achievements: { id: string; name: string; name_de: string; description: string; description_de: string; icon: string }[];
    };
    const listed = GOALS.filter((g) => g.toki !== false);
    expect(toki.achievements.map((a) => a.id)).toEqual(listed.map((g) => g.id));
    expect(toki.achievements.length).toBeLessThanOrEqual(30);
    toki.achievements.forEach((a, i) => {
      expect(a.id).toMatch(/^[A-Za-z0-9_.-]{1,32}$/);
      expect(a.name_de).toBe(listed[i].name);
      expect(a.description_de).toBe(listed[i].info);
      expect(a.name.length).toBeLessThanOrEqual(40);
      expect(a.description.length).toBeLessThanOrEqual(120);
      expect(a.icon.length).toBeGreaterThan(0);
    });
  });
});
