/** Kochstelle: Zutaten hineinwerfen, Feuer machen, schöpfen und essen – alles direkt am Block. */
import { expect, test } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
test('Kochen: Zutaten in den Topf, Feuer, Schale, Essen mit Wirkung', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(() => void (window as any).__bc.create('Küche', 'Tal', 'survival'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(5000);
    for (let x = -3; x <= 3; x++) for (let z = -4; z <= 3; z++) for (let y = 100; y < 104; y++) b.setBlock(x, y, z, 0);
    for (let x = -3; x <= 3; x++) for (let z = -4; z <= 3; z++) b.setBlock(x, 99, z, 1);
    b.teleport(0.5, 100, 0.5, false);
    b.look(0, -0.75);
    for (const [k, n] of [['kochstelle', 1], ['karotte', 2], ['hornrind_roh', 1], ['sonnenkelch', 1], ['kohle', 1], ['schale', 2]] as const) b.give(b.itemId(k), n);
  });
  const click = async (slot: number): Promise<void> => {
    await page.keyboard.press(`Digit${slot}`);
    await page.waitForFunction((i) => (window as any).__bc.input().held === (window as any).__bc.state().main[i - 1]?.id, slot);
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await page.evaluate(() => (window as any).__bc.frames(3));
  };
  await click(1);
  await page.waitForFunction(() => (window as any).__bc.findBlock(215, 6));
  await expect(page.locator('.pot-info')).toContainText('Holz oder Kohle');
  await click(2);
  await click(3);
  await click(4);
  await page.waitForFunction(() => (window as any).__bc.renderer().kitchens.count === 3);
  await expect(page.locator('.pot-info')).toContainText('Feuer ist aus');
  await click(5);
  await expect(page.locator('.pot-info')).toContainText('köchelt');
  await expect(page.locator('.pot-info')).toContainText('Bauerntopf · noch 2', { timeout: 60_000 });
  await click(6);
  await click(6);
  await page.waitForFunction(() => (window as any).__bc.state().main.some((s: any) => s?.meal && s.count === 2));
  await expect(page.locator('.pot-info')).toContainText('Topf ist leer');

  // Beschreibung im Inventar nennt Sättigung und Wirkung
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => (window as any).__bc.screen === 'inventory');
  const at = await page.evaluate(() => (window as any).__bc.state().main.findIndex((s: any) => s?.meal));
  await page.locator(`.window [data-slot="${at < 9 ? at + 36 : at}"]`).hover();
  await expect(page.locator('.tooltip')).toContainText(/Bauerntopf · Nahrung \+\d+ · schneller laufen/);
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => (window as any).__bc.screen === 'playing');

  // Essen: nicht auf den Topf schauen, sonst gälte der Klick der Kochstelle
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.look(0, 0.6);
    b.sim().getPlayer(1).hunger = 4;
  });
  await page.keyboard.press(`Digit${at + 1}`);
  await page.waitForFunction(() => (window as any).__bc.state().hunger <= 4);
  await page.mouse.down({ button: 'right' });
  await page.waitForFunction(() => (window as any).__bc.state().hunger > 8, null, { timeout: 60_000 });
  await page.mouse.up({ button: 'right' });
  await page.waitForFunction(() => (window as any).__bc.state().effects.some((e: number[]) => e[0] === 0));
  expect(errors).toEqual([]);
});
