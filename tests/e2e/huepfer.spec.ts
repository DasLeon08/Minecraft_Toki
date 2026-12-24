/** Steppenhüpfer: zähmen, satteln, reiten und mit einem Riesensatz über eine Mauer springen. */
import { expect, test } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
test('Steppenhüpfer zähmen, satteln, reiten und über eine vier Blöcke hohe Mauer springen', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(() => void (window as any).__bc.create('Savanne', 'Tal', 'survival'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(5000);
    for (let x = -4; x <= 4; x++) for (let z = -60; z <= 4; z++) b.setBlock(x, 119, z, 1);
    for (let x = -4; x <= 4; x++) for (let y = 120; y < 124; y++) b.setBlock(x, y, -26, 1);
    b.teleport(0.5, 120, 0.5, false);
    b.look(0, -0.15);
    b.give(b.itemId('weizengarbe'), 3);
    b.give(b.itemId('sattel'), 1);
    b.spawnMob(23, 0.5, 120, -1.6, { idleTimer: 9999 });
  });
  const mob = () => page.evaluate(() => [...(window as any).__bc.sim().mobs.list.values()].map((m: any) => ({ v: m.variant, x: m.x, y: m.y, z: m.z, rider: m.riders[0] }))[0]);
  const use = async (): Promise<void> => {
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await page.evaluate(() => (window as any).__bc.frames(3));
  };
  await page.keyboard.down('ShiftLeft'); // geduckt, sonst flieht er
  await page.waitForFunction(() => (window as any).__bc.sim().getPlayer(1).sneaking);
  for (let i = 1; i <= 3; i++) {
    // Er bleibt nahe, solange Weizen in der Hand ist; auf ihn schauen
    await page.waitForFunction(() => {
      const b = (window as any).__bc;
      const m = [...b.sim().mobs.list.values()][0] as any;
      const p = b.player();
      const [dx, dz] = [m.x - p.x, m.z - p.z];
      const d = Math.hypot(dx, dz);
      b.look(Math.atan2(-dx, -dz), Math.atan2(m.y + 0.9 - (p.y + 1.27), d));
      return d < 3 && m.onGround;
    });
    await page.evaluate(() => (window as any).__bc.frames(2));
    await use();
    await page.waitForFunction((n) => (([...(window as any).__bc.sim().mobs.list.values()][0] as any).variant >> 2) >= n, i, { timeout: 15_000 });
  }
  await page.keyboard.up('ShiftLeft');
  await page.waitForFunction(() => !(window as any).__bc.sim().getPlayer(1).sneaking);
  // Zahm: läuft nicht mehr weg. Vor die Nase stellen, satteln, aufsteigen
  await page.evaluate(() => {
    const b = (window as any).__bc;
    const m = [...b.sim().mobs.list.values()][0] as any;
    [m.x, m.y, m.z] = [0.5, 120, -1.6];
    m.vx = m.vz = 0;
    m.path = null;
    m.idleTimer = 9999;
    b.look(0, -0.2);
  });
  await page.keyboard.press('Digit2');
  await page.waitForFunction(() => (window as any).__bc.input().held === (window as any).__bc.itemId('sattel'));
  await use();
  await page.waitForFunction(() => (([...(window as any).__bc.sim().mobs.list.values()][0] as any).variant & 16) !== 0);
  await use();
  await page.waitForFunction(() => (window as any).__bc.riding());
  expect((await mob()).rider).toBe(1);

  // Reiten: schneller als zu Fuss, das Tier folgt dem Blick
  await page.evaluate(() => (window as any).__bc.look(0, 0));
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => (window as any).__bc.player().z < -12);
  await page.keyboard.up('KeyW');
  await page.waitForFunction(() => (window as any).__bc.sim().getPlayer(1).goals.has('huepfer'));

  // Vor der Mauer ducken, aufladen und mit Anlauf hinüber
  await page.evaluate(() => (window as any).__bc.frames(8));
  await page.keyboard.down('Space');
  await expect(page.locator('.eat-bar')).toBeVisible();
  await page.waitForTimeout(1500);
  await page.keyboard.down('KeyW');
  await page.keyboard.up('Space');
  await page.waitForFunction(() => (window as any).__bc.player().y > 124.5);
  await page.waitForFunction(() => (window as any).__bc.player().z < -27.5);
  await page.keyboard.up('KeyW');
  await page.waitForFunction(() => (window as any).__bc.player().y < 121.2);
  expect((await page.evaluate(() => (window as any).__bc.state())).health).toBe(20); // kein Fallschaden

  // Absteigen
  await page.keyboard.press('ShiftLeft');
  await page.waitForFunction(() => !(window as any).__bc.riding());
  expect((await mob()).rider).toBe(0);
  expect(errors).toEqual([]);
});
