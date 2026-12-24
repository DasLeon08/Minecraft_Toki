/**
 * Toki sichert nur `localStorage`. Diese Tests stellen Toki nach und prüfen, dass Welten so auf ein
 * anderes Gerät mitkommen, und dass Bestwerte, Erfolge und Ereignisse gemeldet werden.
 */
import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    __bc: any;
    toki: any;
    __gemeldet: [string, ...unknown[]][];
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__gemeldet = [];
    const say =
      (name: string) =>
      (...args: unknown[]): void => {
        window.__gemeldet.push([name, ...args]);
      };
    window.toki = { score: say('score'), achievement: say('achievement'), event: say('event'), room: say('room'), onHost: () => {}, onName: () => {} };
  });
});

const menu = async (page: Page) => {
  await page.goto('/?test=1&nosw=1');
  await page.waitForFunction(() => window.__bc?.screen === 'menu', null, { timeout: 30_000 });
};
const ready = (page: Page) => page.waitForFunction(() => window.__bc.ready, null, { timeout: 120_000 });

test('Welt kommt über die Toki-Sicherung auf ein anderes Gerät mit', async ({ page }) => {
  await menu(page);
  await page.evaluate(() => window.__bc.create('Reisewelt', 'Konto', 'survival'));
  await ready(page);
  const p = await page.evaluate(() => {
    const b = window.__bc;
    b.mobSpawning(false);
    const q = b.player();
    const [x, y, z] = [Math.floor(q.x), Math.floor(q.y), Math.floor(q.z)];
    for (let i = 0; i < 30; i++) b.setBlock(x + (i % 6), y + 20 + Math.floor(i / 6), z, 19);
    b.setBlock(x + 1, y, z, 0);
    b.setBlock(x + 1, y - 1, z, 1);
    b.setBlock(x + 1, y, z, 32);
    b.give(b.itemId('lumit'), 5);
    b.send({ t: 'useBlock', x: x + 1, y, z });
    b.send({ t: 'windowClick', slot: b.window().findIndex((s: any) => s?.id === b.itemId('lumit')), button: 0, shift: true });
    b.send({ t: 'closeWindow' });
    b.give(10, 33);
    b.spawnMob(0, x + 3.5, y + 1, z + 0.5, { variant: 7 });
    return { x, y, z };
  });
  await page.evaluate(() => window.__bc.quit());
  await page.waitForFunction(() => window.__bc.screen === 'worlds');
  await expect(page.locator('.world .copied')).toBeVisible();
  const size = await page.evaluate(() => JSON.stringify({ ...localStorage }).length);
  expect(size).toBeLessThan(60_000);

  // «Anderes Gerät»: IndexedDB ist leer, nur localStorage kommt mit
  await page.goto('about:blank');
  await menu(page);
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const r = indexedDB.deleteDatabase('bc-worlds');
        r.onsuccess = () => resolve();
        r.onerror = () => reject(new Error('löschen fehlgeschlagen'));
        r.onblocked = () => setTimeout(resolve, 100);
      }),
  );
  await menu(page);
  await expect(page.locator('.notice')).toContainText('Reisewelt');
  expect(await page.evaluate(() => window.__bc.worlds().map((w: any) => w.name))).toEqual(['Reisewelt']);
  await page.evaluate(() => window.__bc.play(window.__bc.worlds()[0].id));
  await ready(page);
  const back = await page.evaluate(({ x, y, z }) => {
    const b = window.__bc;
    b.send({ t: 'useBlock', x: x + 1, y, z });
    return {
      bricks: Array.from({ length: 30 }, (_, i) => b.getBlock(x + (i % 6), y + 20 + Math.floor(i / 6), z)).filter((id) => id === 19).length,
      chest: b.window()?.slice(0, 27).filter(Boolean),
      planks: b.state().main.some((s: any) => s?.id === 10 && s.count === 33),
      ram: b.mobs().some((m: any) => m.type === 0),
    };
  }, p);
  expect(back.bricks).toBe(30);
  expect(back.chest).toEqual([{ id: await page.evaluate(() => window.__bc.itemId('lumit')), count: 5 }]);
  expect(back.planks).toBe(true);
  expect(back.ram).toBe(true);
  // Export und Löschen funktionieren auch mit einer übernommenen Welt
  await page.evaluate(() => window.__bc.quit());
  await page.waitForFunction(() => window.__bc.screen === 'worlds');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('button', { hasText: 'Exportieren' }).click()]);
  expect(download.suggestedFilename()).toBe('Reisewelt.bcworld');
  await page.locator('button', { hasText: 'Löschen' }).click();
  await page.locator('button', { hasText: 'Wirklich löschen' }).click();
  await expect(page.locator('.world')).toHaveCount(0);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('bc.kopie.w.')))).toEqual([]);
});

test('Punkte, Tage, Erfolge und Ereignisse werden gemeldet – im Kreativmodus nicht', async ({ page }) => {
  await menu(page);
  await page.evaluate(() => window.__bc.create('Bestwerte', 'Punkte', 'survival'));
  await ready(page);
  await page.evaluate(() => {
    const b = window.__bc;
    b.mobSpawning(false);
    // Entdeckungen fürs Naturkundebuch geben ebenfalls Punkte; hier wird genau gerechnet
    const p = b.sim().getPlayer(1);
    b.sim().codex.enabled = false;
    p.score = 0;
    b.addXp(120);
    b.setTime(b.time + 24000 * 3);
    b.tick(25);
    b.hurt(100, 0);
    b.tick(2);
  });
  await page.waitForFunction(() => window.__bc.screen === 'dead');
  await expect(page.locator('.death .score')).toContainText('120 Punkte · 3 Tage');
  const said = await page.evaluate(() => window.__gemeldet);
  expect(said).toContainEqual(['score', 120]);
  expect(said).toContainEqual(['score', 3, 'tage']);
  expect(said).toContainEqual(['event', 'start-ueberleben']);

  await page.locator('button', { hasText: 'Zum Hauptmenü' }).click();
  await page.waitForFunction(() => window.__bc.screen === 'worlds');
  await page.evaluate(() => {
    window.__gemeldet = [];
    window.__bc.create('Kreativ', 'Punkte', 'creative');
  });
  await ready(page);
  await page.evaluate(() => {
    window.__bc.addXp(500);
    window.__bc.send({ t: 'setMode', mode: 'survival' });
    window.__bc.tick(25);
  });
  await page.evaluate(() => window.__bc.quit());
  await page.waitForFunction(() => window.__bc.screen === 'worlds');
  expect((await page.evaluate(() => window.__gemeldet)).filter((m) => m[0] === 'score')).toEqual([]);
});
