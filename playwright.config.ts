import { defineConfig, devices } from '@playwright/test';

// Headless Chromium has no GPU here, so WebGL runs on SwiftShader (software).
// That is ~1000x slower than a real GPU, hence the long timeouts.
const launchOptions = {
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
};

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 300_000,
  expect: { timeout: 30_000 },
  // tests are independent, so CI can split them across machines (--shard) by test, not by file;
  // one worker per machine: the software GPU wants every CPU core
  fullyParallel: true,
  workers: 1,
  // one retry on CI as a safety net; the 'github' reporter flags any test that needed it, so a
  // flaky test shows up on the PR instead of hiding
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : [['list']],
  outputDir: 'test-results',
  use: {
    baseURL: 'http://localhost:4173/',
    trace: 'off',
    launchOptions,
  },
  projects: [
    { name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 } },
    // iPhone-sized, touch, iOS user agent - rendered by Chromium (supports real touch drags/scrolls via CDP).
    { name: 'iphone', use: { ...devices['iPhone 14'], browserName: 'chromium', deviceScaleFactor: 2 } },
    // Real WebKit (Safari's engine) with iPhone emulation: only the iPhone + layout checks run here.
    { name: 'webkit-iphone', testMatch: /(iphone|layout|economy|cards|friends|models|wyrm|snap|app|cardinfo|sheets|identity|leaderboard)\.spec\.ts/, use: { ...devices['iPhone 14'], browserName: 'webkit', launchOptions: { args: [] } } },
  ],
  // Fresh servers every run (never a leftover one from an earlier run serving an old build):
  // `npm run test:e2e` first stops anything still listening on these ports.
  webServer: [
    {
      // the online relay on the local Cloudflare runtime (online.spec.ts); test limits are relaxed, and
      // test accounts count as existing players (their saved progress is kept on the first sync;
      // the new-account rules are covered by apps/chaos-relay/test/anticheat.test.ts)
      command: 'npx wrangler dev --local --port 8787 --ip 127.0.0.1 --persist-to .wrangler/e2e --var COUNTDOWN_MS:1500 --var CREATES_PER_DEVICE:1000 --var CREATES_PER_IP:1000 --var JOINS_PER_DEVICE:1000 --var API_PER_IP:100000 --var BATTLE_PACE:0 --var MIGRATE_BEFORE:9000000000000000',
      cwd: 'apps/chaos-relay',
      url: 'http://127.0.0.1:8787/health',
      reuseExistingServer: false,
      timeout: 120_000,
      env: { WRANGLER_SEND_METRICS: 'false', CI: '1' },
    },
    {
      command: 'npx vite preview --config apps/room/vite.config.ts apps/room --port 4173 --strictPort',
      url: 'http://localhost:4173/',
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: 'npx vite preview --config apps/chaos-clash/vite.config.ts apps/chaos-clash --port 4174 --strictPort',
      url: 'http://localhost:4174/',
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
