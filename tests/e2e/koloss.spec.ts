/** Glutschmiede mit echten Eingaben: Esse entfachen, Koloss anlocken, Kübel kippen, zuschlagen, mit dem Hammer graben. */
import { expect, test } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
const KOLOSS = 32;

test('Schlackenkoloss: glühend unverwundbar, unter dem Kübel verletzlich', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.setDefaultTimeout(60_000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(() => void (window as any).__bc.create('Schmiede', 'Tal', 'survival'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  // Arena hoch über der Landschaft, Masse wie in der Welt
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(5000);
    const basalt = b.itemId('basalt');
    for (let x = -13; x <= 13; x++)
      for (let z = -13; z <= 13; z++) {
        const d = Math.hypot(x, z);
        if (d > 13.4) continue;
        b.setBlock(x, 100, z, basalt);
        if (d > 12.2) for (let y = 101; y <= 103; y++) b.setBlock(x, y, z, basalt);
      }
    b.setBlock(0, 101, 0, b.itemId('esse'));
    for (const [x, z] of [[7, 0], [0, 7], [-7, 0], [0, -7]]) b.setBlock(x, 105, z, b.itemId('loeschkuebel'));
    b.sim().getPlayer(1).inventory.main.slots[0] = { id: b.itemId('glutstein'), count: 3 };
    b.sim().getPlayer(1).inventory.main.slots[1] = { id: b.itemId('lumit_schwert'), count: 1 };
    b.sim().getPlayer(1).inventory.main.slots[2] = { id: b.itemId('kolosshammer'), count: 1 };
    b.sim().getPlayer(1).dirty = true;
    b.teleport(0.5, 101, 3.2, false);
    b.look(0, -0.42);
  });
  const boss = (): Promise<{ mode: number; health: number; x: number; z: number } | null> =>
    page.evaluate((type) => {
      const m: any = [...(window as any).__bc.sim().mobs.list.values()].find((q: any) => q.def.type === type);
      return m ? { mode: m.mode, health: m.health, x: m.x, z: m.z } : null;
    }, KOLOSS);
  const heal = (): Promise<void> => page.evaluate(() => void ((window as any).__bc.sim().getPlayer(1).health = 20));
  const click = async (button: 'left' | 'right'): Promise<void> => {
    await page.mouse.down({ button });
    await page.mouse.up({ button });
  };
  const target = (key: string): Promise<unknown> => page.waitForFunction((k) => (window as any).__bc.input().target?.id === (window as any).__bc.itemId(k), key);
  /** Dreht den Blick auf die Brust des Kolosses. */
  const aim = (): Promise<void> =>
    page.evaluate((type) => {
      const b = (window as any).__bc;
      const m: any = [...b.sim().mobs.list.values()].find((q: any) => q.def.type === type);
      const p = b.sim().getPlayer(1);
      if (m) b.look(Math.atan2(p.x - m.x, p.z - m.z), Math.atan2(m.y + 1.6 - p.y - 1.62, Math.hypot(p.x - m.x, p.z - m.z)));
    }, KOLOSS);

  // Drei Glutsteine in die Esse
  await page.keyboard.press('Digit1');
  for (let i = 1; i <= 3; i++) {
    await click('right');
    await expect.poll(() => page.evaluate(() => (window as any).__bc.sim().getPlayer(1).inventory.main.slots[0]?.count ?? 0)).toBe(3 - i);
  }
  expect(await boss()).toMatchObject({ mode: 1, health: 260 });
  await expect(page.locator('.boss-bar.koloss')).toBeVisible();
  await expect(page.locator('.boss-bar .boss-lamps i.on')).toHaveCount(4);

  // Solange er glüht, prallt das Schwert ab
  await page.keyboard.press('Digit2');
  await heal();
  await expect.poll(async () => (await boss())!.mode).not.toBe(1);
  await aim();
  await page.evaluate(() => (window as any).__bc.frames(2));
  await click('left');
  await page.waitForTimeout(400);
  expect((await boss())!.health).toBe(260);

  // Hinter einen Kübel stellen: Er kommt nach und steht dann genau darunter
  await page.evaluate(() => (window as any).__bc.teleport(9.3, 101, 0.5, false));
  await expect
    .poll(
      async () => {
        await heal();
        await page.evaluate(() => {
          const p = (window as any).__bc.sim().getPlayer(1);
          if (Math.hypot(p.x - 9.3, p.z - 0.5) > 1) (window as any).__bc.teleport(9.3, 101, 0.5, false);
        });
        const m = (await boss())!;
        return Math.hypot(m.x - 7.5, m.z - 0.5) < 3;
      },
      { timeout: 40_000, intervals: [250] },
    )
    .toBe(true);
  await expect(async () => {
    await page.evaluate(() => {
      const b = (window as any).__bc;
      b.teleport(9.3, 101, 0.5, false);
      b.look(Math.PI / 2, Math.atan2(105.4 - 102.62, 1.8));
    });
    await target('loeschkuebel');
    await click('right');
    await expect.poll(async () => (await boss())!.mode, { timeout: 1500 }).toBe(6);
  }).toPass({ timeout: 30_000 });
  await expect(page.locator('.boss-bar .boss-lamps i.on')).toHaveCount(3);
  await expect(page.locator('.boss-bar.blind')).toBeVisible();

  // Jetzt schlägt die Klinge durch
  await expect(async () => {
    await heal();
    await aim();
    await page.evaluate(() => (window as any).__bc.frames(2));
    await click('left');
    await page.waitForTimeout(350);
    expect((await boss())!.health).toBeLessThan(260);
  }).toPass({ timeout: 6_000 });

  // Letzter Treffer: Das Glutherz fällt, die Esse wird kalt, der Balken verschwindet
  await page.evaluate((type) => {
    const b = (window as any).__bc;
    const m: any = [...b.sim().mobs.list.values()].find((q: any) => q.def.type === type);
    [m.mode, m.modeTicks, m.health, m.variant] = [6, 200, 3, 2];
  }, KOLOSS);
  await expect(async () => {
    await aim();
    await page.evaluate(() => (window as any).__bc.frames(2));
    await click('left');
    await page.waitForTimeout(350);
    expect(await page.evaluate(() => (window as any).__bc.goals())).toContain('koloss');
  }).toPass({ timeout: 15_000 });
  await expect(page.locator('.boss-bar')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__bc.getBlock(0, 101, 0) === (window as any).__bc.itemId('esse'))).toBe(true);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const b = (window as any).__bc;
        const heart = b.itemId('glutherz');
        return b.sim().getPlayer(1).inventory.count(heart) + [...b.sim().itemManager.list.values()].filter((e: any) => e.item.id === heart).length;
      }),
    )
    .toBe(1);

  // Kolosshammer: ein Block abgebaut, neun sind weg
  await page.keyboard.press('Digit3');
  await page.evaluate(() => {
    const b = (window as any).__bc;
    for (let x = -4; x <= 0; x++) for (let z = -6; z <= -2; z++) b.setBlock(x, 99, z, b.itemId('basalt'));
    b.teleport(-1.5, 101, -2.6, false);
    b.look(0, -1.15);
  });
  await target('basalt');
  await page.mouse.down({ button: 'left' });
  const holes = (): Promise<number> =>
    page.evaluate(() => {
      let n = 0;
      for (let x = -5; x <= 3; x++) for (let z = -7; z <= 1; z++) if ((window as any).__bc.getBlock(x, 100, z) === 0) n++;
      return n;
    });
  await expect.poll(holes, { timeout: 20_000 }).toBeGreaterThanOrEqual(9);
  await page.mouse.up({ button: 'left' });
  expect(errors).toEqual([]);
});
