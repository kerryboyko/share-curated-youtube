import { defineConfig } from 'drizzle-kit';
import { existsSync } from 'node:fs';

if (existsSync('.env.local')) {
  process.loadEnvFile('.env.local');
}
const url = process.env.MIGRATION_DATABASE_URL;
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './drizzle',
  schemaFilter: ['curation'],
  ...(url ? { dbCredentials: { url } } : {}),
  strict: true,
});
