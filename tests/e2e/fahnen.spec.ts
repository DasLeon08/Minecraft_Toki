/** Webstuhl und Fahne mit echten Eingaben: malen, spiegeln, füllen, zurück, weben, aufstellen, wieder einsammeln. */
import { expect, test } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
test('eigene Fahne malen, weben und aufstellen', async ({ page }) => {
  const errors: string[] = [];
  page.setDefaultTimeout(40_000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(() => void (window as any).__bc.create('Fahnen', 'Tal', 'survival'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(5000);
    for (let x = -5; x <= 5; x++) for (let z = -5; z <= 4; z++) for (let y = 100; y <= 104; y++) b.setBlock(x, y, z, y === 100 ? 1 : 0);
    b.setBlock(0, 101, -2, b.itemId('webstuhl'));
    const p = b.sim().getPlayer(1);
    p.inventory.main.slots[0] = { id: b.itemId('fahne'), count: 1 };
    p.inventory.main.slots[1] = { id: b.itemId('faden'), count: 2 };
    p.dirty = true;
    b.teleport(0.5, 101, 0.6, false);
    b.look(0, -0.5);
  });
  const frames = (n: number): Promise<void> => page.evaluate((k) => (window as any).__bc.frames(k), n);
  const design = (): Promise<string | undefined> => page.evaluate(() => (window as any).__bc.sim().getPlayer(1).inventory.main.slots[0]?.design);
  await page.waitForFunction(() => (window as any).__bc.input().target?.id === (window as any).__bc.itemId('webstuhl'));
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  const canvas = page.locator('.loom-canvas');
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  const at = (x: number, y: number): { x: number; y: number } => ({ x: ((x + 0.5) / 16) * box.width, y: ((y + 0.5) / 12) * box.height });
  /** Farbe eines Feldes auf der Leinwand. */
  const pixel = (x: number, y: number): Promise<string> =>
    canvas.evaluate((c, [a, b]) => [...(c as HTMLCanvasElement).getContext('2d')!.getImageData(a * 10 + 4, b * 10 + 4, 1, 1).data.slice(0, 3)].join(','), [x, y]);
  const RED = '196,56,47';
  const BLUE = '58,111,210';
  const WHITE = '242,239,230';

  // Ein gespiegelter Strich in Rot
  await page.getByRole('button', { name: 'Rot' }).click();
  await page.getByRole('button', { name: 'Spiegeln' }).click();
  await page.mouse.move(box.x + at(2, 3).x, box.y + at(2, 3).y);
  await page.mouse.down();
  for (let x = 2; x <= 5; x++) await page.mouse.move(box.x + at(x, 3).x, box.y + at(x, 3).y);
  await page.mouse.up();
  await expect.poll(() => pixel(5, 3)).toBe(RED);
  expect([await pixel(2, 3), await pixel(10, 3), await pixel(13, 3), await pixel(8, 3)]).toEqual([RED, RED, RED, WHITE]);
  // Zurück hebt den ganzen Strich auf, danach die Fläche blau füllen
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect.poll(() => pixel(2, 3)).toBe(WHITE);
  await page.getByRole('button', { name: 'Fuchs' }).click();
  await page.getByRole('button', { name: 'Blau' }).click();
  await page.getByRole('button', { name: 'Füllen' }).click();
  await canvas.click({ position: at(0, 0) });
  await expect.poll(() => pixel(15, 11)).toBe(BLUE);
  await page.getByRole('button', { name: 'Weben' }).click();
  await expect.poll(design).toHaveLength(96);
  await expect(page.getByRole('button', { name: 'Weben' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(canvas).toHaveCount(0);

  // Aufstellen: Sie weht, das Ziel ist erreicht, der Faden verbraucht
  const woven = await design();
  // Der erste Klick nach dem Fenster darf den Blick nicht herumreissen
  await page.evaluate(() => (window as any).__bc.simulateLock());
  await page.keyboard.press('Digit1');
  await page.evaluate(() => (window as any).__bc.look(Math.PI / 2, -0.75));
  await frames(3);
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await expect.poll(() => page.evaluate(() => (window as any).__bc.flags())).toBe(1);
  expect(await page.evaluate(() => (window as any).__bc.goals())).toContain('fahne');
  expect(await page.evaluate(() => (window as any).__bc.sim().getPlayer(1).inventory.count((window as any).__bc.itemId('faden')))).toBe(1);
  // Mit Muster zurück in die Tasche
  await page.keyboard.press('Digit5');
  await page.evaluate(() => (window as any).__bc.look(Math.PI / 2 - 0.05, -0.5));
  await page.waitForFunction(() => (window as any).__bc.input().target?.id === (window as any).__bc.itemId('fahne'));
  await page.mouse.down({ button: 'left' });
  // Die Testmaus meldet bei jedem Drücken nochmals einen Sprung, eine echte nur einmal: nachzielen
  await frames(2);
  await page.evaluate(() => (window as any).__bc.look(Math.PI / 2 - 0.05, -0.5));
  await expect.poll(() => page.evaluate(() => (window as any).__bc.flags()), { timeout: 20_000 }).toBe(0);
  await page.mouse.up({ button: 'left' });
  await page.evaluate(() => (window as any).__bc.teleport(-1.5, 101, 0.5, false));
  await expect.poll(() => page.evaluate(() => (window as any).__bc.sim().getPlayer(1).inventory.main.slots.find((s: any) => s?.design)?.design), { timeout: 20_000 }).toBe(woven);
  expect(errors).toEqual([]);
});
