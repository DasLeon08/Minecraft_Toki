/** Handy-Steuerung: Spielen nur mit den Fingern, hoch und quer. */
import { devices, expect, test, type CDPSession, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
const SETTINGS = JSON.stringify({ renderDistance: 3, renderScale: 0.4, autoJump: true });

class Fingers {
  private readonly down = new Map<number, { x: number; y: number }>();
  constructor(private readonly cdp: CDPSession, private readonly page: Page) {}
  private send(type: 'touchStart' | 'touchMove' | 'touchEnd'): Promise<unknown> {
    return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...this.down].map(([id, p]) => ({ id, ...p })) });
  }
  async press(x: number, y: number, id = 1): Promise<void> {
    this.down.set(id, { x, y });
    await this.send('touchStart');
  }
  async move(x: number, y: number, id = 1): Promise<void> {
    this.down.set(id, { x, y });
    await this.send('touchMove');
  }
  async release(id = 1): Promise<void> {
    this.down.delete(id);
    await this.send(this.down.size ? 'touchMove' : 'touchEnd');
  }
  async tap(x: number, y: number): Promise<void> {
    // Ein echter Finger wartet nicht, bis die Seite das Drücken verarbeitet hat
    const pressed = this.press(x, y);
    await this.release();
    await pressed;
    await frames(this.page);
  }
}

const frames = (page: Page, n = 3): Promise<void> => page.evaluate((k) => (window as any).__bc.frames(k), n);

/** Welt mit ebener Bühne in der Luft; die Figur steht in der Mitte und schaut nach vorn unten. */
async function start(page: Page): Promise<{ errors: string[]; f: Fingers; w: number; h: number }> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((s) => localStorage.setItem('bc.settings.v1', s), SETTINGS);
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window as any).__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.locator('button', { hasText: 'Einzelspieler' }).tap();
  await page.locator('button', { hasText: 'Neue Welt' }).tap();
  await page.locator('button', { hasText: 'Welt erstellen' }).tap();
  await page.waitForFunction(() => (window as any).__bc.ready, null, { timeout: 120_000 });
  await page.evaluate(() => {
    const b = (window as any).__bc;
    b.mobSpawning(false);
    b.setTime(5000);
    for (let x = -8; x <= 8; x++) for (let z = -40; z <= 4; z++) b.setBlock(x, 119, z, 3);
    b.teleport(0.5, 120, 0.5, false);
    b.look(0, -0.45);
  });
  await page.waitForFunction(() => (window as any).__bc.player().onGround);
  const size = page.viewportSize()!;
  return { errors, f: new Fingers(await page.context().newCDPSession(page), page), w: size.width, h: size.height };
}

const give = (page: Page, key: string, n: number) => page.evaluate(([k, c]) => (window as any).__bc.give((window as any).__bc.itemId(k), c), [key, n] as const);
const player = (page: Page) => page.evaluate(() => (window as any).__bc.player());
const state = (page: Page) => page.evaluate(() => (window as any).__bc.state());

for (const [name, device] of [
  ['hoch', 'Pixel 7'],
  ['quer', 'iPhone SE landscape'],
] as const) {
  test.describe(`Handy ${name}`, () => {
    const { viewport, deviceScaleFactor, userAgent, isMobile, hasTouch } = devices[device];
    test.use({ viewport, deviceScaleFactor: Math.min(1.5, deviceScaleFactor), userAgent, isMobile, hasTouch });

    test('bauen, abbauen, umschauen, laufen und dabei drehen', async ({ page }) => {
      const { errors, f, w, h } = await start(page);
      await give(page, 'eichenbretter', 8);
      await frames(page);

      // Tippen setzt einen Block auf die Stelle unter dem Finger
      await f.tap(w * 0.5, h * 0.62);
      await page.waitForFunction(() => (window as any).__bc.state().main[0]?.count === 7);
      const at = await page.evaluate(() => {
        for (let z = 0; z > -6; z--) if ((window as any).__bc.getBlock(0, 120, z)) return z;
        return 99;
      });
      expect(at).toBeLessThan(0);

      // Halten baut ihn wieder ab
      await f.press(w * 0.5, h * 0.6);
      await page.waitForFunction((z) => (window as any).__bc.getBlock(0, 120, z) === 0, at, { timeout: 60_000 });
      await f.release();

      // Mit einem Finger laufen, mit dem anderen umschauen
      const stick = (await page.locator('.touch-stick').boundingBox())!;
      const [cx, cy] = [stick.x + stick.width / 2, stick.y + stick.height / 2];
      const before = await player(page);
      await f.press(cx, cy, 1);
      await f.move(cx, cy - stick.height, 1);
      await page.waitForFunction((z) => (window as any).__bc.player().z < z - 1.5, before.z);
      expect((await player(page)).sprinting).toBe(true);
      const yaw = await page.evaluate(() => (window as any).__bc.input().yaw);
      await f.press(w * 0.62, h * 0.35, 2);
      for (let i = 1; i <= 6; i++) await f.move(w * 0.62 - i * 8, h * 0.35, 2);
      await frames(page);
      expect(await page.evaluate(() => (window as any).__bc.input().yaw)).not.toBe(yaw);
      await f.release(2);
      const mid = await player(page);
      await page.waitForFunction((z) => (window as any).__bc.player().z < z - 0.5, mid.z);
      await f.release(1);
      await page.waitForFunction(() => !(window as any).__bc.player().sprinting);

      // Springen
      await page.locator('[aria-label=Springen]').tap();
      await page.waitForFunction(() => (window as any).__bc.player().y > 120.2);
      expect(errors).toEqual([]);
    });

    test('Inventar: ziehen, halbieren, schnell verschieben, wegwerfen; Pause und Karte', async ({ page }) => {
      const { errors, f } = await start(page);
      await give(page, 'eichenbretter', 32);
      await page.locator('.slot.bag').tap();
      await page.waitForFunction(() => (window as any).__bc.screen === 'inventory');
      const slot = async (i: number): Promise<[number, number]> => {
        const b = (await page.locator(`.window [data-slot="${i}"]`).boundingBox())!;
        return [b.x + b.width / 2, b.y + b.height / 2];
      };
      // Alle Plätze liegen im Bild
      const size = page.viewportSize()!;
      for (const i of [5, 9, 17, 36, 44]) {
        const [x, y] = await slot(i);
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(size.width);
        expect(y).toBeLessThan(size.height);
      }
      const [a, b] = [await slot(36), await slot(9)];
      await f.press(...a);
      await f.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      await f.move(...b);
      await f.release();
      await page.waitForFunction(() => (window as any).__bc.state().main[9]?.count === 32 && !(window as any).__bc.state().main[0]);
      await f.press(...b);
      await page.waitForFunction(() => (window as any).__bc.state().cursor?.count === 16);
      await f.release();
      await f.tap(...(await slot(10)));
      await page.waitForFunction(() => (window as any).__bc.state().main[10]?.count === 16);
      await page.locator('[aria-label="Schnell verschieben"]').tap();
      await f.tap(...b);
      await page.waitForFunction(() => (window as any).__bc.state().main[0]?.count === 16);
      await page.locator('[aria-label=Schliessen]').tap();
      await page.waitForFunction(() => (window as any).__bc.screen === 'playing');

      // Hotbar-Platz halten wirft einzelne Stücke weg
      const bar = (await page.locator('.hotbar .slot').first().boundingBox())!;
      await f.press(bar.x + bar.width / 2, bar.y + bar.height / 2);
      await page.waitForFunction(() => (window as any).__bc.state().main[0]?.count < 16);
      await f.release();

      await page.locator('[aria-label=Karte]').tap();
      await page.waitForFunction(() => (window as any).__bc.screen === 'map');
      await page.locator('button', { hasText: 'Weiterspielen' }).tap();
      await page.waitForFunction(() => (window as any).__bc.screen === 'playing');
      await page.locator('[aria-label=Pause]').tap();
      await page.waitForFunction(() => (window as any).__bc.screen === 'paused');
      expect(errors).toEqual([]);
    });
  });
}

test.describe('Handy: Kreaturen und Essen', () => {
  const { viewport, userAgent, isMobile, hasTouch } = devices['Pixel 7'];
  test.use({ viewport, deviceScaleFactor: 1, userAgent, isMobile, hasTouch });

  test('Tippen schlägt Tiere, füttert mit Futter und spricht Siedler an; Halten isst', async ({ page }) => {
    const { errors, f, w, h } = await start(page);
    await give(page, 'eisen_schwert', 1);
    await give(page, 'weizengarbe', 3);
    await give(page, 'brot', 2);
    const spawn = (type: number) =>
      page.evaluate((t) => {
        const b = (window as any).__bc;
        b.sim().mobs.list.clear();
        const id = b.spawnMob(t, 0.5, 120, -1.8, { idleTimer: 9999 });
        b.look(0, -0.35);
        // Stillhalten, damit der Finger trifft
        const m = b.sim().mobs.list.get(id);
        m.def = { ...m.def, speed: 0 };
        return id;
      }, type);
    await spawn(0);
    await frames(page, 8);
    await f.tap(w * 0.5, h * 0.55);
    await page.waitForFunction(() => (window as any).__bc.mobs()[0]?.health < 8 || !(window as any).__bc.mobs().length);

    await spawn(0);
    await page.locator('.hotbar .slot').nth(1).tap();
    await frames(page, 8);
    await f.tap(w * 0.5, h * 0.55);
    await page.waitForFunction(() => (window as any).__bc.mobs()[0]?.love > 0);
    expect((await page.evaluate(() => (window as any).__bc.mobs()[0])).health).toBe(8);

    await spawn(9);
    await frames(page, 8);
    await f.tap(w * 0.5, h * 0.55);
    await page.waitForFunction(() => (window as any).__bc.screen === 'inventory');
    await page.locator('[aria-label=Schliessen]').tap();
    await page.waitForFunction(() => (window as any).__bc.screen === 'playing');

    await page.evaluate(() => {
      const b = (window as any).__bc;
      b.sim().mobs.list.clear();
      b.sim().getPlayer(1).hunger = 8;
    });
    await page.locator('.hotbar .slot').nth(2).tap();
    await page.waitForFunction(() => (window as any).__bc.state().hunger <= 8);
    await f.press(w * 0.5, h * 0.3);
    await page.waitForFunction(() => (window as any).__bc.state().hunger > 8, null, { timeout: 60_000 });
    await f.release();
    expect((await state(page)).main[2].count).toBe(1);
    expect(errors).toEqual([]);
  });
});
