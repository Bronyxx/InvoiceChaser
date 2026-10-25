import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Pick up all *.test.ts files anywhere in the project
    include: ['**/*.test.ts'],
    exclude: ['node_modules/**', 'dist/**'],
    // Give integration tests a longer timeout (they hit a real DB)
    testTimeout: 15_000,
  },
});
