/** Why the AI gave nothing usable. None of these consumes credits. */
export type AiErrorKind = 'not_configured' | 'refused' | 'invalid' | 'truncated' | 'unavailable' | 'busy'

export class AiError extends Error {
  constructor(public kind: AiErrorKind) {
    super(`ai_${kind}`)
    this.name = 'AiError'
  }
}

/** The sentence for the user. */
export function aiErrorMessage(kind: AiErrorKind): string {
  switch (kind) {
    case 'not_configured':
      return 'L’assistente non è ancora acceso su questo CRM.'
    case 'refused':
      return 'L’assistente non può aiutarti con questa richiesta: prova a scriverla in un altro modo.'
    case 'invalid':
    case 'truncated':
      return 'L’assistente non è riuscito a capire la richiesta: prova a dirla in un altro modo o con meno dati.'
    case 'busy':
      return 'L’assistente è molto occupato in questo momento: riprova tra un minuto.'
    case 'unavailable':
      return 'L’assistente non risponde in questo momento: riprova tra poco.'
  }
}
