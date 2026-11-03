import nodemailer from 'nodemailer'

export type OutgoingEmail = { from: string; replyTo?: string; to: string; subject: string; html: string; text: string; headers: Record<string, string> }

/** Where emails go: Mailpit in development and e2e tests, memory in integration tests, Amazon SES for real sending. */
export interface MailTransport {
  send(m: OutgoingEmail): Promise<{ providerId: string }>
}

/** SMTP, by default towards the Mailpit of local Supabase (port 54325, inbox on http://127.0.0.1:54324). */
export function smtpTransport(url = process.env.SMTP_URL || 'smtp://127.0.0.1:54325'): MailTransport {
  const t = nodemailer.createTransport(url)
  return {
    async send(m) {
      const info = await t.sendMail({ from: m.from, replyTo: m.replyTo, to: m.to, subject: m.subject, html: m.html, text: m.text, headers: m.headers })
      return { providerId: info.messageId }
    },
  }
}

/** Keeps the emails in memory, for tests. `failNext` makes the next send throw. */
export function memoryTransport(): MailTransport & { sent: OutgoingEmail[]; failNext(error: Error): void } {
  const sent: OutgoingEmail[] = []
  let failure: Error | null = null
  return {
    sent,
    failNext(error) {
      failure = error
    },
    async send(m) {
      if (failure) {
        const e = failure
        failure = null
        throw e
      }
      sent.push(m)
      return { providerId: `memory-${sent.length}` }
    },
  }
}

/** EMAIL_TRANSPORT = smtp (default) | ses. */
export function transportFromEnv(): MailTransport {
  const kind = process.env.EMAIL_TRANSPORT || 'smtp'
  if (kind === 'smtp') return smtpTransport()
  throw new Error(`EMAIL_TRANSPORT non valido: ${kind}`)
}
