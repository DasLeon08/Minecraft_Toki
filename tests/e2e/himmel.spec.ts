/** Himmelsereignisse: Einschlag sehen und abbauen, Irrlicht im Nebel, Seite «Himmel» im Buch. */
import { expect, test } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
test('Sternschnuppennacht: Brocken schlägt ein, glühend abgebaut gibt er Sternsplitter; danach Nebel und Irrlicht', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(() => void (window as any).__bc.create('Himmel', 'Tal', 'survival'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.weather(1);
    b.setTime(24000 * 3 + 18000);
    b.sim().sky.force = { meteors: 1 };
    const s = b.sim();
    const p = s.getPlayer(1);
    // Nicht auf die Wartezeit angewiesen sein: gleich einen Brocken bestellen
    (window as any).aimed = false;
    for (let i = 0; i < 40 && !(window as any).aimed; i++) (window as any).aimed = s.sky.aim(p);
    (window as any).hit = { ...s.sky.strikes[0] };
  });
  expect(await page.evaluate(() => (window as any).aimed)).toBe(true);
  await page.waitForFunction(() => (window as any).__bc.renderer().show.counts.falling > 0);
  // Der Himmel klart für die Sternschnuppen auf, und sie ziehen vorbei
  await page.waitForFunction(() => (window as any).__bc.sim().weather === 0);
  await page.waitForFunction(() => (window as any).__bc.renderer().show.counts.streaks > 0);
  const rock = await page.waitForFunction(() => {
    const b = (window as any).__bc;
    const h = (window as any).hit;
    for (let y = h.y + 2; y > h.y - 4; y--) if (b.getBlock(h.x, y, h.z) === 216) return { x: h.x, y, z: h.z };
    return null;
  });
  const at = (await rock.jsonValue()) as { x: number; y: number; z: number };

  // Hin und abbauen: der Brocken liegt im Krater, wir stehen direkt darüber
  await page.evaluate((r) => {
    const b = (window as any).__bc;
    b.give(b.itemId('eisen_spitzhacke'), 1);
    b.teleport(r.x + 0.5, r.y + 1, r.z + 0.5, false);
    b.look(0, -1.5);
  }, at);
  await page.keyboard.press('Digit1');
  await page.waitForFunction(() => (window as any).__bc.input().held === (window as any).__bc.itemId('eisen_spitzhacke'));
  await page.mouse.down();
  await page.waitForFunction((r) => (window as any).__bc.getBlock(r.x, r.y, r.z) !== 216, at, { timeout: 60_000 });
  await page.mouse.up();
  await page.waitForFunction(() => (window as any).__bc.state().main.some((s: any) => s?.id === (window as any).__bc.itemId('sternsplitter')));
  await page.waitForFunction(() => (window as any).__bc.goals().includes('sternenbrocken'));

  // Nebelmorgen: der Himmel wird zu Dunst, ein Irrlicht erscheint
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.sim().sky.force = { fog: 1 };
    b.setTime(24000 * 4 + 300);
    const p = b.sim().getPlayer(1);
    b.teleport(p.x, b.sim().mobs.surface(Math.floor(p.x), Math.floor(p.z)) + 6, p.z, false);
  });
  await page.waitForFunction(() => (window as any).__bc.renderer().sky.haze > 0.6, null, { timeout: 60_000 });
  await page.waitForFunction(() => [...(window as any).__bc.sim().mobs.list.values()].some((m: any) => m.def.key === 'irrlicht') || (window as any).__bc.sim().getPlayer(1).codex.has('h:nebel'), null, { timeout: 60_000 });

  await page.keyboard.press('KeyN');
  await page.locator('.codex-tab', { hasText: 'Himmel' }).click();
  await expect(page.locator('.codex-card')).toHaveCount(9);
  await page.locator('.codex-card[title="Sternschnuppennacht"]').click();
  await expect(page.locator('.codex-detail')).toContainText('glühende Brocken');
  expect(errors).toEqual([]);
});
