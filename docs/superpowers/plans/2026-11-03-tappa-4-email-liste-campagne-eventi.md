# Tappa 4 — Email, mailing list, campagne ed eventi: piano di sviluppo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Le attività creano email con un **editor a blocchi** e lo **stile della loro attività**, partendo da **modelli pronti**. Raccolgono le persone in **mailing list**:
- a mano;
- da import;
- dal modulo del sito, con conferma dell'iscrizione;
- da un segmento.

Mandano **campagne** a liste e segmenti dopo un **riepilogo obbligatorio**, e ne vedono i risultati: consegne, clic, disiscrizioni e **vendite generate**. Mandano anche **email singole** dalla scheda di un contatto, e organizzano **eventi** con persone, campagne collegate e il **calendario delle occasioni**.

La tappa **finisce con l'invio vero** tramite Amazon SES: email consegnate nelle caselle di prova di Simone.

**Architecture:** Stesse fondamenta delle tappe 1–3:
- Next.js 16, Drizzle, Supabase con RLS;
- servizi `*For(ctx)` dietro server action sottili;
- permessi con `requirePermission` nei servizi, `permissionPolicies` nel database, `guard` nelle pagine.

**Invii** [scelta di Claude]:
- La coda è una tabella: ogni email da mandare è una riga di `email_messages`, lo stato fa da coda ("outbox"). Il design chiede una coda su PostgreSQL, e una tabella con `for update skip locked` lo è, senza un'altra libreria e con un solo posto dove guardare.
- Un **processo in background** (`npm run worker`) prende le righe in coda, le manda tramite un **trasporto**, e registra l'esito.
- Trasporti:
  - `smtp`: in locale verso **Mailpit**, la casella finta che Supabase locale ha già, quella dei test sugli inviti;
  - `memory`: nei test di integrazione;
  - `ses`: Amazon SES per l'invio vero.

  L'interruttore è `EMAIL_TRANSPORT`.
- Nella fase A (Render gratuito, senza processi separati) il worker può girare **dentro il server web**, con `WORKER_IN_WEB=1` in `instrumentation.ts`. Nella fase B diventa un "Background Worker" di Render, con lo stesso codice.

**HTML delle email:**
- I blocchi dell'editor sono JSON validato con zod.
- Diventano HTML compatibile con Gmail, Outlook e Apple Mail tramite **MJML**, sul server.
- Il testo semplice si genera dagli stessi blocchi.

**Richieste pubbliche** senza utente collegato (pixel di apertura, clic, disiscrizione, conferma dell'iscrizione, notifiche di Amazon) e worker:
- usano un ruolo del database dedicato, `crm_mail`, tramite `withMailDb(accountId)`, come `withSiteDb` per i siti;
- `adminDb` serve solo a trovare l'account partendo da un token firmato.

**Tech Stack:** come le tappe 1–3. In più:
- `mjml@4.15.3` (+ `@types/mjml@4.7.4`);
- `nodemailer@6.9.16` (+ `@types/nodemailer@6.4.17`);
- `@aws-sdk/client-sesv2` (stessa versione di `@aws-sdk/client-s3` che c'è già);
- `@dnd-kit/core@6.3.1`, `@dnd-kit/sortable@10.0.0`, `@dnd-kit/utilities@3.2.2`;
- `sanitize-html@2.14.0` (+ `@types/sanitize-html@2.13.0`).

**Spec:** [`docs/superpowers/specs/2026-11-02-aspetto-ruoli-email-automazioni-report-design.md`](../specs/2026-11-02-aspetto-ruoli-email-automazioni-report-design.md):
- §5 (editor, mailing list, campagne);
- §8, riga "4. Email, liste, campagne ed eventi";
- §8.1 (invio vero).

Insieme al design principale [`2026-10-17-crm-design.md`](../specs/2026-10-17-crm-design.md):
- §5.9 (email e campagne);
- §5.10 (eventi);
- §5.17 (privacy);
- §6.3 (lavori in background affidabili).

Decisioni delle tappe precedenti: registri [tappa 1](2026-10-17-tappa-1-registro-esecuzione.md), [tappa 2](2026-10-18-tappa-2-registro-esecuzione.md), [tappa 3](2026-11-02-tappa-3-registro.md).

## Global Constraints

Valgono tutti i Global Constraints delle tappe 1–3 (colori solo come token, `PageHeader`/`Panel`/`EmptyState`, permessi in servizi + RLS + pagine, accessibilità a 0 problemi). In più:

- **Mittente** (design §5.9): le email partono dal dominio del CRM (`EMAIL_FROM_DOMAIN`, per esempio `invii.<dominio>`) con il **nome dell'attività** come nome del mittente e **"rispondi a" sull'email dell'attività** (`email_settings.reply_to`). Indirizzo: `<slug-attività>@EMAIL_FROM_DOMAIN`.
- **Permessi** (catalogo della tappa 3, senza parti nuove):
  - campagne, modelli, stile delle email, email di prova, eventi e occasioni → parte `campaigns`:
    - `view` vede;
    - `edit` crea e modifica bozze, modelli, stile ed eventi;
    - `delete` cancella;
    - `export` scarica l'elenco dei destinatari;
    - `send` invia o programma una campagna.
  - mailing list e iscrizioni → parte `lists` (`view`, `edit`, `delete`, `export`);
  - email singola dalla scheda → `contacts.edit`.
- **Gli eventi stanno nella parte `campaigns`** e si vedono solo con il modulo `events` acceso [scelta di Claude]. Il §4.2 non ha una parte "eventi", e un evento vive delle sue campagne.
- **Parti del CRM:** campagne, mailing list e stile delle email si vedono con il modulo `campaigns` acceso; eventi e occasioni con il modulo `events`.
- **Consenso** (design §5.2):
  - invio a un segmento: serve il consenso generale `email_marketing` = `granted`;
  - invio a una lista: serve anche l'iscrizione `subscribed` a quella lista;
  - una persona raggiunta sia da una lista sia da un segmento del pubblico riceve l'email **una volta**. Basta che una delle due strade la ammetta.
- **Email di servizio:** la conferma dell'iscrizione e l'email di prova partono senza consenso. L'email singola dalla scheda è una comunicazione uno a uno: non controlla il consenso, ma non parte a indirizzi bloccati.
- **Campi automatici:** `{{nome}}`, `{{punti}}`, `{{livello}}`, `{{premio}}`, `{{attivita}}`, con riserva `{{nome|cliente}}`. Senza riserva, un campo vuoto toglie anche lo spazio prima ("Ciao {{nome}}," → "Ciao,").
- **Disiscrizione:** ogni email promozionale ha nel piè di pagina il link "Non voglio più ricevere queste email" e le intestazioni `List-Unsubscribe` (https e mailto) e `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (RFC 8058). La disiscrizione con un clic:
  - toglie l'iscrizione alle liste della campagna;
  - se la campagna andava solo a segmenti, toglie il consenso generale.
- **Chi si è disiscritto da una lista non rientra** da segmento collegato, import o aggiunta a mano. L'unica eccezione è una nuova iscrizione dal modulo, che torna "da confermare" e richiede un nuovo clic di conferma.
- **Protezione della reputazione** [scelta di Claude sui numeri]:
  - un rimbalzo definitivo blocca l'indirizzo per **tutte** le attività (`email_suppressions`);
  - una segnalazione di spam toglie il consenso generale alla persona in quell'attività;
  - **tetto giornaliero** per gli account nuovi: 200 email al giorno nei primi 7 giorni dal primo invio, poi 1.000 al giorno fino al 30° giorno, poi nessun tetto di rampa (i limiti dei piani arrivano con la tappa 8). Le email oltre il tetto restano in coda e partono il giorno dopo;
  - **sospensione:** con almeno 3 segnalazioni e un tasso di segnalazioni ≥ 0,3% sugli invii degli ultimi 30 giorni, l'account non manda più email promozionali finché Simone non lo riattiva, e Simone riceve un'email di avviso (`ADMIN_ALERT_EMAIL`).
- **Vendite generate:** un ordine **completato** di una persona entro 7 giorni dal suo **ultimo clic** su una campagna si attribuisce a quella campagna. Si vede solo con `orders.view`, come ogni dato sugli ordini (tappa 3).
- **Calendario delle occasioni:**
  - date italiane in codice: San Valentino (14/2), Festa della donna (8/3), Festa del papà (19/3), Pasqua (calcolata), Festa della mamma (seconda domenica di maggio), Ferragosto (15/8), Halloween (31/10), Black Friday (venerdì dopo il quarto giovedì di novembre), Natale (25/12);
  - in più le ricorrenze dell'attività;
  - avviso **21 giorni** prima, in "Da fare oggi" e nella pagina Eventi.
- **Ora di Roma** per programmazioni, giorni del tetto e occasioni.
- **Invio vero solo con dati di prova** finché non c'è la fase B (design §8.1): con `EMAIL_TRANSPORT=ses` e `EMAIL_TEST_ALLOWLIST` impostato, il worker manda solo agli indirizzi della lista, e le altre righe finiscono in stato `skipped` con motivo "non in prova".

## Review Focus

1. **Riavvio del worker a metà campagna.** Le righe già mandate non ripartono. Una riga presa ma senza esito (`sending` da più di 10 minuti) diventa `interrupted` e **non si rimanda**: meglio un'email persa che una doppia. Il report le conta a parte. → test nel Task 3.
2. **Persona disiscritta dalla lista A ma dentro un segmento dello stesso pubblico.** La riceve, perché per il segmento basta il consenso generale. Se ha tolto il consenso generale, non la riceve da nessuna strada. → test nel Task 9.
3. **Rientri vietati.** Una persona disiscritta da una lista non torna dentro da segmento collegato, import o aggiunta a mano; torna solo con il modulo, dopo un nuovo clic di conferma. → test nei Task 5 e 6.
4. **Programmazione a cavallo del cambio d'ora.** Una campagna programmata per le 10:00 del 29 marzo 2026 (ora di Roma) parte alle 08:00 UTC. → test nel Task 9.
5. **Unione, cestino, oblio.**
   - L'unione di due contatti sposta iscrizioni, email ed eventi sul contatto tenuto, senza perdere una disiscrizione.
   - Un contatto nel cestino non riceve campagne.
   - L'oblio cancella iscrizioni, email e partecipazioni agli eventi.

   → test nel Task 15.
6. **Nascosto ovunque.**
   - Le vendite generate si vedono solo con `orders.view`.
   - La cronologia "email ricevuta" si vede solo con `campaigns.view`, anche interrogando il database.
   - Le tabelle nuove sono separate per account.

   → test nei Task 1, 11 e 15.
7. **Link dei clic.** Un token di clic porta solo a un link che c'era davvero in quell'email; un token alterato risponde 404, mai un reindirizzamento libero. → test nel Task 4.

---

### Task 0: Cose da fare a Simone per l'invio vero (si parte subito)

Non è codice: va fatto per primo perché Amazon risponde in 1–3 giorni lavorativi. Il resto della tappa procede intanto con Mailpit.

**Files:**
- Create: `docs/email-invio.md` (guida passo passo in italiano semplice, con schermate descritte a parole).

- [ ] **Step 1: Scrivi la guida**, una sezione per ogni passo del design §8.1:
  1. **Nome del CRM e dominio:**
     - dove comprarlo (un registrar con DNS facile, in UE);
     - perché un sottodominio solo per gli invii (`invii.<dominio>`).
  2. **Account Amazon Web Services:**
     - creazione e attivazione di **SES nella regione Europe (Milan) `eu-south-1`** o Frankfurt `eu-central-1`;
     - verifica del dominio;
     - richiesta di uscita dalla sandbox, con il testo da incollare: uso transazionale e promozionale con consenso, doppio consenso dai moduli, gestione di rimbalzi e segnalazioni, disiscrizione con un clic.
  3. **DNS:** i record DKIM che SES mostra, SPF tramite "custom MAIL FROM" (`bounce.invii.<dominio>`), DMARC `v=DMARC1; p=none; rua=mailto:<email di Simone>`.
  4. **Notifiche:**
     - un topic SNS `crm-email-events` con abbonamento HTTPS a `https://<indirizzo del CRM>/api/email/ses`;
     - una "configuration set" di SES che manda a quel topic Delivery, Bounce e Complaint.
  5. **Utente IAM** con il solo permesso `ses:SendEmail` sulla configuration set, e le sue chiavi.
  6. **Variabili da mettere su Render:** `EMAIL_TRANSPORT=ses`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `SES_CONFIGURATION_SET`, `EMAIL_FROM_DOMAIN`, `EMAIL_LINK_SECRET` (32 byte casuali), `ADMIN_ALERT_EMAIL`, `EMAIL_TEST_ALLOWLIST` (gli indirizzi di prova, separati da virgole), `WORKER_IN_WEB=1`.
- [ ] **Step 2:** Aggiungi il link alla guida in `README.md` e in `docs/messa-online.md` (sezione nuova "Invio delle email").
- [ ] **Step 3: Commit** — `git commit -m "docs: guida per l'invio vero delle email"`
- [ ] **Step 4:** Chi esegue scrive a Simone, in chat, i passi 1–5 da fare con i suoi account e **va avanti con il Task 1 senza aspettare**. Il Task 17 riprende da qui.

---

### Task 1: Tabelle delle email, liste ed eventi, con permessi e separazione

**Files:**
- Create: `src/db/schema/email.ts`, `src/db/schema/events.ts`, `src/db/mail-client.ts` (`withMailDb`).
- Modify: `src/db/schema/index.ts`, `src/db/schema/timeline.ts` (tipi di cronologia nuovi e policy), `src/features/timeline/service.ts` (`hiddenKinds`).
- Create migrazioni: con `npm run db:generate` per tabelle e policy; una SQL a mano per il ruolo `crm_mail` e le sue grant esplicite (come la migrazione delle grant di `crm_site`).
- Test: `tests/integration/email-schema.test.ts`.

**Interfaces:**
- Produces le tabelle seguenti, tutte con `account_id`, RLS e `permissionPolicies`, salvo dove detto:
  - `email_settings`: chiave `account_id`; colonne `sender_name`, `reply_to`, `logo_url`, `primary_color` (`#rrggbb`), `footer_text`, `website` (sito dell'attività, per il segnaposto `{{sito}}`), `first_send_at`, `suspended_at`, `suspended_reason`. Lettura `campaigns.view`, scrittura `campaigns.edit`; `suspended_*` scrivibili solo da `crm_mail` e dall'admin.
  - `email_templates`: `id`, `name`, `category`, `subject`, `blocks jsonb`, `created_by`. Lettura `campaigns.view`, scrittura `campaigns.edit`.
  - `mailing_lists`: `id`, `name`, `description`, `segment_id` (null = non collegata, `on delete set null`), `created_at`. Unico `lower(name)` per account. Lettura `lists.view`, scrittura `lists.edit`, cancellazione `lists.delete`.
  - `list_subscriptions`:
    - colonne `list_id`, `contact_id` (`on delete cascade`), `status` (`pending` | `subscribed` | `unsubscribed`), `source` (`manual` | `import` | `form` | `segment`), `form_id` (null, `on delete set null`: da quale modulo, per il testo del consenso alla conferma), `subscribed_at`, `unsubscribed_at`, `confirm_token_hash`;
    - unico `(list_id, contact_id)`;
    - lettura `lists.view` o `campaigns.view`, scrittura `lists.edit`.
  - `campaigns`:
    - colonne `id`, `name`, `status` (`draft` | `scheduled` | `sending` | `sent` | `cancelled`), `subject`, `preheader`, `blocks jsonb`, `audience jsonb` (`{ lists: uuid[], segments: uuid[], excludeLists: uuid[], excludeSegments: uuid[] }`), `scheduled_at`, `sent_at`, `event_id` (null), `created_by`, `sent_by`, `links text[]`;
    - lettura `campaigns.view`, scrittura `campaigns.edit`;
    - il passaggio a `scheduled` lo controlla il servizio con `campaigns.send`.
  - `email_messages`:
    - colonne `id`, `campaign_id` (null), `contact_id` (null, `on delete cascade`), `to_email`, `kind` (`campaign` | `single` | `confirm` | `test`), `status` (`queued` | `sending` | `sent` | `delivered` | `bounced` | `complained` | `failed` | `interrupted` | `skipped`), `skip_reason`, `subject`, `body jsonb` (solo per `single`, `confirm` e `test`), `links text[]`, `provider_id`, `queued_at`, `claimed_at`, `sent_at`, `opened_at`, `first_click_at`, `last_click_at`, `clicks`, `unsubscribed_at`, `error`, `created_by`;
    - unico `(campaign_id, contact_id)` dove `campaign_id is not null`;
    - lettura `campaigns.view`; inserimento `contacts.edit` per `kind = 'single'`, `campaigns.edit` per `kind = 'test'`; il resto lo scrive solo `crm_mail`.
  - `email_suppressions`:
    - colonne `email` (chiave, minuscolo), `reason` (`hard_bounce`), `created_at`;
    - **senza `account_id`**: vale per tutte le attività;
    - RLS accesa e nessuna policy per gli utenti; legge e scrive solo `crm_mail`.
  - `events`: `id`, `name`, `type` (`promo` | `live`), `starts_on date`, `ends_on date`, `place`, `notes`. Lettura `campaigns.view`, scrittura `campaigns.edit`, cancellazione `campaigns.delete`.
  - `event_people`: `event_id`, `contact_id` (`on delete cascade`), `status` (`invited` | `registered` | `present`), `updated_at`; unico `(event_id, contact_id)`. Lettura `campaigns.view`, scrittura `campaigns.edit`.
  - `account_occasions`: `id`, `name`, `month`, `day`. Lettura `campaigns.view`, scrittura `campaigns.edit`.
- Cronologia: `TimelineKind` aggiunge `email_sent`, `email_single`, `list_subscribed`, `list_unsubscribed`, `event_status`. La policy di lettura di `timeline_events` (migrazione 0032) aggiunge: `email_sent` e `email_single` solo con `campaigns.view`. `hiddenKinds(role)` aggiunge le stesse due senza `campaigns.view`.
- `withMailDb<T>(accountId: string, fn: (tx: Tx) => Promise<T>): Promise<T>`: ruolo `crm_mail`, `app.account_id` impostato, policy `crm_mail` per account su tutte le tabelle nuove e in sola lettura su `contacts`, `consents`, `segments` (e quelle che il calcolo dei segmenti legge), `loyalty_cards`, `loyalty_ledger`, `loyalty_rewards`, `orders`, `accounts`, `email_settings`. Scrittura su `consents` solo inserimento (registro immutabile), su `timeline_events` solo inserimento.

- [ ] **Step 1: Test che falliscono** (`email-schema.test.ts`):
  - **separazione:** per ognuna delle tabelle con `account_id`, l'utente dell'account B legge 0 righe dell'account A e non può inserirne con `account_id` di A;
  - `marketing` legge `campaigns` e `mailing_lists`; `cassa` legge 0 righe di entrambe;
  - `collaboratore` non legge `email_suppressions` (0 righe) né la scrive;
  - con `withMailDb(A)` si leggono le campagne di A e 0 di B;
  - `timeline_events` di tipo `email_sent` non sono leggibili da un ruolo senza `campaigns.view` (`cassa`), e lo sono per `marketing`;
  - `hiddenKinds(grantFor('cassa'))` contiene `email_sent` ed `email_single`.
- [ ] **Step 2:** `npm run test:int -- email-schema` → FAIL (tabelle mancanti).
- [ ] **Step 3: Implementa** schema, migrazioni (`npm run db:generate`, poi la SQL delle grant), `withMailDb`. `npm run db:migrate`.
- [ ] **Step 4:** `npm run test:int -- email-schema rls timeline` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: tabelle di email, liste ed eventi con permessi"`

---

### Task 2: Dall'email a blocchi all'HTML

**Files:**
- Create: `src/features/email/blocks.ts` (schema zod dei blocchi), `src/features/email/merge.ts` (campi automatici), `src/features/email/sanitize.ts`, `src/features/email/render.ts` (MJML → HTML + testo), `src/features/email/brand.ts` (stile predefinito).
- Test: `src/features/email/render.test.ts`, `src/features/email/merge.test.ts`, `src/features/email/blocks.test.ts`.

**Interfaces:**
- Produces:
  - `type Block`, unione discriminata su `type`:
    - `heading` { text, align };
    - `text` { html, align }, dove `html` è un sottoinsieme sicuro: `p`, `br`, `strong`, `em`, `a[href^="https:"|"mailto:"|"tel:"]`;
    - `image` { url, alt, href?, width: 'full' | 'half' };
    - `button` { label, href, align };
    - `columns` { left: Block[], right: Block[] } (dentro solo `text`, `image`, `button`);
    - `divider`; `spacer` { size: 's' | 'm' | 'l' };
    - `social` { facebook?, instagram?, whatsapp?, website? };
    - `logo`; `footer`.

    Ogni blocco ha `id: string`.
  - `emailSchema = z.object({ subject: z.string().min(1).max(150), preheader: z.string().max(150).optional(), blocks: z.array(blockSchema).max(60) })` e `type EmailContent = z.infer<typeof emailSchema>`. Gli `href` di bottoni e immagini sono `https:` oppure il segnaposto `{{sito}}`;
  - `sanitizeTextHtml(html: string): string`;
  - `type MergeData = { nome?: string; punti?: number; livello?: string; premio?: string; attivita: string; sito?: string }`; `applyMerge(text: string, data: MergeData): string`. Un bottone o un'immagine con `href` `{{sito}}` e `sito` vuoto perde il link (il bottone sparisce, l'immagine resta senza link);
  - `type Brand = { senderName: string; logoUrl: string | null; primaryColor: string; footerText: string; address?: string }`;
  - `renderEmail(email: EmailContent, opts: { brand: Brand; merge: MergeData; promotional: boolean; unsubscribeUrl?: string; trackLink?: (url: string, index: number) => string; openPixelUrl?: string }): { html: string; text: string; links: string[] }`.
    - `links` sono i link `https:` dell'email nell'ordine in cui compaiono (bottoni, immagini, testo).
    - `trackLink`, se c'è, sostituisce ogni link `https:` (tranne la disiscrizione).
    - Il blocco `footer` è sempre l'ultimo; se manca, `renderEmail` lo aggiunge. Con `promotional: true` contiene il link di disiscrizione.

- [ ] **Step 1: Test che falliscono:**
  - `applyMerge('Ciao {{nome}}, hai {{punti}} punti', { nome: 'Mario', punti: 120, attivita: 'X' })` → `'Ciao Mario, hai 120 punti'`;
  - `applyMerge('Ciao {{nome}},', { attivita: 'X' })` → `'Ciao,'`;
  - `applyMerge('Ciao {{nome|cliente}}', { attivita: 'X' })` → `'Ciao cliente'`;
  - `applyMerge('{{sconosciuto}}', …)` lascia il testo com'è;
  - `sanitizeTextHtml('<p onclick="x">a<script>b</script><a href="javascript:x">c</a></p>')` → `'<p>a<a>c</a></p>'`, cioè niente script, eventi o href non ammessi;
  - `emailSchema` rifiuta un `button.href` che non inizia con `https:` e non è `{{sito}}`;
  - `renderEmail` con un bottone `href: '{{sito}}'`: con `sito: 'https://esempio.it'` il link c'è; senza `sito` il bottone non compare;
  - `renderEmail` con un bottone e `promotional: true`:
    - l'HTML contiene una `<table>` (output MJML) e il testo del bottone;
    - contiene il link di disiscrizione dato;
    - `text` contiene il testo senza tag;
  - con `trackLink`, l'HTML non contiene più l'URL originale e `links` ha l'URL originale in posizione 0;
  - il colore dell'attività compare nel bottone; il logo compare se `logoUrl` c'è, e il blocco `logo` sparisce se manca.
- [ ] **Step 2:** `npm run test -- email` → FAIL.
- [ ] **Step 3: Implementa.** MJML in `render.ts` con `validationLevel: 'strict'`, larghezza 600, carattere di sistema (`-apple-system, Segoe UI, Roboto, Arial`). Il testo semplice si costruisce dai blocchi, non dall'HTML.
- [ ] **Step 4:** `npm run test -- email` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: email a blocchi trasformate in HTML compatibile"`

---

### Task 3: Trasporti e worker affidabile

**Files:**
- Create:
  - `src/features/email/transport.ts`: interfaccia, `smtp`, `memory`; `ses` arriva nel Task 10;
  - `src/features/email/tokens.ts`: firma dei token, usata anche dal Task 4;
  - `src/features/email/queue.ts`: prendere, mandare, registrare;
  - `src/worker/main.ts`;
  - `src/instrumentation.ts`.
- Modify:
  - `package.json`: script `"worker": "tsx src/worker/main.ts"`;
  - `supabase/config.toml`: `smtp_port = 54325` attivo;
  - `.env.example`: `EMAIL_TRANSPORT=smtp`, `SMTP_URL=smtp://127.0.0.1:54325`, `EMAIL_FROM_DOMAIN=invii.localhost`, `EMAIL_LINK_SECRET`, `ADMIN_ALERT_EMAIL`, `WORKER_IN_WEB`;
  - `playwright.config.ts`: env del web server con `WORKER_IN_WEB=1`.
- Test: `tests/integration/email-queue.test.ts`.

**Interfaces:**
- Produces:
  - `type OutgoingEmail = { from: string; replyTo?: string; to: string; subject: string; html: string; text: string; headers: Record<string, string> }`;
  - `interface MailTransport { send(m: OutgoingEmail): Promise<{ providerId: string }> }`;
  - `transportFromEnv(): MailTransport`;
  - `memoryTransport(): MailTransport & { sent: OutgoingEmail[]; failNext(error: Error): void }`.
  - `runQueueOnce(opts: { transport: MailTransport; now?: Date; batch?: number }): Promise<{ sent: number; skipped: number; failed: number; deferred: number }>`. Per ogni messaggio in coda, a lotti, su tutte le attività:
    1. prende le righe `queued` con `for update skip locked` e le segna `sending` con `claimed_at`;
    2. controlla blocchi e sospensione: se l'indirizzo è in `email_suppressions` → `skipped` "indirizzo bloccato"; se l'account è sospeso e l'email è promozionale → `skipped` "invii sospesi";
    3. applica il tetto giornaliero di rampa: oltre il tetto la riga torna `queued` e conta in `deferred`;
    4. compone l'email con `renderEmail` e i dati della persona, letti con `withMailDb`;
    5. la manda;
    6. registra `sent` con `provider_id` e `sent_at`, e scrive in cronologia `email_sent` (campagne) o `email_single`;
    7. un errore del trasporto → `failed` con il messaggio, senza ritentare (il report lo mostra).
  - `recoverInterrupted(now?: Date): Promise<number>`: righe `sending` con `claimed_at` più vecchio di 10 minuti → `interrupted`.
  - `rampLimit(firstSendAt: Date | null, now: Date): number | null`: 200 nei giorni 1–7, 1.000 nei giorni 8–30, poi `null`.
  - `dueWork(now: Date): Promise<void>`: i lavori programmati. In questo task è vuoto; lo riempiono il Task 5 (liste collegate) e il Task 9 (campagne scadute).
  - `startWorker()`: ciclo ogni 5 secondi che chiama `recoverInterrupted`, `dueWork` e `runQueueOnce`. Si ferma pulito su SIGTERM.
  - `instrumentation.ts`: `register()` chiama `startWorker()` solo se `process.env.NEXT_RUNTIME === 'nodejs'` e `WORKER_IN_WEB === '1'`.

- [ ] **Step 1: Test che falliscono** (`email-queue.test.ts`, con `memoryTransport`):
  - **una sola volta:** due righe in coda; `runQueueOnce` lanciato **due volte in parallelo** → `transport.sent` ha 2 email, non 4;
  - **ripresa:** una riga `sending` con `claimed_at` di 11 minuti fa → `recoverInterrupted` la porta a `interrupted`, e un `runQueueOnce` successivo non la manda (Review Focus 1);
  - un indirizzo in `email_suppressions` → `skipped` con motivo, niente invio;
  - **tetto:** account con `first_send_at` di ieri e 200 email già mandate oggi (ora di Roma) → la 201ª resta `queued` e `deferred = 1`. Il giorno dopo parte;
  - `rampLimit` dà 200 al giorno 1, 1.000 al giorno 8, `null` al giorno 31;
  - account sospeso: una campagna → `skipped` "invii sospesi"; un'email di conferma (`confirm`) parte lo stesso;
  - un errore del trasporto → `failed` con l'errore, e le altre righe del lotto partono;
  - una riga `sent` di una campagna scrive `email_sent` nella cronologia del contatto.
- [ ] **Step 2:** `npm run test:int -- email-queue` → FAIL.
- [ ] **Step 3: Implementa.** `npx supabase stop && npx supabase start` per attivare l'SMTP di Mailpit (scrivilo nel README).
- [ ] **Step 4:** `npm run test:int -- email-queue` → PASS; a mano: `npm run worker` parte e si ferma con Ctrl+C senza errori.
- [ ] **Step 5: Commit** — `git commit -m "feat: coda delle email e processo in background"`

---

### Task 4: Clic, aperture, disiscrizione e conferma

**Files:**
- Modify: `src/features/email/tokens.ts`.
- Create:
  - `src/app/e/o/[token]/route.ts` (pixel);
  - `src/app/e/c/[token]/route.ts` (clic);
  - `src/app/disiscrizione/[token]/page.tsx` + `actions.ts`;
  - `src/app/api/email/unsubscribe/[token]/route.ts` (POST con un clic);
  - `src/app/conferma/[token]/page.tsx`;
  - `src/features/email/unsubscribe.ts`.
- Modify: `src/proxy.ts` (le rotte nuove sono pubbliche).
- Test: `src/features/email/tokens.test.ts`, `tests/integration/email-links.test.ts`, `tests/e2e/unsubscribe.spec.ts`.

**Interfaces:**
- Produces:
  - `signToken(payload: { m: string; l?: number; p: 'o' | 'c' | 'u' | 'k' }): string` e `readToken(token: string): { m: string; l?: number; p: string } | null`. Usano base64url più HMAC-SHA256 troncato con `EMAIL_LINK_SECRET`, con confronto a tempo costante.
  - Pixel: segna `opened_at` se vuoto, risponde una GIF 1×1 con `Cache-Control: no-store`. Un token non valido risponde la stessa GIF, così non si scopre niente.
  - Clic: `readToken` → messaggio → `links[l]`. Se c'è, aggiorna `first_click_at` (se vuoto), `last_click_at` e `clicks + 1`, e reindirizza con 302. Se il token o l'indice non vanno, risponde 404.
  - `unsubscribeOptions(token)`: le liste a cui la persona è iscritta nell'attività e il suo consenso generale.
  - `applyUnsubscribe(token, choice: { lists: string[] } | 'all')`:
    - toglie le iscrizioni scelte (`unsubscribed`, `unsubscribed_at`, cronologia `list_unsubscribed`);
    - con `'all'` registra anche la revoca del consenso generale (`consents`, fonte "Disiscrizione dall'email");
    - segna `unsubscribed_at` sul messaggio.
  - POST con un clic: liste della campagna; se la campagna andava solo a segmenti, `'all'`. Risponde 200 senza pagina.
  - Pagina di disiscrizione:
    - mostra il nome dell'attività e le caselle delle liste;
    - "Nessuna email promozionale da <attività>";
    - pulsante "Salva le mie scelte";
    - messaggio "Fatto: non riceverai più queste email."

    Aspetto Studio chiaro, senza menu.
  - Pagina di conferma: `confirmSubscription(token)` porta l'iscrizione `pending` a `subscribed` e registra il consenso generale con il testo del modulo (Task 6). Mostra "Iscrizione confermata a <lista>".

- [ ] **Step 1: Test che falliscono:**
  - unit: `readToken(signToken(x))` → `x`; un carattere cambiato → `null`; un token firmato con un altro segreto → `null`;
  - integrazione:
    - clic con indice esistente → 302 verso `links[1]`, `clicks = 1`, `first_click_at` impostato;
    - indice 9 inesistente → 404;
    - token alterato → 404 (Review Focus 7);
    - due clic → `clicks = 2`, `first_click_at` invariato;
    - POST di disiscrizione su una campagna alla lista "Offerte" → iscrizione `unsubscribed`, consenso generale ancora `granted`;
    - su una campagna solo a segmenti → consenso generale `revoked`;
  - e2e (`unsubscribe.spec.ts`): apro `/disiscrizione/<token>` da un messaggio di prova, tolgo "Newsletter", salvo → "Fatto"; nella scheda del contatto la lista risulta "disiscritto".
- [ ] **Step 2:** `npm run test -- tokens && npm run test:int -- email-links && npx playwright test unsubscribe` → FAIL.
- [ ] **Step 3: Implementa.** Le rotte trovano l'account con `adminDb` solo partendo dall'id del messaggio nel token valido, poi lavorano con `withMailDb`.
- [ ] **Step 4:** stessi comandi → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: clic, aperture, disiscrizione per lista e conferma"`

---

### Task 5: Mailing list

**Files:**
- Create:
  - `src/features/mailing-lists/{service.ts,actions.ts,sync.ts}` (`src/features/lists` è già degli elenchi di contatti: non va toccato);
  - `src/app/(app)/liste/{page.tsx,[id]/page.tsx,new-list.tsx}`;
  - `src/components/mailing-lists/{lists-box.tsx,subscribe-picker.tsx}`.
- Modify:
  - `src/components/bulk/bulk-bar.tsx` ("Iscrivi a una lista");
  - `src/app/(app)/contatti/[id]/page.tsx` (riquadro "Mailing list");
  - import: `src/features/import/*` e `src/app/(app)/importa/import-wizard.tsx` (scelta "Iscrivi alla lista…" come per l'etichetta);
  - `src/features/email/queue.ts`: `dueWork` chiama `syncLinkedLists` una volta all'ora.
- Test: `tests/integration/mailing-lists.test.ts`, `tests/e2e/mailing-lists.spec.ts`.

**Interfaces:**
- Produces:
  - `createListFor(ctx, { name, description? })`, `updateListFor`, `deleteListFor` (le iscrizioni vanno via con la lista);
  - `subscribeFor(ctx, listId, contactIds: string[], source: 'manual' | 'import' | 'segment'): Promise<ActionResult<{ added: number; skippedNoConsent: number; skippedUnsubscribed: number; already: number }>>`. Entra solo chi ha il consenso generale `granted`; chi è `unsubscribed` da quella lista non rientra.
  - `unsubscribeFor(ctx, listId, contactId)`;
  - `listFromSegmentFor(ctx, { name, segmentId, mode: 'snapshot' | 'linked' })` crea la lista e iscrive i membri attuali con `source: 'segment'`. Con `linked`, `segment_id` resta impostato.
  - `syncLinkedLists(accountId?: string)` (worker, ogni ora e prima di ogni invio): per ogni lista collegata iscrive i nuovi membri del segmento, con le stesse regole. Chi esce dal segmento resta.
  - `listStats(tx, accountId, listId, period)`: iscritti, iscrizioni e disiscrizioni nel periodo, provenienza.
  - Pagine:
    - `/liste`: elenco con iscritti, "Nuova lista" e "Crea da un segmento";
    - `/liste/[id]`: numeri, iscritti con stato e provenienza, aggiunta di contatti.

    Guard `lists.view`; i pulsanti si mostrano per permesso.

- [ ] **Step 1: Test che falliscono:**
  - iscrizione di 3 contatti, uno senza consenso → `added: 2, skippedNoConsent: 1`;
  - contatto disiscritto dalla lista → `subscribeFor` lo salta (`skippedUnsubscribed: 1`), anche con `source: 'import'` (Review Focus 3);
  - lista `linked` a un segmento dinamico "Città = Cagliari": un contatto nuovo di Cagliari con consenso entra dopo `syncLinkedLists`; uno che cambia città **resta**; uno disiscritto **non rientra**;
  - lista `snapshot`: il contatto nuovo **non** entra;
  - `cassa` → `forbidden` su `createListFor`; `marketing` → ok; `sola_lettura` legge ma `subscribeFor` → `forbidden`;
  - e2e: dalla scheda di un contatto con consenso lo iscrivo a "Newsletter" → compare nel riquadro; selezione di 2 contatti → "Iscrivi a una lista" → la lista mostra 2 iscritti.
- [ ] **Step 2:** `npm run test:int -- mailing-lists && npx playwright test mailing-lists` → FAIL.
- [ ] **Step 3: Implementa.**
- [ ] **Step 4:** stessi comandi → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: mailing list, anche da segmenti"`

---

### Task 6: Modulo del sito con iscrizione a una lista e doppio consenso

**Files:**
- Modify:
  - `src/db/schema/sites.ts` (`forms.list_id`, null);
  - `src/features/sites/forms.ts` (`submitForm`);
  - `src/app/(app)/impostazioni/moduli/form-editor.tsx` (scelta della lista);
  - `src/features/email/queue.ts` (email di conferma).
- Create: `src/features/email/system-emails.ts` (testo dell'email "Conferma l'iscrizione").
- Test: `tests/integration/forms.test.ts` (aggiunte), `tests/e2e/form-embed.spec.ts` (aggiunta).

**Interfaces:**
- Consumes: `confirmSubscription` (Task 4), `subscribeFor` (Task 5).
- Produces: con `list_id` impostato e l'email compilata con il consenso, `submitForm`:
  1. crea o trova la persona;
  2. mette l'iscrizione `pending` con `confirm_token_hash`;
  3. mette in coda un'email `confirm` con il link `/conferma/<token>`;
  4. **non** registra ancora il consenso generale (lo registra la conferma, con il testo del modulo).

  Una persona `unsubscribed` che si iscrive di nuovo dal modulo torna `pending` con un token nuovo; questa è l'unica strada di rientro. Senza lista, il modulo si comporta come oggi.

- [ ] **Step 1: Test che falliscono:**
  - modulo con lista → iscrizione `pending`, consenso generale assente, una riga `email_messages` `kind = 'confirm'` in coda;
  - `confirmSubscription` → `subscribed` + consenso `granted` con fonte "Modulo: <nome>";
  - un secondo uso dello stesso token → "già confermata", nessun consenso doppio;
  - persona disiscritta che si riscrive dal modulo → `pending` e nuova email; dopo la conferma → `subscribed` (Review Focus 3);
  - e2e: il modulo incorporato con la lista "Newsletter" manda l'email di conferma, che arriva in **Mailpit** (`http://127.0.0.1:54324/api/v1/search`, come in `invite.spec.ts`); apro il link → "Iscrizione confermata a Newsletter".
- [ ] **Step 2:** `npm run test:int -- forms && npx playwright test form-embed` → FAIL.
- [ ] **Step 3: Implementa.**
- [ ] **Step 4:** stessi comandi → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: iscrizione alla lista dal modulo con conferma"`

---

### Task 7: Stile delle email e modelli pronti

**Files:**
- Create:
  - `src/features/email/settings.ts` (`getEmailSettings`, `saveEmailSettingsFor`);
  - `src/features/email/templates.ts` (modelli pronti in codice e `saveTemplateFor`, `listTemplates`);
  - `src/features/email/images.ts` (caricamento immagini);
  - `src/app/(app)/impostazioni/email/page.tsx` + `email-settings-form.tsx`.
- Modify: `src/app/(app)/impostazioni/page.tsx` (riquadro "Stile delle email" nel gruppo "La tua attività", con `need: ['campaigns', 'view']` e modulo `campaigns`).
- Create migrazione: bucket di Supabase Storage `email-images` con lettura pubblica. Scrittura solo dal server, in un percorso con l'`account_id`.
- Test: `src/features/email/templates.test.ts`, `tests/integration/email-settings.test.ts`.

**Interfaces:**
- Produces:
  - `EmailSettings` = colonne di `email_settings`; se la riga manca valgono i predefiniti: `sender_name` = nome dell'attività, colore principale Studio chiaro `#5b45d6`, piè di pagina vuoto;
  - `uploadEmailImageFor(ctx, file: File): Promise<ActionResult<{ url: string }>>`: solo `image/png|jpeg|gif|webp`, al massimo 2 MB, `campaigns.edit`;
  - `READY_TEMPLATES`: 6 occasioni (`benvenuto`, `promozione`, `newsletter`, `evento`, `auguri`, `premio`) × 4 tipi di attività (`negozio`, `ristorazione`, `studio`, `b2b`), costruiti da una tabella di frasi per tipo (`templates-copy.ts`). Ognuno è un `EmailContent` valido per `emailSchema`;
  - `templatesFor(businessType: string | null)`: i 6 modelli del tipo dell'attività per primi, poi gli altri; i modelli salvati dall'attività in testa.

- [ ] **Step 1: Test che falliscono:**
  - unit: ognuno dei 24 modelli passa `emailSchema`;
  - unit: ognuno ha un blocco `footer` e almeno un `button` con `href` `{{sito}}` (il sito dell'attività da `email_settings.website`; senza sito il bottone sparisce, Task 2);
  - integrazione:
    - `marketing` salva lo stile; `cassa` → `forbidden`;
    - senza riga, `getEmailSettings` dà il nome dell'attività come mittente;
    - un file di 3 MB o `text/html` → `invalid`.
- [ ] **Step 2:** `npm run test -- templates && npm run test:int -- email-settings` → FAIL.
- [ ] **Step 3: Implementa.** La pagina dello stile ha un'anteprima viva di un'email d'esempio.
- [ ] **Step 4:** stessi comandi → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: stile delle email e modelli pronti"`

---

### Task 8: Editor a blocchi

**Files:**
- Create:
  - `src/components/email-editor/{email-editor.tsx,block-list.tsx,block-panel.tsx,blocks/*.tsx,merge-field-menu.tsx,preview.tsx,text-toolbar.tsx}`;
  - `src/features/email/preview.ts` (server action `previewEmail` e `sendTestEmail`).
- Test: `src/components/email-editor/reorder.test.ts` (funzione pura dello spostamento), `tests/e2e/email-editor.spec.ts`.

**Interfaces:**
- Consumes: `emailSchema`, `renderEmail` (Task 2), stile e modelli (Task 7).
- Produces:
  - `<EmailEditor value: EmailContent onChange readOnly? />`, sempre controllato:
    - a sinistra i blocchi, trascinabili con `@dnd-kit/sortable` **e** spostabili con i pulsanti "Sposta su" e "Sposta giù" (tastiera);
    - a destra le opzioni del blocco scelto;
    - in alto "Aggiungi blocco" con i tipi del Task 2.
  - Testo con barra minima (grassetto, corsivo, link) su `contentEditable`, ripulito con `sanitizeTextHtml` a ogni salvataggio. Il menu "Inserisci campo" aggiunge `{{nome}}` e gli altri, con la riserva da scrivere.
  - `moveBlock(blocks, from, to): Block[]`.
  - `previewEmail(content)`: HTML con dati d'esempio (Mario, 120 punti, livello Fedele, premio "Caffè omaggio"). Si mostra in un `iframe` `sandbox` largo 600 px ("Computer") o 375 px ("Telefono").
  - `sendTestEmail(content)`: mette in coda un'email `test` all'indirizzo dell'utente collegato, con l'oggetto preceduto da "[Prova] ". Serve `campaigns.edit`; al massimo 10 all'ora per utente.
  - "Salva come modello" (design §5.1: l'attività può salvare i suoi): chiede il nome e chiama `saveTemplateFor` (Task 7). Il modello compare in testa alla scelta dei modelli.

- [ ] **Step 1: Test che falliscono:**
  - unit: `moveBlock([a,b,c], 0, 2)` → `[b,c,a]`; `moveBlock([a,b,c], 2, 2)` → invariato;
  - e2e (desktop e mobile):
    1. parto dal modello "Promozione";
    2. cambio il titolo;
    3. aggiungo un bottone e lo sposto in alto con "Sposta su";
    4. inserisco `{{nome}}`;
    5. "Telefono" mostra l'anteprima stretta con "Mario";
    6. "Mandami una prova" → l'email arriva in Mailpit con l'oggetto "[Prova] …" e il titolo nuovo;
    7. "Salva come modello" con il nome "Promo di novembre" → la nuova campagna lo propone per primo.
- [ ] **Step 2:** `npm run test -- reorder && npx playwright test email-editor` → FAIL.
- [ ] **Step 3: Implementa**, con l'aspetto Studio (pannelli, token). L'editor deve essere usabile da tastiera, e l'`iframe` dell'anteprima ha un titolo accessibile.
- [ ] **Step 4:** stessi comandi → PASS; `npx playwright test a11y` resta verde.
- [ ] **Step 5: Commit** — `git commit -m "feat: editor delle email a blocchi con anteprima e prova"`

---

### Task 9: Campagne: pubblico, riepilogo obbligatorio, invio e programmazione

**Files:**
- Create:
  - `src/features/campaigns/{service.ts,actions.ts,audience.ts,send.ts}`;
  - `src/app/(app)/campagne/{page.tsx,nuova/page.tsx,[id]/page.tsx,[id]/modifica/page.tsx,[id]/riepilogo/page.tsx}`;
  - `src/components/campaigns/{audience-picker.tsx,campaign-status.tsx}`.
- Modify: `src/features/email/queue.ts` (`dueWork`: campagne programmate scadute, liste collegate).
- Test: `src/features/campaigns/audience.test.ts` (regole pure), `tests/integration/campaigns.test.ts`, `tests/e2e/campaigns.spec.ts`.

**Interfaces:**
- Consumes: liste (Task 5), segmenti (`segmentWhere`), coda (Task 3), editor (Task 8).
- Produces:
  - `createCampaignFor(ctx, { name, from: { templateKey } | { templateId } | { blank: true } })`, `updateCampaignFor` (solo `draft`), `deleteCampaignFor` (solo `draft` o `cancelled`, `campaigns.delete`);
  - `resolveAudience(tx, accountId, audience, now): Promise<AudienceResult>`, dove `AudienceResult = { recipients: { contactId, email, via: 'list' | 'segment' }[]; excluded: { noEmail, noConsent, unsubscribed, blocked, inTrash, excludedByRule } }`:
    - unione delle persone delle liste (iscrizione `subscribed` e consenso generale `granted`) e dei segmenti (consenso `granted`);
    - meno le esclusioni, meno chi è nel cestino, meno chi è bloccato;
    - ogni persona una volta, con email deduplicata senza maiuscole.
  - `summaryFor(ctx, campaignId)`: `AudienceResult` contato, anteprima, orario previsto, ed eventuale tetto di rampa ("oggi partono al massimo 200: le altre domani").
  - `sendCampaignFor(ctx, campaignId, { at: 'now' } | { at: Date })`:
    - serve `campaigns.send`, e solo dopo che la pagina di riepilogo è stata vista: il riepilogo produce un `summaryToken` che l'azione richiede;
    - stato → `scheduled`, `scheduled_at` = adesso o l'ora scelta;
    - account sospeso → errore "Invii sospesi: contatta l'assistenza".
  - `cancelScheduledFor(ctx, id)`: da `scheduled` a `draft`.
  - `dueWork(now)` (worker): per le campagne `scheduled` con `scheduled_at <= now`:
    1. aggiorna le liste collegate;
    2. `resolveAudience`;
    3. inserisce le righe `email_messages` (`on conflict do nothing` sul vincolo unico);
    4. stato `sending`, e `sent` quando non ne resta nessuna in coda.
  - Pagine:
    - `/campagne`: elenco per stato, "Nuova campagna";
    - `/campagne/[id]/modifica`: editor e pubblico;
    - `/campagne/[id]/riepilogo`: numeri del riepilogo, "Invia adesso" o data e ora, conferma;
    - `/campagne/[id]`: stato e risultati (Task 11).

    Chi ha `edit` senza `send` vede "Salva la bozza" e il messaggio "La invia chi ha il permesso di inviare".

- [ ] **Step 1: Test che falliscono:**
  - unit (`audience.test.ts`, sulla funzione pura che combina gli insiemi):
    - una persona in lista e in segmento → una volta;
    - un'esclusione vince sull'inclusione;
    - email uguali con maiuscole diverse → una sola;
  - integrazione:
    - lista "Offerte" + segmento "Cagliari"; Anna disiscritta da "Offerte" ma a Cagliari con consenso → riceve (`via: 'segment'`); Bruno con consenso revocato, in entrambi → escluso `noConsent` (Review Focus 2);
    - contatto nel cestino → `inTrash`; email bloccata → `blocked`;
    - `collaboratore` può inviare (`campaigns.send` nel preset); un ruolo personalizzato con solo `campaigns.edit` → `sendCampaignFor` `forbidden`; `cassa` → `forbidden` anche su `createCampaignFor`;
    - `sendCampaignFor` senza `summaryToken` valido → `invalid`;
    - programmata per `2026-03-29T10:00` ora di Roma → `scheduled_at` = `2026-03-29T08:00:00Z` (Review Focus 4);
    - `dueWork` due volte → righe in coda una sola volta per persona;
    - **velocità** (design §9: elenchi e filtri sotto 1 secondo con 25.000 contatti): `resolveAudience` con una lista di 25.000 iscritti e un segmento dinamico sugli stessi contatti risponde in meno di 2 secondi, e le righe in coda si inseriscono a blocchi di 1.000;
    - campagna di 3 persone: dopo `dueWork` + `runQueueOnce` lo stato è `sent` e `memoryTransport.sent` ha 3 email, ognuna con `List-Unsubscribe`;
  - e2e:
    1. nuova campagna dal modello "Newsletter";
    2. pubblico lista "Newsletter" (2 iscritti, 1 senza consenso nel segmento aggiunto);
    3. il riepilogo dice "Parte a 2 persone" e "1 esclusa: senza consenso";
    4. "Invia adesso" → le 2 email arrivano in Mailpit;
    5. lo stato diventa "Inviata".
- [ ] **Step 2:** `npm run test -- audience && npm run test:int -- campaigns && npx playwright test campaigns` → FAIL.
- [ ] **Step 3: Implementa.** Il `summaryToken` è firmato con `EMAIL_LINK_SECRET`, contiene `campaignId` e un'impronta del pubblico e del contenuto, e scade dopo 30 minuti: se la campagna cambia dopo il riepilogo, il riepilogo va rivisto.
- [ ] **Step 4:** stessi comandi → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: campagne con riepilogo obbligatorio, invio e programmazione"`

---

### Task 10: Amazon SES e notifiche di consegna, rimbalzo e spam

**Files:**
- Modify: `src/features/email/transport.ts` (`ses`).
- Create:
  - `src/features/email/sns.ts` (verifica della firma dei messaggi SNS);
  - `src/features/email/feedback.ts` (consegne, rimbalzi, segnalazioni, sospensione);
  - `src/app/api/email/ses/route.ts`.
- Test: `src/features/email/sns.test.ts`, `tests/integration/email-feedback.test.ts`.

**Interfaces:**
- Produces:
  - `sesTransport(): MailTransport`: `SendEmailCommand` di SESv2 con `Content.Raw` (MIME costruito con `nodemailer/lib/mail-composer`, così passano le intestazioni `List-Unsubscribe`), `ConfigurationSetName`, `FromEmailAddress`, `ReplyToAddresses`. `providerId` = `MessageId`.
  - `verifySnsMessage(body: SnsMessage, fetchCert = defaultFetch): Promise<boolean>`:
    - firma `SignatureVersion` 1 (SHA1) e 2 (SHA256);
    - `SigningCertURL` deve essere `https://sns.<regione>.amazonaws.com/…pem`;
    - certificato in cache per URL.
  - Rotta `/api/email/ses`:
    - risponde 403 se la firma non va;
    - `SubscriptionConfirmation`: visita `SubscribeURL` solo se l'host è `sns.<regione>.amazonaws.com`;
    - `Notification` → `handleSesEvent(event)`.
  - `handleSesEvent(e)`, partendo da `mail.messageId` = `provider_id`:
    - `Delivery` → `delivered`;
    - `Bounce` `Permanent` → `bounced` + `email_suppressions` (`hard_bounce`); i `Transient` non bloccano;
    - `Complaint` → `complained` + consenso generale revocato (fonte "Segnalazione di spam") + `checkSuspension(accountId)`.
  - `checkSuspension(accountId, now)`: con ≥ 3 segnalazioni e tasso ≥ 0,3% negli ultimi 30 giorni:
    - imposta `suspended_at` e `suspended_reason`;
    - mette in coda un'email di sistema ad `ADMIN_ALERT_EMAIL` ("Invii sospesi per <attività>: N segnalazioni su M email");
    - una sola volta per sospensione.
  - `EMAIL_TEST_ALLOWLIST`: con `ses` attivo e la lista impostata, gli indirizzi fuori lista → `skipped` "non in prova" (Global Constraints).

- [ ] **Step 1: Test che falliscono:**
  - unit: un messaggio firmato nel test con una chiave generata nel test (e un `fetchCert` finto che restituisce il suo certificato) → `true`; un campo cambiato → `false`; `SigningCertURL` su `evil.example.com` → `false` senza scaricare niente;
  - integrazione:
    - `Bounce` `Permanent` → messaggio `bounced` e indirizzo in `email_suppressions`; una campagna successiva di un'altra attività lo esclude come `blocked`;
    - `Transient` → nessun blocco;
    - `Complaint` → consenso revocato;
    - 3 segnalazioni su 600 email in 30 giorni (0,5%) → account sospeso e una sola email ad `ADMIN_ALERT_EMAIL`; 3 su 2.000 (0,15%) → non sospeso;
    - `EMAIL_TEST_ALLOWLIST=simone@example.com` con trasporto `ses` finto → solo quell'indirizzo parte, gli altri `skipped`.
- [ ] **Step 2:** `npm run test -- sns && npm run test:int -- email-feedback` → FAIL.
- [ ] **Step 3: Implementa.** Il trasporto `ses` si prova in integrazione con un client SES finto passato per parametro. Il vero arriva nel Task 17.
- [ ] **Step 4:** stessi comandi → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: invio con Amazon SES e gestione di rimbalzi e spam"`

---

### Task 11: Risultati delle campagne e vendite generate

**Files:**
- Create: `src/features/campaigns/report.ts`, `src/components/campaigns/{campaign-report.tsx,people-by-outcome.tsx}`.
- Modify: `src/app/(app)/campagne/[id]/page.tsx`; `src/features/segments/service.ts` (creazione di un segmento fisso da un elenco di persone, se non c'è già).
- Test: `tests/integration/campaign-report.test.ts`, `tests/e2e/campaign-report.spec.ts`.

**Interfaces:**
- Produces:
  - `campaignReport(tx, accountId, campaignId, role): Promise<CampaignReport>`, dove `CampaignReport = { sent, delivered, bounced, opened, clicked, unsubscribed, complained, interrupted, skipped, failed, clickRate, sales?: { orders: number; totalCents: number } }`:
    - `clickRate` = cliccato / consegnati; è il primo numero mostrato, le aperture vengono dopo con la nota "le aperture sono indicative";
    - `sales` c'è solo con `orders.view`: ordini completati entro 7 giorni dall'**ultimo clic** della persona su questa campagna, senza ordini già attribuiti a una campagna cliccata dopo.
  - `peopleByOutcome(tx, accountId, campaignId, outcome, page)`: persone per ogni numero.
  - "Crea un segmento con queste persone" → segmento fisso (`segments.edit`).
  - `campaigns.export`: "Scarica i destinatari" (CSV con nome, email, esito).

- [ ] **Step 1: Test che falliscono:**
  - 4 messaggi: 1 consegnato e cliccato con un ordine completato 3 giorni dopo il clic, 1 consegnato e aperto, 1 rimbalzato, 1 consegnato e cliccato con un ordine dopo 9 giorni:
    - `clicked = 2`, `bounced = 1`;
    - `sales.orders = 1`;
  - con `grantFor('marketing')` → `sales` assente (Review Focus 6);
  - due campagne cliccate prima dell'ordine → l'ordine va solo all'ultima;
  - `peopleByOutcome('clicked')` → 2 persone; "Crea un segmento" → segmento fisso con 2 persone;
  - e2e: la pagina della campagna inviata mostra "Clic" prima di "Aperture"; l'export CSV ha l'intestazione `Nome,Email,Esito`.
- [ ] **Step 2:** `npm run test:int -- campaign-report && npx playwright test campaign-report` → FAIL.
- [ ] **Step 3: Implementa.**
- [ ] **Step 4:** stessi comandi → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: risultati delle campagne e vendite generate"`

---

### Task 12: Email singola dalla scheda del contatto

**Files:**
- Create: `src/features/email/single.ts` (`sendSingleEmailFor`), `src/components/contacts/write-email-dialog.tsx`.
- Modify:
  - `src/app/(app)/contatti/[id]/page.tsx` (pulsante "Scrivi un'email" accanto a WhatsApp, solo con `contacts.edit` e se il contatto ha un'email);
  - `src/components/timeline/timeline.tsx` (voci `email_sent` ed `email_single`).
- Test: `tests/integration/single-email.test.ts`, `tests/e2e/single-email.spec.ts`.

**Interfaces:**
- Produces:
  - `sendSingleEmailFor(ctx, contactId, { subject, text })`:
    - testo semplice dentro lo stile dell'attività: un blocco `text` più `logo` e `footer`, senza disiscrizione perché non è promozionale;
    - mette in coda un'email `single` con `created_by`;
    - serve `contacts.edit`; un indirizzo bloccato → errore "Questo indirizzo non riceve email: è rimbalzato";
    - al massimo 50 al giorno per utente.
  - Cronologia: `email_single` con oggetto e prime righe; `email_sent` per le campagne, con il nome della campagna e un link al report se l'utente ha `campaigns.view`.

- [ ] **Step 1: Test che falliscono:**
  - `collaboratore` manda → riga in coda, `kind = 'single'`, nessun controllo del consenso;
  - `sola_lettura` → `forbidden`;
  - indirizzo in `email_suppressions` → errore con il messaggio;
  - dopo `runQueueOnce` la cronologia ha `email_single` con l'oggetto;
  - e2e: "Scrivi un'email" → oggetto e testo → "Invia" → "Email in partenza"; arriva in Mailpit con "Rispondi a" uguale all'email dell'attività.
- [ ] **Step 2:** `npm run test:int -- single-email && npx playwright test single-email` → FAIL.
- [ ] **Step 3: Implementa.**
- [ ] **Step 4:** stessi comandi → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: email singola dalla scheda del contatto"`

---

### Task 13: Eventi

**Files:**
- Create:
  - `src/features/events/{service.ts,actions.ts,report.ts}`;
  - `src/app/(app)/eventi/{page.tsx,nuovo/page.tsx,[id]/page.tsx}`;
  - `src/components/events/{event-people.tsx,quick-add-person.tsx}`.
- Modify: `src/features/campaigns/service.ts` (`event_id` nella creazione e modifica); `src/app/(app)/contatti/[id]/page.tsx` (riquadro "Eventi", solo con `campaigns.view` e modulo `events`).
- Test: `tests/integration/events.test.ts`, `tests/e2e/events.spec.ts`.

**Interfaces:**
- Produces:
  - `createEventFor(ctx, { name, type, startsOn, endsOn, place?, notes? })` (fine ≥ inizio), `updateEventFor`, `deleteEventFor` (le campagne restano, con `event_id` a null);
  - `setEventPersonFor(ctx, eventId, contactId, status)` (cronologia `event_status`);
  - `quickAddPersonFor(ctx, eventId, { name, phone?, email?, consentEmail?: boolean })`: trova o crea la persona (stessa ricerca dei doppioni dell'import), la collega come `registered` e registra il consenso se spuntato. Serve `contacts.edit` + `campaigns.edit`. Su telefono sono tre campi grandi e un pulsante.
  - `eventReport(tx, accountId, eventId, role)`: persone raggiunte (destinatari unici delle campagne collegate), invitati, iscritti, presenti, clic, e ordini con `orders.view` (vendite generate delle campagne collegate).
  - Pagine:
    - `/eventi`: prossimi ed eventi passati, e il calendario delle occasioni (Task 14);
    - `/eventi/[id]`: dati, persone con stato modificabile, campagne collegate ("Nuova campagna per l'evento"), numeri.

- [ ] **Step 1: Test che falliscono:**
  - evento con fine prima dell'inizio → `invalid`;
  - `quickAddPersonFor` con un telefono già presente → stessa persona, non un doppione, stato `registered`;
  - due campagne collegate con 3 destinatari in comune → raggiunte = 3;
  - report con `grantFor('marketing')` → senza ordini;
  - `cassa` → `forbidden` su `createEventFor`;
  - e2e (mobile): apro l'evento → "Aggiungi persona" → nome e telefono → compare tra gli iscritti; la segno "Presente" → il contatore dei presenti sale a 1.
- [ ] **Step 2:** `npm run test:int -- events && npx playwright test events` → FAIL.
- [ ] **Step 3: Implementa.** La foto del biglietto da visita con l'IA resta alla tappa 9 (piano Pro).
- [ ] **Step 4:** stessi comandi → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: eventi con persone, campagne e risultati"`

---

### Task 14: Calendario delle occasioni e "Da fare oggi"

**Files:**
- Create:
  - `src/features/events/occasions.ts` (date italiane e ricorrenze dell'attività);
  - `src/components/events/occasions-calendar.tsx`;
  - `src/app/(app)/impostazioni/occasioni/page.tsx` (ricorrenze dell'attività: nome, giorno, mese).
- Modify: `src/features/home/stats.ts` + `src/app/(app)/inizio/page.tsx` (righe nuove di "Da fare oggi"); `src/app/(app)/eventi/page.tsx`.
- Test: `src/features/events/occasions.test.ts`, `tests/integration/home.test.ts` (aggiunte).

**Interfaces:**
- Produces:
  - `easter(year: number): Date` (algoritmo di Meeus/Jones/Butcher);
  - `italianOccasions(year: number): { key: string; name: string; date: string }[]`;
  - `upcomingOccasions(accountOccasions, today: string, days = 21): { name, date, daysLeft }[]`;
  - `HomeStats.todo` aggiunge:
    - `scheduledToday`: campagne programmate oggi, con `campaigns.view`, link `/campagne?stato=scheduled`, testo "Campagna alle 18:00";
    - `occasions`: occasioni entro 21 giorni, con `campaigns.view` e modulo `campaigns` o `events`, link `/eventi#occasioni`, testo "Black Friday tra 12 giorni".

- [ ] **Step 1: Test che falliscono:**
  - `easter(2026)` → 5 aprile 2026; `easter(2027)` → 28 marzo 2027;
  - Festa della mamma 2026 → 10 maggio; Black Friday 2026 → 27 novembre; Black Friday 2027 → 26 novembre;
  - `upcomingOccasions([], '2026-11-06')` contiene Black Friday con `daysLeft = 21`, e il 7 novembre contiene `daysLeft = 20`;
  - una ricorrenza dell'attività "Anniversario" il 15/11 compare dal 25/10;
  - home: una campagna programmata oggi alle 18:00 (ora di Roma) → riga `scheduledToday` con count 1; con `grantFor('cassa')` → assente.
- [ ] **Step 2:** `npm run test -- occasions && npm run test:int -- home` → FAIL.
- [ ] **Step 3: Implementa.** La bozza di campagna proposta dall'IA resta alla tappa 9.
- [ ] **Step 4:** stessi comandi → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: calendario delle occasioni e promemoria"`

---

### Task 15: Menu, ricerca, privacy e unione dei contatti

**Files:**
- Modify:
  - `src/features/accounts/modules.ts` (voci di menu `campaigns` "Email e campagne" → `/campagne`, `lists` "Mailing list" → `/liste`, `events` "Eventi" → `/eventi`, nel gruppo "Marketing"; `NAV_ACCESS`);
  - `src/components/app-shell/nav-icons.ts`;
  - `src/features/search/{search.ts,actions-registry.ts}` (campagne, liste, eventi; azioni "Nuova campagna", "Nuova mailing list", "Nuovo evento", "Stile delle email");
  - `src/features/gdpr/{person-export.ts,erase.ts}`;
  - `src/features/contacts/merge.ts`;
  - `src/features/export/service.ts` (export completo dell'attività: liste, iscrizioni, campagne, eventi).
- Test: `tests/integration/email-privacy.test.ts`, `src/features/search/actions-registry.test.ts` (aggiunte), `tests/integration/search.test.ts` (aggiunte).

**Interfaces:**
- Produces:
  - `searchAll` trova campagne (con `campaigns.view`), liste (con `lists.view`) ed eventi (con `campaigns.view` e modulo `events`);
  - export della persona: iscrizioni con stato e date, email ricevute (oggetto, data, esito), eventi;
  - oblio: cancella iscrizioni, `email_messages` ed `event_people` della persona; il resto della campagna resta;
  - unione: iscrizioni (vince lo stato `unsubscribed` se uno dei due lo era, poi `subscribed`, poi `pending`), messaggi ed eventi passano al contatto tenuto.

- [ ] **Step 1: Test che falliscono:**
  - unione: A iscritto a "Newsletter", B disiscritto da "Newsletter" → il contatto tenuto è `unsubscribed` (Review Focus 5); le email di B passano ad A;
  - oblio: nessuna riga di `list_subscriptions`, `email_messages` o `event_people` per quel contatto;
  - export della persona: contiene `mailingLists` ed `emails`;
  - ricerca: "newsl" trova la lista "Newsletter" per `marketing` e non per `cassa`; `matchActions('campagna', …, grantFor('cassa'))` non contiene "Nuova campagna";
  - menu: `navItems(modules con campaigns ed events accesi, grantFor('marketing'))` contiene "Email e campagne", "Mailing list" ed "Eventi" nel gruppo `marketing`; con `grantFor('cassa')` nessuna delle tre.
- [ ] **Step 2:** `npm run test -- actions-registry modules && npm run test:int -- email-privacy search` → FAIL.
- [ ] **Step 3: Implementa.**
- [ ] **Step 4:** stessi comandi → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: email, liste ed eventi in menu, ricerca, privacy e unione"`

---

### Task 16: Accessibilità, percorsi completi e chiusura del codice

**Files:**
- Modify: `tests/e2e/a11y.spec.ts` (pagine nuove), `README.md`, `CLAUDE.md`, `PROGETTO.md`, roadmap.
- Create: `tests/e2e/critical-paths-4.spec.ts`.

- [ ] **Step 1: Test che falliscono:**
  - `a11y.spec.ts`: aggiunge `/campagne`, l'editor di una campagna, il riepilogo, `/liste`, `/eventi`, la pagina di disiscrizione e quella di conferma, in tutti e due i temi e nei progetti desktop e mobile → 0 violazioni;
  - `critical-paths-4.spec.ts`:
    1. Marketing crea una lista da un segmento, scrive una campagna dal modello "Promozione", vede il riepilogo, la manda; l'email arriva in Mailpit, il clic sul bottone porta al link e il report mostra 1 clic;
    2. un Collaboratore con un ruolo personalizzato senza `send` prepara la bozza; il Titolare la manda;
    3. una persona si disiscrive con il link nell'email e non riceve la campagna successiva alla stessa lista;
    4. il modulo del sito con lista: conferma dall'email in Mailpit, poi la persona riceve la campagna;
    5. una Cassa non vede "Email e campagne" nel menu e `/campagne` risponde "Non hai accesso";
    6. una campagna programmata tra 2 minuti parte da sola (worker dentro il web server) e lo stato diventa "Inviata";
    7. evento dal telefono: aggiunta veloce di una persona, segnata presente, che compare nei numeri dell'evento.
- [ ] **Step 2:** `npx playwright test a11y critical-paths-4` → FAIL (pagine nuove con problemi o percorsi incompleti).
- [ ] **Step 3: Correggi**, con un Ruling per ogni scelta di colore o testo cambiata.
- [ ] **Step 4: Esegui tutto** — `npm run typecheck && npm run lint && npm run test && npm run test:int && npm run test:e2e && npm run build` → tutto PASS.
- [ ] **Step 5: Documenti:**
  - README: come si avvia il worker in locale, Mailpit su `http://127.0.0.1:54324`, variabili nuove;
  - CLAUDE.md: regole su invii, `withMailDb`, consensi e coda;
  - PROGETTO.md: fase e registro delle sessioni;
  - roadmap: tappa 4 "codice completato, in attesa dell'invio vero".
- [ ] **Step 6: Commit** — `git commit -m "test: percorsi completi tappa 4"`

---

### Task 17: Prova dell'invio vero con Simone

Si fa quando Simone ha finito i passi del Task 0. È la prova finale del design §8.1. Mandare email vere e mettere il CRM online sono azioni che Simone approva in chat una per una.

**Files:**
- Modify: `render.yaml` (variabili nuove, `sync: false`); `docs/email-invio.md` (esito della prova); `PROGETTO.md`.
- Create: `docs/superpowers/plans/2026-11-03-tappa-4-prova-invio.md` (lista di controllo compilata).

- [ ] **Step 1:** con Simone:
  - CRM online in fase A (`docs/messa-online.md`), solo dati di prova;
  - variabili SES su Render;
  - abbonamento SNS confermato (la rotta lo fa da sola: controlla nei log);
  - `EMAIL_TEST_ALLOWLIST` con gli indirizzi di prova di Simone.
- [ ] **Step 2:** campagna di prova dal modello "Newsletter" a una lista con le caselle di Simone: Gmail, Outlook e iCloud. Controllo:
  - arriva in "Posta in arrivo" e non nello spam, su tutte e tre;
  - aspetto corretto su computer e telefono nei tre programmi, con logo, colori, bottone e piè di pagina;
  - mittente "<nome attività>" e "rispondi a" giusto;
  - Gmail mostra "Annulla iscrizione" in alto (disiscrizione con un clic);
  - clic e disiscrizione funzionano e compaiono nel report;
  - l'intestazione dell'email in Gmail ("Mostra originale") dice SPF, DKIM e DMARC `PASS`.
- [ ] **Step 3:** prova di un rimbalzo con l'indirizzo del simulatore di SES `bounce@simulator.amazonses.com`. Il messaggio diventa "Rimbalzata" e l'indirizzo bloccato.
- [ ] **Step 4:** scrivi l'esito nella lista di controllo e in `PROGETTO.md`; ogni punto che non va diventa un compito con la sua prova, prima di chiudere la tappa.
- [ ] **Step 5: Commit** — `git commit -m "docs: prova dell'invio vero della tappa 4"`

---

## Rimandato ad altre tappe

- **Tetto di 3 email promozionali a persona alla settimana e fascia oraria 8–21** (design §6.5): arrivano con le automazioni (tappa 5), quando gli invii partono da soli. Nella tappa 4 l'orario lo sceglie chi programma la campagna.
- **Campagne con più email (sequenze)** e newsletter a cadenza fissa: tappa 5.
- **Limiti di email del piano** e pannello di Simone per riattivare un account sospeso: tappa 8. Fino ad allora Simone riattiva con `update email_settings set suspended_at = null` (scritto in `docs/email-invio.md`).
- **Biglietto da visita fotografato con l'IA** e **bozza di campagna proposta dall'IA** per le occasioni: tappa 9.
- **Invio dal dominio dell'attività:** fuori dalla prima versione (non-obiettivo del design).
- Trattative nate da un evento: tappa 7 (vendite).
