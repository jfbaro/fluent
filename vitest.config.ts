import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/**/*.test.ts',
      'apps/**/src/**/*.test.ts',
      'worker/src/**/*.test.ts',
      'tools/**/*.test.mjs',
      'tests/properties/**/*.test.ts'
    ],
    environment: 'node'
  }
});
