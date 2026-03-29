import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  timeout: 45_000,
  use: {
    baseURL: "http://127.0.0.1:41731",
    headless: true,
    viewport: { width: 1280, height: 800 }
  },
  webServer: {
    command: "npm run serve -- 41731",
    url: "http://127.0.0.1:41731",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000
  }
});
