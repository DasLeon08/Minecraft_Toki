/** Neu in 0.5: Aufträge im Dorf, Fahrt in der Lore, Tagesaufgabe – mit echten Klicks und Tasten. */
import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
const SIEDLER = 9;
const LORE = 19;

async function start(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  return errors;
}

/** Ebene Plattform hoch über der Landschaft. */
async function arena(page: Page): Promise<void> {
  await page.evaluate(() => void (window as any).__bc.create('Dorf', 'Abenteuer', 'survival'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(3000);
    for (let x = -10; x <= 10; x++) for (let z = -6; z <= 6; z++) b.setBlock(x, 120, z, 1);
    b.teleport(0.5, 121, 3.5, false);
  });
}

test('Auftrag annehmen, Ware bringen, Lohn und Ansehen erhalten', async ({ page }) => {
  const errors = await start(page);
  await arena(page);
  // Ein Siedler, der heute etwas gebracht haben möchte
  await page.evaluate((type) => {
    const b = (window as any).__bc;
    const sim = b.sim();
    for (let seed = 1; seed < 500; seed++) {
      const id = b.spawnMob(type, 0.5, 121, 1.5, { profession: 0, seed, home: [0, 121, 1], village: [0, 0] });
      const o = sim.orders.offer(sim.mobs.list.get(id));
      if (o.kind === 'bringen') {
        (window as any).auftrag = { id, item: o.what, count: o.count, coins: o.coins };
        return;
      }
      sim.mobs.list.delete(id);
    }
  }, SIEDLER);
  const order = await page.evaluate(() => (window as any).auftrag);
  await page.evaluate((id) => (window as any).__bc.send({ t: 'useMob', mob: id }), order.id);
  await page.locator('.order.offen .btn').click();
  await expect(page.locator('.order.laeuft')).toBeVisible();
  await page.evaluate((o) => (window as any).__bc.give(o.item, o.count), order);
  await page.locator('.order.fertig .btn').click();
  await expect(page.locator('.order-none')).toBeVisible();
  const coins = await page.evaluate(() => (window as any).__bc.state().main.reduce((n: number, s: any) => n + (s?.id === (window as any).__bc.itemId('goldmuenze') ? s.count : 0), 0));
  expect(coins).toBe(order.coins);
  expect(await page.evaluate(() => (window as any).__bc.state().goals)).toContain('auftrag');
  expect(errors).toEqual([]);
});

test('Gleis legen, Lore aufstellen, einsteigen, fahren und aussteigen', async ({ page }) => {
  const errors = await start(page);
  await arena(page);
  await page.evaluate(() => {
    const b = (window as any).__bc;
    const rail = b.itemId('schiene');
    b.give(rail, 32);
    b.give(b.itemId('lore'), 1);
    // Legen wie ein Spieler: Die Schienen richten sich selbst aus
    for (let x = -8; x <= 8; x++) {
      b.teleport(x + 0.5, 121, 2.5, false);
      b.send({ t: 'placeBlock', seq: 1, x, y: 121, z: 0, id: rail, yaw: 0, hit: { x, y: 120, z: 0, nx: 0, ny: 1, nz: 0, hx: 0.5, hy: 1, hz: 0.5 } });
    }
    b.teleport(-6.5, 121, 2.2, false);
    b.look(0, -0.75);
  });
  await page.keyboard.press('Digit2');
  // Mit echtem Rechtsklick auf die Schiene stellen
  await page.waitForFunction(() => (window as any).__bc.input().target?.y === 121);
  await page.mouse.down({ button: 'right' }); // ohne Mausbewegung, sonst dreht sich der Blick
  await page.mouse.up({ button: 'right' });
  await page.waitForFunction((t) => (window as any).__bc.mobs().some((m: any) => m.type === t), LORE);
  const mob = await page.evaluate((t) => (window as any).__bc.mobs().find((m: any) => m.type === t), LORE);
  await page.evaluate((id) => (window as any).__bc.send({ t: 'useMob', mob: id }), mob.id);
  await page.waitForFunction(() => (window as any).__bc.riding());
  await page.evaluate(() => (window as any).__bc.look(-Math.PI / 2, 0));
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => (window as any).__bc.player().x > 3);
  await page.keyboard.up('KeyW');
  expect((await page.evaluate(() => (window as any).__bc.player())).z).toBeCloseTo(0.5, 1);
  await page.keyboard.press('ShiftLeft');
  await page.waitForFunction(() => !(window as any).__bc.riding());
  expect(errors).toEqual([]);
});

test('Tagesaufgabe: läuft ohne gespeicherte Welt, meldet Punkte an die Tagesliste', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.punkte = [];
    w.toki = { score: (p: number, board?: string) => w.punkte.push([p, board ?? '']) };
  });
  const errors = await start(page);
  await page.getByRole('button', { name: 'Tagesaufgabe' }).click();
  await expect(page.locator('.daily-task')).toHaveCount(3);
  await page.getByRole('button', { name: 'Los gehts' }).click();
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    for (const [k, n] of [['eichenstamm', 16], ['bruchstein', 64], ['fackel', 12], ['eichenbretter', 40]] as const) b.give(b.itemId(k), n);
  });
  await expect(page.locator('.daily-hud .daily-task.done').first()).toBeVisible();
  await page.evaluate(() => {
    const sim = (window as any).__bc.sim();
    sim.hurtPlayer(sim.players.get(1), 999, 'generic');
  });
  await page.waitForFunction(() => (window as any).__bc.screen === 'dailyEnd');
  const sent = await page.evaluate(() => (window as any).punkte);
  expect(sent.length).toBe(1);
  expect(sent[0][0]).toBeGreaterThanOrEqual(40);
  expect(sent[0][1]).toBe('tag');
  await page.getByRole('button', { name: 'Zum Hauptmenü' }).click();
  await page.waitForFunction(() => (window as any).__bc.screen === 'daily');
  expect(await page.evaluate(() => (window as any).__bc.worlds().length)).toBe(0);
  await expect(page.getByText(/Dein Bestwert heute/)).toBeVisible();
  expect(errors).toEqual([]);
});
