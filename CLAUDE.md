# CRM — istruzioni per Claude

- Leggi sempre `PROGETTO.md` all'inizio di ogni sessione: è la memoria del progetto.
- A fine sessione aggiorna `PROGETTO.md` (decisioni, domande aperte, registro sessioni, % contesto chiaro, data ultimo aggiornamento).
- Lingua di lavoro: italiano.
- Fase attuale: tappa 1 completata; prossimo passo il piano della tappa 2.

## Sviluppo

- Piano attivo e roadmap: `docs/superpowers/plans/`. Design: `docs/superpowers/specs/`.
- Next.js 16: le API sono diverse da quelle che ricordi. Leggi `AGENTS.md` e la guida in `node_modules/next/dist/docs/` prima di usare una API di Next.
- Prima di lavorare: Docker Desktop acceso, poi `npx supabase start` (database locale). Le chiavi locali vanno in `.env.local` (modello: `.env.example`).
- Comandi: `npm run dev` · `npm run test` (unit) · `npm run test:int` (integrazione, richiede Supabase locale) · `npm run test:e2e` (Playwright) · `npm run typecheck` · `npm run lint` · `npm run db:generate` (crea migrazioni in `drizzle/` dallo schema Drizzle) · `npm run db:migrate` · `npm run db:reset`.
- Regole fisse: ogni tabella con dati di un'attività ha `account_id` e RLS. Le query degli utenti passano da `withUserDb`. `adminDb` solo per sistema e test.
