# CRM — istruzioni per Claude

- Leggi sempre `PROGETTO.md` all'inizio di ogni sessione: è la memoria del progetto.
- A fine sessione aggiorna `PROGETTO.md` (decisioni, domande aperte, registro sessioni, % contesto chiaro, data ultimo aggiornamento).
- Lingua di lavoro: italiano.
- Fase attuale: tappa 2 (siti e fedeltà) sviluppata e revisionata sul ramo `tappa-2`; prossimo passo: unione in `main`, poi il piano della tappa 3.

## Sviluppo

- Piano attivo e roadmap: `docs/superpowers/plans/`. Design: `docs/superpowers/specs/`.
- Next.js 16: le API sono diverse da quelle che ricordi. Leggi `AGENTS.md` e la guida in `node_modules/next/dist/docs/` prima di usare una API di Next.
- Prima di lavorare: Docker Desktop acceso, poi `npx supabase start` (database locale). Le chiavi locali vanno in `.env.local` (modello: `.env.example`).
- Comandi: `npm run dev` · `npm run test` (unit) · `npm run test:int` (integrazione, richiede Supabase locale) · `npm run test:e2e` (Playwright) · `npm run typecheck` · `npm run lint` · `npm run db:generate` (crea migrazioni in `drizzle/` dallo schema Drizzle) · `npm run db:migrate` · `npm run db:reset`.
- Altri comandi: `npm run backup` e `npm run restore-check -- --file <dump>` (vedi `docs/backup.md`; in locale con `PG_DUMP`/`PG_RESTORE` dentro Docker).
- Siti collegati: le richieste dei siti passano solo da `withSiteDb` (ruolo `crm_site`, grant esplicite in migrazioni dedicate); `adminDb` solo per trovare la chiave dall'hash e l'account di un modulo pubblico. Guida API: `docs/api-siti.md`.
- Il sito Scrok (`../Sito web Sckrok`) ha un suo repository: non pubblicarlo mai online senza conferma esplicita.
- Regole fisse: ogni tabella con dati di un'attività ha `account_id` e RLS. Le query degli utenti passano da `withUserDb`. `adminDb` solo per sistema e test.
