// Runs once when a Next.js server starts. With WORKER_IN_WEB=1 (phase A on Render's free plan, and the e2e tests)
// the email worker runs inside the web server; otherwise it is a separate process (`npm run worker`).
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.WORKER_IN_WEB !== '1') return
  const { startWorker } = await import('@/features/email/worker')
  startWorker()
}
