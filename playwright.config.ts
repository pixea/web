import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  timeout: 360000,
  expect: { timeout: 100000 },
  workers: 1,
  use: {
    baseURL: process.env.PIXEA_TEST_URL ?? "http://localhost:3100",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
    viewport: { width: 390, height: 844 },
    screenshot: "only-on-failure",
  },
});
