import { defineConfig, devices } from '@playwright/test';

// The port `npm run dev` uses for this project; a server that is already running is reused.
const PORT = 5174;

/**
 * End-to-end tests run against the dev server under the production base path
 * (/sea-battle/). The default suite links two tabs with the local BroadcastChannel
 * transport, so it is deterministic and needs no network. The `@webrtc` smoke test
 * (npm run test:e2e:webrtc) uses real PeerJS/WebRTC and the public signaling service.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  timeout: 45_000,
  use: {
    baseURL: `http://localhost:${PORT}/sea-battle/`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        // Lets two headless browsers on one machine reach each other directly in the
        // @webrtc smoke test (by default Chromium hides local addresses behind mDNS).
        launchOptions: { args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] },
      },
    },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'npm run dev',
    url: `http://localhost:${PORT}/sea-battle/`,
    reuseExistingServer: !process.env.CI,
  },
});
