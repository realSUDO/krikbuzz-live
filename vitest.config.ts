import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [
    // Resolves @krikbuzz/shared and @/* paths from each app's tsconfig.json
    tsconfigPaths({
      projects: ['apps/web/tsconfig.json', 'apps/api/tsconfig.json'],
    }),
  ],
  resolve: {
    alias: {
      // Reuse apps/api's exact drizzle-orm & pg instances in root hardening tests
      'drizzle-orm': path.resolve(rootDir, 'apps/api/node_modules/drizzle-orm'),
      pg: path.resolve(rootDir, 'apps/api/node_modules/pg'),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    // Treat all tests under tests/ as the suite
    include: ['tests/**/*.test.ts'],
    // Print each test name as it runs
    reporter: ['verbose'],
    coverage: {
      provider: 'v8',
      include: ['apps/*/src/**', 'apps/web/lib/**', 'packages/shared/src/**'],
      exclude: ['**/*.d.ts'],
    },
  },
});
