// Background process of the emails: `npm run worker` (Render "Background Worker" in phase B).
// In phase A it can run inside the web server instead (WORKER_IN_WEB=1, see src/instrumentation.ts).
import { existsSync } from 'node:fs'

async function main() {
  if (existsSync('.env.local')) process.loadEnvFile('.env.local')
  const { startWorker } = await import('@/features/email/worker')
  const worker = startWorker()
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, async () => {
      await worker.stop()
      process.exit(0)
    })
  }
}

void main()
