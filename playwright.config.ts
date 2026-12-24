import { defineConfig } from "@playwright/test";
const port = Number(process.env.PREVIEW_PORT || 4174);
export default defineConfig({
  testMatch: "**/*.spec.ts",
  timeout: 60000,
  expect: { timeout: 5000 },
  use: {
    baseURL: "http://127.0.0.1:" + port,
    viewport: { width: 402, height: 874 },
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    {
      name: "webkit",
      use: {
        browserName: "webkit",
        colorScheme: "dark",
        reducedMotion: "reduce",
        viewport: { width: 320, height: 700 },
      },
    },
  ],
  webServer: {
    command:
      "npm run preview -- --host 127.0.0.1 --port " + port + " --strictPort",
    url: "http://127.0.0.1:" + port,
    reuseExistingServer: true,
  },
});
