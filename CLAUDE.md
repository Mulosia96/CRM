# CRM — istruzioni per Claude

- Leggi sempre `PROGETTO.md` all'inizio di ogni sessione: è la memoria del progetto.
- A fine sessione aggiorna `PROGETTO.md` (decisioni, domande aperte, registro sessioni, % contesto chiaro, data ultimo aggiornamento).
- Lingua di lavoro: italiano.
- Fase attuale: tappa 4 (email, liste, campagne ed eventi): codice completato, unito in `main` e su GitHub; manca la prova di invio vero con Simone (Task 17, dopo il suo Task 0: dominio, Amazon SES, DNS, CRM online in prova).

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
- Aspetto: colori solo come token in `src/app/globals.css` (mai classi di colore scritte a mano, tranne i colori delle etichette scelti dall'utente); pagine con `PageHeader`, `Panel`, `EmptyState` (`src/components/layout/`). Accessibilità: `npx playwright test a11y` deve restare a 0 problemi.

## Scheda per la Regia

- `STATO.md` è la scheda breve di questo progetto, letta dal cruscotto in `C:\Users\Simone\Documents\Regia`. A fine sessione aggiornala (data, fase, prossimo passo, problemi aperti, cosa aspetta Simone) senza cambiare i titoli delle sezioni.

## Progetti paralleli (25 novembre 2026)

Lead Radar è un'app interna separata dal CRM, nel progetto locale C:\Users\mapsadmin\Documents\Lead-radar e nel repository privato https://github.com/Mulosia96/lead-radar. Leggi il suo brief lì quando il task riguarda Lead Radar. Non trasferire codice, dati, schema o roadmap tra i due prodotti senza un requisito esplicito. In questa sessione è stato aggiornato solo lo stato documentale; il codice applicativo resta invariato. La prova reale di invio richiede che Simone completi prima il Task 0: dominio, Amazon SES, DNS e CRM online in prova.
