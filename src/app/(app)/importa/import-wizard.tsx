'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { undoOperation } from '@/features/bulk-ops/actions'
import { previewImport, runImport, uploadImportFile } from '@/features/import/actions'
import { targetsFor, type ImportKind, type Mapping, type MappingTarget } from '@/features/import/mapping'
import type { Preview, Strategy, UploadInfo } from '@/features/import/service'
import type { CustomFieldDef } from '@/features/custom-fields/validate'
import type { Tag } from '@/features/tags/service'

type Props = {
  initialKind: ImportKind
  defs: Record<ImportKind, CustomFieldDef[]>
  tags: Tag[]
  mailingLists?: { id: string; name: string }[]
  /** A file already prepared (the list tidied by the assistant): the wizard starts at the columns. */
  initialUpload?: UploadInfo | null
}

const STEPS = ['File', 'Colonne', 'Riepilogo', 'Fatto']

const MATCH_LABEL: Record<string, string> = { email: 'stessa email', phone: 'stesso telefono', vat_number: 'stessa partita IVA', name: 'stesso nome' }

export function ImportWizard({ initialKind, defs, tags, mailingLists = [], initialUpload = null }: Props) {
  const [step, setStep] = useState(initialUpload ? 1 : 0)
  const [kind, setKind] = useState<ImportKind>(initialUpload?.kind ?? initialKind)
  const [file, setFile] = useState<File | null>(null)
  const [upload, setUpload] = useState<UploadInfo | null>(initialUpload)
  const [mapping, setMapping] = useState<Mapping>(initialUpload?.mapping ?? {})
  const [preview, setPreview] = useState<Preview | null>(null)
  const [strategy, setStrategy] = useState<Strategy>('skip')
  const [tagId, setTagId] = useState('')
  const [listId, setListId] = useState('')
  const [result, setResult] = useState<{ operationId: string; created: number; updated: number; skipped: number } | null>(null)
  const [undone, setUndone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const plural = kind === 'contact' ? 'contatti' : 'aziende'

  function run<T>(fn: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>, then: (data: T) => void) {
    setError(null)
    startTransition(async () => {
      const r = await fn()
      if (!r.ok) return setError(r.error)
      then(r.data)
    })
  }

  return (
    <div className="space-y-6">
      <ol className="flex gap-2 text-sm" aria-label="Passi">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined} className={i === step ? 'font-semibold' : 'text-muted-foreground'}>
            {i + 1}. {s}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <form
          className="space-y-4"
          onSubmit={e => {
            e.preventDefault()
            if (!file) return setError('Scegli un file')
            const form = new FormData()
            form.set('file', file)
            form.set('kind', kind)
            run(
              () => uploadImportFile(form),
              data => {
                setUpload(data)
                setMapping(data.mapping)
                setStep(1)
              },
            )
          }}
        >
          <div className="space-y-2">
            <Label>Cosa importi?</Label>
            <div className="flex gap-4 text-sm">
              {(['contact', 'company'] as const).map(k => (
                <label key={k} className="flex items-center gap-2">
                  <input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} />
                  {k === 'contact' ? 'Persone' : 'Aziende'}
                </label>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="import-file">File CSV o Excel (.xlsx), fino a 10 MB e 25.000 righe</Label>
            <input id="import-file" type="file" accept=".csv,.xlsx,text/csv" onChange={e => setFile(e.target.files?.[0] ?? null)} className="block text-sm" />
            <p className="text-sm text-muted-foreground">La prima riga deve contenere i nomi delle colonne, per esempio Nome, Cognome, Email, Telefono.</p>
          </div>
          <Button type="submit" disabled={pending || !file}>
            {pending ? 'Leggo il file…' : 'Avanti'}
          </Button>
        </form>
      )}

      {step === 1 && upload && (
        <div className="space-y-4">
          <p className="text-sm">
            Ho trovato <strong>{upload.rowCount}</strong> righe. Dimmi cosa contiene ogni colonna (ho già provato a indovinare).
          </p>
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left">
                  <th className="p-2">Colonna del file</th>
                  <th className="p-2">Diventa</th>
                  <th className="p-2">Esempi</th>
                </tr>
              </thead>
              <tbody>
                {upload.headers.map((h, i) => (
                  <tr key={h} className="border-b last:border-0">
                    <td className="p-2 font-medium">{h}</td>
                    <td className="p-2">
                      <select
                        aria-label={`Destinazione della colonna ${h}`}
                        className="h-9 rounded-lg border border-input bg-card px-2"
                        value={mapping[h] ?? 'ignore'}
                        onChange={e => setMapping({ ...mapping, [h]: e.target.value as MappingTarget })}
                      >
                        {targetsFor(upload.kind, defs[upload.kind]).map(t => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-2 text-muted-foreground">
                      {upload.sample
                        .map(r => r[i])
                        .filter(Boolean)
                        .slice(0, 3)
                        .join(' · ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setStep(0)}>
              Indietro
            </Button>
            <Button
              disabled={pending}
              onClick={() =>
                run(
                  () => previewImport(upload.uploadId, mapping),
                  data => {
                    setPreview(data)
                    setStep(2)
                  },
                )
              }
            >
              {pending ? 'Controllo…' : 'Controlla i dati'}
            </Button>
          </div>
        </div>
      )}

      {step === 2 && upload && preview && (
        <div className="space-y-4">
          <ul className="grid gap-2 sm:grid-cols-3">
            <li className="rounded-xl border bg-card p-3">
              <span className="block text-2xl font-semibold">{preview.validCount}</span>
              <span className="text-sm text-muted-foreground">righe pronte</span>
            </li>
            <li className="rounded-xl border bg-card p-3">
              <span className="block text-2xl font-semibold">{preview.errorCount}</span>
              <span className="text-sm text-muted-foreground">righe con errori (saltate)</span>
            </li>
            <li className="rounded-xl border bg-card p-3">
              <span className="block text-2xl font-semibold">{preview.duplicateCount}</span>
              <span className="text-sm text-muted-foreground">già presenti nel CRM</span>
            </li>
          </ul>
          {preview.room !== null && (
            <p className={`text-sm ${preview.validCount - preview.duplicateCount > preview.room ? 'text-destructive' : 'text-muted-foreground'}`}>
              Con il tuo piano puoi importare ancora {preview.room.toLocaleString('it-IT')} contatti.
            </p>
          )}

          {preview.errors.length > 0 && (
            <details className="rounded-xl border bg-card p-3" open={preview.errors.length <= 5}>
              <summary className="cursor-pointer text-sm font-medium">Righe con errori</summary>
              <ul className="mt-2 space-y-1 text-sm">
                {preview.errors.map(e => (
                  <li key={e.row}>
                    Riga {e.row}: {e.messages.join('; ')}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {preview.duplicates.length > 0 && (
            <details className="rounded-xl border bg-card p-3">
              <summary className="cursor-pointer text-sm font-medium">Già presenti nel CRM</summary>
              <ul className="mt-2 space-y-1 text-sm">
                {preview.duplicates.map(d => (
                  <li key={d.row}>
                    Riga {d.row}: come{' '}
                    <Link href={`/${upload.kind === 'contact' ? 'contatti' : 'aziende'}/${d.existingId}`} className="underline" target="_blank">
                      {d.existingLabel}
                    </Link>{' '}
                    ({MATCH_LABEL[d.matchedOn]})
                  </li>
                ))}
              </ul>
            </details>
          )}
          {preview.duplicatesInFile.length > 0 && (
            <details className="rounded-xl border bg-card p-3">
              <summary className="cursor-pointer text-sm font-medium">Doppioni dentro il file</summary>
              <ul className="mt-2 space-y-1 text-sm">
                {preview.duplicatesInFile.map((d, i) => (
                  <li key={i}>
                    Righe {d.rows.join(', ')} ({MATCH_LABEL[d.matchedOn]})
                  </li>
                ))}
              </ul>
            </details>
          )}

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Cosa faccio con chi è già presente?</legend>
            {(
              [
                ['skip', 'Lo salto: non tocco quello che c’è già'],
                ['update', 'Lo aggiorno con i dati del file (solo le colonne non vuote)'],
                ['create', 'Lo creo comunque come nuovo'],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="flex items-center gap-2 text-sm">
                <input type="radio" name="strategy" checked={strategy === value} onChange={() => setStrategy(value)} />
                {label}
              </label>
            ))}
          </fieldset>

          <div className="space-y-2">
            <Label htmlFor="import-tag">Aggiungi un’etichetta a tutti (facoltativo)</Label>
            <select id="import-tag" className="h-9 rounded-lg border border-input bg-card px-2 text-sm" value={tagId} onChange={e => setTagId(e.target.value)}>
              <option value="">Nessuna</option>
              {tags.map(t => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          {kind === 'contact' && mailingLists.length > 0 && (
            <div className="space-y-2">
              <Label htmlFor="import-list">Iscrivi alla lista (facoltativo)</Label>
              <select
                id="import-list"
                className="h-9 rounded-lg border border-input bg-card px-2 text-sm"
                value={listId}
                onChange={e => setListId(e.target.value)}
              >
                <option value="">Nessuna</option>
                {mailingLists.map(l => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
              <p className="text-sm text-muted-foreground">Entra solo chi ha il consenso alle email promozionali.</p>
            </div>
          )}

          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setStep(1)}>
              Indietro
            </Button>
            <Button
              disabled={pending || preview.validCount === 0}
              onClick={() =>
                run(
                  () => runImport(upload.uploadId, mapping, strategy, tagId, kind === 'contact' ? listId : ''),
                  data => {
                    setResult(data)
                    setStep(3)
                  },
                )
              }
            >
              {pending ? 'Importo…' : `Importa ${preview.validCount} righe`}
            </Button>
          </div>
        </div>
      )}

      {step === 3 && result && (
        <div className="space-y-4">
          <p role="status">
            {undone ?? (
              <>
                Fatto: <strong>{result.created}</strong> nuovi, <strong>{result.updated}</strong> aggiornati, <strong>{result.skipped}</strong> saltati.
              </>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button nativeButton={false} render={<Link href={kind === 'contact' ? '/contatti' : '/aziende'} />}>
              Vai ai {plural}
            </Button>
            {!undone && (
              <Button
                variant="outline"
                disabled={pending}
                onClick={() => {
                  if (!confirm('Annullare tutto l’import?')) return
                  run(
                    () => undoOperation(result.operationId),
                    data =>
                      setUndone(
                        data.skipped.length > 0
                          ? `Import annullato. ${data.skipped.length} righe modificate nel frattempo non sono state toccate.`
                          : 'Import annullato.',
                      ),
                  )
                }}
              >
                Annulla import
              </Button>
            )}
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
