import { defineConfig } from '@playwright/test';

// Tests run against the production build, served under a sub-path as GitHub Pages does.
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  use: { baseURL: 'http://localhost:4173/gradient-scout/' },
  webServer: {
    command: 'npm run build && node scripts/serve-dist.mjs 4173 /gradient-scout/',
    url: 'http://localhost:4173/gradient-scout/',
    reuseExistingServer: false,
  },
});
