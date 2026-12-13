import { defineConfig } from 'vitest/config';

// Sequential: suites share one dukaflow_test schema.
export default defineConfig({
  resolve: {
    extensions: ['.ts', '.tsx', '.js', '.json'],
  },
  test: {
    environment: 'node',
    fileParallelism: false,
    setupFiles: ['./tests/setup.ts'],
    globalSetup: ['./tests/globalSetup.ts'],
    hookTimeout: 30_000,
    testTimeout: 30_000,
    include: ['tests/**/*.test.ts'],
  },
});
