/* global fetch, setTimeout, localStorage */
/**
 * Erzeugt die Screenshots für die Spieleseite (Toki) aus dem echten Spiel.
 * Titelbild und Banner sind flache Pixel-Art (tools/texturegen/src/pixelart.ts, `pnpm promo:pixel`).
 * Voraussetzung: `pnpm build`. Aufruf: `pnpm promo` → docs/toki/
 *
 * Optional: `pnpm promo -- landschaft mehrspieler` rendert nur ausgewählte Szenen.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'docs', 'toki');
const PORT = Number(process.env.PROMO_PORT ?? 8095);
const BASE = `http://localhost:${PORT}`;
mkdirSync(OUT, { recursive: true });

const only = process.argv.slice(2);
const want = (name) => only.length === 0 || only.includes(name);

const HIDE_ALL = `.hud, .notice, .click-to-play, .debug { display: none !important; }`;
const HIDE_UI_NOISE = `.notice, .click-to-play, .debug, .held-name { display: none !important; }`;

async function startServer() {
  try {
    if ((await fetch(`${BASE}/health`)).ok) return null;
  } catch {
    // kein Server aktiv
  }
  const proc = spawn('node', [join(ROOT, 'apps/server/dist/index.js')], { env: { ...process.env, PORT: String(PORT), LOG_LEVEL: 'warn' }, stdio: 'inherit' });
  for (let i = 0; i < 50; i++) {
    await new Promise((r) => setTimeout(r, 200));
    try {
      if ((await fetch(`${BASE}/health`)).ok) return proc;
    } catch {
      // wartet
    }
  }
  throw new Error('Server startet nicht – vorher `pnpm build` ausführen?');
}

/** Öffnet eine neue Welt und wartet, bis der Spawn fertig ist. */
async function openWorld(page, { seed, mode = 'creative', name = 'Promo' }) {
  // Grössere Sichtweite für weite Ausblicke
  await page.addInitScript(() => localStorage.setItem('bc.settings.v1', JSON.stringify({ renderDistance: 12 })));
  await page.goto(`${BASE}/?test=1&nosw=1&pixel=1`);
  await page.waitForFunction(() => window.__bc?.screen === 'menu', null, { timeout: 30_000 });
  await page.evaluate(({ name, seed, mode }) => window.__bc.create(name, seed, mode), { name, seed, mode });
  await page.waitForFunction(() => window.__bc.ready, null, { timeout: 120_000 });
  await page.evaluate(() => window.__bc.simulateLock());
}

/** Wartet, bis alle Chunks in Sichtweite geladen und gemesht sind (im kleinen Fenster, das geht viel schneller). */
async function settle(page, minMs = 2500) {
  const size = page.viewportSize();
  await page.setViewportSize({ width: 400, height: 225 });
  await page.waitForTimeout(minMs);
  const t0 = Date.now();
  let calm = 0;
  while (Date.now() - t0 < 90_000) {
    const s = await page.evaluate(() => window.__bc.stats());
    calm = s && s.pending === 0 ? calm + 1 : 0;
    if (calm >= 2) break;
    await page.waitForTimeout(300);
  }
  await page.setViewportSize(size);
  await page.waitForTimeout(1500);
}

async function shot(page, file, css, type = 'jpeg') {
  const tag = await page.addStyleTag({ content: css });
  await page.waitForTimeout(150);
  const path = join(OUT, file);
  await page.screenshot({ path, type, ...(type === 'jpeg' ? { quality: 90 } : {}) });
  await tag.evaluate((el) => el.remove());
  console.log(`  ✓ ${file} (${Math.round(statSync(path).size / 1024)} KB)`);
  return path;
}

// ---------------------------------------------------------------------------
// Szenen
// ---------------------------------------------------------------------------

const SCENES = {
  /** Panorama: Fluss, Wüstenhang und Gebirge am Vormittag. */
  async landschaft(browser) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await openWorld(page, { seed: 'Blockcraft' });
    await page.keyboard.press('F1');
    await page.evaluate(() => {
      window.__bc.teleport(300.5, 88, 780.5, true);
      window.__bc.look(Math.PI, -0.1);
    });
    await settle(page);
    await page.evaluate(() => window.__bc.setTime(4200));
    const file = await shot(page, 'screenshot-1-landschaft.jpg', HIDE_ALL);
    await page.close();
    return file;
  },

  /** Dorf auf der Blumenwiese am späten Nachmittag, mit Tieren und Siedlern. */
  async dorf(browser) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await openWorld(page, { seed: 'Blockcraft' });
    await page.keyboard.press('F1');
    await page.evaluate(() => {
      window.__bc.teleport(-450.5, 74, -214.5, true);
      window.__bc.look(0.95, -0.14);
    });
    await settle(page);
    await page.evaluate(() => {
      const bc = window.__bc;
      bc.setTime(10400);
      // Tiere und Siedler im Vordergrund
      const put = (type, x, z, init) => bc.spawnMob(type, x, bc.surface(Math.floor(x), Math.floor(z)) + 1, z, init);
      put(0, -456.5, -219.5, { yaw: 1.2 });
      put(0, -458.5, -217.5, { yaw: -0.8, variant: 1 });
      put(0, -457.5, -216.2, { yaw: 2.2, age: -9000 });
      put(3, -454.5, -219.5, { yaw: 0.4 });
      put(9, -460.5, -220.5, { yaw: -2.2, profession: 0 });
    });
    await page.waitForTimeout(700);
    const file = await shot(page, 'screenshot-2-dorf.jpg', HIDE_ALL);
    await page.close();
    return file;
  },

  /** Nachts im Dorf: Kreaturen greifen an, Schwert in der Hand. */
  async nacht(browser) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await openWorld(page, { seed: 'Blockcraft', mode: 'survival' });
    const spot = await page.evaluate(() => {
      const bc = window.__bc;
      bc.mobSpawning(false);
      const [x, z] = [-472, -218];
      bc.teleport(x + 0.5, 90, z + 0.5, true);
      return { x, z };
    });
    // Erst laden, dann ausrüsten und an den Dorfplatz stellen
    await settle(page);
    await page.evaluate(({ x, z }) => {
      const bc = window.__bc;
      const y = bc.surface(x, z) + 1;
      for (const [k, n] of [['lumit_schwert', 1], ['bogen', 1], ['pfeil', 41], ['eisen_spitzhacke', 1], ['fackel', 28], ['grunzel_gebraten', 6], ['wassereimer', 1]]) bc.give(bc.itemId(k), n);
      bc.give(10, 48);
      bc.addXp(420);
      for (const [dx, dz] of [[-3, -3], [3, -4], [-5, -8], [5, -9], [0, -11]]) {
        const h = bc.surface(x + dx, z + dz) + 1;
        if (bc.getBlock(x + dx, h, z + dz) === 0) bc.setBlock(x + dx, h, z + dz, 33);
      }
      bc.teleport(x + 0.5, y, z + 0.5, false);
      bc.look(0.05, -0.08);
      bc.send({ t: 'selectSlot', slot: 0 });
      bc.setTime(17200);
      bc.simulateLock();
    }, spot);
    await page.waitForTimeout(1500);
    await page.evaluate(({ x, z }) => {
      const bc = window.__bc;
      bc.hurt(-20, 0);
      const put = (type, dx, dz, init) => {
        let y = bc.surface(x + dx, z + dz) + 1;
        if (bc.getBlock(x + dx, y, z + dz) === 137) y++; // Dorfweg ist kein voller Block
        bc.spawnMob(type, x + dx + 0.5, y, z + dz + 0.5, init);
      };
      put(4, -1, -5, { yaw: Math.PI });
      put(4, 2, -6, { yaw: Math.PI });
      put(5, -3, -8, { yaw: Math.PI });
      put(7, 3, -7, { yaw: Math.PI });
      put(6, 0, -9, { yaw: Math.PI });
    }, spot);
    await page.waitForTimeout(350);
    const file = await shot(page, 'screenshot-3-nacht.jpg', `${HIDE_UI_NOISE} .hurt-flash, .low-health { display: none !important; }`);
    await page.close();
    return file;
  },

  /** Werktisch mit Rezeptbuch: Eisenspitzhacke per Klick gelegt. */
  async werkstatt(browser) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await openWorld(page, { seed: 'Morgenrot', mode: 'survival' });
    await page.evaluate(() => {
      const bc = window.__bc;
      bc.mobSpawning(false);
      const p = bc.player();
      const q = { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
      bc.setBlock(q.x + 1, q.y, q.z, 29);
      for (const [k, n] of [['eisenbarren', 24], ['stock', 16], ['holz_axt', 1], ['stein_schwert', 1], ['fackel', 20], ['brot', 4], ['kohle', 11], ['leder', 9], ['faden', 6], ['weizengarbe', 12]]) bc.give(bc.itemId(k), n);
      for (const [id, n] of [[18, 40], [10, 52], [8, 12]]) bc.give(id, n);
      bc.addXp(150);
      bc.setTime(5000);
      bc.send({ t: 'useBlock', x: q.x + 1, y: q.y, z: q.z });
    });
    await page.waitForFunction(() => window.__bc.screen === 'inventory');
    await page.locator('.recipes input.search').fill('Eisen');
    await page.locator('.recipe.ready').first().click();
    await page.locator('.recipes input.search').fill('');
    await page.hover('[data-slot="0"]');
    await settle(page, 1500);
    const file = await shot(page, 'screenshot-4-werkstatt.jpg', HIDE_UI_NOISE);
    await page.close();
    return file;
  },

  /** Sternenrand: geblendete Fahlmotte über dem Altar, alle Sternlaternen brennen. */
  async sternenrand(browser) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await openWorld(page, { seed: 'Blockcraft' });
    await page.evaluate(() => {
      const bc = window.__bc;
      bc.mobSpawning(false);
      bc.sim().rim.travel(bc.sim().players.get(1));
    });
    await page.waitForFunction(() => window.__bc.screen === 'loading');
    await page.waitForFunction(() => window.__bc.ready, null, { timeout: 120_000 });
    await page.evaluate(() => window.__bc.simulateLock());
    await page.keyboard.press('F1');
    // Mitte der Hauptinsel (siehe packages/shared/src/gen/rim.ts)
    const [cx, cy, cz] = [56008, 100, 8];
    await page.evaluate(([cx, cy, cz]) => {
      const bc = window.__bc;
      bc.teleport(cx + 6.5, cy + 1.6, cz + 12.5, true);
      bc.look(0.5, 0.13);
    }, [cx, cy, cz]);
    await settle(page);
    await page.evaluate(([cx, cy, cz]) => {
      const bc = window.__bc;
      const sim = bc.sim();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        sim.rim.useLantern(cx + Math.round(Math.cos(a) * 15), cy + 3, cz + Math.round(Math.sin(a) * 15), 0);
      }
      bc.setBlock(cx, cy + 1, cz, 190);
      const m = sim.mobs.add(18, cx + 0.5, cy + 3.4, cz + 3.5, { home: [cx, cy + 1, cz] });
      // Für das Bild an Ort und Stelle halten
      sim.rim.thinkMoth = (k) => {
        [k.x, k.y, k.z, k.yaw, k.grazing, k.mode] = [cx + 0.5, cy + 3.4, cz + 3.5, 3.35, 0, 3];
        k.vx = k.vy = k.vz = k.moveSpeed = 0;
      };
      for (const [x, y, z] of [[5, 6, 5], [-7, 8, -3], [2, 9, -8]]) {
        sim.mobs.add(17, cx + x, cy + y, cz + z);
      }
      return m.id;
    }, [cx, cy, cz]);
    await page.waitForTimeout(900);
    const file = await shot(page, 'screenshot-6-sternenrand.jpg', HIDE_ALL);
    await page.close();
    return file;
  },

  /** Mehrspieler: zwei Browser im selben Raum, der Gast baut, beide chatten. */
  async mehrspieler(browser) {
    const open = async () => {
      const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
      const page = await ctx.newPage();
      await page.addInitScript(() => localStorage.setItem('bc.settings.v1', JSON.stringify({ renderDistance: 8 })));
      await page.goto(`${BASE}/?test=1&nosw=1&pixel=1`);
      await page.waitForFunction(() => window.__bc?.screen === 'menu', null, { timeout: 30_000 });
      return { ctx, page };
    };
    const ready = (page) => page.waitForFunction(() => window.__bc.ready, null, { timeout: 120_000 });
    const host = await open();
    await host.page.evaluate(() => window.__bc.create('Gemeinsame Welt', 'Abenteuer', 'creative'));
    await ready(host.page);
    // Ebener Platz mit halbfertigem Turm und Fackeln, Host steht in der Mitte
    const base = await host.page.evaluate(() => {
      const bc = window.__bc;
      const p = bc.player();
      const hx = Math.floor(p.x);
      const hz = Math.floor(p.z);
      let g = 120;
      while (g > 0 && [0, 20, 21, 22, 35].includes(bc.getBlock(hx, g, hz))) g--;
      for (let dx = -9; dx <= 9; dx++)
        for (let dz = -12; dz <= 6; dz++) {
          bc.setBlock(hx + dx, g, hz + dz, Math.abs(dx) <= 1 && dz < 0 ? 18 : 3);
          for (let y = 1; y < 10; y++) bc.setBlock(hx + dx, g + y, hz + dz, 0);
          for (let y = 1; y < 3; y++) bc.setBlock(hx + dx, g - y, hz + dz, 2);
        }
      const tx = hx - 4;
      const tz = hz - 8;
      for (let y = 1; y <= 4; y++)
        for (let dx = 0; dx < 3; dx++)
          for (let dz = 0; dz < 3; dz++) {
            const edge = dx !== 1 || dz !== 1;
            if (edge && (y < 4 || dx === 0)) bc.setBlock(tx + dx, g + y, tz + dz, y === 4 ? 10 : 19);
          }
      for (const [dx, dz] of [
        [2, -3],
        [-2, -3],
        [2, -9],
        [3, 2],
      ])
        bc.setBlock(hx + dx, g + 1, hz + dz, 33);
      bc.setBlock(hx + 4, g + 1, hz - 6, 29);
      bc.teleport(hx + 0.5, g + 1, hz + 0.5, false);
      return { hx, hz, g, tx, tz };
    });
    await host.page.evaluate(() => window.__bc.save());
    await host.page.evaluate(() => window.__bc.quit());
    await host.page.waitForFunction(() => window.__bc.screen === 'worlds');
    const id = await host.page.evaluate(() => window.__bc.worlds().find((w) => w.name === 'Gemeinsame Welt').id);
    await host.page.evaluate((id) => window.__bc.host(id, 'Anna'), id);
    await ready(host.page);
    const code = (await host.page.evaluate(() => window.__bc.room())).code;

    const guest = await open();
    await guest.page.evaluate((code) => window.__bc.join(code, 'Ben'), code);
    await ready(guest.page);
    for (const p of [host.page, guest.page]) await p.waitForFunction(() => window.__bc.remotePlayers() === 1, null, { timeout: 30_000 });

    // Gast geht in kleinen Schritten zum Turm (grosse Sprünge setzt der Server zurück)
    const target = { x: base.tx + 3.5, z: base.tz + 3.2 };
    for (let i = 0; i < 60; i++) {
      const done = await guest.page.evaluate(
        ({ target, g }) => {
          const bc = window.__bc;
          const p = bc.player();
          const dx = target.x - p.x;
          const dz = target.z - p.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.2) return true;
          const s = Math.min(0.3, d) / d;
          bc.teleport(p.x + dx * s, g + 1, p.z + dz * s, false);
          return false;
        },
        { target, g: base.g },
      );
      if (done) break;
      await guest.page.waitForTimeout(70);
    }
    await guest.page.evaluate(
      ({ base }) => {
        const bc = window.__bc;
        bc.look(Math.atan2(1.5, 1.7), -0.35);
        bc.send({ t: 'selectSlot', slot: 1 });
        bc.setBlock(base.tx + 1, base.g + 4, base.tz + 2, 19);
        bc.sendChat('Hallo Anna! Der Turm ist fast fertig.');
      },
      { base },
    );
    await host.page.waitForTimeout(600);
    await host.page.evaluate(() => window.__bc.sendChat('Super! Ich hole noch Fackeln.'));
    await host.page.evaluate(
      ({ base, target }) => {
        const bc = window.__bc;
        const p = bc.player();
        const dx = target.x - 1.2 - p.x;
        const dz = target.z - 1.5 - p.z;
        bc.look(Math.atan2(-dx, -dz), -0.12);
        bc.simulateLock();
        void base;
      },
      { base, target },
    );
    await host.page.waitForFunction(() => window.__bc.chat().length >= 2, null, { timeout: 20_000 });
    await settle(host.page, 2000);
    const file = await shot(host.page, 'screenshot-5-mehrspieler.jpg', HIDE_UI_NOISE);
    await host.page.evaluate(() => window.__bc.quit());
    await host.page.waitForTimeout(1500);
    await guest.ctx.close();
    await host.ctx.close();
    return file;
  },
};

// ---------------------------------------------------------------------------

const server = await startServer();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const [name, fn] of Object.entries(SCENES)) {
    if (!want(name)) continue;
    console.log(`Szene «${name}» …`);
    await fn(browser);
  }
} finally {
  await browser.close();
  server?.kill();
}
