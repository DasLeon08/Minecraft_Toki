/** Reise zum Sternenrand: Linse wecken, springen, stürzen, speichern, zurückkehren – und die Fahlmotte. */
import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */

const ready = (page: Page) => page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
const frames = (page: Page, n = 4) => page.evaluate((n) => (window as any).__bc.frames(n), n);

test('Durch die Sternenlinse zum Sternenrand und zurück, auch über das Speichern hinweg', async ({ page }) => {
  const errors: string[] = [];
  page.setDefaultTimeout(90_000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1&nosw=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu');
  await page.evaluate(() => (window as any).__bc.create('Rand', 'Ablauf', 'survival'));
  await ready(page);
  const start = await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.weather(0);
    b.setTime(18000);
    const q = b.player();
    const [x, y, z] = [Math.floor(q.x), Math.floor(q.y), Math.floor(q.z)];
    b.setBlock(x + 1, y - 1, z, 1);
    b.setBlock(x + 1, y, z, 182);
    b.give(b.itemId('lumit'), 1);
    b.send({ t: 'pickBlock', id: b.itemId('lumit') });
    b.send({ t: 'useBlock', x: x + 1, y, z });
    return { x, y, z };
  });
  await expect(page.locator('.notice')).toContainText('erwacht');
  await page.evaluate(([x, y, z]) => (window as any).__bc.send({ t: 'useBlock', x: x + 1, y, z }), [start.x, start.y, start.z]);
  await page.waitForFunction(() => (window as any).__bc.screen === 'loading');
  await ready(page);
  await page.evaluate(() => (window as any).__bc.simulateLock());
  const there = await page.evaluate(() => (window as any).__bc.player());
  expect(there.x).toBeGreaterThan(48_000);
  await page.waitForFunction(() => (window as any).__bc.player().onGround);
  await page.screenshot({ path: 'test-results/sternenrand.png' });

  // Weniger Schwerkraft: ein Sprung trägt über zwei Blöcke hoch
  const ground = (await page.evaluate(() => (window as any).__bc.player())).y;
  await page.keyboard.down('Space');
  await page.waitForFunction((y) => (window as any).__bc.player().y > y + 2, ground);
  await page.keyboard.up('Space');

  // Speichern, verlassen, weiterspielen: wir sind immer noch dort
  await page.waitForFunction(() => (window as any).__bc.player().onGround);
  await page.evaluate(() => (window as any).__bc.quit());
  await page.waitForFunction(() => (window as any).__bc.screen === 'worlds');
  await page.evaluate(() => (window as any).__bc.play((window as any).__bc.worlds()[0].id));
  await ready(page);
  await page.evaluate(() => {
    (window as any).__bc.simulateLock();
    (window as any).__bc.mobSpawning(false);
  });
  expect((await page.evaluate(() => (window as any).__bc.player())).x).toBeGreaterThan(48_000);

  // Die Linse an der Ankunft führt genau zurück
  await page.evaluate(() => (window as any).__bc.send({ t: 'useBlock', x: 56008, y: 101, z: 41 }));
  await page.waitForFunction(() => (window as any).__bc.screen === 'loading');
  await ready(page);
  const back = await page.evaluate(() => (window as any).__bc.player());
  expect(Math.hypot(back.x - start.x - 0.5, back.z - start.z - 0.5)).toBeLessThan(2.5);
  expect(errors).toEqual([]);
});

test('Fahlmotte: wecken, blenden, treffen – Lebensbalken und Laternen zeigen es an', async ({ page }) => {
  const errors: string[] = [];
  page.setDefaultTimeout(90_000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1&nosw=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu');
  await page.evaluate(() => (window as any).__bc.create('Motte', 'Ablauf', 'creative'));
  await ready(page);
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.mobSpawning(false);
    b.sim().rim.travel(b.sim().players.get(1));
  });
  await page.waitForFunction(() => (window as any).__bc.screen === 'loading');
  await ready(page);
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.teleport(56008.5, 101, 11.5, false);
    b.give(b.itemId('sternsplitter'), 2);
    b.send({ t: 'pickBlock', id: b.itemId('sternsplitter') });
  });
  await frames(page);
  await page.evaluate(() => (window as any).__bc.send({ t: 'useBlock', x: 56008, y: 101, z: 8 }));
  await expect(page.locator('.boss-bar')).toContainText(/fahlmotte/i);
  await expect(page.locator('.boss-lamps i.on')).toHaveCount(0);
  // Zwei Laternen von Hand entzünden: hinlaufen und klicken
  for (let i = 0; i < 2; i++) {
    const a = (i / 6) * Math.PI * 2;
    await page.evaluate(
      ([x, z]) => {
        const b = (window as any).__bc;
        b.teleport(x + 0.5 + Math.sign(56008 - x) * 1.5, 101, z + 0.5 + Math.sign(8 - z) * 1.5, false);
      },
      [56008 + Math.round(Math.cos(a) * 15), 8 + Math.round(Math.sin(a) * 15)],
    );
    await frames(page, 3);
    await page.evaluate(([x, z]) => (window as any).__bc.send({ t: 'useBlock', x, y: 103, z }), [56008 + Math.round(Math.cos(a) * 15), 8 + Math.round(Math.sin(a) * 15)]);
  }
  // Die übrigen auf einmal, damit die Motte auf langsamen Rechnern nicht schneller frisst, als der Test klickt
  await page.evaluate(() => {
    const b = (window as any).__bc;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const [x, z] = [56008 + Math.round(Math.cos(a) * 15), 8 + Math.round(Math.sin(a) * 15)];
      if (b.getBlock(x, 103, z) === 188) b.sim().rim.useLantern(x, 103, z, 0);
    }
  });
  await expect(page.locator('.boss-bar.blind')).toBeVisible();
  await page.screenshot({ path: 'test-results/fahlmotte.png' });
  await page.evaluate(() => {
    const b = (window as any).__bc;
    const m = [...b.sim().mobs.list.values()].find((k: any) => k.def.key === 'fahlmotte');
    b.sim().mobs.hurt(m, 60, b.sim().players.get(1));
  });
  await page.waitForFunction(() => parseFloat((document.querySelector('.boss-life i') as HTMLElement).style.width) < 80);
  expect(errors).toEqual([]);
});
