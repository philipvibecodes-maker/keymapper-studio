import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  outputDir: "./test-results/headless",
  testIgnore: "**/*.live.spec.js",
  use: { baseURL: "http://127.0.0.1:4173", headless: true },
  webServer: {
    command: "node server.mjs",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
  },
});
