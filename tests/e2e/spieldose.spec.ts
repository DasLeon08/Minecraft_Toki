/** Notenrolle stanzen, vorhören, in die Spieldose legen, abspielen und wieder herausnehmen – mit echten Eingaben. */
import { expect, test } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
test('eigene Melodie stanzen und in der Spieldose abspielen', async ({ page }) => {
  const errors: string[] = [];
  page.setDefaultTimeout(40_000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(() => void (window as any).__bc.create('Musik', 'Tal', 'survival'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(5000);
    for (let x = -5; x <= 5; x++) for (let z = -5; z <= 4; z++) for (let y = 100; y <= 104; y++) b.setBlock(x, y, z, y === 100 ? 1 : 0);
    b.setBlock(0, 101, -2, b.itemId('spieldose'));
    const p = b.sim().getPlayer(1);
    p.inventory.main.slots[0] = { id: b.itemId('notenrolle'), count: 1 };
    p.dirty = true;
    b.teleport(0.5, 101, 0.6, false);
    b.look(0, 0.9);
  });
  const frames = (n: number): Promise<void> => page.evaluate((k) => (window as any).__bc.frames(k), n);
  const tune = (): Promise<string | undefined> => page.evaluate(() => (window as any).__bc.sim().getPlayer(1).inventory.main.slots.find((s: any) => s?.id === (window as any).__bc.itemId('notenrolle'))?.tune);
  const right = async (): Promise<void> => {
    await frames(2);
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await frames(2);
  };
  // In die Luft klicken öffnet das Stanzfenster
  await page.waitForFunction(() => (window as any).__bc.input().target === null);
  await right();
  const paper = page.locator('.punch-canvas');
  await expect(paper).toBeVisible();
  const box = (await paper.boundingBox())!;
  /** Mitte eines Feldes: Schritt 0–15, Reihe 0 (tief) bis 11 (hoch). */
  const at = (step: number, row: number): { x: number; y: number } => ({ x: ((30 + (step + 0.5) * 24) / (30 + 24 * 16)) * box.width, y: ((11 - row + 0.5) / 12) * box.height });
  for (const [step, row] of [[0, 0], [4, 2], [8, 4], [12, 7]]) await paper.click({ position: at(step, row) });
  await page.getByRole('button', { name: 'Schlagwerk' }).click();
  // Ein Strich quer übers Papier stanzt eine ganze Reihe
  await page.mouse.move(box.x + at(0, 9).x, box.y + at(0, 9).y);
  await page.mouse.down();
  for (let i = 1; i <= 15; i++) await page.mouse.move(box.x + at(i, 9).x, box.y + at(i, 9).y);
  await page.mouse.up();
  await page.getByRole('button', { name: 'Ende hier' }).click();
  await page.getByRole('button', { name: 'Tempo' }).click();
  await expect(page.getByRole('button', { name: 'Tempo' })).toHaveText('Flott');
  // Vorhören: Der Zeiger läuft, und «Halt» beendet es
  await page.getByRole('button', { name: 'Hören' }).click();
  await expect(page.getByRole('button', { name: 'Halt' })).toBeVisible();
  await page.getByRole('button', { name: 'Halt' }).click();
  await page.getByRole('button', { name: 'Stanzen' }).click();
  await expect.poll(tune).toBeTruthy();
  await expect(page.locator('.punch-panel')).toContainText('Eigene Melodie');
  const song = (await tune())!;
  // Schritt 0: C mit dem Kamm (Stimme 1), dazu Schlagwerk in Reihe 9
  expect(await page.evaluate((s) => (window as any).__bc.decodeTune(s), song)).toMatchObject({ tempo: 3, bars: 1, notes: 20 });
  await page.keyboard.press('Escape');
  await expect(paper).toHaveCount(0);

  // Einlegen: Sie spielt, das Ziel ist erreicht, das Schildchen nennt die Melodie
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.look(0, -0.5);
  });
  await page.waitForFunction(() => (window as any).__bc.input().target?.id === (window as any).__bc.itemId('spieldose'));
  await right();
  await expect.poll(() => page.evaluate(() => (window as any).__bc.music())).toBe(1);
  expect(await page.evaluate(() => (window as any).__bc.goals())).toContain('melodie');
  await page.evaluate(() => (window as any).__bc.look(0, -0.5));
  await expect(page.locator('.exhibit-info')).toContainText('Eigene Melodie');

  // Schleichend herausnehmen: still, und die Rolle ist wieder in der Tasche
  await page.keyboard.down('ShiftLeft');
  await page.waitForFunction(() => (window as any).__bc.sim().getPlayer(1).sneaking);
  await page.evaluate(() => (window as any).__bc.look(0, -0.42));
  await right();
  await page.keyboard.up('ShiftLeft');
  await expect.poll(() => page.evaluate(() => (window as any).__bc.music())).toBe(0);
  expect(await tune()).toBe(song);
  expect(errors).toEqual([]);
});
