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
      env: { DATABASE_URL, JWT_SECRET: "e2e-secret", CLIENT_URL: WEB_URL, PORT: String(API_PORT) },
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
