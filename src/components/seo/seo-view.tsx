import { AlertTriangle, CheckCircle2, CircleAlert, ExternalLink } from 'lucide-react'
import { problemsFirst, SEO_GROUPS, type CheckStatus, type SeoCheck, type SeoComparison } from '@/features/seo/checks'
import { checkLine, CHECK_TEXT, GROUP_LABEL, scoreWord, STATUS_WORD } from '@/features/seo/texts'
import { cn } from '@/lib/utils'

// The pieces of the page of a site (tappa 15, Task 2): the big score, the five groups, the problems in order of
// importance (open one to read why and how to fix it), then the things in place, closed. The state is always
// written next to its colour.

export const scoreTone = (n: number | null) => (n === null ? 'text-muted-foreground' : n >= 75 ? 'text-success' : n >= 50 ? 'text-warning' : 'text-destructive')

const STATUS_ICON: Record<CheckStatus, typeof CheckCircle2> = { ok: CheckCircle2, warn: AlertTriangle, ko: CircleAlert }
const STATUS_TONE: Record<CheckStatus, string> = { ok: 'text-success', warn: 'text-warning', ko: 'text-destructive' }

export function ScoreBadge({ score }: { score: number | null }) {
  if (score === null) return <span className="text-muted-foreground">—</span>
  return (
    <span className="inline-flex items-baseline gap-1 tabular-nums">
      <span className={cn('font-semibold', scoreTone(score))}>{score}</span>
      <span className="text-xs text-muted-foreground">{scoreWord(score)}</span>
    </span>
  )
}

/** The arrow against the analysis before, as words for screen readers. */
export function Trend({ now, before }: { now: number | null; before: number | null }) {
  if (now === null || before === null) return null
  const d = now - before
  if (d === 0) return <span className="text-xs text-muted-foreground">= uguale</span>
  return (
    <span className={cn('text-xs tabular-nums', d > 0 ? 'text-success' : 'text-destructive')}>
      <span aria-hidden>{d > 0 ? '▲' : '▼'}</span> {d > 0 ? `+${d}` : d}
      <span className="sr-only"> punti rispetto all’analisi prima</span>
    </span>
  )
}

export function ScorePanel({ score, byGroup, comparison }: { score: number; byGroup: Record<string, number | null>; comparison: SeoComparison | null }) {
  const pct = Math.max(0, Math.min(100, score))
  const r = 52
  const len = 2 * Math.PI * r
  return (
    <div className="grid gap-4 md:grid-cols-[auto_1fr] md:items-center">
      <div className="relative mx-auto size-36">
        <svg viewBox="0 0 120 120" className="size-36 -rotate-90" aria-hidden>
          <circle cx="60" cy="60" r={r} strokeWidth="10" fill="none" className="stroke-muted" />
          <circle
            cx="60"
            cy="60"
            r={r}
            strokeWidth="10"
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${(pct / 100) * len} ${len}`}
            className={cn('stroke-current', scoreTone(score))}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-4xl font-bold tabular-nums">{score}</span>
          <span className="text-xs text-muted-foreground">su 100</span>
        </div>
      </div>
      <div className="space-y-3">
        <p className="text-lg font-semibold">
          {scoreWord(score)}
          {comparison && (
            <span className="ml-2 text-sm font-normal">
              <Trend now={score} before={score - comparison.delta} />
            </span>
          )}
        </p>
        <ul className="grid gap-2 sm:grid-cols-5" aria-label="Punteggio per gruppo">
          {SEO_GROUPS.map(g => {
            const v = byGroup[g] ?? null
            return (
              <li key={g} className="rounded-lg border p-2">
                <p className="text-xs text-muted-foreground">{GROUP_LABEL[g]}</p>
                <p className="font-semibold tabular-nums">{v === null ? '—' : v}</p>
                <div className="mt-1 h-1.5 rounded-full bg-muted" aria-hidden>
                  {v !== null && <div className={cn('h-1.5 rounded-full bg-current', scoreTone(v))} style={{ width: `${v}%` }} />}
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

function Detail({ c }: { c: SeoCheck }) {
  const list = (c.data?.list ?? c.data?.groups) as unknown
  return (
    <>
      {Array.isArray(list) && list.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
          {list.slice(0, 10).map((x, i) => {
            const item = x as { url?: string; from?: string; status?: unknown; value?: string; pages?: string[] }
            if (item.url)
              return (
                <li key={i} className="break-all">
                  {item.url} {item.status !== undefined && `(${String(item.status)})`} {item.from && `— dalla pagina ${item.from}`}
                </li>
              )
            if (item.value)
              return (
                <li key={i} className="break-all">
                  “{item.value}”: {item.pages?.join(', ')}
                </li>
              )
            return null
          })}
        </ul>
      )}
    </>
  )
}

export function CheckList({ checks }: { checks: SeoCheck[] }) {
  const { problems, fine } = problemsFirst(checks)
  return (
    <div className="space-y-4">
      <section aria-labelledby="seo-problems">
        <h2 id="seo-problems" className="mb-2 font-semibold">
          {problems.length === 0 ? 'Nessun problema trovato' : `Da sistemare, in ordine di importanza (${problems.length})`}
        </h2>
        <ol className="space-y-2">
          {problems.map(c => {
            const l = checkLine(c)
            const Icon = STATUS_ICON[c.status]
            return (
              <li key={c.id}>
                <details className="group rounded-lg border bg-card p-3">
                  <summary className="flex cursor-pointer list-none items-start gap-2">
                    <Icon className={cn('mt-0.5 size-4 shrink-0', STATUS_TONE[c.status])} aria-hidden />
                    <span className="flex-1">
                      <span className="font-medium">{l.title}</span>
                      <span className={cn('ml-2 text-xs', STATUS_TONE[c.status])}>{STATUS_WORD[c.status]}</span>
                      <span className="block text-sm text-muted-foreground">{l.text}</span>
                    </span>
                    <span className="text-xs text-muted-foreground group-open:hidden">Come si risolve</span>
                  </summary>
                  <div className="mt-2 space-y-1 pl-6 text-sm">
                    {l.why && (
                      <p>
                        <span className="font-medium">Perché conta: </span>
                        {l.why}
                      </p>
                    )}
                    {l.fix && (
                      <p>
                        <span className="font-medium">Come si risolve: </span>
                        {l.fix}
                      </p>
                    )}
                    <Detail c={c} />
                  </div>
                </details>
              </li>
            )
          })}
        </ol>
      </section>
      {fine.length > 0 && (
        <details className="rounded-lg border bg-card p-3">
          <summary className="cursor-pointer font-medium">Cose a posto ({fine.length})</summary>
          <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
            {fine.map(c => (
              <li key={c.id} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                <span>
                  {checkLine(c).title}
                  <span className="sr-only">: {STATUS_WORD.ok}</span>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

export function ComparisonNote({ comparison }: { comparison: SeoComparison }) {
  const name = (id: string) => CHECK_TEXT[id]?.title ?? id
  if (!comparison.fixed.length && !comparison.added.length && !comparison.worse.length && comparison.delta === 0) return null
  return (
    <ul className="space-y-1 text-sm">
      {comparison.fixed.length > 0 && <li>Risolti rispetto all’analisi prima: {comparison.fixed.map(name).join(', ')}.</li>}
      {comparison.added.length > 0 && <li>Problemi nuovi: {comparison.added.map(name).join(', ')}.</li>}
      {comparison.worse.length > 0 && <li>Peggiorati: {comparison.worse.map(name).join(', ')}.</li>}
    </ul>
  )
}

export function SiteLink({ url, host }: { url: string; host: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline-offset-2 hover:underline">
      {host}
      <ExternalLink className="size-3.5" aria-hidden />
      <span className="sr-only">(si apre in una nuova finestra)</span>
    </a>
  )
}
