import { cpSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Macht den Build so genügsam wie möglich, damit er auf jedem Host und in jedem iframe läuft:
 * - normales `<script defer>` statt Modul-Script (Module werden in streng abgeschotteten
 *   iframes ohne `allow-same-origin` von der CORS-Regel des Browsers blockiert)
 * - Build-Kennung im Service Worker, damit alte Dateien nach einem Update verschwinden
 * - `toki.json` mit Titel, Bildern und Erfolgen für die Spieleseite (https://playtoki.app/agents.md)
 */
function portableBuild(): Plugin {
  let outDir = 'dist';
  let build = 'dev';
  let hasServer = false;
  return {
    name: 'blockcraft-portable-build',
    apply: 'build',
    configResolved(c) {
      outDir = join(c.root, c.build.outDir);
      hasServer = !!(c.env.VITE_SERVER_URL ?? '').trim();
    },
    transformIndexHtml: {
      order: 'post',
      handler: (html, ctx) => {
        build = /-([\w-]+)\.js$/.exec(ctx.chunk?.fileName ?? '')?.[1] ?? 'dev';
        return html.replace(/<script type="module" crossorigin /g, '<script defer ').replace(/<link rel="stylesheet" crossorigin /g, '<link rel="stylesheet" ');
      },
    },
    closeBundle() {
      const file = join(outDir, 'sw.js');
      writeFileSync(file, readFileSync(file, 'utf8').replaceAll('__BUILD__', build));
      const toki = JSON.parse(readFileSync(join(outDir, '..', 'toki.json'), 'utf8')) as Record<string, unknown>;
      toki.version = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }).version;
      // Nur mit eingerichtetem Render-Server lädt Toki Freunde in Räume ein
      toki.multiplayer = hasServer;
      writeFileSync(join(outDir, 'toki.json'), `${JSON.stringify(toki, null, 2)}\n`);
      const pictures = join(root, 'docs', 'toki');
      for (const f of readdirSync(pictures)) if (/^(titelbild\.png|screenshot-.*\.jpg)$/.test(f)) cpSync(join(pictures, f), join(outDir, 'bilder', f));
    },
  };
}

export default defineConfig({
  // Relative Pfade: der Build funktioniert unter jedem Unterpfad und im iframe.
  base: './',
  envDir: root,
  plugins: [preact(), portableBuild()],
  worker: {
    format: 'iife',
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    modulePreload: false,
    chunkSizeWarningLimit: 1200,
    rolldownOptions: { output: { format: 'iife' } },
  },
  server: {
    port: 5173,
    proxy: {
      // Lokale Entwicklung: WebSocket/Health an den Spielserver weiterleiten
      '/ws': { target: 'ws://localhost:8080', ws: true },
      '/health': 'http://localhost:8080',
    },
  },
});
