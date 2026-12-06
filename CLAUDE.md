# CRM — istruzioni per Claude

- Leggi sempre `PROGETTO.md` all'inizio di ogni sessione: è la memoria del progetto.
- A fine sessione aggiorna `PROGETTO.md` (decisioni, domande aperte, registro sessioni, % contesto chiaro, data ultimo aggiornamento).
- Lingua di lavoro: italiano.
- Fase attuale: tappe 1–9 unite in `main` (tappa 9, assistente IA, con l'IA finta, PR #9). Tappe 10–16 approvate il 2026-11-30 (`docs/superpowers/plans/2026-11-30-nuove-richieste.md`); tappa 10 (riordino e collegamenti) costruita, PR da rivedere; prossima la tappa 11. Simone non vuole spese per l'IA finché il CRM non guadagna: niente chiave di Anthropic finché non lo chiede (guida `docs/ia.md`, `npm run ai:check`). Tappe 5–8 unite in `main` (guide: `docs/vendite.md`, `docs/stripe.md`). Next.js 16.4.6. Tappa 4: manca la prova di invio vero con Simone (Task 17, dopo il suo Task 0: dominio, Amazon SES, DNS, CRM online in prova).
- Task 0 rimandato da Simone il 2026-11-27: la lista di cosa attivare dopo è `docs/da-attivare.md`; bozze legali in `docs/legale/`.

## Sviluppo

- Piano attivo e roadmap: `docs/superpowers/plans/`. Design: `docs/superpowers/specs/`.
- Next.js 16: le API sono diverse da quelle che ricordi. Leggi `AGENTS.md` e la guida in `node_modules/next/dist/docs/` prima di usare una API di Next.
- Prima di lavorare: Docker Desktop acceso, poi `npx supabase start` (database locale). Le chiavi locali vanno in `.env.local` (modello: `.env.example`).
- Comandi: `npm run dev` · `npm run test` (unit) · `npm run test:int` (integrazione, richiede Supabase locale) · `npm run test:e2e` (Playwright) · `npm run typecheck` · `npm run lint` · `npm run db:generate` (crea migrazioni in `drizzle/` dallo schema Drizzle) · `npm run db:migrate` · `npm run db:reset`.
- Altri comandi: `npm run backup` e `npm run restore-check -- --file <dump>` (vedi `docs/backup.md`; in locale con `PG_DUMP`/`PG_RESTORE` dentro Docker).
- Siti collegati: le richieste dei siti passano solo da `withSiteDb` (ruolo `crm_site`, grant esplicite in migrazioni dedicate); `adminDb` solo per trovare la chiave dall'hash e l'account di un modulo pubblico. Guida API: `docs/api-siti.md`.
- Il sito Scrok (`../Sito web Sckrok`) ha un suo repository: non pubblicarlo mai online senza conferma esplicita.
- Email: le query del worker e dei link pubblici (pixel, clic, disiscrizione, conferma, notifiche Amazon) passano da `withMailDb` (ruolo `crm_mail`, una sola attività per volta); dentro una transazione dell'utente, per spostare righe che il suo ruolo non scrive (unione dei contatti), `asMailRole`. Una campagna parte solo dal riepilogo (token firmato) e solo a chi ha il consenso `email_marketing` e non è disiscritto o bloccato. La coda è la tabella `email_messages`: l'invio avviene fuori dalla transazione e una riga interrotta non si rimanda mai. Email vere solo agli indirizzi di `EMAIL_TEST_ALLOWLIST` fino alla fase B.
- Regole fisse: ogni tabella con dati di un'attività ha `account_id` e RLS. Le query degli utenti passano da `withUserDb`. `adminDb` solo per sistema e test.
- Ruoli e permessi: ogni servizio controlla `requirePermission(ctx, area, azione)` (o `requireOwner`); le policy RLS usano `permissionPolicies`/`permittedTo` di `src/db/schema/_policies.ts`; le pagine usano `guard`/`guardAny` (`src/lib/guard.ts`). Un permesso nuovo va in tutti e tre i posti, e quello che un ruolo non può usare non si mostra.
- Abbonamenti: chi scrive controlla i limiti con `checkLimit`/`assertRoom` (`src/features/billing/limits.ts`) e la sola lettura con `account_writable` (SQL) o `accountWritable`; le query del worker filtrano gli account in sola lettura. Una tabella nuova con `account_id` va aggiunta anche al trigger `log_support_write` (accesso dell'assistenza, migrazione 0075). Pannello di Simone: `/pannello`, solo `platform_admins`.
- Assistente IA: ogni compito passa da `runAiTask` (`src/features/ai/run.ts`) con permesso della cosa che cambia, crediti (`credits.ts`) e un `fake` per l'IA finta; le risposte sono solo proposte, controllate dal CRM (`check`) e salvate da un clic dell'utente (modifiche di massa come operazione `ai_edit`). All'IA si manda il minimo per il compito, mai elenchi interi di clienti "per contesto" (per i gruppi solo numeri aggregati). In `ai_usage` mai il testo delle richieste.
- Collegamenti (tappa 10): "Collegato a" e avvisi prima di eliminare passano da `src/features/links/service.ts`; le automazioni che usano una cosa si trovano con la funzione SQL `automations_using`. Una cosa nuova che si riferisce a liste, segmenti, etichette o prodotti va aggiunta lì. Liste e segmenti usati da automazioni accese non si eliminano.
- Guida per gli utenti: `docs/guida/*.md` più `docs/report.md`, `docs/vendite.md`, `docs/automazioni.md`, elencate in `src/features/guide/sections.ts` (una guida nuova va anche in `outputFileTracingIncludes` di `next.config.ts`).
- Report: guida utenti `docs/report.md`; ogni report passa da `runReport` (`src/features/reports/run.ts`), provincia e regione con `italy_key`; i grafici scaricati come PNG usano i token di `.force-light`.
- Aspetto: colori solo come token in `src/app/globals.css` (mai classi di colore scritte a mano, tranne i colori delle etichette scelti dall'utente); pagine con `PageHeader`, `Panel`, `EmptyState` (`src/components/layout/`). Accessibilità: `npx playwright test a11y` deve restare a 0 problemi.

## Scheda per la Regia

- `STATO.md` è la scheda breve di questo progetto, letta dal cruscotto in `C:\Users\Simone\Documents\Regia`. A fine sessione aggiornala (data, fase, prossimo passo, problemi aperti, cosa aspetta Simone) senza cambiare i titoli delle sezioni.
