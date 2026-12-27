import { defineConfig } from '@playwright/test';

export default defineConfig({
  use: { launchOptions: { executablePath: process.env.CHROMIUM_PATH } },
  testDir: './e2e',
  webServer: ['', 'sb_publishable_fake'].map((key, index) => ({
    command: 'pnpm exec next start --hostname 127.0.0.1 --port ' + (5180 + index),
    port: 5180 + index,
    env: {
      SITE_URL: 'http://localhost:3000',
      NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
    },
  })),
});
