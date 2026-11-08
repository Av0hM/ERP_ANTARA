import path from "node:path";
import authConfig from "./playwright.auth.config";
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  testMatch: [
    ...(authConfig.testMatch as string[]),
    "auth-route-production.spec.ts",
    "refresh-session-production.spec.ts",
  ],
  outputDir: "/tmp/antara-auth-production-results",
  workers: 1,
  use: {
    baseURL: "http://localhost:3111",
    launchOptions: {
      executablePath: process.env.PHASE5_CHROMIUM_PATH || "/usr/bin/chromium",
    },
  },
  webServer: [
    {
      command: "node tests/fixtures/rotating-refresh-server.cjs",
      url: "http://127.0.0.1:4112/stats",
      reuseExistingServer: false,
    },
    ...[3111, 3112].map((port) => ({
      command: `node node_modules/next/dist/bin/next start --hostname localhost --port ${port}`,
      url: `http://localhost:${port}/login`,
      reuseExistingServer: false,
      env: {
        AUTH_ROUTE_EXCHANGE_LOG: "/tmp/antara-auth-route-exchanges.log",
        NODE_OPTIONS: `--require=${path.resolve(__dirname, "tests/fixtures/auth-route-fetch.cjs")}`,
        NEXTAUTH_URL: `http://localhost:${port}`,
        AUTH_URL: `http://localhost:${port}`,
        NEXTAUTH_SECRET: "offline-production-route-test-secret",
        GOOGLE_CLIENT_ID: "offline-client",
        GOOGLE_CLIENT_SECRET: "offline-secret",
        API_URL: "https://auth-backend.invalid/api",
      },
    })),
  ],
});
