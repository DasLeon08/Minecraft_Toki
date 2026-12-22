/** Neu in 0.6: Lauscher und Schleichen, Zapfen, Ranken und die Versunkene Werkstatt im echten Browser. */
import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
const LAUSCHER = 22;

async function start(page: Page, mode: 'survival' | 'creative', seed = 'Abenteuer'): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(([m, s]) => void (window as any).__bc.create('Tief', s, m), [mode, seed]);
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
  });
  return errors;
}

test('Lauscher: Schleichen bemerkt er nicht, Schritte schon', async ({ page }) => {
  const errors = await start(page, 'survival');
  await page.evaluate((type) => {
    const b = (window as any).__bc;
    b.setTime(18000);
    for (let x = -12; x <= 12; x++) for (let z = -4; z <= 4; z++) b.setBlock(x, 120, z, 1);
    for (let x = -12; x <= 12; x++) for (const z of [-4, 4]) for (let y = 121; y < 123; y++) b.setBlock(x, y, z, 1);
    b.teleport(-6.5, 121, 0.5, false);
    b.look(-Math.PI / 2, 0);
    (window as any).ohr = b.spawnMob(type, 3.5, 121, 0.5, { idleTimer: 9999 });
  }, LAUSCHER);
  const angry = () => page.evaluate(() => (window as any).__bc.sim().mobs.list.get((window as any).ohr)?.angry ?? -1);
  await page.waitForTimeout(1200); // die Landung nach dem Teleport verklingt
  await page.evaluate(() => {
    const m = (window as any).__bc.sim().mobs.list.get((window as any).ohr);
    m.angry = 0;
  });
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => (window as any).__bc.player().x > -4.5);
  expect(await angry()).toBeLessThanOrEqual(0);
  await page.keyboard.up('ShiftLeft');
  await page.waitForFunction(() => ((window as any).__bc.sim().mobs.list.get((window as any).ohr)?.angry ?? 0) > 0);
  await page.keyboard.up('KeyW');
  expect(errors).toEqual([]);
});

test('Versunkene Werkstatt: hineinklettern, Hebel nach den Lichtern stellen, Tür öffnet sich', async ({ page }) => {
  const errors = await start(page, 'survival');
  // Nächste Werkstatt suchen und in den Hebelraum springen
  const site = await page.evaluate(() => {
    const b = (window as any).__bc;
    const p = b.player();
    return b.sim().generator.landmarks.find('werkstatt', p.x, p.z, 3);
  });
  expect(site).toBeTruthy();
  const [dx, dz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][site.rot];
  const at = (u: number, t: number): [number, number] => [site.x - dz * u + dx * t, site.z + dx * u + dz * t];
  const floor = 16 + ((site.seed >>> 5) % 6);
  const [sx, sz] = at(0, 16);
  await page.evaluate(([x, y, z]) => (window as any).__bc.teleport(x + 0.5, y, z + 0.5, true), [sx, floor + 1, sz]);
  const cells = { on: [] as number[] };
  await page.waitForFunction(([x, y, z]) => (window as any).__bc.getBlock(x, y, z) > 0, [...at(0, 19).slice(0, 1), floor + 2, at(0, 19)[1]], { timeout: 60_000 });
  // Über den richtigen Hebeln leuchten Kristalle
  for (const u of [-2, 0, 2]) {
    const [x, z] = at(u, 19);
    const lit = await page.evaluate(([bx, by, bz]) => (window as any).__bc.getBlock(bx, by, bz) === (window as any).__bc.itemId('leuchtkristall'), [x, floor + 4, z]);
    if (lit) cells.on.push(u);
  }
  expect(cells.on.length).toBeGreaterThan(0);
  const [doorX, doorZ] = at(5, 19);
  const before = await page.evaluate(([x, y, z]) => (window as any).__bc.getBlock(x, y, z), [doorX, floor + 1, doorZ]);
  await page.waitForTimeout(800);
  for (const u of cells.on) {
    const [x, z] = at(u, 18);
    await page.evaluate(([bx, by, bz]) => (window as any).__bc.send({ t: 'useBlock', x: bx, y: by, z: bz }), [x, floor + 2, z]);
  }
  await page.waitForFunction(([x, y, z, old]) => (window as any).__bc.getBlock(x, y, z) !== old, [doorX, floor + 1, doorZ, before], { timeout: 15_000 });
  expect(errors).toEqual([]);
});
