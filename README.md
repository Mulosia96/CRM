# CRM

CRM in abbonamento per attività commerciali, botteghe e piccole aziende.

- Memoria del progetto: [`PROGETTO.md`](PROGETTO.md)
- Design: [`docs/superpowers/specs/2026-10-17-crm-design.md`](docs/superpowers/specs/2026-10-17-crm-design.md), aggiornato da [`2026-11-02-aspetto-ruoli-email-automazioni-report-design.md`](docs/superpowers/specs/2026-11-02-aspetto-ruoli-email-automazioni-report-design.md)
- Piani di sviluppo: [`docs/superpowers/plans/`](docs/superpowers/plans/)

## Avvio in locale

1. Accendi Docker Desktop.
2. `npm install`
3. `npx supabase start`, poi copia URL e chiavi stampate in `.env.local` (vedi `.env.example`).
4. `npm run db:migrate`
5. `npm run dev` e apri http://localhost:3000

## Prove

- `npm run test` (unit) · `npm run test:int` (integrazione, con Supabase locale) · `npm run test:e2e` (Playwright, computer e telefono) · `npm run typecheck` · `npm run lint`.
- `npx playwright test a11y`: controllo di accessibilità (WCAG 2 A e AA) delle pagine principali, in tema scuro e chiaro.

## Ruoli, permessi e tema

- Ogni persona ha un **ruolo**: pronti (Titolare, Responsabile, Collaboratore, Cassa / banco, Marketing, Solo lettura) o creati dal titolare in *Impostazioni → Ruoli e permessi*. Un ruolo dice, per ogni parte del CRM, se si può vedere, modificare, cancellare, esportare o inviare.
- I permessi valgono ovunque: nei servizi (`can`, `requirePermission` in `src/features/members/permissions.ts`), nel database (RLS con `permitted_account_ids`) e nell'interfaccia (quello che il ruolo non vede non compare).
- Il **tema** (scuro, chiaro o automatico) e il menu ristretto sono salvati nel profilo dell'utente (`user_preferences`) e lo seguono su ogni dispositivo. I colori sono definiti solo in `src/app/globals.css`.

## Siti collegati

- I siti delle attività mandano persone, ordini e punti tramite le **API v1**: guida per chi collega un sito in [`docs/api-siti.md`](docs/api-siti.md). La chiave si crea in *Impostazioni → Siti collegati* e va solo nel server del sito.
- Per i siti senza server: *Impostazioni → Moduli per il sito* dà un modulo di contatto da incollare in qualsiasi pagina.

## Email

- In locale le email finiscono nella casella finta Mailpit (http://127.0.0.1:54324). Per l'invio vero con Amazon SES: [`docs/email-invio.md`](docs/email-invio.md).
- Gli invii li fa il **processo in background**: `npm run worker`, oppure dentro il server web con `WORKER_IN_WEB=1` in `.env.local` (fase A e test e2e).
- La porta SMTP di Mailpit (54325) è in `supabase/config.toml`: dopo averla cambiata serve `npx supabase stop` e `npx supabase start`.
- Variabili (modello in `.env.example`): `EMAIL_TRANSPORT` (`smtp` per Mailpit, `ses` per Amazon), `EMAIL_FROM_DOMAIN` (dominio del mittente), `EMAIL_LINK_SECRET` (firma dei link di clic, disiscrizione e conferma: obbligatoria online), `EMAIL_TEST_ALLOWLIST` (con `ses`, in prova partono solo le email a questi indirizzi), `ADMIN_ALERT_EMAIL` (chi riceve l'avviso di un'attività sospesa per spam), `WORKER_IN_WEB`, e per Amazon `AWS_REGION`, `SES_CONFIGURATION_SET` e le chiavi (solo su Render).
- Le parti nuove: *Email e campagne* (`/campagne`, editor a blocchi, riepilogo obbligatorio, risultati), *Mailing list* (`/liste`), *Eventi* (`/eventi`, con il calendario delle occasioni), *Impostazioni → Stile delle email* e *Ricorrenze*, "Scrivi un'email" dalla scheda di un contatto.

## Backup

- `npm run backup`: copia del database (in `./backups`, oppure nell'archivio S3 in UE con le variabili `BACKUP_S3_*`). Su GitHub gira da solo ogni lunedì.
- `npm run restore-check -- --file <backup.dump>`: prova di ripristino in un database temporaneo.
- Tutto spiegato in [`docs/backup.md`](docs/backup.md); messa online in [`docs/messa-online.md`](docs/messa-online.md).
