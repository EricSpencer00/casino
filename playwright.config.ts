import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  use: { actionTimeout: 10_000, baseURL: "http://localhost:5178", ...devices["Pixel 7"], channel: process.env.PW_CHANNEL ?? "chrome" },
  webServer: [
    // A production build, so e2e tests what ships and editing source never reloads a running test.
    { command: "npx vite build --mode e2e && npx vite preview --port 5178 --strictPort", url: "http://localhost:5178/casino/", reuseExistingServer: false, timeout: 120_000 },
    { command: "node e2e/stripe-stub.mjs", port: 12111, reuseExistingServer: true },
    { command: "npx wrangler d1 execute ericbucks --local --file schema.sql && npx wrangler dev --local --port 8787 --ip 127.0.0.1", cwd: "worker", url: "http://127.0.0.1:8787/api/catalog", reuseExistingServer: true, timeout: 120_000 },
  ],
});
