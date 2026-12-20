import { defineConfig, devices } from "@playwright/test";
import { API_PORT, API_URL, WEB_PORT, WEB_URL, e2eDatabaseUrl } from "./env";

const DATABASE_URL = e2eDatabaseUrl(); // throws for anything that isn't a local database
const CI = !!process.env.CI;

export default defineConfig({
  testDir: "./tests",
  globalSetup: "./global-setup.ts",
  fullyParallel: true, // every test signs up its own user
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: CI ? 2 : undefined,
  reporter: CI ? [["github"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
  timeout: 30_000,
  expect: { timeout: 7_000 },

  use: {
    baseURL: WEB_URL,
    trace: "retain-on-failure", // a step-by-step recording of any failing test, in the HTML report
    screenshot: "only-on-failure",
    // The tests re-serve each page to attach the live site's security headers (see helpers.ts), and
    // Chromium then treats the page as public and blocks its calls to the API on localhost (Local
    // Network Access). On the live site both are public, so this check doesn't apply there.
    launchOptions: {
      args: ["--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessSendPreflights,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests"],
    },
  },

  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /mobile\.spec/ },
    // an iPhone-sized screen in Chromium: real layout and touch, without needing WebKit installed
    { name: "mobile", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" }, testMatch: /mobile\.spec/ },
  ],

  // the real API and the built web app, started fresh for the run
  webServer: [
    {
      command: "npm run build && node dist/index.js",
      cwd: "../server",
      url: `${API_URL}/health`,
      // rate limits off: the tests sign up dozens of users from one address (the API tests cover the limits)
      env: { DATABASE_URL, JWT_SECRET: "e2e-secret", CLIENT_URL: WEB_URL, PORT: String(API_PORT), RATE_LIMITS: "off" },
      reuseExistingServer: !CI,
      timeout: 120_000,
    },
    {
      command: `npm run build && npx vite preview --port ${WEB_PORT} --strictPort`,
      cwd: "../client",
      url: WEB_URL,
      env: { VITE_API_URL: API_URL },
      reuseExistingServer: !CI,
      timeout: 180_000,
    },
  ],
});
