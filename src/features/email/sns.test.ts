import { createSign, generateKeyPairSync } from 'node:crypto'
import { describe, expect, test } from 'vitest'
import { fromOurTopic, stringToSign, verifySnsMessage, type SnsMessage } from './sns'

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString()

function signed(m: Omit<SnsMessage, 'Signature'>): SnsMessage {
  const signer = createSign(m.SignatureVersion === '2' ? 'RSA-SHA256' : 'RSA-SHA1')
  signer.update(stringToSign(m as SnsMessage))
  return { ...m, Signature: signer.sign(privateKey, 'base64') } as SnsMessage
}

const base = {
  Type: 'Notification' as const,
  MessageId: '22b80b92-fdea-4c2c-8f9d-bdfb0c7bf324',
  TopicArn: 'arn:aws:sns:eu-central-1:123456789012:crm-email-events',
  Message: '{"eventType":"Delivery","mail":{"messageId":"abc"}}',
  Timestamp: '2026-11-03T10:00:00.000Z',
  SignatureVersion: '1' as const,
  SigningCertURL: 'https://sns.eu-central-1.amazonaws.com/SimpleNotificationService-0000.pem',
}

describe('verifySnsMessage', () => {
  const fetchCert = async () => publicPem

  test('a message signed by Amazon (SHA1 and SHA256) is accepted', async () => {
    expect(await verifySnsMessage(signed(base), fetchCert)).toBe(true)
    expect(await verifySnsMessage(signed({ ...base, SignatureVersion: '2' }), fetchCert)).toBe(true)
  })

  test('a changed field is refused', async () => {
    const m = signed(base)
    expect(await verifySnsMessage({ ...m, Message: '{"eventType":"Bounce"}' }, fetchCert)).toBe(false)
  })

  test('a certificate outside sns.<region>.amazonaws.com is refused without downloading it', async () => {
    let asked = false
    const m = signed({ ...base, SigningCertURL: 'https://evil.example.com/cert.pem' })
    expect(
      await verifySnsMessage(m, async () => {
        asked = true
        return publicPem
      }),
    ).toBe(false)
    expect(asked).toBe(false)
    expect(await verifySnsMessage(signed({ ...base, SigningCertURL: 'http://sns.eu-central-1.amazonaws.com/x.pem' }), fetchCert)).toBe(false)
  })

  test('the subscription confirmation is signed over its own fields', async () => {
    const m = signed({
      ...base,
      Type: 'SubscriptionConfirmation',
      Token: 'tok',
      SubscribeURL: 'https://sns.eu-central-1.amazonaws.com/?Action=ConfirmSubscription',
    })
    expect(await verifySnsMessage(m, fetchCert)).toBe(true)
  })
})

describe('fromOurTopic', () => {
  const ours = 'arn:aws:sns:eu-central-1:123456789012:crm-email-events'
  test('only the topic set in SES_SNS_TOPIC_ARN; with none set, nothing', () => {
    const saved = process.env.SES_SNS_TOPIC_ARN
    try {
      delete process.env.SES_SNS_TOPIC_ARN
      expect(fromOurTopic({ TopicArn: ours })).toBe(false)
      process.env.SES_SNS_TOPIC_ARN = ours
      expect(fromOurTopic({ TopicArn: ours })).toBe(true)
      expect(fromOurTopic({ TopicArn: 'arn:aws:sns:eu-central-1:999999999999:attacker' })).toBe(false)
    } finally {
      if (saved === undefined) delete process.env.SES_SNS_TOPIC_ARN
      else process.env.SES_SNS_TOPIC_ARN = saved
    }
  })
})
