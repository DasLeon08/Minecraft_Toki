/** Naturkundebuch: entdecken durch Hinsehen, Einblendung, Buchseiten, Fernglas, bleibt gespeichert. */
import { expect, test } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
test('Hinsehen trägt ins Naturkundebuch ein, das Fernglas hilft aus der Ferne, der Stand bleibt', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(() => void (window as any).__bc.create('Forschung', 'Tal', 'survival'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  const codex = () => page.evaluate(() => [...(window as any).__bc.sim().getPlayer(1).codex] as string[]);
  const has = (id: string) => page.waitForFunction((k) => (window as any).__bc.sim().getPlayer(1).codex.has(k), id);
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(5000);
    for (let x = -3; x <= 3; x++) for (let z = -40; z <= 3; z++) b.setBlock(x, 119, z, 1);
    b.teleport(0.5, 120, 0.5, false);
    b.look(0, -0.12);
    const m = b.sim().mobs.list.get(b.spawnMob(1, 0.5, 120, -4, { idleTimer: 9999 }));
    m.def = { ...m.def, speed: 0 };
  });
  await has('k:grunzel');
  await expect(page.locator('.found-toast', { hasText: 'Grunzel' })).toBeVisible();

  // Weit weg: erst mit dem Fernglas zu erkennen
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.sim().mobs.list.clear();
    const m = b.sim().mobs.list.get(b.spawnMob(2, 0.5, 120, -32, { idleTimer: 9999 }));
    m.def = { ...m.def, speed: 0 };
    b.give(b.itemId('fernglas'), 1);
    b.look(0, -0.01);
  });
  await has('k:hornrind'); // das Fernglas liegt schon in der Hand (Platz 1)
  await page.mouse.down({ button: 'right' });
  await expect(page.locator('.spyglass')).toBeVisible();
  await page.waitForFunction(() => (window as any).__bc.renderer().camera.fov < 20);
  await page.mouse.up({ button: 'right' });
  await expect(page.locator('.spyglass')).toBeHidden();

  // Buch öffnen: Zähler, Eintrag, unbekannte Einträge ohne Namen
  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => (window as any).__bc.screen === 'book');
  const known = (await codex()).filter((k) => !k.endsWith('+')).length;
  await expect(page.locator('.codex-sum')).toContainText(`${known}/`);
  await page.locator('.codex-card[title=Grunzel]').click();
  await expect(page.locator('.codex-text h3')).toHaveText('Grunzel');
  await page.locator('.codex-card.unknown').first().click();
  await expect(page.locator('.codex-text h3')).toHaveText('???');
  await page.locator('.codex-tab', { hasText: 'Gestein' }).click();
  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => (window as any).__bc.screen === 'playing');

  // Nach dem Neuladen noch da
  const before = await codex();
  await page.evaluate(() => (window as any).__bc.save());
  await page.evaluate(() => (window as any).__bc.quit());
  await page.waitForFunction(() => (window as any).__bc.screen === 'worlds');
  await page.evaluate(() => void (window as any).__bc.play((window as any).__bc.worlds()[0].id));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  expect(await codex()).toEqual(expect.arrayContaining(before));
  expect(errors).toEqual([]);
});
