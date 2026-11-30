const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './client/e2e',
  use: {
    baseURL: 'http://127.0.0.1:4300',
    browserName: 'chromium',
  },
  webServer: {
    command: 'npm start',
    url: 'http://127.0.0.1:4300/api/health',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { ...process.env, PORT: '3000', MONGO_URI: '' },
  },
});
