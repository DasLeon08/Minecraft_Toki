/** Nachtansturm: mit dem Horn herausgefordert, Anzeige, Wellen besiegen, Dank des Dorfes. */
import { expect, test } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
test('Nachtansturm: Horn blasen, drei Wellen überstehen, das Dorf bedankt sich', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(() => void (window as any).__bc.create('Ansturm', 'Tal', 'survival'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  // Dorf bei (−136, −104)
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(5000);
    (window as any).hp = setInterval(() => (b.sim().getPlayer(1).health = 20), 40);
    b.teleport(-129.5, 110, -97.5, false);
  });
  await page.waitForFunction(() => (window as any).__bc.sim().villageStones().length > 0, null, { timeout: 60_000 });
  await page.evaluate(() => {
    const b = (window as any).__bc;
    const [x, , z] = b.sim().villageStones()[0];
    b.teleport(x + 5.5, b.sim().mobs.surface(x + 5, z + 5) + 1, z + 5.5, false);
    b.setTime(24000 * 5 + 15000);
    b.give(b.itemId('vogthorn'), 1);
  });
  await page.keyboard.press('Digit1');
  await page.waitForFunction(() => (window as any).__bc.input().held === (window as any).__bc.itemId('vogthorn'));
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  const bar = page.locator('.boss-bar.raid');
  await expect(bar).toContainText('Mut 100');
  await expect(bar).toContainText('Sie kommen in');
  for (let wave = 1; wave <= 3; wave++) {
    await page.evaluate(() => ((window as any).__bc.sim().raids.active.timer = 10));
    await expect(bar).toContainText(`Welle ${wave} von 3`, { timeout: 60_000 });
    await page.waitForFunction(() => (window as any).__bc.renderer().mobs.count > 0);
    await page.evaluate(() => {
      const s = (window as any).__bc.sim();
      for (const m of [...s.mobs.list.values()]) if ((m as any).raid) s.mobs.hurt(m, 500, s.getPlayer(1));
    });
    if (wave < 3) await expect(bar).toContainText('Nächste Welle in', { timeout: 60_000 });
  }
  await expect(bar).toHaveCount(0, { timeout: 60_000 });
  await page.waitForFunction(() => (window as any).__bc.goals().includes('ansturm'));
  expect(await page.evaluate(() => (window as any).__bc.sim().getPlayer(1).inventory.count((window as any).__bc.itemId('goldmuenze')))).toBeGreaterThan(10);
  expect(errors).toEqual([]);
});
