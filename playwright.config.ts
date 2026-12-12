import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

/**
 * End-to-end tests against a production build on an embedded Postgres (PGlite), so CI needs no database.
 * The user agent is a regular Chrome: "HeadlessChrome" would be treated as a bot and get no sandbox.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1, // PGlite allows one process; one browser at a time keeps it simple
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices["Desktop Chrome"],
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36",
    locale: "uk-UA",
    trace: "retain-on-failure",
  },
  webServer: {
    command: `rm -rf .pglite-e2e && npm run db:migrate && npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/about`,
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
    // every test opens a fresh browser context = a new sandbox from the same IP
    env: { DATABASE_URL: "./.pglite-e2e", NODE_ENV: "production", SANDBOX_PER_IP_PER_HOUR: "100" },
  },
});
