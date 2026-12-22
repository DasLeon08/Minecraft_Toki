/**
 * Baupläne mit echten Klicks: Ecken markieren, speichern, drehen, einsetzen – und über ein nachgestelltes
 * Toki teilen und übernehmen.
 */
import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */

const frames = (page: Page, n = 3) => page.evaluate((n) => (window as any).__bc.frames(n), n);
const click = async (page: Page, button: 0 | 2) => {
  await frames(page);
  for (const type of ['mousedown', 'mouseup']) {
    await page.evaluate(([t, b]) => document.querySelector('canvas.game-canvas')!.dispatchEvent(new MouseEvent(t as string, { button: b as number, bubbles: true, cancelable: true })), [type, button]);
    await frames(page, 2);
  }
};
const aim = (page: Page, x: number, y: number, z: number) =>
  page.evaluate(
    ([x, y, z]) => {
      const b = (window as any).__bc;
      const p = b.player();
      const [dx, dy, dz] = [x - p.x, y - (p.y + 1.62), z - p.z];
      b.look(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    },
    [x, y, z],
  );

test('Bauplan aufnehmen, auf Toki teilen, gedreht einsetzen und einen fremden übernehmen', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Toki nachgestellt: geteilte Pläne liegen in einer Liste
  await page.addInitScript(() => {
    const shared: any[] = [];
    (window as any).__geteilt = shared;
    (window as any).toki = {
      onShare: (fn: (s: string) => void) => fn('ready'),
      onCreation: () => {},
      share: (c: any) => {
        shared.push({ id: `A${shared.length}`, by: 'Ich', mine: true, at: 1, ...c });
        return Promise.resolve({ id: `A${shared.length - 1}` });
      },
      creations: () => Promise.resolve({ items: shared.map(({ data: _d, ...c }) => c), next: null }),
      creation: (id: string) => {
        const c = shared.find((k) => k.id === id);
        return c ? Promise.resolve(c) : Promise.reject(Object.assign(new Error('weg'), { code: 'gone' }));
      },
      unshare: () => Promise.resolve(true),
      report: () => Promise.resolve(true),
    };
  });
  await page.goto('/?test=1&nosw=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu');
  await page.evaluate(() => (window as any).__bc.create('Plan', 'Ablauf', 'creative'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  const p = await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(5000);
    const q = b.player();
    const [x, y, z] = [Math.floor(q.x), Math.floor(q.y), Math.floor(q.z)];
    for (let dx = -8; dx <= 8; dx++)
      for (let dz = -12; dz <= 4; dz++) {
        for (let dy = 0; dy < 7; dy++) b.setBlock(x + dx, y + dy, z + dz, 0);
        b.setBlock(x + dx, y - 1, z + dz, 1);
      }
    // Kleiner Turm: 3 × 3 aus Ziegeln, oben eine Fackel
    for (let dx = 0; dx < 3; dx++) for (let dz = 0; dz < 3; dz++) for (let dy = 0; dy < 3; dy++) if (dx !== 1 || dz !== 1) b.setBlock(x - 6 + dx, y + dy, z - 6 + dz, dy === 2 && dx === 0 ? 38 : 19);
    b.setBlock(x - 6, y + 3, z - 6, 33);
    b.teleport(x + 0.5, y, z + 0.5, false);
    b.send({ t: 'pickBlock', id: b.itemId('bauplan') });
    return { x, y, z };
  });
  await frames(page, 4);

  // Ecke unten vorn, Ecke oben hinten (die Fackel)
  await aim(page, p.x - 3.6, p.y + 0.5, p.z - 3.05);
  await click(page, 2);
  await expect(page.locator('.notice')).toContainText('Erste Ecke');
  await page.evaluate(([x, y, z]) => (window as any).__bc.teleport(x - 5.5, y + 3, z - 4.5, true), [p.x, p.y, p.z]);
  await aim(page, p.x - 5.5, p.y + 3.3, p.z - 5.5);
  await click(page, 2);
  await page.waitForFunction(() => (window as any).__bc.screen === 'plans');
  await expect(page.locator('.plan-draft label')).toContainText('3 × 3 × 4');
  await page.fill('.plan-draft input', 'Wachturm');
  await page.keyboard.press('Enter');
  await expect(page.locator('.plan-detail .subtitle')).toHaveText('Wachturm');
  await page.screenshot({ path: 'test-results/plaene.png' });

  await page.locator('button', { hasText: 'Auf Toki teilen' }).click();
  await expect(page.locator('.plan-detail')).toContainText('geteilt');
  const sent = await page.evaluate(() => (window as any).__geteilt[0]);
  expect(sent.name).toBe('Wachturm');
  expect(sent.picture).toMatch(/^data:image\/(webp|jpeg);base64,/);
  expect(sent.data.length).toBeLessThan(100_000);

  // Einsetzen, einmal gedreht
  await page.locator('button', { hasText: 'Einsetzen' }).click();
  await page.waitForFunction(() => (window as any).__bc.screen === 'playing');
  await page.evaluate(([x, y, z]) => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.teleport(x + 0.5, y, z + 0.5, false);
  }, [p.x, p.y, p.z]);
  await aim(page, p.x + 4.5, p.y, p.z - 4.5);
  await page.keyboard.press('KeyX');
  await frames(page, 4);
  await page.screenshot({ path: 'test-results/plaene-vorschau.png' });
  await click(page, 2);
  await page.waitForFunction(([x, y, z]) => (window as any).__bc.getBlock(x + 5, y + 3, z - 6) === 33, [p.x, p.y, p.z]);
  // Die Holzreihe stand links (−x), nach einer Drehung im Uhrzeigersinn hinten (−z)
  expect(await page.evaluate(([x, y, z]) => [3, 4, 5].map((dx) => (window as any).__bc.getBlock(x + dx, y + 2, z - 6)), [p.x, p.y, p.z])).toEqual([38, 38, 38]);

  // Fremder Plan mit unerlaubtem Block wird abgelehnt, ein guter übernommen
  await page.evaluate(() => {
    const list = (window as any).__geteilt;
    list.push({ ...list[0], id: 'B1', mine: false, by: 'Mira', name: 'Turm <img src=x>', data: list[0].data });
    list.push({ ...list[0], id: 'B2', mine: false, by: 'Nox', name: 'Falle', data: list[0].data.replace('bc:ziegel"', 'bc:brutstein"') });
  });
  await page.keyboard.press('KeyB');
  await page.waitForFunction(() => (window as any).__bc.screen === 'plans');
  await page.locator('button', { hasText: 'Von anderen' }).click();
  await page.locator('.plan-card', { hasText: 'Falle' }).locator('button', { hasText: 'Übernehmen' }).click();
  await expect(page.locator('.notice')).toContainText('unerlaubte');
  await page.locator('.plan-card', { hasText: 'Mira' }).locator('button', { hasText: 'Übernehmen' }).click();
  await expect(page.locator('.plan-detail')).toContainText('Vorlage von Toki');
  await expect(page.locator('.plan-grid .plan-card')).toHaveCount(2);
  expect(await page.locator('.plan-detail .subtitle img').count()).toBe(0);
  expect(errors).toEqual([]);
});
