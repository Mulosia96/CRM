import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2'
import nodemailer from 'nodemailer'
import MailComposer from 'nodemailer/lib/mail-composer'

export type Attachment = { filename: string; content: Buffer; contentType: string }
export type OutgoingEmail = {
  from: string
  replyTo?: string
  to: string
  subject: string
  html: string
  text: string
  headers: Record<string, string>
  attachments?: Attachment[]
}

/** Where emails go: Mailpit in development and e2e tests, memory in integration tests, Amazon SES for real sending. */
export interface MailTransport {
  send(m: OutgoingEmail): Promise<{ providerId: string }>
}

/** SMTP, by default towards the Mailpit of local Supabase (port 54325, inbox on http://127.0.0.1:54324). */
export function smtpTransport(url = process.env.SMTP_URL || 'smtp://127.0.0.1:54325'): MailTransport {
  const t = nodemailer.createTransport(url)
  return {
    async send(m) {
      const info = await t.sendMail({
        from: m.from,
        replyTo: m.replyTo,
        to: m.to,
        subject: m.subject,
        html: m.html,
        text: m.text,
        headers: m.headers,
        attachments: m.attachments,
      })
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

type SesClient = { send(command: SendEmailCommand): Promise<{ MessageId?: string }> }

/**
 * Amazon SES (EU region): the email is built as raw MIME, so the List-Unsubscribe headers travel with it,
 * and sent through the configuration set that reports deliveries, bounces and spam reports (docs/email-invio.md).
 */
export function sesTransport(client: SesClient = new SESv2Client({ region: process.env.AWS_REGION })): MailTransport {
  return {
    async send(m) {
      const raw = await new MailComposer({
        from: m.from,
        replyTo: m.replyTo,
        to: m.to,
        subject: m.subject,
        html: m.html,
        text: m.text,
        headers: m.headers,
        attachments: m.attachments,
      })
        .compile()
        .build()
      const out = await client.send(
        new SendEmailCommand({
          FromEmailAddress: m.from,
          Destination: { ToAddresses: [m.to] },
          ReplyToAddresses: m.replyTo ? [m.replyTo] : undefined,
          ConfigurationSetName: process.env.SES_CONFIGURATION_SET || undefined,
          Content: { Raw: { Data: raw } },
        }),
      )
      if (!out.MessageId) throw new Error('Amazon SES non ha restituito l’identificativo dell’email')
      return { providerId: out.MessageId }
    },
  }
}

/** In the trial phase with real sending, only these addresses receive (EMAIL_TEST_ALLOWLIST, comma separated). */
export function testAllowlistFromEnv(): Set<string> | null {
  if (process.env.EMAIL_TRANSPORT !== 'ses' || !process.env.EMAIL_TEST_ALLOWLIST) return null
  return new Set(
    process.env.EMAIL_TEST_ALLOWLIST.split(',')
      .map(a => a.trim().toLowerCase())
      .filter(Boolean),
  )
}

/** EMAIL_TRANSPORT = smtp (default) | ses. */
export function transportFromEnv(): MailTransport {
  const kind = process.env.EMAIL_TRANSPORT || 'smtp'
  if (kind === 'smtp') return smtpTransport()
  if (kind === 'ses') return sesTransport()
  throw new Error(`EMAIL_TRANSPORT non valido: ${kind}`)
}
