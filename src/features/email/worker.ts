import 'server-only'
import { dueWork, recoverInterrupted, runQueueOnce } from './queue'
import { transportFromEnv } from './transport'

const EVERY_MS = 5_000

/**
 * The background process of the emails (design §6.3): every few seconds it marks interrupted rows,
 * runs the scheduled work and sends what is queued. Stops cleanly on SIGTERM / SIGINT.
 */
export function startWorker(log: (msg: string) => void = console.log): { stop: () => Promise<void> } {
  const transport = transportFromEnv()
  let running = true
  let current: Promise<void> = Promise.resolve()

  const turn = async () => {
    const now = new Date()
    // The scheduled work and the queue fail apart: a problem in one never stops the other.
    try {
      const interrupted = await recoverInterrupted(now)
      if (interrupted) log(`[email] ${interrupted} invii interrotti segnati, non ripetuti`)
      await dueWork(now)
    } catch (e) {
      log(`[email] errore del lavoro programmato: ${e instanceof Error ? e.message : String(e)}`)
    }
    try {
      const r = await runQueueOnce({ transport, now })
      if (r.sent || r.failed || r.skipped) log(`[email] inviate ${r.sent}, saltate ${r.skipped}, fallite ${r.failed}, rimandate ${r.deferred}`)
    } catch (e) {
      log(`[email] errore del ciclo: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  const loop = async () => {
    while (running) {
      current = turn()
      await current
      await new Promise(resolve => setTimeout(resolve, EVERY_MS))
    }
  }
  void loop()
  log(`[email] processo degli invii avviato (trasporto: ${process.env.EMAIL_TRANSPORT || 'smtp'})`)

  const stop = async () => {
    running = false
    await current
    log('[email] processo degli invii fermato')
  }
  return { stop }
}
