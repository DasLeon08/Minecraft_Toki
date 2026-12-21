import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    environment: 'node',
    // Simulationen über Hunderte Ticks brauchen auf langsamen CI-Rechnern länger als die üblichen 5 s
    testTimeout: 30_000,
  },
});
