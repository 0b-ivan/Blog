const { defineConfig, configDefaults } = require('vitest/config');

module.exports = defineConfig({
  test: {
    globals: true,
    environment: 'node',
    // e2e/visual holds Playwright specs, run by their own runner (Visual Quality workflow).
    exclude: [...configDefaults.exclude, 'e2e/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['server.js', 'analytics-server.js'],
      exclude: ['enhanced-server.js', 'privacy-server.js'],
      thresholds: {
        lines: 85,
        statements: 85,
        functions: 85,
        branches: 65
      }
    }
  }
});
