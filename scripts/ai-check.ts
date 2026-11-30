// Checks the AI setup and says what is missing (plan tappa 9, Task 13). Guide: docs/ia.md.
// Usage:  npm run ai:check   (reads .env.local; online, the variables of the server)
// One tiny request (a few tokens, a fraction of a cent) only when a key is present. The key is never printed.
import { config as loadEnv } from 'dotenv'
import Anthropic from '@anthropic-ai/sdk'

loadEnv({ path: '.env.local', quiet: true })

const DEFAULT_MODEL = 'claude-opus-5-5'

async function main() {
  const key = process.env.ANTHROPIC_API_KEY
  const provider = process.env.AI_PROVIDER
  const model = process.env.AI_MODEL || DEFAULT_MODEL
  console.log('\nAssistente IA')
  if (provider === 'fake') {
    console.log('  ! AI_PROVIDER=fake: il CRM usa l’IA finta, anche se c’è una chiave.')
    return
  }
  if (!key) {
    console.log('  ✗ Manca ANTHROPIC_API_KEY.')
    console.log('      → In locale il CRM usa l’IA finta; online l’assistente non si vede. Per collegarla segui docs/ia.md.')
    return
  }
  if (!key.startsWith('sk-ant-')) console.log('  ! La chiave non inizia con sk-ant-: controlla di aver copiato quella giusta.')
  console.log(`  ✓ Chiave presente (finisce con …${key.slice(-4)})`)
  console.log(`  ✓ Modello: ${model}${process.env.AI_HELP_MODEL ? `; chat di aiuto: ${process.env.AI_HELP_MODEL}` : ''}`)
  const client = new Anthropic({ maxRetries: 1, timeout: 30_000 })
  for (const m of [...new Set([model, process.env.AI_HELP_MODEL].filter((x): x is string => !!x))]) {
    try {
      const r = await client.messages.create({ model: m, max_tokens: 16, messages: [{ role: 'user', content: 'Rispondi solo: ok' }] })
      console.log(`  ✓ ${m} risponde (${r.usage.input_tokens + r.usage.output_tokens} token)`)
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) console.log('  ✗ La chiave non è valida o è stata revocata.\n      → Creane una nuova sulla Console (docs/ia.md, punto 3).')
      else if (e instanceof Anthropic.PermissionDeniedError) console.log(`  ✗ La chiave non può usare ${m}.\n      → Controlla il workspace della chiave sulla Console.`)
      else if (e instanceof Anthropic.NotFoundError) console.log(`  ✗ Il modello ${m} non esiste.\n      → Correggi AI_MODEL o AI_HELP_MODEL.`)
      else if (e instanceof Anthropic.RateLimitError) console.log('  ! Troppe richieste o tetto di spesa raggiunto.\n      → Controlla i limiti sulla Console (docs/ia.md, punto 2).')
      else if (e instanceof Anthropic.APIError) console.log(`  ✗ Errore del servizio IA (${e.status}). Riprova tra poco.`)
      else console.log('  ✗ Il servizio IA non si raggiunge da questa macchina (rete o firewall).')
      process.exitCode = 1
    }
  }
}

main()
