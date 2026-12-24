/**
 * Spielabläufe der Version 0.3 mit echten Klicks und Tasten:
 * Schaltung mit Hebel und Lampe, Kahn fahren, angeln, Karte mit Wegpunkten.
 */
import { LANDMARK_NAMES } from '../../packages/shared/src/gen/landmarks';
import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */

const frames = (page: Page, n = 2) => page.evaluate((n) => (window as any).__bc.frames(n), n);

test.afterEach(async ({ page }, info) => {
  if (info.status === info.expectedStatus) return;
  const state = await page.evaluate(() => ({ screen: (window as any).__bc?.screen, input: (window as any).__bc?.input?.(), player: (window as any).__bc?.player?.() })).catch(() => null);
  console.log(`Zustand bei «${info.title}»: ${JSON.stringify(state)}`);
});

/** Neue Welt; ebene Fläche, auf Wunsch mit Wasserbecken nördlich davon. */
async function start(page: Page, mode: 'survival' | 'creative', pool: boolean): Promise<{ errors: string[]; p: { x: number; y: number; z: number } }> {
  const errors: string[] = [];
  page.setDefaultTimeout(90_000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('WebGL')) errors.push(m.text());
  });
  await page.goto('/?test=1&nosw=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu');
  await page.evaluate((m) => (window as any).__bc.create('Neu', 'Ablauf', m), mode);
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  const p = await page.evaluate((pool) => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(5000);
    const q = b.player();
    const [x, y, z] = [Math.floor(q.x), Math.floor(q.y), Math.floor(q.z)];
    for (let dx = -6; dx <= 6; dx++)
      for (let dz = -13; dz <= 4; dz++) {
        const wet = pool && dz < -1 && dz > -13 && Math.abs(dx) < 6;
        for (let dy = 0; dy < 5; dy++) b.setBlock(x + dx, y + dy, z + dz, 0);
        for (let dy = 1; dy <= 4; dy++) b.setBlock(x + dx, y - dy, z + dz, wet && dy < 4 ? 13 : 1);
      }
    b.teleport(x + 0.5, y, z + 0.5, false);
    return { x, y, z };
  }, pool);
  await frames(page, 3);
  return { errors, p };
}

const aim = (page: Page, x: number, y: number, z: number) =>
  page.evaluate(
    ([x, y, z]) => {
      const b = (window as any).__bc;
      const p = b.player();
      const [dx, dy, dz] = [x - p.x, y - (p.y + 1.62), z - p.z];
      b.look(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    },
    [x, y, z],
  );
const rightClick = async (page: Page) => {
  await frames(page);
  for (const type of ['mousedown', 'mouseup']) {
    await page.evaluate((t) => document.querySelector('canvas.game-canvas')!.dispatchEvent(new MouseEvent(t, { button: 2, bubbles: true, cancelable: true })), type);
    await frames(page);
  }
};
const hold = async (page: Page, key: string, n = 1) => {
  await page.evaluate(([k, n]) => (window as any).__bc.give((window as any).__bc.itemId(k), n), [key, n] as const);
  const i = await page.evaluate((k) => (window as any).__bc.state().main.findIndex((s: any) => s?.id === (window as any).__bc.itemId(k)), key);
  expect(i, `${key} in der Hotbar`).toBeLessThan(9);
  await page.keyboard.press(`Digit${i + 1}`);
  await page.waitForFunction((i) => (window as any).__bc.state().selected === i, i);
};
const info = (page: Page, x: number, y: number, z: number) => page.evaluate(([x, y, z]) => (window as any).__bc.blockInfo(x, y, z), [x, y, z]);

test('Glimmwerk: Hebel, Leitung und Lampe von Hand bauen und schalten', async ({ page }) => {
  const { errors, p } = await start(page, 'survival', false);
  await hold(page, 'glimmlampe');
  await aim(page, p.x + 1.5, p.y, p.z - 1.5);
  await rightClick(page);
  await hold(page, 'glimmstaub', 8);
  await aim(page, p.x + 0.5, p.y, p.z - 1.5);
  await rightClick(page);
  await hold(page, 'hebel');
  await aim(page, p.x - 0.5, p.y, p.z - 1.5);
  await rightClick(page);
  expect((await info(page, p.x + 1, p.y, p.z - 2)).kind).toBe('glimmlampe');
  expect((await info(page, p.x, p.y, p.z - 2)).kind).toBe('glimmstaub');
  expect((await info(page, p.x - 1, p.y, p.z - 2)).kind).toBe('hebel');
  await aim(page, p.x - 0.5, p.y + 0.15, p.z - 1.5);
  await rightClick(page);
  await page.waitForFunction(([x, y, z]) => (window as any).__bc.blockInfo(x, y, z).state === 1, [p.x + 1, p.y, p.z - 2]);
  expect((await info(page, p.x, p.y, p.z - 2)).state).toBe(15);
  await page.waitForFunction(() => (window as any).__bc.goals().includes('glimm'));
  await page.screenshot({ path: 'test-results/neu-glimm.png' });
  await rightClick(page);
  await page.waitForFunction(([x, y, z]) => (window as any).__bc.blockInfo(x, y, z).state === 0, [p.x + 1, p.y, p.z - 2]);
  expect(errors).toEqual([]);
});

test('Kahn zu Wasser lassen, rudern und wieder aussteigen', async ({ page }) => {
  const { errors, p } = await start(page, 'survival', true);
  await hold(page, 'kahn');
  await page.evaluate(([x, y, z]) => (window as any).__bc.teleport(x + 0.5, y, z - 0.4, false), [p.x, p.y, p.z]);
  await aim(page, p.x + 0.5, p.y - 0.15, p.z - 2.6);
  await rightClick(page);
  await page.waitForFunction(() => (window as any).__bc.mobs().some((m: any) => m.type === 10));
  await page.evaluate(() => (window as any).__bc.frames(8));
  await rightClick(page);
  await page.waitForFunction(() => (window as any).__bc.goals().includes('kahn'));
  const z0 = await page.evaluate(() => (window as any).__bc.player().z);
  await page.evaluate(() => (window as any).__bc.look(0, -0.2));
  await page.keyboard.down('KeyW');
  await page.waitForFunction((z0) => (window as any).__bc.player().z < z0 - 3, z0);
  await page.screenshot({ path: 'test-results/neu-kahn.png' });
  await page.keyboard.up('KeyW');
  await page.keyboard.down('ShiftLeft');
  await frames(page, 6);
  await page.waitForFunction(() => (window as any).__bc.state().goals.length > 0 && !(window as any).__bc.riding());
  await page.keyboard.up('ShiftLeft');
  expect(await page.evaluate(() => (window as any).__bc.state().health)).toBe(20);
  expect(errors).toEqual([]);
});

test('Angeln: auswerfen, auf den Biss warten, Fang einholen', async ({ page }) => {
  const { errors, p } = await start(page, 'survival', true);
  await hold(page, 'angel');
  await aim(page, p.x + 0.5, p.y + 0.6, p.z - 6);
  await rightClick(page);
  await page.waitForFunction(() => (window as any).__bc.fishing().out);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'test-results/neu-angel.png' });
  // Wartezeit überspringen, dann wie ein Mensch im richtigen Moment klicken
  await page.evaluate(() => {
    const b = (window as any).__bc;
    for (let i = 0; i < 1500 && !b.fishing().bite; i++) b.tick();
  });
  // Kein Krempel, sondern ein Fisch: Grösse und Rekord werden gemeldet
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.sim().random = () => 0.4;
    b.send({ t: 'useRod' });
    delete b.sim().random;
  });
  await expect(page.locator('.catch-toast')).toContainText(/\d+ cm · dein erster!/);
  await page.waitForFunction(() => (window as any).__bc.goals().includes('angeln'));
  await page.waitForFunction(() => (window as any).__bc.state().main.filter(Boolean).length > 1);
  expect(errors).toEqual([]);
});

test('Karte: Taste M, Wegpunkt setzen, bleibt nach dem Neuladen erhalten', async ({ page }) => {
  const { errors } = await start(page, 'survival', false);
  await page.evaluate(() => (window as any).__bc.give((window as any).__bc.itemId('kompass'), 1));
  await expect(page.locator('.compass')).toBeVisible();
  await page.waitForTimeout(2500);
  await page.keyboard.press('KeyM');
  await expect(page.locator('.map-canvas')).toBeVisible();
  await page.fill('.map-side input', 'Lagerplatz am See');
  await page.keyboard.press('Enter');
  await expect(page.locator('.map-item')).toHaveCount(1);
  const box = (await page.locator('.map-canvas').boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.4);
  await expect(page.locator('.map-side label')).toContainText('Wegpunkt bei');
  await page.locator('button', { hasText: 'Punkt setzen' }).click();
  await expect(page.locator('.map-item')).toHaveCount(2);
  await page.screenshot({ path: 'test-results/neu-karte.png' });
  // Etwas Landschaft ist aufgenommen (nicht nur Hintergrund)
  const colors = await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('.map-canvas')!;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    const set = new Set<number>();
    for (let i = 0; i < d.length; i += 4 * 97) set.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    return set.size;
  });
  expect(colors).toBeGreaterThan(4);
  await page.locator('.map-del').last().click();
  await expect(page.locator('.map-item')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as any).__bc.screen === 'playing');
  await page.evaluate(() => (window as any).__bc.quit());
  await page.waitForFunction(() => (window as any).__bc.screen === 'worlds' && (window as any).__bc.worlds().length === 1);
  await page.evaluate(() => (window as any).__bc.play((window as any).__bc.worlds()[0].id));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  await page.evaluate(() => (window as any).__bc.simulateLock());
  await page.keyboard.press('KeyM');
  await expect(page.locator('.map-item')).toContainText('Lagerplatz am See');
  expect(errors).toEqual([]);
});

test('Einrichtung: Tafel beschriften, Schild in die Nebenhand, Elixier brauen und trinken', async ({ page }) => {
  const { errors, p } = await start(page, 'survival', false);
  await hold(page, 'schrifttafel');
  await aim(page, p.x + 0.5, p.y, p.z - 1.5);
  await rightClick(page);
  await expect(page.locator('.sign-board input').first()).toBeFocused();
  await page.keyboard.type('Eier & Milch');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Gemeinsam teilen');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as any).__bc.screen === 'playing');
  await page.waitForFunction(() => (window as any).__bc.signs() === 1);
  await page.screenshot({ path: 'test-results/neu-tafel.png' });

  await page.evaluate(() => (window as any).__bc.simulateLock());
  await hold(page, 'rundschild');
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => (window as any).__bc.state().offhand?.id === (window as any).__bc.itemId('rundschild'));
  await expect(page.locator('.hotbar .offhand img')).toBeVisible();

  await page.evaluate(([x, y, z]) => {
    const b = (window as any).__bc;
    b.setBlock(x + 2, y, z, 180);
    for (const [k, n] of [['wasserflasche', 1], ['sonnenkelch', 1], ['kohle', 1]] as const) b.give(b.itemId(k), n);
  }, [p.x, p.y, p.z]);
  await aim(page, p.x + 2.5, p.y + 0.6, p.z + 0.5);
  await rightClick(page);
  await page.waitForFunction(() => (window as any).__bc.screen === 'inventory');
  for (const k of ['wasserflasche', 'sonnenkelch', 'kohle']) {
    const i = await page.evaluate((k) => (window as any).__bc.window().findIndex((s: any) => s?.id === (window as any).__bc.itemId(k)), k);
    await page.click(`[data-slot="${i}"]`, { modifiers: ['Shift'] });
  }
  await expect(page.locator('.kettle-hint')).toContainText('Elixier der Eile');
  await page.evaluate(() => (window as any).__bc.tick(300));
  await page.waitForFunction(() => (window as any).__bc.window()[3]?.id === (window as any).__bc.itemId('elixier_eile'));
  await page.click('[data-slot="3"]', { modifiers: ['Shift'] });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as any).__bc.screen === 'playing');
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.send({ t: 'pickBlock', id: b.itemId('elixier_eile') });
    b.send({ t: 'eat' });
  });
  await expect(page.locator('.effect')).toContainText('Eile');
  expect(errors).toEqual([]);
});

test('Moosfuchs zähmen und setzen lassen, Glutfalter einfangen', async ({ page }) => {
  const { errors, p } = await start(page, 'survival', false);
  const fox = await page.evaluate(([x, y, z]) => (window as any).__bc.spawnMob(13, x + 0.5, y, z - 2, { idleTimer: 9999 }), [p.x, p.y, p.z]);
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.give(b.itemId('waldbeeren'), 40);
  });
  await hold(page, 'waldbeeren');
  // Zähmen gelingt zufällig bei etwa jedem dritten Versuch
  for (let i = 0; i < 40; i++) {
    const tame = await page.evaluate((id) => {
      const b = (window as any).__bc;
      b.send({ t: 'useMob', mob: id });
      b.tick(1);
      return b.sim().mobs.list.get(id).variant;
    }, fox);
    if (tame) break;
  }
  expect(await page.evaluate((id) => (window as any).__bc.sim().mobs.list.get(id).variant, fox)).toBe(1);
  await page.evaluate((id) => {
    const b = (window as any).__bc;
    b.send({ t: 'selectSlot', slot: 8 });
    b.send({ t: 'useMob', mob: id });
  }, fox);
  expect(await page.evaluate((id) => (window as any).__bc.sim().mobs.list.get(id).sitting, fox)).toBe(true);
  await page.evaluate(() => (window as any).__bc.frames(5));
  await page.screenshot({ path: 'test-results/neu-fuchs.png' });

  await page.evaluate(([x, y, z]) => {
    const b = (window as any).__bc;
    b.setTime(18000);
    b.give(b.itemId('glasflasche'), 1);
    b.send({ t: 'pickBlock', id: b.itemId('glasflasche') });
    b.send({ t: 'useMob', mob: b.spawnMob(16, x + 1.5, y + 1, z + 0.5) });
  }, [p.x, p.y, p.z]);
  await page.waitForFunction(() => {
    const b = (window as any).__bc;
    return b.state().main.some((s: any) => s?.id === b.itemId('falterglas'));
  });
  expect(errors).toEqual([]);
});

test('Sternenlinse trägt nachts Bauwerke in die Karte ein', async ({ page }) => {
  const { errors, p } = await start(page, 'survival', false);
  await page.evaluate(([x, y, z]) => (window as any).__bc.setBlock(x, y, z - 2, 182), [p.x, p.y, p.z]);
  await page.evaluate(() => (window as any).__bc.setTime(6000));
  await aim(page, p.x + 0.5, p.y + 0.5, p.z - 1.5);
  await rightClick(page);
  await expect(page.locator('.notice')).toContainText('Himmelblau');
  await page.evaluate(() => {
    (window as any).__bc.setTime(18000);
    (window as any).__bc.weather(0);
  });
  await page.waitForTimeout(400);
  await rightClick(page);
  await page.waitForFunction(() => (window as any).__bc.waypoints().length > 0);
  const names: string[] = await page.evaluate(() => (window as any).__bc.waypoints().map((w: any) => w.name));
  // Alle Wahrzeichen des Spiels sind erlaubt, auch künftige
  const known: string[] = Object.values(LANDMARK_NAMES);
  for (const n of names) expect(known.includes(n) || /^Dorf [A-ZÄÖÜ][a-zäöü]+$/.test(n), n).toBe(true);
  expect(errors).toEqual([]);
});
