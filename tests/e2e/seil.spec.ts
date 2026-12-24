/** Kletterseil und Seilrutsche mit echten Eingaben: aufhängen, hochklettern, spannen, rutschen, abspringen. */
import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
const player = (page: Page): Promise<{ x: number; y: number; z: number; onGround: boolean }> => page.evaluate(() => (window as any).__bc.player());

async function start(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(() => void (window as any).__bc.create('Seil', 'Tal', 'survival'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  // Turm (Oberkante 104) und tiefere Plattform 30 Blöcke weiter
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(5000);
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 6; z++) for (let y = 90; y < 108; y++) b.setBlock(x, y, z, y === 90 || (z <= 2 && y < 104) ? 1 : 0);
    for (let x = -3; x <= 3; x++) for (let z = -38; z <= -30; z++) for (let y = 90; y < 100; y++) b.setBlock(x, y, z, y === 92 ? 1 : 0);
  });
  return errors;
}

const rightClick = async (page: Page): Promise<void> => {
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await page.evaluate(() => (window as any).__bc.frames(3));
};

test('Kletterseil: an der Wand aufhängen, es rollt sich ab, mit der Leertaste hinauf', async ({ page }) => {
  const errors = await start(page);
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.give(b.itemId('kletterseil'), 20);
    b.teleport(0.5, 91, 4.6, false);
    b.look(0, 1.05); // steil hinauf an die Turmwand
  });
  await page.keyboard.press('Digit1');
  await page.waitForFunction(() => (window as any).__bc.input().held === (window as any).__bc.itemId('kletterseil'));
  await rightClick(page);
  const rope = (): Promise<number> => page.evaluate(() => Array.from({ length: 16 }, (_, i) => (window as any).__bc.getBlock(0, 91 + i, 3)).filter(Boolean).length);
  // Vom Haken bis zum Boden abgerollt, je Block ein Seil verbraucht
  await page.waitForFunction(() => (window as any).__bc.getBlock(0, 91, 3) !== 0);
  const length = await rope();
  expect(length).toBeGreaterThan(2);
  expect(await page.evaluate(() => (window as any).__bc.sim().getPlayer(1).inventory.count((window as any).__bc.itemId('kletterseil')))).toBe(20 - length);
  // Hinklettern: an die Wand laufen und die Leertaste halten
  await page.keyboard.down('KeyW');
  await page.keyboard.down('Space');
  await page.waitForFunction((n) => (window as any).__bc.player().y > 90 + n, length, { timeout: 60_000 });
  await page.keyboard.up('Space');
  await page.keyboard.up('KeyW');
  expect(errors).toEqual([]);
});

test('Seilrutsche: Rollen verbinden, losfahren, ankommen; unterwegs abspringen', async ({ page }) => {
  const errors = await start(page);
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.setBlock(0, 104, -2, b.itemId('seilrolle'));
    b.setBlock(0, 93, -31, b.itemId('seilrolle'));
    b.give(b.itemId('kletterseil'), 30);
    b.teleport(0.5, 104, 0.4, false);
    b.look(0, -0.42);
  });
  await page.keyboard.press('Digit1');
  await page.waitForFunction(() => (window as any).__bc.input().held === (window as any).__bc.itemId('kletterseil'));
  await rightClick(page);
  await page.waitForFunction(() => !!(window as any).__bc.sim().getPlayer(1).ropeFrom);
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.teleport(0.5, 93, -33.4, false);
    b.look(Math.PI, -0.42);
  });
  await page.evaluate(() => (window as any).__bc.frames(4));
  await rightClick(page);
  await page.waitForFunction(() => (window as any).__bc.renderer().ropes.count === 1);
  expect(await page.evaluate(() => (window as any).__bc.sim().getPlayer(1).inventory.count((window as any).__bc.itemId('kletterseil')))).toBeLessThan(25);

  // Oben mit leerer Hand anklicken: Fahrt bis zur unteren Plattform
  const ride = async (): Promise<void> => {
    await page.evaluate(() => {
      const b = (window as any).__bc;
      b.teleport(0.5, 104, 0.4, false);
      b.look(0, -0.42);
    });
    await page.keyboard.press('Digit9');
    await page.evaluate(() => (window as any).__bc.frames(4));
    await rightClick(page);
    await page.waitForFunction(() => (window as any).__bc.player().z < -8, null, { timeout: 30_000 });
  };
  await ride();
  await page.waitForFunction(() => (window as any).__bc.player().z < -30 && (window as any).__bc.player().onGround, null, { timeout: 30_000 });
  expect((await player(page)).y).toBeCloseTo(93, 1);
  expect(await page.evaluate(() => (window as any).__bc.state().health)).toBe(20);

  // Noch einmal, diesmal mit der Leertaste loslassen: man fällt vor der Plattform
  await ride();
  await page.keyboard.press('Space', { delay: 120 });
  await page.waitForFunction(() => (window as any).__bc.player().y < 90, null, { timeout: 30_000 });
  expect((await player(page)).z).toBeGreaterThan(-31);
  expect(errors).toEqual([]);
});
