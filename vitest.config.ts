import { defineConfig } from 'vitest/config';
import { CERTIFICATES_LEFT_OUT } from './tools/release/sites.mjs';

export default defineConfig({
  // The Worker's tests run the passkey library as it ships, without its certificate half (decision 0536)
  resolve: { alias: CERTIFICATES_LEFT_OUT },
  test: {
    server: { deps: { inline: ['@simplewebauthn/server', '@peculiar/asn1-ecc'] } },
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
