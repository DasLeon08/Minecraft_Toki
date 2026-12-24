/** Unterwasserwelt mit echten Eingaben: Perle holen, an der Luftquelle atmen, auf dem Riffrochen mitschwimmen. */
import { expect, test } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Riesenmuschel, offen mit Perle (Zustandsnummern stehen in Spielständen und bleiben fest). */
const OPEN_WITH_PEARL = 1036;

test('Perle, Luftquelle und Rochen', async ({ page }) => {
  const errors: string[] = [];
  page.setDefaultTimeout(40_000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(() => void (window as any).__bc.create('Meer', 'Tal', 'survival'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  // Becken hoch über der Landschaft: 13 × 25 Blöcke, sieben tief
  await page.evaluate((state) => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(5000);
    for (let x = -7; x <= 7; x++)
      for (let z = -26; z <= 4; z++)
        for (let y = 100; y <= 108; y++) {
          const wall = Math.abs(x) === 7 || z === -26 || z === 4 || y === 100;
          b.setBlock(x, y, z, wall ? 1 : y < 108 ? 13 : 0);
        }
    b.setBlock(0, 101, -2, state);
    b.setBlock(-4, 100, 1, b.itemId('luftquelle'));
    b.teleport(0.5, 101, 0.5, false);
    b.look(0, -0.44);
  }, OPEN_WITH_PEARL);
  const count = (key: string): Promise<number> => page.evaluate((k) => (window as any).__bc.sim().getPlayer(1).inventory.count((window as any).__bc.itemId(k)), key);
  const frames = (n: number): Promise<void> => page.evaluate((k) => (window as any).__bc.frames(k), n);

  // Schleichend zugreifen: Die Perle schwebt heraus und wird aufgesammelt, niemand verletzt sich
  await page.keyboard.down('ShiftLeft');
  await page.waitForFunction(() => (window as any).__bc.sim().getPlayer(1).sneaking);
  await page.waitForFunction((id) => (window as any).__bc.input().target?.id === id, OPEN_WITH_PEARL);
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await page.waitForFunction(() => (window as any).__bc.goals().includes('perle'));
  await page.keyboard.up('ShiftLeft');
  await expect.poll(async () => (await count('perle')) + (await page.evaluate(() => [...(window as any).__bc.sim().itemManager.list.values()].filter((e: any) => e.item.id === (window as any).__bc.itemId('perle')).length))).toBe(1);
  expect(await page.evaluate(() => (window as any).__bc.state().health)).toBe(20);

  // Über der Luftquelle füllt sich die Luft wieder
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.sim().getPlayer(1).air = 40;
    b.teleport(-3.5, 102, 1.5, false);
  });
  await page.waitForFunction(() => (window as any).__bc.state().air > 250, null, { timeout: 30_000 });

  // Seegras für den Rochen, dann nach vorn: Er trägt einen durchs Becken
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.teleport(0.5, 103, 2.5, false);
    b.give(b.itemId('seegras'), 1);
    b.spawnMob(30, 0.5, 103.4, 0.2, { idleTimer: 9999 });
    b.look(0, -0.35);
  });
  const slot = await page.evaluate(() => (window as any).__bc.state().main.findIndex((s: any) => s?.id === (window as any).__bc.itemId('seegras')));
  await page.keyboard.press(`Digit${slot + 1}`);
  await page.waitForFunction(() => (window as any).__bc.input().held === (window as any).__bc.itemId('seegras'));
  await expect(async () => {
    // Beide treiben im Wasser: vor jedem Versuch neu ausrichten
    await page.evaluate(() => {
      const b = (window as any).__bc;
      const m = b.mobs().find((q: any) => q.type === 30);
      b.teleport(m.x, m.y - 0.6, m.z + 2, false);
      b.look(0, -0.3);
    });
    await frames(2);
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await frames(3);
    expect(await page.evaluate(() => (window as any).__bc.sim().getPlayer(1).vehicle)).toBeGreaterThan(0);
  }).toPass({ timeout: 30_000 });
  expect(await count('seegras')).toBe(0);
  await page.evaluate(() => (window as any).__bc.look(0, 0));
  const start = await page.evaluate(() => (window as any).__bc.player().z);
  await page.keyboard.down('KeyW');
  await page.waitForFunction((z) => (window as any).__bc.player().z < z - 12, start, { timeout: 30_000 });
  await page.keyboard.up('KeyW');
  // Loslassen mit der Schleichen-Taste
  await page.keyboard.press('ShiftLeft', { delay: 250 });
  await page.waitForFunction(() => (window as any).__bc.sim().getPlayer(1).vehicle === 0);
  expect(await page.evaluate(() => (window as any).__bc.goals())).toEqual(expect.arrayContaining(['perle', 'rochen']));
  expect(errors).toEqual([]);
});
