import { defineConfig } from 'vitest/config'
import path from 'node:path'
import { config as loadEnv } from 'dotenv'

loadEnv({ path: '.env.local' })

const alias = {
  '@': path.resolve(import.meta.dirname, 'src'),
  // 'server-only' throws outside React Server Components; tests run server code directly
  'server-only': path.resolve(import.meta.dirname, 'tests/stubs/server-only.ts'),
}

export default defineConfig({
  resolve: { alias },
  test: {
    projects: [
      {
        resolve: { alias },
        test: { name: 'unit', include: ['src/**/*.test.ts'], environment: 'node' },
      },
      {
        resolve: { alias },
        test: {
          name: 'integration',
          // No network in the tests: the email domain check is replaced where a test needs it (setMxLookup).
          env: { FORMS_EMAIL_CHECK: 'off' },
          include: ['tests/integration/**/*.test.ts'],
          environment: 'node',
          fileParallelism: false,
          testTimeout: 60_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
})
