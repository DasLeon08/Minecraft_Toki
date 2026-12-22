/**
 * Läuft das Spiel so, wie Toki (oder ein anderer Host) es einbettet?
 * Ein schlichter Datei-Server ohne CORS-Header liefert den Build unter einem Unterpfad aus,
 * eine Seite mit anderer Herkunft bettet ihn ein – normal und streng abgeschottet.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { expect, test } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    __bc: any;
  }
}

const DIST = join(process.cwd(), 'apps/client/dist');
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const FRAMES: Record<string, string> = {
  normal: 'allow="fullscreen; pointer-lock" allowfullscreen',
  // Mit Speicher und Maus, aber ohne «allow-forms»: Knöpfe müssen trotzdem alles auslösen
  üblich: 'sandbox="allow-scripts allow-same-origin allow-pointer-lock" allow="fullscreen; pointer-lock"',
  streng: 'sandbox="allow-scripts"',
};
let game: Server;
let host: Server;
const port = (s: Server): number => (s.address() as AddressInfo).port;

test.beforeAll(async () => {
  game = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname.replace(/^\/spiele\/blockcraft/, '');
    const file = path === '/' || path === '' ? '/index.html' : path;
    readFile(join(DIST, file)).then(
      (data) => {
        res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
        res.end(data);
      },
      () => {
        res.writeHead(404);
        res.end();
      },
    );
  });
  host = createServer((req, res) => {
    const mode = new URL(req.url ?? '/', 'http://x').searchParams.get('m') ?? 'normal';
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(
      `<!doctype html><body style="margin:0;height:3000px"><iframe ${FRAMES[mode]} style="border:0;width:900px;height:520px" src="http://127.0.0.1:${port(game)}/spiele/blockcraft/?test=1"></iframe>`,
    );
  });
  await Promise.all([game, host].map((s) => new Promise<void>((r) => s.listen(0, () => r()))));
});
test.afterAll(() => {
  game.close();
  host.close();
});

for (const mode of Object.keys(FRAMES)) {
  test(`Einbettung «${mode}»: lädt, Figur läuft, Esc pausiert, Seite scrollt nicht`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 900, height: 560 });
    await page.goto(`http://localhost:${port(host)}/?m=${mode}`);
    const frame = page.frames().find((f) => f.url().includes('/spiele/blockcraft/'))!;
    await frame.waitForFunction(() => window.__bc?.screen === 'menu', null, { timeout: 30_000 });
    await page.mouse.click(20, 500);
    // Welt mit echten Klicks erstellen, wie ein Mensch
    await frame.locator('button', { hasText: 'Einzelspieler' }).click();
    await frame.locator('button', { hasText: 'Neue Welt' }).click();
    await frame.locator('input[maxlength="64"]').fill('Abenteuer');
    await frame.locator('label.radio', { hasText: 'Kreativ' }).click();
    if (mode === 'üblich') await frame.locator('input[maxlength="64"]').press('Enter');
    else await frame.locator('button', { hasText: 'Welt erstellen' }).click();
    await frame.waitForFunction(() => window.__bc.ready, null, { timeout: 120_000 });
    await page.mouse.click(450, 260);
    await frame.waitForFunction(() => window.__bc.input().locked, null, { timeout: 10_000 });
    // Ohne Erlaubnis zum Einfangen steuert die Maus im freien Modus
    expect(await frame.evaluate(() => window.__bc.input().free)).toBe(mode === 'streng');
    if (mode === 'streng') {
      const yaw = await frame.evaluate(() => window.__bc.input().yaw);
      await page.mouse.move(860, 262, { steps: 4 });
      await frame.waitForFunction((y) => window.__bc.input().yaw !== y, yaw, { timeout: 10_000 });
    }
    const a = await frame.evaluate(() => window.__bc.player());
    await page.keyboard.down('KeyW');
    await frame.waitForFunction((p) => Math.hypot(window.__bc.player().x - p.x, window.__bc.player().z - p.z) > 0.3, a, { timeout: 15_000 });
    await page.keyboard.up('KeyW');
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowDown');
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.keyboard.press('Escape');
    await frame.waitForFunction(() => window.__bc.screen === 'paused', null, { timeout: 10_000 });
    expect(errors).toEqual([]);
  });
}
