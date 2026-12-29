import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "*.spec.ts",
  timeout: 95000,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 1440, height: 950 },
    headless: true,
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined,
      args: process.env.PLAYWRIGHT_EXECUTABLE_PATH
        ? ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--single-process"]
        : ["--disable-dev-shm-usage"],
    },
  },
  reporter: "list",
});
