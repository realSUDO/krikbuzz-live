import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [
    // Resolves @krikbuzz/shared and @/* paths from each app's tsconfig.json
    tsconfigPaths({
      projects: ['apps/web/tsconfig.json', 'apps/api/tsconfig.json'],
    }),
  ],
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
