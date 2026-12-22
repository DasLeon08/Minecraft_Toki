/**
 * Spielabläufe der Version 0.2 mit echten Mausklicks und Tasten:
 * Bett und Tür, Feld bis Brot, Zucht und Kampf, Runen und Handel, alte Spielstände.
 */
import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    __bc: any;
  }
}

type Pos = { x: number; y: number; z: number };

/** Bei einem Fehlschlag den Spielzustand ausgeben – das Protokoll der CI ist oft die einzige Spur. */
test.afterEach(async ({ page }, info) => {
  if (info.status === info.expectedStatus) return;
  const state = await page.evaluate(() => ({ screen: window.__bc?.screen, input: window.__bc?.input?.(), player: window.__bc?.player?.() })).catch(() => null);
  console.log(`Zustand bei «${info.title}»: ${JSON.stringify(state)}`);
});

async function menu(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.setDefaultTimeout(90_000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('WebGL')) errors.push(m.text());
  });
  await page.goto('/?test=1&nosw=1');
  await page.waitForFunction(() => window.__bc?.screen === 'menu', null, { timeout: 30_000 });
  return errors;
}

/** Neue Überlebens-Welt; der Spieler steht auf einer freien Grasfläche ohne fremde Kreaturen. */
async function start(page: Page, name: string): Promise<{ errors: string[]; p: Pos }> {
  const errors = await menu(page);
  await page.evaluate((n) => window.__bc.create(n, 'Ablauf', 'survival'), name);
  await page.waitForFunction(() => window.__bc.ready, null, { timeout: 120_000 });
  const p = await page.evaluate(() => {
    const b = window.__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(5000);
    const q = b.player();
    const [x, y, z] = [Math.floor(q.x), Math.floor(q.y), Math.floor(q.z)];
    for (let dx = -5; dx <= 5; dx++)
      for (let dz = -5; dz <= 5; dz++) {
        for (let dy = 0; dy < 5; dy++) b.setBlock(x + dx, y + dy, z + dz, 0);
        b.setBlock(x + dx, y - 2, z + dz, 2);
        b.setBlock(x + dx, y - 1, z + dz, 3);
      }
    b.teleport(x + 0.5, y, z + 0.5, false);
    return { x, y, z };
  });
  await frames(page, 3);
  return { errors, p };
}

/** Wartet auf gezeichnete Bilder statt auf Millisekunden – so laufen die Tests auf jedem Rechner gleich. */
const frames = (page: Page, n = 2) => page.evaluate((n) => window.__bc.frames(n), n);

/** Blickt auf einen Punkt der Welt. */
const aim = (page: Page, x: number, y: number, z: number) =>
  page.evaluate(
    ([x, y, z]) => {
      const p = window.__bc.player();
      const [dx, dy, dz] = [x - p.x, y - (p.y + 1.62), z - p.z];
      window.__bc.look(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    },
    [x, y, z],
  );
const give = (page: Page, items: [string, number][]) =>
  page.evaluate((l) => {
    for (const [k, n] of l) {
      const id = window.__bc.itemId(k);
      if (id < 0) throw new Error(`Item fehlt: ${k}`);
      window.__bc.give(id, n);
    }
  }, items);
const count = (page: Page, key: string) =>
  page.evaluate((k) => {
    const id = window.__bc.itemId(k);
    return window.__bc.state().main.reduce((n: number, s: any) => n + (s?.id === id ? s.count : 0), 0);
  }, key);
const hold = async (page: Page, key: string) => {
  const i = await page.evaluate((k) => window.__bc.state().main.findIndex((s: any, i: number) => i < 9 && s?.id === window.__bc.itemId(k)), key);
  expect(i, `${key} in der Hotbar`).toBeGreaterThanOrEqual(0);
  await page.keyboard.press(`Digit${i + 1}`);
  await page.waitForFunction((i) => window.__bc.state().selected === i, i);
};
/**
 * Klick auf das angepeilte Ziel. Als Ereignis ausgelöst statt mit der echten Maus: Der Browser fängt sie
 * im Test manchmal wirklich ein und verdreht dabei die Blickrichtung.
 */
const press = async (page: Page, button: 0 | 2, down: boolean) =>
  page.evaluate(([button, down]) => {
    const target = document.querySelector('canvas.game-canvas')!;
    target.dispatchEvent(new MouseEvent(down ? 'mousedown' : 'mouseup', { button: button as number, bubbles: true, cancelable: true }));
  }, [button, down] as const);
const rightClick = async (page: Page) => {
  await frames(page); // Ziel wird pro Bild neu bestimmt
  await press(page, 2, true);
  await frames(page);
  await press(page, 2, false);
  await frames(page);
};
const block = (page: Page, x: number, y: number, z: number) => page.evaluate(([x, y, z]) => window.__bc.getBlock(x, y, z), [x, y, z]);
const closeWindow = async (page: Page) => {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__bc.screen === 'playing');
  await page.evaluate(() => window.__bc.simulateLock());
};
const slotWith = (page: Page, key: string, from: number) =>
  page.evaluate(({ key, from }) => window.__bc.window().findIndex((s: any, i: number) => i >= from && s?.id === window.__bc.itemId(key)), { key, from });

test('Erste Nacht: Tür und Bett setzen, schlafen, am Morgen aufwachen', async ({ page }) => {
  const { errors, p } = await start(page, 'Nacht');
  await give(page, [
    ['eichentuer', 1],
    ['bett', 1],
    ['fackel', 4],
  ]);
  // Tür: steht zwei Blöcke hoch, geht mit Rechtsklick auf und zu
  await hold(page, 'eichentuer');
  await aim(page, p.x + 0.5, p.y, p.z - 2.5);
  await rightClick(page);
  const shut = await block(page, p.x, p.y, p.z - 3);
  expect(shut).toBeGreaterThan(0);
  expect(await block(page, p.x, p.y + 1, p.z - 3)).toBeGreaterThan(0);
  expect(await count(page, 'eichentuer')).toBe(0);
  await aim(page, p.x + 0.5, p.y + 0.9, p.z - 2.5);
  await rightClick(page);
  const open = await block(page, p.x, p.y, p.z - 3);
  expect(open).not.toBe(shut);
  await page.screenshot({ path: 'test-results/ablauf-tuer.png' });

  // Bett: tagsüber nur Wiedereinstieg, nachts schlafen
  await hold(page, 'bett');
  await aim(page, p.x + 2.5, p.y, p.z + 0.5);
  await rightClick(page);
  expect(await block(page, p.x + 2, p.y, p.z)).toBeGreaterThan(0);
  expect(await block(page, p.x + 3, p.y, p.z)).toBeGreaterThan(0);
  await hold(page, 'fackel');
  await aim(page, p.x + 2.5, p.y + 0.4, p.z + 0.5);
  await rightClick(page);
  await expect(page.locator('.notice')).toContainText('nur nachts');
  await page.evaluate(() => window.__bc.setTime(15000));
  await frames(page, 3);
  await page.screenshot({ path: 'test-results/ablauf-nacht.png' });
  await rightClick(page);
  await expect(page.locator('.sleep')).toBeVisible();
  await page.waitForFunction(() => window.__bc.goals().includes('bett'), null, { timeout: 90_000 });
  const time = await page.evaluate(() => window.__bc.time % 24000);
  expect(time).toBeLessThan(2000);
  await expect(page.locator('.sleep')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Vom Feld zum Brot: Hacke, Saat, Kompost, Ernte, Rezeptbuch', async ({ page }) => {
  const { errors, p } = await start(page, 'Bauernhof');
  await give(page, [
    ['stein_hacke', 1],
    ['weizensamen', 6],
    ['kompost', 40],
    ['werktisch', 1],
  ]);
  const cells = [-1, 0, 1].map((dx) => [p.x + dx, p.z - 2] as const);
  await hold(page, 'stein_hacke');
  for (const [x, z] of cells) {
    await aim(page, x + 0.5, p.y, z + 0.5);
    await rightClick(page);
  }
  await hold(page, 'weizensamen');
  for (const [x, z] of cells) {
    await aim(page, x + 0.5, p.y - 0.06, z + 0.5);
    await rightClick(page);
    expect(await block(page, x, p.y, z), 'Saat').toBeGreaterThan(0);
  }
  await hold(page, 'kompost');
  for (const [x, z] of cells) {
    await aim(page, x + 0.5, p.y + 0.05, z + 0.5);
    for (let i = 0; i < 9; i++) {
      if ((await page.evaluate(([x, y, z]) => window.__bc.blockInfo(x, y, z), [x, p.y, z])).state === 7) break;
      await rightClick(page);
    }
  }
  await page.screenshot({ path: 'test-results/ablauf-feld.png' });
  for (const [x, z] of cells) {
    await aim(page, x + 0.5, p.y + 0.2, z + 0.5);
    await frames(page);
    await press(page, 0, true);
    await page.waitForFunction(([x, y, z]) => window.__bc.getBlock(x, y, z) === 0, [x, p.y, z] as const, { timeout: 60_000 });
    await press(page, 0, false);
  }
  await page.evaluate(() => {
    window.__bc.tick(30);
    for (const e of window.__bc.items()) {
      window.__bc.teleport(e.x, Math.floor(e.y), e.z, false);
      window.__bc.tick(3);
    }
  });
  await page.evaluate((p) => window.__bc.teleport(p.x + 0.5, p.y, p.z + 0.5, false), p);
  expect(await count(page, 'weizengarbe')).toBe(3);

  // Werktisch setzen und Brot über das Rezeptbuch backen
  await hold(page, 'werktisch');
  await aim(page, p.x + 0.5, p.y, p.z + 2.5);
  await rightClick(page);
  await rightClick(page);
  await page.waitForFunction(() => window.__bc.screen === 'inventory');
  await page.locator('.recipes input.search').fill('Brot');
  await page.locator('.recipe.ready').first().click();
  await expect(page.locator('[data-slot="0"] img')).toBeVisible();
  await page.screenshot({ path: 'test-results/ablauf-rezeptbuch.png' });
  await page.click('[data-slot="0"]', { modifiers: ['Shift'] });
  expect(await count(page, 'brot')).toBe(1);
  await closeWindow(page);
  await page.waitForFunction(() => ['acker', 'brot'].every((g) => window.__bc.goals().includes(g)));
  expect(errors).toEqual([]);
});

test('Der Blick springt nicht, wenn der Browser die Maus erst verspätet einfängt', async ({ page }) => {
  // Das Einfangen dauert auf langsamen Rechnern; danach meldet der Browser den Sprung zur Bildmitte als Mausbewegung
  await page.addInitScript(() => {
    const request = Element.prototype.requestPointerLock;
    Element.prototype.requestPointerLock = function (this: Element) {
      return new Promise((ok, no) => {
        setTimeout(() => {
          const r = request.call(this) as unknown;
          if (r instanceof Promise) r.then(ok, no);
          else ok(undefined);
        }, 400);
      });
    } as typeof request;
    // Der Sprung selbst, wie ihn ein ausgelasteter Rechner erst lange nach dem Einfangen meldet
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement) setTimeout(() => document.dispatchEvent(new MouseEvent('mousemove', { movementX: 540, movementY: -210 })), 300);
    });
  });
  const { errors, p } = await start(page, 'Blick');
  await page.evaluate(([x, y, z]) => window.__bc.setBlock(x, y, z - 2, 29), [p.x, p.y, p.z]);
  for (let i = 0; i < 2; i++) {
    await aim(page, p.x + 0.5, p.y + 0.6, p.z - 1.5);
    await rightClick(page);
    await page.waitForFunction(() => window.__bc.screen === 'inventory');
    await page.mouse.move(180 + i * 700, 120 + i * 400, { steps: 3 }); // weit weg von der Mitte
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__bc.screen === 'playing');
    const yaw = await page.evaluate(() => window.__bc.input().yaw);
    await page.waitForTimeout(700);
    await frames(page, 3);
    expect(Math.abs((await page.evaluate(() => window.__bc.input().yaw)) - yaw)).toBeLessThan(0.01);
    await page.evaluate(() => window.__bc.simulateLock());
  }
  expect(errors).toEqual([]);
});

test('Tiere züchten, Gegner besiegen, Erfahrung sammeln, essen', async ({ page }) => {
  const { errors, p } = await start(page, 'Kampf');
  await give(page, [
    ['weizengarbe', 6],
    ['eisen_schwert', 1],
    ['brot', 3],
    ['bogen', 1],
    ['pfeil', 10],
  ]);
  // Zwei Hornrinder füttern (Rechtsklick auf das Tier)
  await hold(page, 'weizengarbe');
  for (const dx of [-1, 1]) {
    const id = await page.evaluate(([x, y, z]) => window.__bc.spawnMob(2, x, y, z), [p.x + 0.5 + dx, p.y, p.z - 1.8]);
    for (let i = 0; i < 6 && !(await page.evaluate((id) => window.__bc.mobs().find((m: any) => m.id === id)?.love, id)); i++) {
      const m = await page.evaluate((id) => window.__bc.mobs().find((m: any) => m.id === id), id);
      await aim(page, m.x, m.y + 0.8, m.z);
      await rightClick(page);
    }
  }
  expect(await count(page, 'weizengarbe')).toBe(4);
  await page.evaluate(() => window.__bc.tick(500));
  expect(await page.evaluate(() => window.__bc.mobs().filter((m: any) => m.baby).length)).toBe(1);
  await frames(page, 3);
  await page.screenshot({ path: 'test-results/ablauf-zucht.png' });

  // Moderling in der Nacht mit echten Linksklicks besiegen
  await page.evaluate(([x, y, z]) => {
    window.__bc.mobSpawning(false);
    window.__bc.setTime(18000);
    // Arena mit Wänden: sonst stossen Treffer den Spieler den Hang hinunter ins Wasser
    for (let dx = -3; dx <= 3; dx++)
      for (let dz = -6; dz <= 2; dz++)
        for (let dy = -1; dy < 4; dy++) window.__bc.setBlock(x + dx, y + dy, z + dz, dy < 0 || Math.abs(dx) === 3 || dz === -6 || dz === 2 ? 1 : 0);
    window.__bc.teleport(x + 0.5, y, z + 0.5, false);
    window.__bc.spawnMob(4, x + 0.5, y, z - 3.5);
  }, [p.x, p.y, p.z]);
  await hold(page, 'eisen_schwert');
  const t0 = Date.now();
  while (Date.now() - t0 < 120_000) {
    const m = await page.evaluate(() => {
      window.__bc.hurt(-20, 0); // der Test prüft den Angriff, nicht das Überleben
      return window.__bc.mobs()[0];
    });
    if (!m || m.dying) break;
    await aim(page, m.x, m.y + 1, m.z);
    await frames(page, 1);
    await press(page, 0, true);
    await frames(page, 1);
    await press(page, 0, false);
    if (Date.now() - t0 < 3000) await page.screenshot({ path: 'test-results/ablauf-kampf.png' });
    await page.waitForTimeout(450);
  }
  await page.waitForFunction(() => window.__bc.goals().includes('kampf'), null, { timeout: 60_000 });
  await page.evaluate(() => {
    window.__bc.tick(30);
    for (const e of window.__bc.items()) {
      window.__bc.teleport(e.x, Math.floor(e.y), e.z, false);
      window.__bc.tick(4);
    }
  });
  const st = await page.evaluate(() => window.__bc.state());
  expect(st.level + st.xp).toBeGreaterThan(0);

  // Bogen spannen und loslassen verbraucht einen Pfeil
  await hold(page, 'bogen');
  await page.evaluate(() => window.__bc.look(0, 0.3));
  const arrows = await count(page, 'pfeil');
  await press(page, 2, true);
  await page.waitForTimeout(1300);
  await page.screenshot({ path: 'test-results/ablauf-bogen.png' });
  await press(page, 2, false);
  await page.waitForFunction((n) => {
    const id = window.__bc.itemId('pfeil');
    return window.__bc.state().main.reduce((c: number, s: any) => c + (s?.id === id ? s.count : 0), 0) === n - 1;
  }, arrows);

  // Hunger stillen (Rechtsklick gedrückt halten)
  await page.evaluate(() => window.__bc.hurt(0, 8));
  await hold(page, 'brot');
  await press(page, 2, true);
  await page.waitForFunction(() => window.__bc.state().hunger > 12, null, { timeout: 60_000 });
  await press(page, 2, false);
  expect(errors).toEqual([]);
});

test('Runentisch, Amboss und Handel mit einem Siedler', async ({ page }) => {
  const { errors, p } = await start(page, 'Runen');
  await give(page, [
    ['eisen_schwert', 1],
    ['runenkristall', 6],
    ['kohle', 64],
  ]);
  await page.evaluate(([x, y, z]) => {
    const b = window.__bc;
    b.addXp(1500);
    b.setBlock(x, y, z - 2, 75);
    for (let dx = -2; dx <= 2; dx++) for (let h = 0; h < 2; h++) b.setBlock(x + dx, y + h, z - 4, 74);
    b.setBlock(x + 2, y, z, 76);
  }, [p.x, p.y, p.z]);
  await aim(page, p.x + 0.5, p.y + 0.6, p.z - 1.5);
  await rightClick(page);
  await page.waitForFunction(() => window.__bc.screen === 'inventory');
  await page.click(`[data-slot="${await slotWith(page, 'eisen_schwert', 2)}"]`, { modifiers: ['Shift'] });
  await page.click(`[data-slot="${await slotWith(page, 'runenkristall', 2)}"]`, { modifiers: ['Shift'] });
  await frames(page, 3);
  await page.screenshot({ path: 'test-results/ablauf-runen.png' });
  const level = await page.evaluate(() => window.__bc.state().level);
  await page.locator('.rune-offer:not(:disabled)').last().click();
  await page.waitForFunction(() => window.__bc.window()[0]?.runes?.length > 0);
  expect(await page.evaluate(() => window.__bc.state().level)).toBeLessThan(level);
  await page.hover('[data-slot="0"]');
  await frames(page, 3);
  await page.screenshot({ path: 'test-results/ablauf-runen2.png' });
  await closeWindow(page);

  await aim(page, p.x + 2.5, p.y + 0.8, p.z + 0.5);
  await rightClick(page);
  await page.waitForFunction(() => window.__bc.screen === 'inventory');
  await expect(page.locator('.window')).toContainText(/Amboss|Lege/i);
  await page.screenshot({ path: 'test-results/ablauf-amboss.png' });
  await closeWindow(page);

  // Siedler (Schmied), der Kohle kauft
  await page.evaluate(([x, y, z]) => {
    const b = window.__bc;
    b.mobSpawning(false);
    for (let seed = 1; seed < 200; seed++) {
      const id = b.spawnMob(9, x + 0.5, y, z + 2.3, { profession: 1, seed });
      b.send({ t: 'useMob', mob: id });
      if (b.trades()?.some((t: any) => t.cost.id === b.itemId('kohle'))) return;
      b.send({ t: 'closeWindow' });
      b.mobSpawning(false);
    }
  }, [p.x, p.y, p.z]);
  await page.waitForFunction(() => window.__bc.screen === 'inventory');
  await frames(page, 3);
  await page.screenshot({ path: 'test-results/ablauf-handel.png' });
  await page.locator('.trade:not(:disabled)').first().click();
  await page.waitForFunction(() => window.__bc.goals().includes('handel'));
  expect(await count(page, 'goldmuenze')).toBeGreaterThan(0);
  await closeWindow(page);
  expect(errors).toEqual([]);
});

test('Spielstand aus Version 0.1 importieren und unverändert weiterspielen', async ({ page }) => {
  const errors = await menu(page);
  await page.locator('button', { hasText: 'Einzelspieler' }).click();
  await page.locator('input[type=file]').setInputFiles('tests/fixtures/welt-0.1.bcworld');
  await page.waitForFunction(() => window.__bc.worlds().length === 1, null, { timeout: 15_000 });
  await page.evaluate(() => window.__bc.play(window.__bc.worlds()[0].id));
  await page.waitForFunction(() => window.__bc.ready, null, { timeout: 120_000 });
  const { readFileSync } = await import('node:fs');
  const want = JSON.parse(readFileSync('tests/fixtures/welt-0.1.json', 'utf8'));
  const wrong = await page.evaluate((l) => l.filter(([x, y, z, id]: number[]) => window.__bc.getBlock(x, y, z) !== id), [...want.blocks, ...want.terrain]);
  expect(wrong).toEqual([]);
  const main = await page.evaluate(() => window.__bc.state().main);
  expect(main).toEqual(want.state.main);
  await page.evaluate(() => window.__bc.simulateLock());
  await frames(page, 3);
  await page.screenshot({ path: 'test-results/ablauf-alte-welt.png' });
  await page.evaluate(() => window.__bc.save());
  expect(errors).toEqual([]);
});
