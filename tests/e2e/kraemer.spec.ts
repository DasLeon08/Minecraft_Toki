/** Wanderkrämer: kommt am zweiten Morgen, man folgt dem Glöckchen, kauft eine Wundertüte und öffnet sie. */
import { expect, test } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
test('Wanderkrämer: ankommen, handeln, Wundertüte öffnen', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(() => void (window as any).__bc.create('Markt', 'Tal', 'survival'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(24000 + 1500);
    b.give(b.itemId('goldmuenze'), 20);
  });
  await page.waitForFunction(() => !!(window as any).__bc.sim().caravan.peddler(), null, { timeout: 60_000 });
  await expect(page.locator('.notice')).toContainText('Wanderkrämer');
  // Hinstellen und mit einem echten Rechtsklick ansprechen
  await page.evaluate(() => {
    const b = (window as any).__bc;
    const m = b.sim().caravan.peddler();
    m.home = null;
    for (let x = -2; x <= 2; x++) for (let z = -4; z <= 1; z++) for (let k = 99; k < 104; k++) b.setBlock(x, k, z, k === 99 ? 1 : 0);
    b.teleport(0.5, 100, 0.5, false);
    [m.x, m.y, m.z, m.path] = [0.5, 100, -1.6, null];
    b.look(0, -0.1);
  });
  await page.waitForFunction(() => (window as any).__bc.renderer().mobs.count > 0);
  await page.evaluate(() => (window as any).__bc.frames(4));
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await expect(page.locator('.window')).toContainText('Stammkundschaft');
  await page.locator('.trade', { hasText: 'Wundertüte' }).click();
  await page.waitForFunction(() => (window as any).__bc.goals().includes('kraemer'));
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => (window as any).__bc.screen === 'playing');
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.look(Math.PI, 0.7);
  });
  const slot = await page.evaluate(() => (window as any).__bc.state().main.findIndex((s: any) => s?.id === (window as any).__bc.itemId('wundertuete')));
  await page.keyboard.press(`Digit${slot + 1}`);
  await page.waitForFunction(() => (window as any).__bc.input().held === (window as any).__bc.itemId('wundertuete'));
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await expect(page.locator('.notice')).toContainText('In der Wundertüte');
  expect(errors).toEqual([]);
});
