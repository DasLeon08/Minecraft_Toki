import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 8091);

/** Tests rechnen die Grafik in Software: kleine Sichtweite und halbe Auflösung machen sie um ein Mehrfaches schneller. */
const SETTINGS = JSON.stringify({ renderDistance: 5, renderScale: 0.5 });

export default defineConfig({
  testDir: 'tests/e2e',
  // Grosszügig: CI-Rechner ohne Grafikkarte zeichnen während des Ladens nur wenige Bilder pro Sekunde
  timeout: 300_000,
  expect: { timeout: 20_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
    storageState: { cookies: [], origins: [{ origin: `http://localhost:${PORT}`, localStorage: [{ name: 'bc.settings.v1', value: SETTINGS }] }] },
    viewport: { width: 1280, height: 720 },
    launchOptions: {
      // Headless ohne GPU: WebGL über SwiftShader
      // LocalNetworkAccessChecks: erlaubt im Test das Einbetten von localhost aus einer «fremden» Seite
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-features=LocalNetworkAccessChecks'],
    },
  },
  webServer: {
    command: `node apps/server/dist/index.js`,
    url: `http://localhost:${PORT}/health`,
    reuseExistingServer: !process.env.CI,
    env: { PORT: String(PORT), LOG_LEVEL: 'warn' },
  },
});
