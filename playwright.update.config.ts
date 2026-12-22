import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/packaged",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:3884",
    isMobile: true,
    hasTouch: true,
    timezoneId: "Asia/Seoul",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox"] },
  },
  webServer: {
    command: "python3 -m http.server 3884 --bind 127.0.0.1 --directory mobile/www-packaged-guest",
    url: "http://127.0.0.1:3884",
    stderr: "ignore",
  },
  reporter: "list",
});
