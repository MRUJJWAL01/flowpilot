import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    env: {
      NODE_ENV: 'test', LOG_LEVEL: 'silent', BCRYPT_ROUNDS: '4',
      API_RATE_LIMIT_MAX: '10000', AUTH_REGISTER_MAX: '10000', AUTH_LOGIN_MAX: '10000',
      AUTH_FORGOT_MAX: '10000', AUTH_RESET_MAX: '10000', AUTH_REFRESH_MAX: '10000', AUTH_CHANGE_MAX: '10000',
    },
    globalSetup: ['./tests/globalSetup.js'],
    fileParallelism: false,
    include: ['tests/**/*.test.js'],
    testTimeout: 10000,
    hookTimeout: 30000,
    restoreMocks: true,
  },
})
