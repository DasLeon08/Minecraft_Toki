/** Rätselruinen in der echten Welt: ein Lichterkreis im Eisturm, eine Melodie im Echotempel, Froststab und Klangschale. */
import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Pos = [number, number, number];

const frames = (page: Page, n: number): Promise<void> => page.evaluate((k) => (window as any).__bc.frames(k), n);

/** Lokale Koordinaten der Ruine in Weltkoordinaten. */
const place = (l: any, u: number, h: number, t: number): Pos => {
  const [ix, iz] = [[0, 1, 0, -1][l.rot], [-1, 0, 1, 0][l.rot]];
  return [l.x - iz * u + ix * t, l.y + h, l.z + ix * u + iz * t];
};

async function goTo(page: Page, kind: string, u: number, h: number, t: number): Promise<any> {
  const l = await page.evaluate((k) => ({ ...(window as any).__bc.sim().generator.landmarks.find(k, 0, 0, 5) }), kind);
  const at = place(l, u, h, t);
  await page.evaluate(([x, y, z]) => (window as any).__bc.teleport(x + 0.5, y, z + 0.5, true), at);
  await page.waitForFunction(([x, y, z]) => (window as any).__bc.blockInfo(x, y, z).id > 0, place(l, 0, 0, 0), { timeout: 90_000 });
  await page.evaluate(([x, y, z]) => (window as any).__bc.teleport(x + 0.5, y, z + 0.5, false), at);
  await frames(page, 3);
  return l;
}

/** Zielt wie ein Spieler auf einen Block und klickt rechts. */
async function click(page: Page, [x, y, z]: Pos): Promise<void> {
  await page.evaluate(([bx, by, bz]) => {
    const b = (window as any).__bc;
    const e = b.eye();
    const [dx, dy, dz] = [bx + 0.5 - e.x, by + 0.5 - e.y, bz + 0.5 - e.z];
    b.look(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
  }, [x, y, z]);
  await page.waitForFunction(([bx, by, bz]) => {
    const t = (window as any).__bc.input().target;
    return t?.x === bx && t.y === by && t.z === bz;
  }, [x, y, z]);
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
}

const state = (page: Page, [x, y, z]: Pos): Promise<number> => page.evaluate(([a, b, c]) => (window as any).__bc.blockInfo(a, b, c).state, [x, y, z]);
const kind = (page: Page, [x, y, z]: Pos): Promise<string> => page.evaluate(([a, b, c]) => (window as any).__bc.blockInfo(a, b, c).kind, [x, y, z]);

test('Eisturm und Echotempel lösen, Froststab und Klangschale benutzen', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.setDefaultTimeout(40_000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(() => void (window as any).__bc.create('Ruinen', 'Tal', 'survival'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(5000);
    b.weather(0);
  });

  // Erstes Stockwerk: Drei Lichter sind aus, das mittlere davon löst den Kreis
  const tower = await goTo(page, 'eisturm', 0, 1, 0);
  const ring = [[-2, -2], [2, -2], [2, 2], [-2, 2]].map(([u, t]) => place(tower, u, 1, t));
  const lit = await Promise.all(ring.map((q) => state(page, q)));
  expect(lit.filter((s) => s === 1)).toHaveLength(1);
  const seal = place(tower, 0, 6, 5);
  expect(await kind(page, seal)).toBe('raetsel');
  await click(page, ring[(lit.indexOf(1) + 2) % 4]);
  await expect.poll(() => kind(page, seal)).toBe('ladder');
  expect(await Promise.all(ring.map((q) => state(page, q)))).toEqual([3, 3, 3, 3]);

  // Echotempel: Mitschreiben, was vorgesungen wird, und nachspielen
  const temple = await goTo(page, 'echotempel', 1, 1, 1);
  const stones = [[-4, 0], [-3, 3], [0, 4], [3, 3], [4, 0]].map(([u, t]) => place(temple, u, 2, t));
  // Über die Klänge statt über das Leuchten: Eine stockende Testmaschine könnte ein kurzes Aufleuchten verpassen
  await page.evaluate(() => {
    const song: number[] = ((window as any).__song = []);
    (window as any).__bc.sim().onEvent((e: any) => e.t === 'sound' && e.name === 'note' && song.push([3, 7, 10, 15, 19].indexOf(e.pitch)));
  });
  const listener = place(temple, 0, 1, 0);
  await click(page, listener);
  await expect.poll(() => state(page, listener)).toBe(15);
  await expect.poll(() => state(page, listener), { timeout: 30_000 }).toBe(14);
  const song: number[] = await page.evaluate(() => (window as any).__song.slice(0, 3));
  expect(song).toHaveLength(3);
  for (const n of song) {
    await click(page, stones[n]);
    // Warten, bis der Stein verklungen ist, sonst zählt ein zweiter Druck auf denselben Stein im Bild nicht mit
    await expect.poll(() => state(page, stones[n])).toBe(4 + n);
  }
  await expect(page.getByText('Der Stein kennt noch zwei Lieder')).toBeVisible();

  // Froststab: Ein Gegner erstarrt, und die Schnellleiste zeigt die Pause
  await page.evaluate(() => {
    const b = (window as any).__bc;
    const p = b.sim().getPlayer(1);
    [['froststab', 1], ['klangschale', 1]].forEach(([k, n]: any, i) => (p.inventory.main.slots[i] = { id: b.itemId(k), count: n }));
    p.dirty = true;
    b.sim().rules.difficulty = 2;
    b.look(0, 0.6);
    (window as any).__foe = b.sim().mobs.list.get(b.spawnMob(4, p.x + 2, p.y, p.z, {}));
  });
  await page.keyboard.press('Digit1');
  await frames(page, 3);
  const press = async (): Promise<void> => {
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
  };
  await press();
  await expect.poll(() => page.evaluate(() => (window as any).__foe.frozen)).toBeGreaterThan(0);
  await expect(page.locator('.hotbar .cooldown')).toHaveCount(1);

  // Klangschale: Ein vergrabenes Erz leuchtet durch den Boden
  await page.evaluate(() => {
    const b = (window as any).__bc;
    const p = b.sim().getPlayer(1);
    b.setBlock(Math.floor(p.x), Math.floor(p.y) - 5, Math.floor(p.z), b.itemId('kohleerz'));
  });
  await page.keyboard.press('Digit2');
  await frames(page, 3);
  await press();
  await expect.poll(() => page.evaluate(() => (window as any).__bc.echoes())).toBeGreaterThan(0);
  await expect(page.locator('.hotbar .cooldown')).toHaveCount(2);
  expect(errors).toEqual([]);
});
