# Tappa 5 — Automazioni: piano di sviluppo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** le attività mandano email da sole, nel momento giusto, senza ricordarsene. Si coprono i tre tipi del design (§6.1):

1. **Sequenze:** una serie di email con i loro tempi, che una persona percorre dal primo passo quando entra nel pubblico (lista, segmento, modulo).
2. **Newsletter a cadenza fissa:** per esempio il primo lunedì del mese alle 10. Il CRM prepara la bozza qualche giorno prima e la manda solo se qualcuno l'ha approvata.
3. **"Quando succede X, fai Y":** compleanno, premio sbloccato, salita di livello, primo ordine, "non compra da 60 giorni", etichetta ricevuta e gli altri punti di partenza del §6.2.

Il tutto con **modelli pronti**, uno **schema a passi in fila** leggibile anche dal telefono, un **riepilogo prima di accendere**, le **regole del §6.5** (consenso, mai due volte lo stesso passo, rientri, consiglio sulle email a settimana, fascia oraria) e i **risultati**.

La tappa **non richiede il dominio né Amazon SES**: si sviluppa e si prova con Mailpit e con il trasporto `memory`, come la tappa 4. Le automazioni useranno l'invio vero quando Simone avrà completato il Task 0 della tappa 4 (`docs/da-attivare.md`).

**Architecture:** stesse fondamenta delle tappe 1–4:
- Next.js 16, Drizzle, Supabase con RLS;
- servizi `*For(ctx)` dietro server action sottili;
- permessi con `requirePermission` nei servizi, `permissionPolicies` nel database, `guard` nelle pagine. La parte `automations` (view, edit, delete, send) esiste già nel catalogo della tappa 3 e qui si usa per la prima volta.

**Motore** [scelta di Claude]:
- **Segnali dal database.** Quello che succede (etichetta aggiunta, iscrizione confermata a una lista, ordine completato, punti registrati, modulo del sito compilato) lo scrivono dei **trigger PostgreSQL** in una tabella `automation_signals`. Così ogni strada (CRM, API dei siti, import, operazioni di massa, cassa) fa partire le automazioni, senza toccare decine di servizi e senza dimenticarne uno.
- **Controlli programmati** nel worker che esiste già (`dueWork`):
  - una volta al giorno, alle 6 di Roma, le partenze a data (compleanno, anniversari, data scelta) e quelle per assenza ("non compra da N giorni", "non apre da N email");
  - una volta all'ora, l'entrata nei segmenti, con lo stesso confronto di `syncLinkedLists`.
- **Iscrizioni** (`automation_enrollments`): una riga per ogni persona dentro un'automazione, con il passo a cui è arrivata e quando deve ripartire (`wake_at`). Il worker prende le iscrizioni scadute con `for update skip locked`, come la coda delle email.
- **Mai due volte lo stesso passo:** ogni passo fatto lascia una riga in `automation_step_runs` con chiave unica (iscrizione, passo). Un riavvio a metà rifà il controllo e trova il passo già fatto. Un'email di automazione ha in `email_messages` la stessa chiave unica, quindi la coda non la manda due volte.
- **Le email delle automazioni passano dalla coda della tappa 4** (`email_messages`, nuovo `kind = 'automation'`) con tutte le sue regole: consenso controllato quando l'email parte, indirizzi bloccati, sospensione, rampa, disiscrizione con un clic, clic e aperture.

**Tech Stack:** come le tappe 1–4. Nessuna libreria nuova: le date ricorrenti si calcolano con le funzioni di `src/lib/rome-time.ts`.

**Spec:** [`docs/superpowers/specs/2026-11-02-aspetto-ruoli-email-automazioni-report-design.md`](../specs/2026-11-02-aspetto-ruoli-email-automazioni-report-design.md):
- §6 (automazioni: tipi, partenze, passi, modelli, regole);
- §4 (permesso "inviare o accendere");
- §8, riga "5. Automazioni".

Insieme al design principale [`2026-10-17-crm-design.md`](../specs/2026-10-17-crm-design.md): §5.9 (email), §5.17 (privacy), §6.3 (lavori in background affidabili).

Decisioni delle tappe precedenti: registri [tappa 1](2026-10-17-tappa-1-registro-esecuzione.md), [tappa 2](2026-10-18-tappa-2-registro-esecuzione.md), [tappa 3](2026-11-02-tappa-3-registro.md), [tappa 4](2026-11-03-tappa-4-registro.md). Dalla tappa 4 arrivano qui il tetto settimanale per persona (diventato un consiglio, vedi sotto) e la fascia oraria (sezione "Rimandato ad altre tappe").

## Global Constraints

Valgono tutti i Global Constraints delle tappe 1–4: colori solo come token; `PageHeader`, `Panel` ed `EmptyState`; permessi in servizi, RLS e pagine; accessibilità a 0 problemi; consenso e disiscrizione come nella tappa 4. In più:

- **Permessi** (parte `automations`):
  - `view` vede elenco, schema e risultati;
  - `edit` crea e modifica bozze, passi ed email dell'automazione, e prepara le uscite della newsletter;
  - `delete` cancella un'automazione spenta;
  - `send` accende, mette in pausa, spegne e **approva un'uscita della newsletter**. Chi ha solo `edit` prepara, e accende chi ha `send` (design §4.2).
  - Le automazioni si vedono con il modulo `campaigns` acceso [scelta di Claude]: non hanno senso senza email. Il menu le mette nel gruppo "Marketing".
- **Passi che toccano altre parti:** "aggiungi o togli un'etichetta" e "iscrivi o togli da una lista" li esegue il worker con il ruolo `crm_mail`. Per scriverli in un passo, chi crea l'automazione deve avere rispettivamente `contacts.edit` e `lists.edit`. Il servizio lo controlla al salvataggio e all'accensione [scelta di Claude]. Un ruolo non può far fare a un'automazione quello che non potrebbe fare lui.
- **Consenso** (design §6.5):
  - ogni email di automazione è trattata come **promozionale**: parte solo con il consenso `email_marketing` = `granted`, a chi non si è disiscritto e a indirizzi non bloccati;
  - se l'automazione parte da una lista, serve anche l'iscrizione `subscribed` a quella lista (stessa regola delle campagne);
  - il controllo si rifà quando l'email parte, non solo all'entrata;
  - la disiscrizione con un clic da un'email di automazione toglie il consenso generale, oppure l'iscrizione alla lista di partenza. In più **fa uscire la persona da tutte le automazioni** dell'attività in cui è dentro.
- **Email a settimana per persona: un consiglio, non un limite** (deciso da Simone il 2026-11-27, cambia il §6.5 del design). Il CRM consiglia di non superare **3 email promozionali** a persona in 7 giorni, da campagne e automazioni insieme. Il numero si cambia in Impostazioni → Email (`email_settings.weekly_advice`, da 1 a 14). Niente viene mai rimandato o saltato per questo: l'attività resta libera di mandare di più.
  - Il **riepilogo di una campagna** e quello **di accensione di un'automazione** avvisano: "34 persone hanno già ricevuto 3 email questa settimana: con questa diventano 4. Il consiglio è non superare 3". C'è il link all'elenco di queste persone e a "Togli queste persone dal pubblico", che le aggiunge alle esclusioni della campagna.
  - Nello **schema** di un'automazione, una sequenza con più di 3 email in 7 giorni mostra lo stesso consiglio sui passi interessati.
  - Le email di servizio (conferma iscrizione, prova, sistema) e l'email singola dalla scheda non contano.
- **Fascia oraria** (design §6.5): le email promozionali partono solo tra le **8:00 e le 21:00** di Roma (`email_settings.send_from_hour` e `send_to_hour`, modificabili). Fuori fascia la riga resta in coda con `queued_at` spostato all'inizio della fascia successiva. Vale anche per le campagne programmate dalla tappa 4: chi programma alle 23 vede l'avviso "partirà alle 8:00".
- **Ora di Roma** per tutto: cadenze, giorno del compleanno, "da N giorni", fasce e conteggio settimanale.
- **Modifiche a un'automazione accesa** (design §6.5): valgono per i passi che le persone non hanno ancora fatto.
  - Un passo cancellato fa saltare al successivo chi ci stava aspettando sopra.
  - Ogni salvataggio di un'automazione accesa incrementa `version`, e lo schema salvato resta nel registro delle attività.
- **Pausa:** non parte niente e chi è dentro aspetta. I segnali arrivati durante la pausa **non** fanno entrare nessuno [scelta di Claude]: alla ripresa entra solo chi fa scattare la partenza da quel momento. La partenza a data guarda solo il giorno corrente.
- **Spenta:** chi è dentro esce (`exited`, motivo "automazione spenta") e non entra più nessuno. Un'automazione spenta si può riaccendere: è come una nuova accensione, con riepilogo.
- **Rientro** (design §6.5): per ogni automazione si sceglie tra:
  - **mai** (il valore predefinito);
  - **una volta l'anno** (compleanno e anniversari);
  - **ogni volta**, con almeno N giorni tra un'entrata e l'altra (minimo 1).

  Una persona già dentro non rientra finché non è uscita.
- **Limiti tecnici** [scelta di Claude]: al massimo 30 passi per automazione, rami annidati al massimo a 2 livelli, attese da 1 ora a 365 giorni, 20 automazioni accese per attività. I limiti dei piani arrivano con la tappa 8.
- **Testi:** italiano semplice, come nelle tappe precedenti. Nell'interfaccia "automazione" e "passo", mai "workflow", "trigger" o "nodo".

## Review Focus

1. **Riavvio a metà.** Il worker si ferma dopo aver accodato l'email del passo 2 ma prima di segnare il passo come fatto. Al riavvio l'email non si accoda una seconda volta (chiave unica) e la persona va avanti. → test nel Task 4.
2. **Due worker insieme.** Due `runAutomationsOnce` in parallelo sulla stessa iscrizione: un solo passo eseguito e una sola email. → test nel Task 4.
3. **Rientri.** Il compleanno entra una volta per anno solare anche se il controllo giornaliero gira due volte o il server si riavvia. Un'automazione "mai" non fa rientrare chi è uscito. → test nei Task 4 e 5.
4. **Consiglio settimanale e fascia.**
   - La quarta email promozionale della settimana alla stessa persona **parte** (nessun limite), e il riepilogo prima dell'invio la conta tra quelle oltre il consiglio.
   - Un'email accodata alle 22:30 parte alle 8:00.
   - Il cambio d'ora (29 marzo 2026 e 25 ottobre 2026) non sposta la fascia.

   → test nel Task 6.
5. **Consenso ritirato a metà sequenza.** La persona toglie il consenso dopo la prima email: la seconda non parte (`skipped`, "senza consenso"). La disiscrizione con un clic dalla prima email la fa uscire da tutte le automazioni. → test nei Task 4 e 13.
6. **Separazione e permessi.**
   - Le tabelle nuove sono separate per account, anche per `crm_mail`.
   - Un segnale di un'attività non fa entrare persone di un'altra.
   - Chi ha solo `automations.edit` non accende e non approva, neanche chiamando il database.
   - Un passo "etichetta" salvato da chi non ha `contacts.edit` è rifiutato.

   → test nei Task 1, 2 e 11.
7. **Newsletter non approvata.** All'ora stabilita, un'uscita ancora in bozza non parte. Resta "saltata" e chi gestisce le campagne riceve una notifica. Un'uscita approvata e poi modificata torna da approvare. → test nel Task 7.
8. **Oblio, unione, cestino.**
   - L'oblio cancella iscrizioni e passi.
   - L'unione di due contatti tiene un'iscrizione per automazione (la più avanti) e non fa ripartire passi già fatti.
   - Un contatto nel cestino esce dalle automazioni e, se ripristinato, non rientra da solo.

   → test nel Task 13.

---

### Task 1: Tabelle, permessi e separazione

**Files:**
- Create:
  - `src/db/schema/automations.ts`: `automations`, `automation_emails`, `automation_enrollments`, `automation_step_runs`, `automation_signals`, `notifications`;
  - migrazione generata con `npm run db:generate`, più una migrazione SQL per i grant di `crm_mail` (come `0039_event_people_mail_grants.sql`).
- Modify:
  - `src/db/schema/email.ts`:
    - `email_messages`: `kind` accetta `'automation'`; colonne nuove `automation_id`, `enrollment_id`, `step_id`, `not_after`; indice unico (`enrollment_id`, `step_id`) dove `enrollment_id is not null`;
    - `campaigns`: colonne nuove `automation_id` (uscita di una newsletter) e `approved_by`/`approved_at`; `status` accetta `'skipped'`;
    - `email_settings`: colonne nuove `weekly_advice` (3), `send_from_hour` (8), `send_to_hour` (21), con i check;
  - `src/db/schema/index.ts`.
- Test: `tests/integration/automations-schema.test.ts`.

**Interfaces:**
- `automations`:
  - `id`, `account_id`, `name`;
  - `kind` ∈ `sequence | newsletter | trigger`;
  - `status` ∈ `draft | active | paused | off`;
  - `trigger jsonb` (punto di partenza, Task 2) e `steps jsonb` (schema, Task 2);
  - `reentry` ∈ `never | yearly | every`, più `reentry_days`;
  - `schedule jsonb` (solo newsletter, Task 7);
  - `version int`, `activated_at`, `activated_by`, `created_by`, `created_at`, `updated_at`.
- `automation_emails`: `id`, `account_id`, `automation_id`, `subject`, `preheader`, `blocks jsonb`, gli stessi blocchi validati dell'editor della tappa 4.
- `automation_enrollments`:
  - `id`, `account_id`, `automation_id`, `contact_id`;
  - `entry_key text`: per esempio `'2027'` per il compleanno, `'once'` per "mai", la data per "ogni volta";
  - `status` ∈ `active | done | exited`, `exit_reason`;
  - `next_step_id`, `wake_at`, `entered_at`, `finished_at`, `claimed_at`;
  - `via` ∈ `list | segment | other`, più `list_id`: da dove è entrata, per la regola del consenso;
  - `context jsonb`: i dati del segnale, per esempio il premio sbloccato o l'ordine;
  - unico (`automation_id`, `contact_id`, `entry_key`);
  - indice parziale su `wake_at` dove `status = 'active'`.
- `automation_step_runs`: `enrollment_id`, `step_id`, `account_id`, `done_at`, `outcome text`, chiave primaria (`enrollment_id`, `step_id`).
- `automation_signals`: `id bigserial`, `account_id`, `kind`, `contact_id`, `data jsonb`, `created_at`, `processed_at`; indice parziale su `created_at` dove `processed_at is null`.
- `notifications`: `id`, `account_id`, `user_id`, `title`, `body`, `href`, `contact_id`, `read_at`, `created_at`. Ogni utente vede solo le sue.
- **RLS:**
  - `automations` e `automation_emails`: `permissionPolicies` con read `automations.view` e write `automations.edit`. Il passaggio di `status` ad `active` o `paused` e l'approvazione di un'uscita richiedono `automations.send`. Lo garantisce un trigger `automations_guard`, come `email_settings_guard` della tappa 4, perché la RLS non arriva alle singole colonne;
  - iscrizioni, passi fatti e segnali: in lettura `automations.view`, in scrittura solo `crm_mail` (`mailPolicies`). Gli utenti non scrivono mai direttamente;
  - `notifications`: select e update (solo `read_at`) per `user_id = auth.uid()` e membro dell'account; insert per `crm_mail`.

- [ ] **Step 1: Test che falliscono** (`automations-schema.test.ts`):
  - un utente dell'attività A non legge le automazioni, le iscrizioni e le notifiche dell'attività B;
  - `withMailDb(A)` non legge le righe di B;
  - con il ruolo Collaboratore senza `automations.send`, un `update automations set status = 'active'` fallisce anche scritto a mano in SQL;
  - una seconda riga in `email_messages` con la stessa (`enrollment_id`, `step_id`) fallisce;
  - una seconda iscrizione con la stessa (`automation_id`, `contact_id`, `entry_key`) fallisce;
  - `weekly_advice = 0` e `send_from_hour >= send_to_hour` sono rifiutati.
- [ ] **Step 2:** `npm run test:int -- automations-schema` → FAIL.
- [ ] **Step 3: Implementa** schema, migrazioni e grant.
- [ ] **Step 4:** PASS; `npm run typecheck`; `npm run test:int -- rls permissions-db hidden-everywhere` ancora verdi.
- [ ] **Step 5: Commit**: `feat: tabelle delle automazioni con permessi e separazione`

---

### Task 2: Schema dei passi, partenze e modelli pronti

Solo codice puro, senza database: il cuore che userà tutto il resto.

**Files:**
- Create:
  - `src/features/automations/schema.ts`: tipi e validazione zod;
  - `src/features/automations/templates.ts`: modelli pronti;
  - `src/features/automations/describe.ts`: frasi in italiano per lo schema e il riepilogo;
  - `src/features/automations/schema.test.ts`, `templates.test.ts`, `describe.test.ts`.

**Interfaces:**
- `type Trigger`, un'unione con `type`:
  - **persone e liste:** `list_joined {listId}`, `segment_entered {segmentId}`, `form_submitted {formId?}`, `tag_added {tagId}`;
  - **date:** `birthday {daysBefore: 0..30}`, `anniversary {of: 'loyalty' | 'first_order', daysBefore}`, `date_field {fieldKey, daysBefore, yearly: boolean}`;
  - **fedeltà:** `points_reached {points}`, `reward_unlocked {rewardId?}`, `level_up {level?}`;
  - **ordini:** `first_order`, `order_completed`, `no_order_for {days: 7..730}`;
  - **email:** `clicked_campaign {campaignId?}`, `inactive_email {emails: 3..20}`;
  - **sequenza e newsletter:** `audience {lists, segments}`.

  `quote_no_reply` e `deal_stuck` esistono nel tipo ma sono rifiutati finché il modulo `sales` non è costruito (tappa 7).
- `type Step`, un'unione con `id` stabile (uuid corto) e `type`:
  - `email {emailId}`;
  - `wait {days?, hours?} | {until: 'HH:MM', weekday?}`;
  - `branch {condition: FilterGroup, yes: Step[], no: Step[]}`: le condizioni sono quelle dei segmenti, più `email.clicked_previous`, `email.opened_previous` ed `enrollment.context.*`;
  - `tag {add | remove, tagId}`;
  - `list {subscribe | unsubscribe, listId}`;
  - `notify {userIds | role: 'owner' | 'campaigns_senders', message}`;
  - `end`.
- `validateAutomation(a, ctx: { modules, role, defs, segments, lists, tags }): { ok: true } | { ok: false; errors: { stepId?: string; message: string }[] }`. Applica i limiti dei Global Constraints, i permessi per i passi etichetta e lista, che le email esistano, che le liste e i segmenti siano dell'attività e che un `branch` abbia al massimo 2 livelli.
- `flatten(steps): Step[]` e `nextStepAfter(steps, stepId, branchTaken?)`: per l'avanzamento e per "il passo è stato cancellato, vai al successivo".
- `AUTOMATION_TEMPLATES`: i 7 modelli del §6.4 con passi, email in blocchi (testi in italiano, con i campi automatici `{{nome|cliente}}`, `{{premio}}`, `{{livello}}`, `{{attivita}}`), rientro e descrizione:
  - benvenuto (3 email: subito, dopo 3 giorni, dopo 10);
  - auguri di compleanno con il regalo (rientro una volta l'anno);
  - premio sbloccato;
  - salita di livello;
  - "ci manchi" dopo 60 giorni;
  - grazie dopo il primo ordine;
  - promemoria per un preventivo senza risposta. Questo resta nascosto finché c'è `sales`.
- `describeTrigger(t, names)`, `describeStep(s, names)`: per esempio "Quando una persona compie gli anni, 3 giorni prima" o "Aspetta 3 giorni".

- [ ] **Step 1: Test che falliscono:**
  - uno schema valido passa;
  - 31 passi, un ramo a 3 livelli, un'attesa di 0 ore, un'email inesistente, una lista di un'altra attività: ognuno dà il suo errore con lo `stepId`;
  - un passo `tag` senza `contacts.edit` → "Non puoi aggiungere etichette";
  - `quote_no_reply` senza il modulo `sales` → rifiutato;
  - `nextStepAfter` attraversa i rami e salta un passo cancellato;
  - ogni modello pronto supera `validateAutomation` con il ruolo Titolare;
  - `describeTrigger` dà la frase giusta per ogni tipo.
- [ ] **Step 2:** `npm run test -- automations` → FAIL.
- [ ] **Step 3: Implementa.**
- [ ] **Step 4:** PASS.
- [ ] **Step 5: Commit**: `feat: schema dei passi, partenze e modelli pronti delle automazioni`

---

### Task 3: Segnali dal database

**Files:**
- Create:
  - migrazione SQL `automation_signals` con i trigger;
  - `src/features/automations/signals.ts`: lettura a lotti dei segnali;
  - test: `tests/integration/automation-signals.test.ts`.

**Interfaces:**
- Funzione `public.automation_signal(account uuid, kind text, contact uuid, data jsonb)`, `security definer`. Scrive un segnale solo se l'account ha almeno un'automazione `active` con quel tipo di partenza, così le attività senza automazioni non riempiono la tabella.
- Trigger, tutti `after` e per riga:
  - `entity_tags` insert su un contatto → `tag_added {tagId}`;
  - `list_subscriptions`: insert o update che porta `status` a `subscribed` → `list_joined {listId}`;
  - `orders`: update o insert con `status` che diventa `completed` → `order_completed {orderId}`; se è il primo ordine completato della persona, anche `first_order`;
  - `loyalty_ledger` insert → `points_changed {delta, kind}`, che il motore trasforma in `points_reached`, `reward_unlocked` e `level_up` (Task 4);
  - `timeline_events` insert con `kind = 'form'` → `form_submitted {formId}`;
  - `email_messages`: update che imposta per la prima volta `first_click_at` su una riga `campaign` → `clicked_campaign {campaignId}`.
- `takeSignals(batch = 500): Promise<Signal[]>`: prende e segna `processed_at` con `for update skip locked`.
- Pulizia: i segnali elaborati da più di 7 giorni si cancellano nel controllo giornaliero.

- [ ] **Step 1: Test che falliscono**: per ogni trigger, l'azione fatta dalla sua strada vera (servizio del CRM, `withSiteDb` per l'API dei siti e i moduli, operazione di massa per le etichette, cassa per i punti) produce un segnale con i dati giusti. Altri casi:
  - nessun segnale se l'attività non ha automazioni accese con quella partenza;
  - un ordine completato due volte (già completato) non produce un secondo `first_order`;
  - due `takeSignals` in parallelo non prendono lo stesso segnale.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implementa.**
- [ ] **Step 4:** PASS. Le suite `orders`, `order-points`, `site-api`, `forms`, `tags`, `bulk-ops` e `mailing-lists` restano verdi: i trigger non devono rallentare né rompere nulla.
- [ ] **Step 5: Commit**: `feat: segnali dal database per le automazioni`

---

### Task 4: Il motore: entrata e passi

**Files:**
- Create:
  - `src/features/automations/engine.ts`;
  - `src/features/automations/conditions.ts`: le condizioni dei rami sulla singola persona;
  - test: `tests/integration/automation-engine.test.ts`.
- Modify:
  - `src/features/email/queue.ts`: `kind = 'automation'`, con il contenuto preso da `automation_emails`; consenso, lista di partenza e `via` come le campagne; cronologia `email_sent` con il nome dell'automazione;
  - `src/features/email/worker.ts` (`dueWork`): chiama `processSignals` e `runAutomationsOnce`.

**Interfaces:**
- `enroll(tx, automation, contactId, { entryKey, via, listId?, context, now }): Promise<'entered' | 'already' | 'not_allowed'>`. Rispetta il rientro e la regola "già dentro". Non fa entrare chi è nel cestino, chi è stato cancellato o chi non ha email, e per le automazioni che mandano email nemmeno chi non ha il consenso. Il motivo dell'esclusione resta per il riepilogo.
- `processSignals(now)`: per ogni segnale trova le automazioni accese con quella partenza nell'attività del segnale e fa `enroll`. Per i punti calcola:
  - `points_reached`: il saldo prima sotto la soglia, dopo almeno uguale;
  - `reward_unlocked`: lo stesso, sul costo di ogni premio attivo;
  - `level_up`: `levelFor` prima e dopo l'ordine.
- `runAutomationsOnce({ now, batch = 200 }): Promise<{ advanced: number; emails: number; finished: number }>`:
  1. prende le iscrizioni `active` con `wake_at <= now` e segna `claimed_at` con `for update skip locked`;
  2. per ogni iscrizione, con `withMailDb(account)`, esegue i passi dal `next_step_id` finché non trova un'attesa o la fine:
     - `email`: accoda in `email_messages` con chiave (iscrizione, passo) e `not_after` per le automazioni a data;
     - `wait`: imposta `wake_at` all'ora di Roma giusta;
     - `branch`: valuta la condizione sulla persona;
     - `tag` e `list`: usano i servizi esistenti, con le stesse regole: chi si è disiscritto da una lista non rientra;
     - `notify`: Task 8;
     - `end`: chiude l'iscrizione.
  3. ogni passo scrive `automation_step_runs` **nella stessa transazione** del suo effetto. Se la riga esiste già, il passo non si rifà;
  4. se l'automazione è in pausa, l'iscrizione non va avanti e `wake_at` resta com'è; se è spenta, l'iscrizione diventa `exited`.
- Le iscrizioni bloccate in `claimed_at` da più di 10 minuti tornano prendibili. Non c'è perdita di passi, perché ogni passo è idempotente.

- [ ] **Step 1: Test che falliscono** (con `memoryTransport`):
  - **sequenza benvenuto:** una persona si iscrive a una lista e riceve la prima email; a +3 giorni la seconda; a +10 la terza; poi l'iscrizione è `done`;
  - **riavvio a metà:** l'email del passo 2 è accodata ma `automation_step_runs` manca (simulato con un errore dopo l'accodamento). Al giro dopo l'email non si accoda di nuovo e la persona va avanti (Review Focus 1);
  - **due worker:** due `runAutomationsOnce` in parallelo producono una sola email per passo (Review Focus 2);
  - **ramo:** "se ha cliccato l'email prima" manda chi ha cliccato nel ramo sì e gli altri nel ramo no;
  - **rientro "mai":** la persona esce e si iscrive di nuovo alla lista, e non rientra. **Rientro "ogni volta, 30 giorni":** rientra solo dopo 30 giorni;
  - **pausa:** in pausa non avanza nessuno; alla ripresa riparte da dov'era;
  - **passo cancellato** in un'automazione accesa: chi ci aspettava sopra passa al successivo;
  - **consenso ritirato** dopo la prima email: la seconda è `skipped`, "senza consenso" (Review Focus 5);
  - **premio sbloccato:** la cassa assegna punti che superano il costo di un premio, la persona entra con `context.rewardId`, e l'email mostra il premio giusto;
  - **separazione:** un segnale di A non fa entrare nessuno di B.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implementa.**
- [ ] **Step 4:** PASS; `npm run test:int -- email-queue campaigns` ancora verdi.
- [ ] **Step 5: Commit**: `feat: motore delle automazioni con passi che non si ripetono`

---

### Task 5: Partenze a data, per assenza e per segmento

**Files:**
- Create:
  - `src/features/automations/daily.ts`: controllo giornaliero;
  - `src/features/automations/segments.ts`: entrata nei segmenti;
  - test: `tests/integration/automation-daily.test.ts`.
- Modify: `dueWork`, con il controllo giornaliero alle 6:00 di Roma e una sola volta al giorno, ricordando l'ultimo giorno fatto in `automation_runs_state`, una piccola tabella di sistema [scelta di Claude]. In questo modo un riavvio non lo ripete.

**Interfaces:**
- `runDaily(now)`: per ogni automazione accesa con partenza a data o per assenza:
  - **`birthday`:** le persone che compiono gli anni tra `daysBefore` giorni. Il compleanno si prende dalla data di nascita del contatto oppure, se manca, dal giorno e mese della tessera. Il 29 febbraio, negli anni non bisestili, conta il 28. `entry_key` = anno del compleanno;
  - **`anniversary`:** dalla data della tessera o del primo ordine completato, dal primo anno compiuto in poi;
  - **`date_field`:** dalla data del campo personalizzato, una volta sola o ogni anno;
  - **`no_order_for`:** l'ultimo ordine completato è di esattamente N giorni fa. `entry_key` = data di quell'ordine, così chi torna a comprare e poi sparisce di nuovo può rientrare se il rientro lo permette;
  - **`inactive_email`:** le ultime N email promozionali mandate alla persona non hanno né aperture né clic. `entry_key` = id dell'ultima email;
  - per tutte, `not_after` delle email = fine della giornata di Roma della data (Task 6).
- `syncAutomationSegments(now)`: una volta all'ora fa entrare chi è entrato da poco nei segmenti delle automazioni `segment_entered` e delle sequenze con pubblico a segmento. Si confronta con l'ultima foto dei membri, come `syncLinkedLists`. All'accensione, chi è già nel segmento **non** entra [scelta di Claude]: entrano solo i nuovi, e il riepilogo lo dice.

- [ ] **Step 1: Test che falliscono:**
  - compleanno il 3 marzo con `daysBefore = 0`: entra il 3 marzo, non il 2 né il 4. `runDaily` lanciato due volte lo stesso giorno lo fa entrare una volta sola (Review Focus 3);
  - 29 febbraio nel 2027: entra il 28 febbraio;
  - "non compra da 60 giorni": entra al 60° giorno, non al 59°; dopo un nuovo ordine e altri 60 giorni rientra solo se il rientro è "ogni volta";
  - "non apre da 5 email": entra solo con 5 email consecutive senza aperture né clic;
  - un segmento con 10 persone all'accensione: nessuna entra. L'ora dopo ne entra una nuova, ed entra solo lei;
  - il controllo giornaliero alle 5:59 non parte; alle 6:00 parte. Con il cambio d'ora resta alle 6 di Roma.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implementa.**
- [ ] **Step 4:** PASS.
- [ ] **Step 5: Commit**: `feat: automazioni a data, per assenza e per segmento`

---

### Task 6: Fascia oraria e consiglio sulle email a settimana

**Files:**
- Modify:
  - `src/features/email/queue.ts`;
  - `src/features/email/settings.ts` e la pagina Impostazioni → Email: fascia e numero consigliato modificabili da chi ha `settings.edit`;
  - `src/features/campaigns/send.ts`: nel riepilogo, avviso quando l'ora scelta è fuori fascia e conteggio delle persone oltre il consiglio settimanale, con "Togli queste persone dal pubblico".
- Test: `tests/integration/email-cap-window.test.ts`.

**Interfaces:**
- Nella coda, per le email promozionali (`campaign` e `automation`), dopo blocchi e sospensione e prima della rampa: **fascia**. Fuori dalla fascia di Roma la riga torna `queued` con `queued_at` = prossima apertura della fascia, e conta in `deferred`. Un'email con `not_after` che uscirebbe dalla sua giornata per la fascia parte comunque all'apertura della fascia di quel giorno, oppure, se la giornata è finita, è `skipped` "fuori dalla sua data".
- `overWeeklyAdvice(tx, accountId, contactIds, now): Promise<{ contactId: string; count: number }[]>`: le persone che hanno già ricevuto almeno `weekly_advice` email promozionali (`sent`, `delivered` o `sending`) nelle ultime 168 ore. La usano il riepilogo delle campagne, il riepilogo di accensione e lo schema. **Non** la usa la coda.
- `nextWindowStart(now, from, to)` in `src/lib/rome-time.ts`, con i test sul cambio d'ora.

- [ ] **Step 1: Test che falliscono** (Review Focus 4):
  - tre email promozionali in settimana partono, e parte anche la quarta;
  - `overWeeklyAdvice` conta la persona con 3 email e non quella con 2; con `weekly_advice = 5` non conta nessuna delle due;
  - il riepilogo di una campagna mostra il numero giusto, e "Togli queste persone dal pubblico" le esclude;
  - un'email accodata alle 22:30 parte alle 8:00, anche il 29 marzo 2026 e il 25 ottobre 2026;
  - un'email di conferma alle 23:00 parte subito; un'email singola dalla scheda non conta nel consiglio.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implementa.**
- [ ] **Step 4:** PASS; `email-queue`, `campaigns` ed `email-review-fixes` ancora verdi (alcune prove della tappa 4 che mandano alle 23 vanno aggiornate per fissare l'ora: dillo nel commit).
- [ ] **Step 5: Commit**: `feat: fascia oraria degli invii e consiglio sulle email a settimana`

---

### Task 7: Newsletter a cadenza fissa

**Files:**
- Create:
  - `src/features/automations/newsletter.ts`;
  - `src/features/automations/cadence.ts`, con il suo `cadence.test.ts`;
  - test: `tests/integration/newsletter.test.ts`.
- Modify: `dueWork`; la pagina della campagna mostra "Uscita della newsletter X" con i pulsanti "Approva" e "Togli l'approvazione".

**Interfaces:**
- `schedule`:
  - `{ every: 'week', weekday, time, lists, segments, prepareDaysBefore: 1..14 = 3 }`;
  - `{ every: 'month', nth: 1..4 | 'last', weekday, time, ... }`;
  - `{ every: 'month', day: 1..28, time, ... }`.
- `nextIssueAt(schedule, after): Date`, in ora di Roma.
- `prepareIssues(now)`: `prepareDaysBefore` giorni prima dell'uscita crea una **campagna** con `automation_id`, stato `draft`, `scheduled_at` = ora dell'uscita e il contenuto copiato dall'ultima uscita (o dal modello, la prima volta). Avvisa con una notifica chi ha `campaigns.edit` e `automations.send`.
- `approveIssueFor(ctx, campaignId)`, che richiede `automations.send`: passa dal **riepilogo obbligatorio** della tappa 4 (token firmato) e porta la campagna a `scheduled` con `approved_by` e `approved_at`. Modificare un'uscita approvata la riporta a `draft` (Review Focus 7).
- All'ora stabilita, un'uscita ancora `draft` diventa `skipped`, con `send_error` "Non approvata in tempo" e una notifica. Un'uscita `scheduled` parte con il meccanismo della tappa 4.

- [ ] **Step 1: Test che falliscono:**
  - `nextIssueAt`: "primo lunedì del mese alle 10" dopo il 2 marzo 2026 → 6 aprile 2026, 08:00 UTC (ora legale); "ultimo venerdì" di febbraio 2027; "giorno 28" ogni mese;
  - la bozza nasce 3 giorni prima, una volta sola anche con due giri del worker, e copia l'ultima uscita;
  - non approvata → saltata con notifica; approvata → parte; approvata, modificata e non riapprovata → saltata;
  - chi ha solo `automations.edit` non approva, né dal servizio né dal database.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implementa.**
- [ ] **Step 4:** PASS.
- [ ] **Step 5: Commit**: `feat: newsletter a cadenza fissa con approvazione`

---

### Task 8: Notifiche nel CRM e "avvisa un collega"

**Files:**
- Create:
  - `src/features/notifications/service.ts` e `actions.ts`;
  - `src/components/layout/notifications-bell.tsx`: campanella nella barra in alto, con il numero di quelle non lette;
  - test: `tests/integration/notifications.test.ts`.
- Modify:
  - il motore (passo `notify`);
  - "Da fare oggi" nella pagina iniziale, che mostra le notifiche non lette di oggi;
  - `src/features/email/system-emails.ts`: email di avviso al collega (`kind = 'system'`).

**Interfaces:**
- `notify(tx, { accountId, userIds, title, body, href, contactId })`: scrive una notifica per ogni utente e accoda un'email `system` al suo indirizzo. Il testo viene dal passo, con i campi automatici della persona, per esempio "Chiama {{nome}}: è un cliente VIP che non torna da 90 giorni".
- Destinatari risolti quando il passo gira: utenti scelti, oppure "il titolare", oppure "chi può inviare le campagne". Un utente non più membro si salta.
- Se il collega non può vedere i contatti, la notifica non mostra nome e link della persona [scelta di Claude].
- `listNotificationsFor(ctx)`, `markReadFor(ctx, ids)`.

- [ ] **Step 1: Test che falliscono**: il passo crea la notifica e l'email per il collega giusto; un utente di un'altra attività non la vede; un collega senza `contacts.view` riceve il testo senza nome né link; "segna come letta" vale solo per le proprie.
- [ ] **Step 2–4:** FAIL → implementa → PASS.
- [ ] **Step 5: Commit**: `feat: notifiche nel CRM e passo "avvisa un collega"`

---

### Task 9: Elenco, nuova automazione da modello

**Files:**
- Create:
  - `src/app/(app)/automazioni/page.tsx`: elenco;
  - `src/app/(app)/automazioni/nuova/page.tsx`: scelta del tipo e del modello;
  - `src/features/automations/service.ts` e `actions.ts`: crea, duplica, rinomina, cancella;
  - test: `tests/integration/automations-service.test.ts`.

**Interfaces:**
- L'elenco mostra nome, tipo, stato (con un'etichetta colorata dai token), persone dentro ora, entrate negli ultimi 30 giorni e ultima email partita. `EmptyState` con "Parti da un modello".
- Una nuova automazione si crea da un modello, che copia passi ed email, oppure "da zero". Nasce sempre `draft`.
- Cancellare richiede `automations.delete` e un'automazione spenta o in bozza. Le email già mandate restano nei report.

- [ ] **Step 1–4:** test del servizio (permessi, modello copiato per intero con email proprie, cancellazione vietata se accesa) → implementa → PASS.
- [ ] **Step 5: Commit**: `feat: elenco delle automazioni e creazione dai modelli`

---

### Task 10: Lo schema a passi

**Files:**
- Create:
  - `src/app/(app)/automazioni/[id]/page.tsx`;
  - `src/features/automations/ui/flow.tsx`: schema verticale;
  - `src/features/automations/ui/step-editor.tsx`: pannello di modifica di un passo;
  - `src/features/automations/ui/trigger-editor.tsx`.
- Modify: l'editor a blocchi della tappa 4, riusato per le email dell'automazione con "Manda una prova a me".

**Interfaces:**
- Lo schema si legge dall'alto in basso:
  - in cima, la **partenza** scritta a parole con `describeTrigger`;
  - poi un passo sotto l'altro, con un pulsante "+" tra due passi per aggiungerne uno;
  - i due rami del "se… allora…" affiancati, che sul telefono diventano uno sotto l'altro con le etichette "Sì" e "No".
- Ogni passo mostra la sua frase (`describeStep`) e, se l'automazione è accesa, quante persone ci sono sopra in questo momento.
- Gli errori di `validateAutomation` compaiono sul passo che li causa.
- Salvataggio esplicito ("Salva le modifiche"). Con un'automazione accesa, prima di salvare una finestra dice cosa succede: "Le modifiche valgono per i passi che le persone non hanno ancora fatto. 12 persone stanno aspettando un passo che hai tolto: passeranno al successivo".
- Sul telefono lo schema si consulta e si può mettere in pausa; la modifica dei passi è per il computer [scelta di Claude], con un messaggio che lo dice.

- [ ] **Step 1:** e2e `tests/e2e/automations-flow.spec.ts`: dal modello "benvenuto" cambia l'attesa da 3 a 5 giorni, aggiungi un ramo "se ha cliccato", aggiungi un passo etichetta nel ramo Sì, salva, ricarica e trova tutto. Con un ruolo senza `contacts.edit` il passo etichetta non compare tra quelli aggiungibili.
- [ ] **Step 2–4:** FAIL → implementa → PASS, su computer e telefono.
- [ ] **Step 5: Commit**: `feat: schema a passi delle automazioni`

---

### Task 11: Riepilogo, accendi, pausa, spegni

**Files:**
- Create: `src/features/automations/activate.ts`; test: `tests/integration/automation-activate.test.ts`.
- Modify: la pagina dell'automazione.

**Interfaces:**
- `activationSummaryFor(ctx, id)`, che richiede `automations.send`, dice:
  - **quante persone entrerebbero oggi**: chi compie gli anni oggi, chi è a 60 giorni dall'ultimo ordine, ecc. Per le partenze a evento e a segmento la risposta è "nessuna: entreranno da adesso in poi";
  - **quante sono escluse e perché**: senza consenso, senza email, disiscritte dalla lista, nel cestino;
  - quante persone **supererebbero il consiglio settimanale** con le email di questa automazione (solo un avviso);
  - le **email al mese stimate**, dagli ultimi 90 giorni di segnali e di date [scelta di Claude], per i limiti dei piani della tappa 8;
  - un token firmato con l'impronta di partenza, passi ed email, valido 30 minuti, come il riepilogo delle campagne.
- `activateFor(ctx, id, token)`: accende solo se lo schema non è cambiato dal riepilogo. Rifà `validateAutomation`, controlla il tetto di 20 automazioni accese e scrive nel registro delle attività.
- `pauseFor`, `resumeFor`, `turnOffFor`: richiedono `send` e lasciano traccia nel registro. Spegnere chiede conferma con il numero delle persone che usciranno.

- [ ] **Step 1: Test che falliscono:**
  - il riepilogo del compleanno conta le persone giuste ed elenca le escluse con il motivo;
  - accendere con un token di uno schema cambiato è rifiutato;
  - la 21ª automazione accesa è rifiutata con un messaggio chiaro;
  - pausa e spegnimento si comportano come nei Global Constraints;
  - permessi: `edit` senza `send` non accende né spegne (Review Focus 6).
- [ ] **Step 2–4:** FAIL → implementa → PASS.
- [ ] **Step 5: Commit**: `feat: riepilogo e accensione delle automazioni`

---

### Task 12: Risultati

**Files:**
- Create: `src/features/automations/report.ts`; la scheda "Risultati" nella pagina dell'automazione; test: `tests/integration/automation-report.test.ts`.
- Modify:
  - `src/features/campaigns/report.ts`: `attributedSales` accetta anche le email di automazione, con la stessa regola dei 7 giorni dall'ultimo clic e un solo ordine attribuito una volta sola;
  - la scheda del contatto: nella sezione Email compare "Automazioni in corso", con il pulsante "Togli da questa automazione" (richiede `automations.send`).

**Interfaces:**
- `automationReport(tx, accountId, id, role, period)` restituisce:
  - persone entrate, in corso e arrivate alla fine;
  - uscite, con il motivo;
  - per ogni email: inviate, clic, tasso di clic, disiscrizioni, saltate con il motivo;
  - vendite generate, solo con `orders.view`;
  - un andamento per settimana.
- Ogni numero apre l'elenco delle persone, come nei risultati delle campagne della tappa 4, con "Crea un segmento con queste persone".

- [ ] **Step 1–4:** test: i numeri coincidono con le righe; le vendite non si vedono senza `orders.view`; un ordine dopo il clic su una campagna e su un'automazione si attribuisce solo all'ultima cliccata → implementa → PASS.
- [ ] **Step 5: Commit**: `feat: risultati delle automazioni`

---

### Task 13: Privacy, unione, cestino e disiscrizione

**Files:**
- Modify:
  - `src/features/gdpr/*`: oblio ed export della persona;
  - `src/features/contacts/merge*`: unione;
  - cestino;
  - `src/features/email/unsubscribe.ts`.
- Test: `tests/integration/automation-privacy.test.ts`; aggiornare `hidden-everywhere.test.ts`.

**Interfaces:**
- **Oblio:** cancella iscrizioni, passi fatti, segnali e notifiche che nominano la persona.
- **Export della persona:** include "Automazioni" (nome, entrata, stato), solo per chi ha `automations.view`.
- **Unione:** per ogni automazione resta l'iscrizione più avanti. I passi fatti dell'altra si spostano, così nessun passo si ripete. Vince sempre l'uscita per disiscrizione.
- **Cestino:** chi va nel cestino esce dalle automazioni (`exited`, "nel cestino"). Se viene ripristinato non rientra da solo.
- **Disiscrizione con un clic** da un'email di automazione: oltre a togliere consenso o lista, fa uscire la persona da tutte le automazioni dell'attività (`exited`, "disiscritta").

- [ ] **Step 1–4:** test per ognuno dei casi del Review Focus 8 e del 5 (seconda parte) → implementa → PASS.
- [ ] **Step 5: Commit**: `feat: automazioni rispettose di oblio, unione, cestino e disiscrizione`

---

### Task 14: Menu, ricerca, ruoli e guida

**Files:**
- Modify:
  - `src/features/accounts/modules.ts`: voce "Automazioni" (`/automazioni`) nel gruppo Marketing, con il modulo `campaigns` e `automations.view`;
  - ricerca rapida (Ctrl K): trova le automazioni per nome e propone l'azione "nuova automazione";
  - editor dei ruoli: la parte "Automazioni" diventa attiva, con la spiegazione di "Inviare o accendere";
  - `docs/` e la guida nell'app: una pagina "Come funzionano le automazioni", in parole semplici.
- Test: `modules.test.ts`, `search.test.ts`, `permissions-services.test.ts`.

- [ ] **Step 1–4:** test: il menu mostra "Automazioni" solo con il modulo e il permesso; la ricerca rispetta i permessi → implementa → PASS.
- [ ] **Step 5: Commit**: `feat: automazioni nel menu, nella ricerca e nei ruoli`

---

### Task 15: Accessibilità, percorsi completi e chiusura

**Files:**
- Create: `tests/e2e/automations.spec.ts`.
- Modify: `PROGETTO.md`, `STATO.md`, `docs/superpowers/plans/2026-10-17-roadmap.md`, `CLAUDE.md` (fase attuale); registro della tappa 5.

- [ ] **Step 1: Percorsi completi** (e2e, con il worker dentro il server e il tempo spostato dai test):
  1. Il titolare crea "Auguri di compleanno" dal modello, lo accende dal riepilogo, e il giorno del compleanno di una persona di prova la sua email arriva in Mailpit con il regalo giusto.
  2. Il benvenuto: iscrizione dal modulo del sito con doppio consenso, poi tre email nei giorni giusti, poi la persona arriva alla fine.
  3. Newsletter: la bozza compare tra le campagne con la notifica, viene approvata dal riepilogo e parte all'ora stabilita.
  4. Il ruolo Marketing senza `send` prepara un'automazione ma non la accende; il Titolare la accende.
  5. Una persona si disiscrive dalla prima email del benvenuto e non riceve le altre.
- [ ] **Step 2:** `npx playwright test a11y` a 0 problemi, sulle pagine nuove e in tutti e due i temi.
- [ ] **Step 3:** tutte le suite: `npm run test`, `npm run test:int`, `npm run test:e2e`, `npm run typecheck`, `npm run lint`, `npm run build`.
- [ ] **Step 4:** revisione finale indipendente con il Review Focus; correzioni con test.
- [ ] **Step 5:** aggiorna i documenti di progetto e la scheda per la Regia. Commit: `docs: tappa 5 completata`.

---

## Scelte di Claude da controllare

1. **Segnali con i trigger del database** invece di chiamate nei servizi: coprono ogni strada (cassa, sito, import, operazioni di massa) ma sono un pezzo in SQL in più da mantenere.
2. **In pausa i segnali non fanno entrare nessuno:** alla ripresa non arrivano email "arretrate". L'alternativa è far entrare anche chi è arrivato durante la pausa.
3. **All'accensione di un'automazione a segmento entrano solo i nuovi**, non chi è già nel segmento. Altrimenti accendere "ci manchi" su un segmento grande manderebbe centinaia di email in un giorno.
4. **Le automazioni stanno nel modulo "Email e campagne"**, senza un interruttore a parte.
5. **Ogni email di automazione è promozionale** (design §6.5, "nel dubbio"), anche il premio sbloccato.
6. **Lo schema si modifica solo dal computer**; dal telefono si consulta e si mette in pausa.
7. **Limiti tecnici:** 30 passi, rami a 2 livelli, 20 automazioni accese per attività.
8. **Controllo giornaliero alle 6:00** di Roma; le email partono poi dalle 8:00 per la fascia oraria.
9. ~~Tetto settimanale obbligatorio~~ → **deciso da Simone il 2026-11-27:** è un consiglio con avvisi nei riepiloghi, non un limite. Confermate anche le scelte 2 (pausa senza arretrati) e 3 (all'accensione su un segmento entrano solo i nuovi).

## Rimandato ad altre tappe

- **Partenze per le trattative** (preventivo senza risposta, trattativa ferma) e il modello "promemoria preventivo": tappa 7, quando c'è il modulo Vendite. Il tipo esiste già e qui è rifiutato.
- **Report e dashboard "Campagne e automazioni"**: tappa 6.
- **Limiti di email del piano e automazioni per piano** (Base o Pro): tappa 8. Il riepilogo prepara già la stima delle email al mese.
- **Automazioni scritte a parole con l'IA** e **bozza della newsletter proposta dall'IA**: tappa 9.
- **Automazioni verso sistemi esterni** (webhook): non-obiettivo del design.
- **SMS e WhatsApp:** fuori dalla prima versione.
