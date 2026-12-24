/** Ausstellen mit echten Klicks: Rahmen aufhängen, füllen, drehen, leeren; Vitrine; Rüstung tauschen; Wandkarte. */
import { expect, test } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
test('Rahmen, Vitrine, Rüstungsständer und Wandkarte', async ({ page }) => {
  const errors: string[] = [];
  page.setDefaultTimeout(40_000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(() => void (window as any).__bc.create('Museum', 'Tal', 'survival'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  // Plattform mit Wand hoch über der Landschaft
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(5000);
    for (let x = -5; x <= 5; x++) for (let z = -4; z <= 4; z++) for (let y = 100; y <= 104; y++) b.setBlock(x, y, z, y === 100 || z === -4 ? 1 : 0);
    const p = b.sim().getPlayer(1);
    ['schaurahmen', 'lumit_schwert', 'vitrine', 'ruestungsstaender', 'eisen_brustpanzer', 'landkarte'].forEach((k, i) => (p.inventory.main.slots[i] = { id: b.itemId(k), count: k === 'schaurahmen' || k === 'landkarte' ? 8 : 1 }));
    p.dirty = true;
    b.teleport(0.5, 101, -0.8, false);
    b.look(0, 0);
  });
  const frames = (n: number): Promise<void> => page.evaluate((k) => (window as any).__bc.frames(k), n);
  const click = async (button: 'left' | 'right'): Promise<void> => {
    await page.mouse.down({ button });
    await page.mouse.up({ button });
    await frames(2);
  };
  /** Blickt auf einen Punkt der Welt. */
  const aim = async (x: number, y: number, z: number): Promise<void> => {
    await page.evaluate(
      ([tx, ty, tz]) => {
        const b = (window as any).__bc;
        const p = b.player();
        const eye = p.y + 1.62;
        b.look(Math.atan2(p.x - tx, p.z - tz), Math.atan2(ty - eye, Math.hypot(tx - p.x, tz - p.z)));
      },
      [x, y, z],
    );
    await frames(2);
  };
  const block = (x: number, y: number, z: number): Promise<number> => page.evaluate(([a, b, c]) => (window as any).__bc.getBlock(a, b, c), [x, y, z]);
  const count = (key: string): Promise<number> => page.evaluate((k) => (window as any).__bc.sim().getPlayer(1).inventory.count((window as any).__bc.itemId(k)), key);
  const shown = (): Promise<{ shown: number; walls: [number, number][] }> => page.evaluate(() => (window as any).__bc.exhibits());

  // Rahmen an die Wand, Schwert hinein: Es ist zu sehen und das Schildchen nennt es
  await page.keyboard.press('Digit1');
  await aim(0.5, 102.5, -3);
  await click('right');
  await expect.poll(() => block(0, 102, -3)).not.toBe(0);
  await page.keyboard.press('Digit2');
  await frames(2);
  await click('right');
  await expect.poll(async () => (await shown()).shown).toBe(1);
  await expect(page.locator('.exhibit-info')).toContainText('Lumitschwert');
  expect(await count('lumit_schwert')).toBe(0);
  // Erster Schlag: nur das Schwert, der Rahmen bleibt
  await click('left');
  await expect.poll(async () => (await shown()).shown).toBe(0);
  expect(await block(0, 102, -3)).not.toBe(0);
  await expect(page.locator('.exhibit-info')).toHaveCount(0);

  // Vitrine leuchtet, sobald etwas darin liegt
  await page.keyboard.press('Digit3');
  await aim(2.5, 101, -1.5);
  await click('right');
  await expect.poll(() => block(2, 101, -2)).toBe(await page.evaluate(() => (window as any).__bc.itemId('vitrine')));
  await page.keyboard.press('Digit1');
  await frames(2);
  await aim(2.5, 101.6, -1.5);
  await click('right');
  await expect.poll(async () => (await shown()).shown).toBe(1);
  expect(await page.evaluate(() => (window as any).__bc.goals())).toContain('vitrine');

  // Rüstungsständer: Brustpanzer anziehen lassen, dann schleichend alles auf einmal übernehmen
  await page.keyboard.press('Digit4');
  await aim(-1.5, 101, -1.5);
  await click('right');
  await expect.poll(() => block(-2, 102, -2)).not.toBe(0);
  await page.keyboard.press('Digit5');
  await frames(2);
  await aim(-1.5, 102, -1.5);
  await click('right');
  await expect.poll(async () => (await shown()).shown).toBe(2);
  await page.keyboard.press('Digit9');
  await page.keyboard.down('ShiftLeft');
  await page.waitForFunction(() => (window as any).__bc.sim().getPlayer(1).sneaking);
  await aim(-1.5, 102, -1.5);
  await click('right');
  await expect.poll(() => page.evaluate(() => (window as any).__bc.sim().getPlayer(1).inventory.armor.slots[1]?.id === (window as any).__bc.itemId('eisen_brustpanzer'))).toBe(true);
  await page.keyboard.up('ShiftLeft');
  await page.waitForFunction(() => !(window as any).__bc.sim().getPlayer(1).sneaking);

  // Zwei Landkarten nebeneinander werden zu einem Bild, Klicken ändert den Massstab beider
  await page.keyboard.press('Digit1');
  await aim(1.5, 102.5, -3);
  await click('right');
  await expect.poll(() => block(1, 102, -3)).not.toBe(0);
  await page.keyboard.press('Digit6');
  await frames(2);
  for (const x of [0.5, 1.5]) {
    await aim(x, 102.5, -2.9);
    await click('right');
  }
  await expect.poll(async () => (await shown()).walls).toEqual([[2, 1]]);
  await expect(page.locator('.exhibit-info')).toContainText('128 Blöcke je Rahmen');
  await click('right');
  await expect(page.locator('.exhibit-info')).toContainText('256 Blöcke je Rahmen');

  // Dieselbe Landkarte in der Hand öffnet die Karte
  await aim(0.5, 104, 4);
  await click('right');
  await expect.poll(() => page.evaluate(() => (window as any).__bc.screen)).toBe('map');
  expect(errors).toEqual([]);
});
