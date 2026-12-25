/** Brummel füttern, einziehen lassen, schleichend Honig ernten und essen; Kerze anzünden – mit echten Eingaben. */
import { expect, test } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
const BRUMMEL = 33;

test('Wabenkorb: füttern, ernten, Honig essen, Kerze anzünden', async ({ page }) => {
  const errors: string[] = [];
  page.setDefaultTimeout(40_000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(() => void (window as any).__bc.create('Imkerei', 'Tal', 'survival'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  await page.evaluate((type) => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(5000);
    b.weather(0);
    for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) for (let y = 100; y <= 105; y++) b.setBlock(x, y, z, y === 100 ? 3 : 0);
    b.setBlock(3, 101, 0, b.itemId('wabenkorb'));
    const p = b.sim().getPlayer(1);
    [['sternblume', 2], ['glasflasche', 1], ['kerze_rot', 1], ['feuerstahl', 1]].forEach(([k, n]: any, i) => (p.inventory.main.slots[i] = { id: b.itemId(k), count: n }));
    p.dirty = true;
    b.teleport(0.5, 101, 0.5, false);
    b.look(0, -0.05);
    b.spawnMob(type, 0.5, 102.2, -1.6, {});
  }, BRUMMEL);
  const frames = (n: number): Promise<void> => page.evaluate((k) => (window as any).__bc.frames(k), n);
  const right = async (): Promise<void> => {
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await frames(2);
  };
  const bee = (): Promise<any> => page.evaluate((t) => [...(window as any).__bc.sim().mobs.list.values()].filter((m: any) => m.def.type === t).map((m: any) => ({ x: m.x, y: m.y, z: m.z, home: m.home }))[0], BRUMMEL);

  // Die Blüte in der Hand lockt sie an; gefüttert zieht sie in den Korb
  await page.keyboard.press('Digit1');
  await expect(async () => {
    await page.evaluate((t) => {
      const b = (window as any).__bc;
      const m: any = [...b.sim().mobs.list.values()].find((q: any) => q.def.type === t);
      const p = b.sim().getPlayer(1);
      b.look(Math.atan2(p.x - m.x, p.z - m.z), Math.atan2(m.y + 0.25 - p.y - 1.62, Math.hypot(p.x - m.x, p.z - m.z)));
    }, BRUMMEL);
    await frames(1);
    await right();
    expect((await bee()).home).toEqual([3, 101, 0]);
  }).toPass({ timeout: 40_000 });
  expect(await page.evaluate(() => (window as any).__bc.goals())).toContain('brummel');

  // Voller Korb: schleichend mit der Flasche ernten
  await page.evaluate(() => {
    const b = (window as any).__bc;
    const s = b.sim();
    s.setBlock(3, 101, 0, b.stateId('wabenkorb', 4));
    s.getBlockEntity(3, 101, 0).nectar = [1, 1, 1, 1];
    b.look(-Math.PI / 2, -0.33);
  });
  await page.keyboard.press('Digit2');
  await page.keyboard.down('ShiftLeft');
  await page.waitForFunction(() => (window as any).__bc.sim().getPlayer(1).sneaking);
  await page.waitForFunction(() => (window as any).__bc.blockInfo((window as any).__bc.input().target?.x, 101, 0)?.kind === 'wabenkorb');
  await right();
  await page.keyboard.up('ShiftLeft');
  await expect.poll(() => page.evaluate(() => (window as any).__bc.goals())).toContain('honig');
  const honey = await page.evaluate(() => (window as any).__bc.sim().getPlayer(1).inventory.main.slots.findIndex((s: any) => s?.id === (window as any).__bc.itemId('honigglas')));
  expect(honey).toBeGreaterThanOrEqual(0);

  // Honig essen: Sprungkraft, und die Flasche bleibt übrig
  await page.keyboard.press(`Digit${honey + 1}`);
  await page.evaluate(() => (window as any).__bc.look(0, 0.7));
  await frames(3);
  await page.mouse.down({ button: 'right' });
  await expect.poll(() => page.evaluate(() => (window as any).__bc.sim().getPlayer(1).effect(1)), { timeout: 20_000 }).toBeGreaterThan(0);
  await page.mouse.up({ button: 'right' });
  expect(await page.evaluate(() => (window as any).__bc.sim().getPlayer(1).inventory.count((window as any).__bc.itemId('glasflasche')))).toBe(1);

  // Kerze hinstellen und anzünden: Es wird hell
  await page.keyboard.press('Digit3');
  await page.evaluate(() => (window as any).__bc.look(0, -0.85));
  await frames(3);
  await right();
  await expect.poll(() => page.evaluate(() => (window as any).__bc.blockInfo(0, 101, -1)?.kind)).toBe('kerze');
  await page.keyboard.press('Digit4');
  await page.evaluate(() => (window as any).__bc.look(0, -0.82));
  await page.waitForFunction(() => (window as any).__bc.input().target?.y === 101);
  await right();
  await expect.poll(() => page.evaluate(() => (window as any).__bc.light(0, 101, -1).block)).toBeGreaterThanOrEqual(5);
  expect(errors).toEqual([]);
});
