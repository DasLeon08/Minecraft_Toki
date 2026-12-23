/** Neu in 0.6.1: Sprinten auf Strg, abgefangene Browser-Tasten und Bewegungen in der Ich-Ansicht. */
import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
async function start(page: Page, keys?: { name: string; value: unknown }): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (keys) await page.addInitScript((k) => localStorage.setItem(k.name, JSON.stringify(k.value)), keys);
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(() => void (window as any).__bc.create('Tasten', 'Tal', 'survival'));
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.simulateLock();
    b.mobSpawning(false);
    b.setTime(5000);
    // Lange Bahn: genug Platz auch auf langsamen Rechnern
    for (let z = -110; z <= 4; z++) for (let x = -2; x <= 2; x++) b.setBlock(x, 120, z, 1);
    b.teleport(0.5, 121, 2.5, false);
    b.look(0, 0);
  });
  await page.waitForFunction(() => (window as any).__bc.player().onGround);
  return errors;
}

/** Uhr des Spiels verlangsamen: Rechner mit 3 Bildern pro Sekunde überspringen sonst kurze Bewegungen. */
const slowable = (page: Page) =>
  page.addInitScript(() => {
    const real = performance.now.bind(performance);
    let from = real();
    let at = from;
    let factor = 1;
    const now = (): number => at + (real() - from) * factor;
    performance.now = now;
    (window as any).tempo = (f: number) => {
      at = now();
      from = real();
      factor = f;
    };
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => raf(() => cb(now()));
  });

const sprinting = (page: Page): Promise<boolean> => page.evaluate(() => (window as any).__bc.player().sprinting);
const waitSprint = (page: Page, on: boolean) => page.waitForFunction((v) => (window as any).__bc.player().sprinting === v, on);
/** Zurück an den Anfang der Bahn. */
const back = (page: Page) => page.evaluate(() => (window as any).__bc.teleport(0.5, 121, 2.5, false));
/** Mehrere Bilder und Ticks abwarten. */
const settle = (page: Page) => page.evaluate(() => (window as any).__bc.frames(12));

test('Strg sprintet (auch nur angetippt), doppeltes W nicht mehr, R weiterhin', async ({ page }) => {
  const errors = await start(page);

  // Doppeltes W: nur gehen
  await page.keyboard.press('KeyW');
  await page.keyboard.down('KeyW');
  await settle(page);
  expect(await sprinting(page)).toBe(false);

  // Strg antippen genügt, solange W gedrückt bleibt
  await page.keyboard.press('ControlLeft');
  await waitSprint(page, true);
  await settle(page);
  expect(await sprinting(page)).toBe(true);
  await page.keyboard.up('KeyW');
  await waitSprint(page, false);

  // Danach wieder normales Gehen
  await back(page);
  await page.keyboard.down('KeyW');
  await settle(page);
  expect(await sprinting(page)).toBe(false);
  await page.keyboard.up('KeyW');

  // Strg halten und R
  for (const key of ['ControlLeft', 'KeyR']) {
    await back(page);
    await page.keyboard.down(key);
    await page.keyboard.down('KeyW');
    await waitSprint(page, true);
    await page.keyboard.up('KeyW');
    await page.keyboard.up(key);
    await waitSprint(page, false);
  }
  expect(errors).toEqual([]);
});

test('Browser-Kürzel mit Strg sind beim Spielen abgefangen, auch bei gehaltener Taste', async ({ page }) => {
  const errors = await start(page);
  const taken = await page.evaluate(() => {
    const press = (code: string, repeat: boolean): boolean => !document.body.dispatchEvent(new KeyboardEvent('keydown', { code, ctrlKey: true, repeat, cancelable: true, bubbles: true }));
    return ['KeyS', 'KeyD', 'Digit1', 'KeyF'].flatMap((c) => [press(c, false), press(c, true)]);
  });
  expect(taken).toEqual(taken.map(() => true));
  expect(errors).toEqual([]);
});

test('Alte Belegung bekommt Strg, eine eigene bleibt', async ({ page, browser }) => {
  await start(page, { name: 'bc.keys.v1', value: { sprint: ['KeyR'], jump: ['KeyJ'] } });
  await page.keyboard.down('ControlLeft');
  await page.keyboard.down('KeyW');
  await waitSprint(page, true);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ControlLeft');

  const own = await browser.newPage();
  await start(own, { name: 'bc.keys.v1', value: { sprint: ['KeyC'] } });
  await own.keyboard.down('ControlLeft');
  await own.keyboard.down('KeyW');
  await settle(own);
  expect(await sprinting(own)).toBe(false);
  await own.keyboard.press('KeyC');
  await waitSprint(own, true);
  await own.close();
});

test('Kamera wippt beim Laufen, kippt bei Treffern und zielt trotzdem ruhig; Truhe klappt auf', async ({ page }) => {
  await slowable(page);
  const errors = await start(page);
  await page.keyboard.down('KeyW');
  const range = await page.evaluate(async () => {
    const b = (window as any).__bc;
    const cam = b.renderer().camera;
    let lo = Infinity;
    let hi = -Infinity;
    // Nach Strecke statt Bildern: Auf langsamen Rechnern liefe die Figur sonst über das Ende der Bahn hinaus
    while (b.player().z > -40) {
      await b.frames(1);
      if (b.player().z > -1) continue;
      const y = cam.position.y - b.player().y;
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    return { lo, hi };
  });
  await page.keyboard.up('KeyW');
  expect(range.hi - range.lo).toBeGreaterThan(0.03);
  expect(range.hi - range.lo).toBeLessThan(0.15);

  const tilt = await page.evaluate(async () => {
    const b = (window as any).__bc;
    await b.frames(30);
    const s = b.sim();
    const p = s.getPlayer(1);
    const rest = Math.abs(b.renderer().camera.rotation.z);
    (window as any).tempo(0.1);
    s.hurtPlayer(p, 1, 'mob', { x: p.x + 3, y: p.y, z: p.z, strength: 0 });
    let most = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < 500) {
      await b.frames(1);
      most = Math.max(most, Math.abs(b.renderer().camera.rotation.z));
    }
    (window as any).tempo(1);
    return { rest, most };
  });
  expect(tilt.rest).toBeLessThan(0.02);
  expect(tilt.most).toBeGreaterThan(0.15);

  // Truhe vor der Nase öffnen und schliessen
  const at = await page.evaluate(() => {
    const b = (window as any).__bc;
    const p = b.player();
    const pos = { x: Math.floor(p.x), y: 121, z: Math.floor(p.z) - 2 };
    b.give(b.itemId('bc:truhe'), 1);
    b.look(0, -0.6);
    return pos;
  });
  await page.keyboard.press('Digit1');
  await page.waitForFunction(() => (window as any).__bc.input().target);
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  const chest = await page.waitForFunction((q) => {
    const b = (window as any).__bc;
    for (let z = q.z - 2; z <= q.z + 2; z++) if (b.blockInfo(q.x, 121, z).kind === 'chest') return { x: q.x, y: 121, z };
    return null;
  }, at);
  const pos = (await chest.jsonValue())!;
  await page.evaluate((q) => (window as any).__bc.send({ t: 'useBlock', ...q }), pos);
  const lid = (q: { x: number; y: number; z: number }): number => (window as any).__bc.renderer().lids.amount(q.x, q.y, q.z);
  await page.waitForFunction(lid as any, pos);
  await page.waitForFunction((q) => (window as any).__bc.renderer().lids.amount(q.x, q.y, q.z) === 1, pos);
  await page.evaluate(() => (window as any).__bc.send({ t: 'closeWindow' }));
  await page.waitForFunction(() => (window as any).__bc.renderer().lids.count === 0);
  expect(await page.evaluate((q) => (window as any).__bc.blockInfo(q.x, q.y, q.z).kind, pos)).toBe('chest');
  expect(errors).toEqual([]);
});
