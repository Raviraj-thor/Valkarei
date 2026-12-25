import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  use: {
    baseURL: 'http://localhost:5273',
    channel: process.env.BROWSER_CHANNEL || 'msedge',
  },
  webServer: {
    command:
      'node node_modules/concurrently/dist/bin/concurrently.js "node --import tsx server/index.ts" "node node_modules/vite/bin/vite.js --port 5273"',
    url: 'http://localhost:5273',
    reuseExistingServer: false,
  },
})
