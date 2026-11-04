import { handleSesEvent, type SesEvent } from '@/features/email/feedback'
import { fromOurTopic, isAmazonSnsUrl, verifySnsMessage, type SnsMessage } from '@/features/email/sns'

/**
 * Notifications of Amazon SES through SNS (docs/email-invio.md §4): deliveries, bounces, spam reports.
 * Only messages of our topic (SES_SNS_TOPIC_ARN) signed by SNS are read; the subscription is confirmed by visiting the URL of SNS itself.
 */
export async function POST(request: Request) {
  let m: SnsMessage
  try {
    m = JSON.parse(await request.text()) as SnsMessage
  } catch {
    return new Response('Richiesta non valida', { status: 400 })
  }
  if (!fromOurTopic(m)) return new Response('Argomento non riconosciuto', { status: 403 })
  if (!(await verifySnsMessage(m))) return new Response('Firma non valida', { status: 403 })
  if (m.Type === 'SubscriptionConfirmation') {
    if (!m.SubscribeURL || !isAmazonSnsUrl(m.SubscribeURL)) return new Response('Indirizzo di conferma non valido', { status: 400 })
    await fetch(m.SubscribeURL)
    return new Response('Abbonamento confermato')
  }
  if (m.Type === 'Notification') {
    try {
      await handleSesEvent(JSON.parse(m.Message) as SesEvent)
    } catch {
      return new Response('Notifica non leggibile', { status: 400 })
    }
  }
  return new Response('OK')
}
