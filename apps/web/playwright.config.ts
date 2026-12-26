import { defineConfig } from '@playwright/test';

const databaseUrl = process.env.TEST_DATABASE_URL ?? 'postgres://dev:dev@localhost:5432/sentleaf_test';
const env = { DATABASE_URL: databaseUrl, INVITE_CODE: 'e2e-invite', WEB_ORIGIN: 'http://localhost:3100', PORT: '4100' };

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  use: { baseURL: 'http://localhost:3100' },
  webServer: [
    {
      // Rate limit counters from earlier runs are cleared so that repeat runs can sign up.
      command: 'pnpm --filter api migrate && psql "$DATABASE_URL" -qc "TRUNCATE rate_limits" && pnpm --filter api start',
      url: 'http://localhost:4100/v1/health',
      env,
    },
    {
      command: 'pnpm build && pnpm start -p 3100',
      url: 'http://localhost:3100',
      env: { API_URL: 'http://localhost:4100' },
      timeout: 180_000,
    },
  ],
});
