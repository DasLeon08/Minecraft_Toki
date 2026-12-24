/** Neue Landschaften mit echten Eingaben: Ahornsaft zapfen und trinken, vom Geysir tragen lassen, sanft landen. */
import { expect, test } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
test('Ahornsirup zapfen und trinken, auf dem Geysir in die Höhe und sanft zurück', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(() => void (window as any).__bc.create('Herbst', 'Tal', 'survival'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  // Freie Plattform mit Ahornstamm und Geysir
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(5000);
    for (let x = -5; x <= 5; x++) for (let z = -6; z <= 6; z++) for (let y = 100; y < 124; y++) b.setBlock(x, y, z, y === 100 ? 1 : 0);
    b.setBlock(0, 102, -3, b.itemId('ahornstamm'));
    b.setBlock(3, 100, 3, b.itemId('geysir'));
    b.give(b.itemId('glasflasche'), 1);
    b.teleport(0.5, 101, 0.5, false);
    b.look(0, 0);
  });
  const count = (key: string): Promise<number> => page.evaluate((k) => (window as any).__bc.sim().getPlayer(1).inventory.count((window as any).__bc.itemId(k)), key);
  await page.keyboard.press('Digit1');
  await page.waitForFunction(() => (window as any).__bc.input().held === (window as any).__bc.itemId('glasflasche'));
  await page.evaluate(() => (window as any).__bc.frames(4));
  // Nur drücken: Eine Mausbewegung würde die Kamera drehen
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await expect.poll(() => count('ahornsirup')).toBe(1);
  expect(await count('glasflasche')).toBe(0);

  // Trinken (Taste halten), die Flasche bleibt übrig
  await page.evaluate(() => (window as any).__bc.look(0, 1.2));
  await page.mouse.down({ button: 'right' });
  await expect.poll(() => count('glasflasche'), { timeout: 30_000 }).toBe(1);
  await page.mouse.up({ button: 'right' });
  expect(await count('ahornsirup')).toBe(0);

  // Auf den Geysir stellen und warten, bis er ausbricht (höchstens eine Runde von 560 Ticks)
  await page.evaluate(() => (window as any).__bc.teleport(3.5, 101, 3.5, false));
  await page.waitForFunction(() => (window as any).__bc.player().y > 113, null, { timeout: 90_000 });
  await page.waitForFunction(() => (window as any).__bc.player().onGround, null, { timeout: 60_000 });
  const end = await page.evaluate(() => ({ y: (window as any).__bc.player().y, health: (window as any).__bc.state().health, goals: (window as any).__bc.goals() }));
  expect(end.y).toBeCloseTo(101, 1);
  expect(end.health).toBe(20);
  expect(end.goals).toEqual(expect.arrayContaining(['sirup', 'geysir']));
  expect(errors).toEqual([]);
});

test('Geräte mit nur 256 Bildebenen bekommen zwei Texturen und zeichnen fehlerfrei', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || /shader error/i.test(m.text())) errors.push(m.text());
  });
  await page.goto('/?test=1&ebenen=256');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(() => void (window as any).__bc.create('Ebenen', 'Tal', 'creative'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  await page.evaluate(() => (window as any).__bc.frames(5));
  const [a, b, triangles] = await page.evaluate(() => {
    const r = (window as any).__bc.renderer();
    return [r.chunks.uniforms.uAtlas.value.image.depth, r.chunks.uniforms.uAtlasB.value.image.depth, r.chunks.triangles];
  });
  expect(a).toBe(256);
  expect(b).toBeGreaterThan(100);
  expect(triangles).toBeGreaterThan(1000);
  expect(errors).toEqual([]);
});
