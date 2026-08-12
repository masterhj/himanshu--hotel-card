import { defineConfig } from 'vitest/config';

const testEnv = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DB_NAME: 'restaurant_controller_test',
};

Object.assign(process.env, testEnv);

export default defineConfig({
  test: {
    env: testEnv,
    globalSetup: './tests/globalSetup.js',
    setupFiles: './tests/setup.js',
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
