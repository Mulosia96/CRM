import { createVerify } from 'node:crypto'

/** A message of Amazon SNS (the notifications of SES arrive inside its Message field, as JSON). */
export type SnsMessage = {
  Type: 'Notification' | 'SubscriptionConfirmation' | 'UnsubscribeConfirmation'
  MessageId: string
  TopicArn: string
  Message: string
  Timestamp: string
  Signature: string
  SignatureVersion: '1' | '2'
  SigningCertURL: string
  Subject?: string
  Token?: string
  SubscribeURL?: string
}

/** Fields Amazon signs, in this order (docs: "Verifying the signatures of Amazon SNS messages"). */
export function stringToSign(m: SnsMessage): string {
  const keys =
    m.Type === 'Notification'
      ? ['Message', 'MessageId', ...(m.Subject !== undefined ? ['Subject'] : []), 'Timestamp', 'TopicArn', 'Type']
      : ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type']
  return keys.map(k => `${k}\n${(m as Record<string, string | undefined>)[k] ?? ''}\n`).join('')
}

/** Only certificates served by SNS itself, over https. */
export function isAmazonSnsUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && /^sns\.[a-z0-9-]+\.amazonaws\.com$/.test(u.hostname)
  } catch {
    return false
  }
}

const certs = new Map<string, string>()
const defaultFetch = async (url: string) => {
  const cached = certs.get(url)
  if (cached) return cached
  const pem = await fetch(url).then(r => (r.ok ? r.text() : Promise.reject(new Error(`certificato ${r.status}`))))
  certs.set(url, pem)
  return pem
}

/** True when the message really comes from Amazon SNS (signature checked with the certificate of SNS). */
export async function verifySnsMessage(m: SnsMessage, fetchCert: (url: string) => Promise<string> = defaultFetch): Promise<boolean> {
  if (!m?.Signature || !m.SigningCertURL || !isAmazonSnsUrl(m.SigningCertURL) || !m.SigningCertURL.endsWith('.pem')) return false
  if (m.SignatureVersion !== '1' && m.SignatureVersion !== '2') return false
  try {
    const pem = await fetchCert(m.SigningCertURL)
    const verifier = createVerify(m.SignatureVersion === '2' ? 'RSA-SHA256' : 'RSA-SHA1')
    verifier.update(stringToSign(m))
    return verifier.verify(pem, m.Signature, 'base64')
  } catch {
    return false
  }
}

/**
 * Every AWS account's topics are signed with the same SNS certificate: a valid signature only proves the message
 * comes from SNS. Only our own topic (SES_SNS_TOPIC_ARN) is listened to; without it set, nothing is.
 */
export function fromOurTopic(m: { TopicArn?: string }): boolean {
  const ours = process.env.SES_SNS_TOPIC_ARN?.trim()
  return !!ours && m.TopicArn === ours
}
