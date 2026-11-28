import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.live.spec.js",
  workers: 1,
  outputDir: "./test-results/live",
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:4173",
    headless: false,
  },
  webServer: {
    command: "node server.mjs",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: true,
  },
});
