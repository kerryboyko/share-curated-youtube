import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

import { defineConfig } from 'vitest/config';

const env = existsSync('.env.local') ? parseEnv(readFileSync('.env.local', 'utf8')) : {};

const workers = Number(process.env.MAX_CONCURRENT_WORKERS ?? env.MAX_CONCURRENT_WORKERS);
const maxWorkers = Number.isSafeInteger(workers) && workers > 0 ? workers : 4;

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@tests': fileURLToPath(new URL('./tests', import.meta.url)),
    },
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'json-summary'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/**/*.d.ts', 'src/db/schema/**', 'tests/**'],
    },
    maxWorkers,
  },
});
