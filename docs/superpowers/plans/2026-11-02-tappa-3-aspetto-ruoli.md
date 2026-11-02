# Tappa 3 — Nuovo aspetto e ruoli: piano di sviluppo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Il CRM prende l'aspetto "Studio" su tutte le schermate:
- tema Scuro, Chiaro o Automatico, salvato nel profilo di ogni utente;
- menu raggruppato con icone e scritte;
- barra "Cerca o scrivi un'azione";
- pagina iniziale a plancia.

Le attività passano dai due ruoli fissi a **ruoli pronti e personalizzati con permessi per parte del CRM**, controllati sul server, nel database e nell'interfaccia: quello che un ruolo non può vedere è nascosto ovunque.

**Architecture:** Stesse fondamenta delle tappe 1 e 2: Next.js 16, Drizzle, Supabase con RLS, servizi `*For(ctx)` dietro server action sottili.

**Permessi.**
- Un catalogo in codice (`src/features/members/permissions.ts`) definisce le **parti** e le **azioni**.
- Una tabella `roles` per account contiene i ruoli pronti e personalizzati; ogni ruolo ha `permissions jsonb`, cioè le azioni ammesse per ogni parte.
- `memberships.role_id` sostituisce `memberships.role`.
- Nel database la funzione `public.permitted_account_ids(area, action)` sostituisce `owner_account_ids()` nelle regole RLS che oggi sono "solo titolare".
- Nel codice `ServiceCtx.role` diventa un oggetto `RoleGrant` caricato dal database a ogni richiesta.

**Aspetto.**
- I colori Studio sono variabili CSS in `globals.css`, mappate sulle variabili di shadcn che i componenti usano già.
- La preferenza del tema sta in una tabella `user_preferences` e si sincronizza con `next-themes`.

**Tech Stack:** come le tappe 1 e 2. In più:
- **Onest** tramite `next/font/google`;
- **`@axe-core/playwright`** (solo per i test) per il controllo automatico di accessibilità e contrasto.

Nessuna libreria di grafici in questa tappa: la plancia usa un piccolo grafico a barre in SVG fatto in casa. La libreria per i report si sceglie nella tappa 6.

**Spec:** [`docs/superpowers/specs/2026-11-02-aspetto-ruoli-email-automazioni-report-design.md`](../specs/2026-11-02-aspetto-ruoli-email-automazioni-report-design.md), che aggiorna il design principale [`2026-10-17-crm-design.md`](../specs/2026-10-17-crm-design.md). Questa tappa copre la riga "3. Nuovo aspetto e ruoli" di §8: §3 (Studio) e §4 (ruoli e permessi) per le parti del CRM che esistono già. Bozza approvata: [`2026-11-02-bozza-aspetto-studio.html`](../specs/2026-11-02-bozza-aspetto-studio.html). Decisioni delle tappe precedenti: registri [tappa 1](2026-10-17-tappa-1-registro-esecuzione.md) e [tappa 2](2026-10-18-tappa-2-registro-esecuzione.md).

## Global Constraints

Valgono tutti i Global Constraints delle tappe 1 e 2. In più:

- **Colori Studio** (design §3.2), definiti **solo** in `src/app/globals.css`, mai scritti a mano nei componenti:

  | Ruolo | Scuro | Chiaro |
  |---|---|---|
  | Sfondo | `#17152b` | `#f5f4fa` |
  | Superfici | `#211e3b` | `#ffffff` |
  | Bordi | `#2f2b52` | `#e4e1f0` |
  | Principale | `#b9a7ff` | `#5b45d6` |
  | Positivo | `#6fe3c1` | `#0b8a69` |
  | Testo | `#eeeaf7` | `#1d1a33` |
  | Testo secondario | `#9a94bd` | `#625d80` |

  Errore e avviso li sceglie chi esegue, coerenti con la tavolozza. Ogni coppia testo/sfondo deve avere contrasto **WCAG AA**: 4,5:1 per il testo normale, 3:1 per il testo grande e per i bordi dei campi.
- **Carattere:** Onest per tutto (titoli e testo), tramite `next/font/google`, al posto di Geist.
- **Tema predefinito per i nuovi utenti: Scuro**. È l'identità di Studio scelta da Simone; ognuno lo cambia dal selettore.
- **Parti del catalogo dei permessi** (`AREAS`, in quest'ordine): `contacts` (Contatti e aziende), `segments` (Segmenti), `orders` (Ordini), `loyalty_desk` (Fedeltà: cassa e punti), `loyalty_rules` (Fedeltà: regole e premi), `campaigns` (Email e campagne), `lists` (Mailing list), `automations` (Automazioni), `reports` (Report e dashboard), `sites` (Siti collegati e moduli), `settings` (Impostazioni).
- **Azioni** (`ACTIONS`): `view` (vedere), `edit` (creare e modificare), `delete` (cancellare), `export` (esportare), `send` (inviare o accendere).
- **Azioni ammesse per parte** (le altre non compaiono nella griglia e non si possono salvare):
  - `contacts`, `segments`, `lists`, `reports`: view, edit, delete, export;
  - `orders`: view, edit, export;
  - `loyalty_desk`, `loyalty_rules`, `sites`: view, edit;
  - `campaigns`: view, edit, delete, export, send;
  - `automations`: view, edit, delete, send;
  - `settings`: view, edit, export.
- **Solo per il Titolare, fuori dalla griglia:** utenti e ruoli, diritto all'oblio, abbonamento (che arriverà nella tappa 8).
- **Ruoli pronti** (`PRESETS`, chiave → nome):
  - `titolare` → Titolare: tutto più le azioni solo del titolare; non si modifica e non si cancella.
  - `responsabile` → Responsabile: ogni azione ammessa di ogni parte.
  - `collaboratore` → Collaboratore. **Identico a oggi**:
    - contacts view+edit;
    - segments view+edit+delete;
    - orders view+edit;
    - loyalty_desk view+edit;
    - loyalty_rules view;
    - campaigns view+edit+delete+send;
    - lists view+edit+delete;
    - automations view+edit;
    - reports view;
    - sites view;
    - settings view.
  - `cassa` → Cassa / banco: contacts view+edit, orders view+edit, loyalty_desk view+edit.
  - `marketing` → Marketing:
    - contacts view+edit+export;
    - segments, lists, reports: tutto;
    - campaigns, automations: tutto.
  - `sola_lettura` → Solo lettura: `view` su ogni parte.
- **Come i permessi vecchi diventano nuovi** (vale per i servizi):
  - `export` diventa `export` della parte esportata. L'export completo dell'account usa `settings.export`.
  - `bulk_delete` diventa `delete` della parte. La **singola** eliminazione nel cestino resta `edit`, come oggi per i collaboratori.
  - `manage_settings` diventa:
    - `settings.edit` per parti del CRM, campi, etichette e registro;
    - `loyalty_rules.edit` per regole, premi e correzione dei punti;
    - `sites.edit` per chiavi e moduli.
  - `manage_members` ed `erase_person` restano **solo del Titolare**.
- **Nascosto ovunque** (design §4.3): se un ruolo non ha `view` su una parte, quella parte e i suoi dati non compaiono in:
  - menu, pagine, ricerca, azioni;
  - riquadri e cronologia delle schede;
  - campi dei filtri;
  - numeri della plancia;
  - export.

  Una pagina di una parte non visibile risponde con la pagina "Non hai accesso" (`src/app/(app)/accesso-negato`), mai con dati vuoti.
- **I permessi si leggono dal database a ogni richiesta** (`getAppContext`). Non si salvano in cookie o sessione, così un cambio di ruolo vale dalla richiesta successiva.
- **Il database rifiuta da solo** ciò che un ruolo non può fare, nelle tabelle elencate nel Task 5. L'interfaccia nasconde, il servizio controlla, la regola RLS chiude.

## Review Focus

1. **Ruolo personalizzato senza `orders.view`.** Non vede ordini, spesa, livelli o vendite in nessun punto:
   - scheda del contatto e cronologia;
   - campi dei filtri e segmenti salvati che li usano;
   - ricerca, plancia ed export;

   e il database restituisce zero righe se interrogato direttamente. → test nei Task 5 e 6.
2. **Cambio di ruolo mentre l'utente è collegato:** vale dalla richiesta successiva, senza uscire e rientrare. → test nel Task 3.
3. **L'ultimo titolare:** non si può togliere né cambiare di ruolo. Il ruolo Titolare non si modifica né si cancella. Un ruolo assegnato a qualcuno non si cancella. → test nel Task 7.
4. **Stessa persona in due attività con ruoli diversi:** i permessi seguono l'attività aperta; cambiare attività cambia menu e permessi. → test nel Task 3.
5. **Collaboratori di prima della migrazione:** dopo la migrazione possono fare esattamente le stesse cose: niente export, niente eliminazioni di massa, impostazioni in sola lettura. → test nel Task 4; tutta la suite esistente deve restare verde.
6. **Tema:**
   - la scelta salvata si ritrova su un altro browser dopo l'accesso;
   - "Automatico" segue il sistema;
   - al caricamento non lampeggia il tema sbagliato.

   → test nel Task 2.
7. **Leggibilità:** nessuna violazione di contrasto (axe) sulle pagine principali, in tutti e due i temi, a 1280 e a 375 px. → test nel Task 13.

## Rimandato ad altre tappe

- Permessi delle parti che ancora non esistono (campagne, liste, automazioni, report): il catalogo e la griglia li hanno già, il controllo nei servizi arriva con le tappe 4, 5 e 6.
- Dashboard personalizzabile in pagina iniziale e grafici del creatore di report: tappa 6. Qui la plancia è fissa, con i numeri che esistono già.
- Nome e logo del CRM: restano provvisori ("CRM"); colori e carattere stanno in un solo posto per cambiarli dopo.

---

### Task 1: Colori e carattere Studio

**Files:**
- Modify: `src/app/globals.css` (variabili `:root` = chiaro, `.dark` = scuro, mappate sulle variabili shadcn esistenti; nuove `--success`, `--warning` e i loro `-foreground`; `--chart-1..5` dalla tavolozza), `src/app/layout.tsx` (Onest al posto di Geist, variabile `--font-sans`)
- Create: `src/lib/contrast.ts`, `src/lib/contrast.test.ts`, `src/app/theme-tokens.test.ts`

**Interfaces:**
- Produces:
  - `contrastRatio(foregroundHex: string, backgroundHex: string): number` (formula WCAG 2.x della luminanza relativa);
  - classi Tailwind `bg-success`, `text-success-foreground`, `bg-warning`, `text-warning-foreground` usabili nei componenti;
  - `--radius` invariato.

- [ ] **Step 1: Test che falliscono**
  - `contrast.test.ts`: `contrastRatio('#000000', '#ffffff')` = 21 (±0,01); `contrastRatio('#777777', '#ffffff')` ≈ 4,48.
  - `theme-tokens.test.ts` legge `globals.css`, estrae i valori esadecimali di `:root` e `.dark` e controlla con `contrastRatio`, in **tutti e due** i temi:
    - `foreground`/`background` ≥ 4,5;
    - `muted-foreground`/`background` ≥ 4,5;
    - `muted-foreground`/`card` ≥ 4,5;
    - `primary-foreground`/`primary` ≥ 4,5;
    - `destructive`/`background` ≥ 4,5;
    - `success`/`card` ≥ 3;
    - `border`/`card` ≥ 1,3 (solo decorativo);
    - `input`/`card` ≥ 3.

    Per questo test i valori delle variabili usate devono essere esadecimali.
- [ ] **Step 2: Verifica che falliscano** — `npm run test -- contrast theme-tokens` → FAIL (`contrast.ts` non esiste; i valori sono `oklch`).
- [ ] **Step 3: Implementa.** Se il colore principale chiaro `#5b45d6` non raggiunge 4,5 con il suo testo, il testo sopra è `#ffffff`. Se una coppia della tabella non passa, scurisci o schiarisci il valore minimo indispensabile e scrivi un Ruling.
- [ ] **Step 4: Verifica** — `npm run test -- contrast theme-tokens` → PASS; `npm run typecheck && npm run build` → OK.
- [ ] **Step 5: Commit** — `git commit -m "feat: colori e carattere Studio"`

---

### Task 2: Tema salvato nel profilo

**Files:**
- Create:
  - `src/db/schema/preferences.ts` (`user_preferences`);
  - migrazione generata più la migrazione custom delle grant;
  - `src/features/preferences/{service.ts,actions.ts}`;
  - `src/components/app-shell/theme-sync.tsx`;
  - `src/components/app-shell/theme-switch.tsx`;
  - `tests/integration/preferences.test.ts`;
  - `tests/e2e/theme.spec.ts`.
- Modify:
  - `src/components/theme-provider.tsx` (`defaultTheme="dark"`, `enableSystem`, `attribute="class"`);
  - `src/app/(app)/layout.tsx` (legge la preferenza e monta `ThemeSync`);
  - `src/components/app-shell/user-menu.tsx` (toglie le tre voci del tema: ora il tema sta nel selettore del menu laterale, Task 8).

**Interfaces:**
- Produces:
  - tabella `user_preferences`, con colonne:
    - `user_id uuid pk references auth.users on delete cascade`;
    - `theme text not null default 'dark' check (theme in ('dark','light','system'))`;
    - `nav_collapsed boolean not null default false`;
    - `updated_at`.

    RLS: select, insert e update solo dove `user_id = auth.uid()`. **Non ha `account_id`**: è dell'utente, non di un'attività (Ruling previsto).
  - `type ThemeChoice = 'dark' | 'light' | 'system'`;
  - `getPreferences(tx, userId): Promise<{ theme: ThemeChoice; navCollapsed: boolean }>` (valori predefiniti se la riga non c'è);
  - `savePreferencesFor(ctx: { userId: string }, patch: Partial<{ theme: ThemeChoice; navCollapsed: boolean }>): Promise<ActionResult<null>>` (crea o aggiorna);
  - server action `savePreferences(patch)`;
  - `<ThemeSync saved={ThemeChoice} />`: al primo caricamento, se il tema di `next-themes` è diverso da quello salvato, applica quello salvato;
  - `<ThemeSwitch />`: tre pulsanti "Scuro", "Chiaro", "Automatico" con `aria-pressed`; a ogni scelta chiama `setTheme` e `savePreferences`.

- [ ] **Step 1: Test che falliscono**
  - Integrazione:
    - `getPreferences` di un utente nuovo → `{ theme: 'dark', navCollapsed: false }`;
    - dopo `savePreferencesFor({ theme: 'light' })` → `light`;
    - l'utente B non legge né scrive la riga dell'utente A (`withUserDb` di B → 0 righe, update che non tocca nulla);
    - un valore fuori elenco → `invalid`.
  - E2E (desktop):
    - il titolare sceglie "Chiaro";
    - in un **nuovo contesto del browser** (localStorage vuoto) rientra: `html` non ha la classe `dark` e "Chiaro" è premuto;
    - poi sceglie "Automatico" con `colorScheme: 'dark'` emulato: `html` ha la classe `dark`.
- [ ] **Step 2: Verifica che falliscano** — `npm run test:int -- preferences && npx playwright test theme --project=desktop` → FAIL
- [ ] **Step 3: Implementa** (la sincronizzazione non deve far lampeggiare: `next-themes` applica subito il valore locale e `ThemeSync` corregge solo se diverso).
- [ ] **Step 4: Verifica** — stessi comandi → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: tema scuro, chiaro o automatico salvato nel profilo"`

---

### Task 3: Ruoli: catalogo, tabella e migrazione

**Files:**
- Modify:
  - `src/features/members/permissions.ts` (riscritto);
  - `src/db/schema/accounts.ts` (`roles`; `memberships.role_id` al posto di `role`);
  - `src/lib/context.ts` (`resolveAccount` e `getAppContext` caricano il ruolo);
  - `src/lib/service-ctx.ts`;
  - `tests/integration/helpers.ts`;
  - `tests/e2e/seed.ts`;
  - `tests/e2e/fixtures.ts`;
  - ogni test che costruisce un `ServiceCtx` (circa 32 file, sostituzione meccanica).
- Create:
  - migrazioni (generata; custom per trigger, funzioni e dati);
  - `src/features/members/permissions.test.ts` (riscritto);
  - `tests/integration/roles.test.ts`.

**Interfaces:**
- Produces (in `permissions.ts`, senza `server-only`, usabile anche nel browser):
  - `AREAS`, `ACTIONS`, `ALLOWED: Record<Area, Action[]>`, `AREA_LABEL`, `ACTION_LABEL` (valori nei Global Constraints);
  - `type PermissionSet = Partial<Record<Area, Action[]>>`;
  - `type PresetKey = 'titolare' | 'responsabile' | 'collaboratore' | 'cassa' | 'marketing' | 'sola_lettura'`;
  - `PRESETS: Record<PresetKey, { name: string; permissions: PermissionSet }>`;
  - `type RoleGrant = { roleId: string | null; name: string; preset: PresetKey | null; owner: boolean; permissions: PermissionSet }`;
  - `can(role: RoleGrant, area: Area, action: Action): boolean` (`owner` → sempre `true`);
  - `requirePermission(ctx: { role: RoleGrant }, area: Area, action: Action): ActionResult<never> | null`, con il messaggio "Il tuo ruolo non permette questa azione";
  - `requireOwner(ctx): ActionResult<never> | null`, con il messaggio "Questa azione è riservata al titolare";
  - `cleanPermissions(p: unknown): PermissionSet`: tiene solo parti e azioni ammesse e aggiunge `view` se una parte ha altre azioni;
  - `grantFor(preset: PresetKey, roleId?: string): RoleGrant` (usata dai test).
- Database:
  - tabella `roles(id, account_id, name, preset text null, permissions jsonb not null, created_at)`, unica `(account_id, lower(name))`;
  - `memberships.role_id uuid not null references roles(id)` (on delete restrict);
  - trigger dopo l'insert in `accounts` che crea i 6 ruoli pronti;
  - migrazione dei dati: per ogni account esistente crea i ruoli pronti; `owner` → `titolare`, `collaborator` → `collaboratore`; poi elimina `memberships.role`;
  - `public.owner_account_ids()` legge `roles.preset = 'titolare'`;
  - nuova `public.permitted_account_ids(area text, action text) returns setof uuid`:
    - è `security definer stable`, come le funzioni esistenti;
    - restituisce gli account dove l'utente è titolare **oppure** il suo ruolo contiene `action` in `permissions -> area`.
  - RLS di `roles`: select per i membri, scrittura solo dove `owner_account_ids()`.
- `ServiceCtx = { userId: string; accountId: string; role: RoleGrant }`; `AppContext.role: RoleGrant`.
- Helper di test:
  - `memberWithRole(accountId, userId, preset)` (integrazione);
  - `addMembership(accountId, userId, preset)` (e2e, la firma accetta le chiavi dei ruoli pronti);
  - `createTestAccount` e `createAccount` usano il ruolo `titolare` creato dal trigger.

- [ ] **Step 1: Test che falliscono**
  - Unit, in `permissions.test.ts`:
    - `can(grantFor('cassa'), 'orders', 'edit')` → true;
    - `can(grantFor('cassa'), 'reports', 'view')` → false;
    - `can(grantFor('titolare'), 'automations', 'send')` → true;
    - `cleanPermissions({ orders: ['delete', 'edit'], bogus: ['view'] })` → `{ orders: ['view', 'edit'] }`;
    - ogni preset contiene solo azioni ammesse;
    - `collaboratore` uguale alla tabella dei Global Constraints.
  - Integrazione, in `roles.test.ts`:
    - un account nuovo ha esattamente i 6 ruoli pronti;
    - `permitted_account_ids('orders','view')` per un utente `marketing` → nessun account;
    - per un utente `cassa` → il suo account;
    - Review Focus 2: cambiare il `role_id` di un membro con `adminDb` cambia il risultato della richiesta successiva di `getAppContext`/`resolveAccount`;
    - Review Focus 4: utente titolare in A e cassa in B → `resolveAccount` dà ruoli diversi.
- [ ] **Step 2: Verifica che falliscano** — `npm run test -- permissions && npm run test:int -- roles` → FAIL
- [ ] **Step 3: Implementa.** Cambia schema, migrazioni, contesto e helper. Poi sostituisci nei test i `role: 'owner'`/`'collaborator'` con `grantFor('titolare')`/`grantFor('collaboratore')`. **In questo task i servizi chiamano ancora i controlli vecchi tramite uno strato di compatibilità:** `can(role, oldPermission)` mappa `owner` → `role.owner`, e il Task 4 lo toglie.
- [ ] **Step 4: Verifica** — `npm run test && npm run test:int && npx playwright test critical-paths` → PASS (tutta la suite di integrazione deve restare verde).
- [ ] **Step 5: Commit** — `git commit -m "feat: ruoli con permessi nel database"`

---

### Task 4: Permessi nei servizi

**Files:**
- Modify:
  - ogni servizio che oggi chiama `requirePermission` o confronta `role === 'owner'`: export, bulk-ops, custom-fields, tags, accounts (parti), loyalty (programma, premi, correzione punti, compleanno con `force`), sites (chiavi, moduli), members, gdpr/erase, search/actions-registry;
  - i servizi di ordini, cassa e segmenti, che finora non controllavano permessi.
- Create: `tests/integration/permissions-services.test.ts`

**Interfaces:**
- Consumes: `requirePermission(ctx, area, action)`, `requireOwner(ctx)` (Task 3).
- Produces:
  - ogni servizio `*For` che legge o scrive una parte controlla l'azione giusta, secondo la tabella dei Global Constraints;
  - in più, controlli che oggi mancano:
    - creare o modificare un contatto → `contacts.edit`;
    - creare un ordine → `orders.edit`;
    - operazioni della cassa → `loyalty_desk.edit`;
    - salvare un segmento → `segments.edit`;
    - cancellare un segmento → `segments.delete`;
  - lo strato di compatibilità del Task 3 sparisce: `Permission` vecchio non esiste più.

- [ ] **Step 1: Test che falliscono**, uno per riga, con l'utente di ogni ruolo pronto:
  - `cassa`: crea un ordine → ok; esporta contatti → forbidden; salva un segmento → forbidden; cambia le regole fedeltà → forbidden.
  - `marketing`: esporta contatti → ok; crea un ordine → forbidden; usa la cassa → forbidden.
  - `sola_lettura`: crea un contatto → forbidden.
  - `responsabile`: gestisce le chiavi dei siti → ok; invita un utente → forbidden (solo titolare); oblio → forbidden.
  - `collaboratore` (Review Focus 5): elimina un contatto singolo → ok; elimina 2 contatti → forbidden; esporta → forbidden; cambia un'etichetta nelle impostazioni → forbidden.
- [ ] **Step 2: Verifica che falliscano** — `npm run test:int -- permissions-services` → FAIL
- [ ] **Step 3: Implementa**
- [ ] **Step 4: Verifica** — `npm run test:int && npm run test` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: permessi controllati in ogni servizio"`

---

### Task 5: Permessi nel database

**Files:**
- Modify:
  - `src/db/schema/_policies.ts`: nuovo `permissionWritePolicies(table, accountId, area, action = 'edit')`, che sostituisce `ownerWritePolicies`; nuovo `permissionReadPolicy(table, accountId, areas)`;
  - schemi di `site_keys`, `forms`, `loyalty_programs`, `loyalty_rewards`, `loyalty_cards`, `loyalty_ledger`, `orders`, `order_lines`, `tags`, `custom_field_defs`, `accounts` (update), `audit_log` (select).
- Create: migrazione generata; `tests/integration/permissions-db.test.ts`

**Interfaces:**
- Regole RLS per `authenticated` (le regole `crm_site` dei siti restano uguali):
  - `site_keys`, `forms`:
    - lettura → membri;
    - scrittura → `sites.edit`.
  - `loyalty_programs`, `loyalty_rewards`:
    - lettura → `loyalty_desk.view` oppure `loyalty_rules.view` oppure `orders.view`, perché un ordine calcola i punti;
    - scrittura → `loyalty_rules.edit`.
  - `loyalty_cards`, `loyalty_ledger`:
    - lettura → `loyalty_desk.view` oppure `orders.view`;
    - scrittura → `loyalty_desk.edit` oppure `orders.edit` (completare un ordine accredita i punti);
    - per il registro restano vietati `UPDATE` (tranne `contact_id`) e `DELETE`.
  - `orders`, `order_lines`:
    - lettura → `orders.view` oppure `loyalty_desk.view`, perché la cassa mostra lo storico;
    - scrittura → `orders.edit` oppure `loyalty_desk.edit` (la cassa registra acquisti).
  - `tags`, `custom_field_defs` (le definizioni): lettura → membri; scrittura → `settings.edit`. Assegnare un'etichetta a un contatto (`entity_tags`) resta `contacts.edit`, con le regole da membro.
  - `accounts`: update → `settings.edit`.
  - `audit_log`: select → `settings.edit`.
  - `memberships`, `roles`, `erasure_log`: invariati (solo titolare).

  Le funzioni usano la forma `account_id in (select public.permitted_account_ids('area','action'))`, come le altre (prestazioni, tappa 1).

- [ ] **Step 1: Test che falliscono** (Review Focus 1), con `withUserDb` di utenti di ruoli diversi:
  - `marketing`:
    - `select` su `orders`, `loyalty_ledger` e `loyalty_cards` → 0 righe, anche se esistono;
    - `insert` in `orders` → errore.
  - `cassa`:
    - `insert` in `loyalty_rewards` → errore;
    - `select` su `orders` → righe.
  - `responsabile`: `update` di `site_keys.revoked_at` → riuscito.
  - `collaboratore`: `insert` in `tags` → errore; `update` di `accounts.modules` → nessuna riga.
  - Tutta la suite `owner-only-rls` della tappa 2 resta verde.
  - Un filtro `orders.total_12m` su 25.000 contatti resta sotto 1 secondo: si riusa il test di velocità della tappa 2.
- [ ] **Step 2: Verifica che falliscano** — `npm run test:int -- permissions-db` → FAIL
- [ ] **Step 3: Implementa**
- [ ] **Step 4: Verifica** — `npm run test:int` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: permessi controllati anche dal database"`

---

### Task 6: Nascosto ovunque

**Files:**
- Modify:
  - `src/features/accounts/modules.ts`: `navItems(modules, role)` mostra solo le parti con `view`;
  - `src/features/segments/{fields.ts,compile.ts,service.ts}`: catalogo dei campi per ruolo; un segmento che usa una parte non visibile non si compila per quel ruolo e mostra "Questo segmento usa dati che il tuo ruolo non vede";
  - `src/features/timeline/service.ts`: `listTimeline` esclude i tipi `order` e `points` senza i permessi;
  - pagine e riquadri: contatto, azienda, ordini, fedeltà, cassa, impostazioni e sottopagine, cestino, importa, esporta.

  Ricerca e azioni per ruolo sono nel Task 9; i numeri della plancia per ruolo nel Task 10.
- Create:
  - `src/app/(app)/accesso-negato/page.tsx`;
  - `src/lib/guard.ts`;
  - `tests/integration/hidden-everywhere.test.ts`;
  - `tests/e2e/roles-visibility.spec.ts`.

**Interfaces:**
- Produces:
  - `guard(ctx: AppContext, area: Area, action: Action = 'view'): void`, che fa `redirect('/accesso-negato')` se non permesso; si chiama in cima a ogni pagina;
  - `visibleKinds(role: RoleGrant): TimelineKind[]`;
  - `fieldCatalog(objectType, defs, role?)`: se `role` manca, il catalogo è completo (lo usano i test e i siti).

- [ ] **Step 1: Test che falliscono**
  - Integrazione, con un utente `marketing` e un contatto con ordini e punti:
    - la cronologia non contiene `order` né `points`;
    - il catalogo non ha `orders.*` né `loyalty.*`;
    - `filterWhere` con `orders.total_12m` → `FilterError`.
  - E2E (desktop e mobile), utente `cassa`:
    - il menu non ha "Segmenti" né "Report";
    - `/segmenti` mostra "Non hai accesso";
    - la scheda del contatto mostra Fedeltà e Ordini.
  - E2E, utente `marketing`: la scheda del contatto **non** mostra Fedeltà e Ordini; `/fedelta/cassa` mostra "Non hai accesso".
- [ ] **Step 2: Verifica che falliscano** — `npm run test:int -- hidden-everywhere && npx playwright test roles-visibility` → FAIL
- [ ] **Step 3: Implementa**
- [ ] **Step 4: Verifica** — stessi comandi → PASS; `npm run test:e2e` → tutta la suite verde
- [ ] **Step 5: Commit** — `git commit -m "feat: quello che un ruolo non vede è nascosto ovunque"`

---

### Task 7: Gestione di ruoli e utenti

**Files:**
- Create:
  - `src/features/members/roles.ts`;
  - `src/app/(app)/impostazioni/ruoli/{page.tsx,role-editor.tsx}`;
  - `tests/integration/roles-manage.test.ts`;
  - `tests/e2e/roles.spec.ts`.
- Modify:
  - `src/features/members/{service.ts,actions.ts}` (invito con ruolo, cambio di ruolo);
  - `src/app/(app)/impostazioni/utenti/*`;
  - `src/app/(app)/impostazioni/page.tsx` (voce "Ruoli e permessi");
  - `src/features/audit/*` (azioni `role_created`, `role_updated`, `role_deleted`, `member_role_changed`).

**Interfaces:**
- Produces:
  - `listRoles(tx, accountId): Promise<RoleRow[]>`, dove `RoleRow = { id; name; preset; permissions; members: number }`;
  - `createRoleFor(ctx, { name, permissions, from?: roleId })`;
  - `updateRoleFor(ctx, id, { name, permissions })`;
  - `deleteRoleFor(ctx, id)`;
  - `setMemberRoleFor(ctx, userId, roleId)`;
  - `addMember(ctx, email, roleId)`.

  Tutte richiedono `requireOwner`. Vincoli:
  - il ruolo Titolare non si modifica né si cancella;
  - un ruolo con membri non si cancella (`conflict`, "Prima assegna un altro ruolo alle N persone che lo hanno");
  - l'ultimo titolare non cambia ruolo e non si toglie (`conflict`);
  - il nome è unico nell'attività;
  - i permessi passano da `cleanPermissions`.
- Pagina **Ruoli e permessi**:
  - elenco dei ruoli con il numero di persone;
  - "Nuovo ruolo" (vuoto o partendo da uno esistente);
  - editor a griglia, con parti in righe e azioni in colonne e le caselle solo per le azioni ammesse. Togliere "vedere" toglie le altre azioni della riga; spuntarne un'altra aggiunge "vedere";
  - sotto la griglia, una riga di testo che riassume cosa può fare il ruolo.
- Pagina **Utenti**: il ruolo di ogni persona è un menu a tendina; invito con scelta del ruolo.

- [ ] **Step 1: Test che falliscono**
  - Integrazione (Review Focus 3):
    - modificare il Titolare → `forbidden`;
    - cancellare un ruolo con 1 membro → `conflict`;
    - togliere l'ultimo titolare → `conflict`;
    - un `responsabile` che crea un ruolo → `forbidden`;
    - un ruolo creato da `marketing` con `orders: ['edit']` → salvato come `orders: ['view','edit']`;
    - ogni operazione scrive nel registro.
  - E2E (desktop):
    - il titolare crea "Magazzino" (ordini vedere+modificare), invita un utente con quel ruolo e cambia il ruolo di un collaboratore in "Cassa / banco";
    - l'utente "Magazzino" vede Ordini e non vede Contatti nel menu.
- [ ] **Step 2: Verifica che falliscano** — `npm run test:int -- roles-manage && npx playwright test roles --project=desktop` → FAIL
- [ ] **Step 3: Implementa**
- [ ] **Step 4: Verifica** — stessi comandi → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: ruoli pronti e personalizzati da impostazioni"`

---

### Task 8: Menu e barra in alto Studio

**Files:**
- Modify:
  - `src/components/app-shell/{sidebar.tsx,bottom-bar.tsx,nav-icons.tsx,account-switcher.tsx,user-menu.tsx}`;
  - `src/features/accounts/modules.ts` (gruppi);
  - `src/app/(app)/layout.tsx`;
  - `src/components/command-palette.tsx` (il pulsante della barra).
- Create: `tests/e2e/navigation.spec.ts`

**Interfaces:**
- Produces:
  - `NavItem` riceve `group: 'main' | 'marketing'`. Inizio, Contatti, Aziende, Ordini e Fedeltà stanno in `main`; Segmenti sta in "Marketing" insieme alle future Email, Automazioni e Report;
  - `navItems` restituisce i gruppi nell'ordine giusto.
- Menu laterale (≥ 768 px):
  - in alto il nome dell'attività (o il selettore delle attività);
  - poi le voci con icona e scritta, raggruppate con un piccolo titolo di gruppo;
  - in fondo Cestino, Impostazioni e `ThemeSwitch` (Task 2), più il pulsante "Restringi menu", che salva `navCollapsed` e passa a sole icone con il nome come suggerimento.
- Barra in alto:
  - pulsante largo "Cerca o scrivi un'azione" con l'indicazione `Ctrl K` (su Mac `⌘K`), che apre la ricerca esistente;
  - a destra il menu utente (profilo, esci).
- Telefono:
  - barra in basso, invariata nel comportamento (4 voci più "Altro");
  - in "Altro" ci sono anche il selettore del tema e "Impostazioni".

- [ ] **Step 1: Test che falliscono**
  - Desktop:
    - il gruppo "Marketing" contiene "Segmenti";
    - "Restringi menu" nasconde le scritte e la scelta resta dopo il ricaricamento;
    - `Ctrl+K` apre la ricerca.
  - Mobile: "Altro" contiene il selettore del tema e "Impostazioni".
- [ ] **Step 2: Verifica che falliscano** — `npx playwright test navigation` → FAIL
- [ ] **Step 3: Implementa**, seguendo la bozza approvata.
- [ ] **Step 4: Verifica** — `npx playwright test navigation` → PASS; e2e completi verdi.
- [ ] **Step 5: Commit** — `git commit -m "feat: menu e barra in alto Studio"`

---

### Task 9: Cerca o scrivi un'azione

**Files:**
- Modify:
  - `src/features/search/{actions-registry.ts,search.ts,actions.ts}`;
  - `src/features/search/actions-registry.test.ts`;
  - `src/components/command-palette.tsx` (nuovo gruppo "Ordini").

**Interfaces:**
- Produces:
  - `AppAction.permission?: [Area, Action]` al posto del vecchio `Permission`;
  - azioni nuove, ognuna legata alla sua parte:
    - "Nuovo ordine" (`orders.edit`);
    - "Apri la cassa" (`loyalty_desk.edit`, parte `loyalty`);
    - "Regole della fedeltà" (`loyalty_rules.view`);
    - "Siti collegati" e "Moduli per il sito" (`sites.view`);
    - "Ruoli e permessi" e "Utenti" (solo titolare: `owner: true`);
    - "Tema scuro" e "Tema chiaro" (cambiano il tema);
  - `searchAll` trova anche gli **ordini** per nome del cliente o numero nel sito (`externalId`), solo con `orders.view`;
  - `matchActions(q, modules, role)`.

- [ ] **Step 1: Test che falliscono**
  - Unit:
    - `matchActions('cassa', modules, grantFor('cassa'))` contiene "Apri la cassa";
    - con `grantFor('marketing')` non lo contiene;
    - `matchActions('ruoli', …, grantFor('responsabile'))` è vuoto.
  - Integrazione: `searchAll` con un ordine del cliente "Giada Rossi" lo trova cercando "giada" con `orders.view`, e non lo trova senza.
- [ ] **Step 2: Verifica che falliscano** — `npm run test -- actions-registry && npm run test:int -- search` → FAIL
- [ ] **Step 3: Implementa**
- [ ] **Step 4: Verifica** — stessi comandi → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: ricerca con ordini e azioni nuove"`

---

### Task 10: Pagina iniziale a plancia

**Files:**
- Modify:
  - `src/features/home/stats.ts` (riscritto, con periodo e confronto);
  - `src/app/(app)/inizio/page.tsx`;
  - `src/app/(app)/fedelta/page.tsx` (sezione "Compleanni di oggi");
  - `tests/integration/home.test.ts`.
- Create:
  - `src/components/dashboard/{stat-card.tsx,bar-chart.tsx,todo-list.tsx,period-switch.tsx}`;
  - `src/components/dashboard/bar-chart.test.ts`, per la funzione pura delle scale;
  - `tests/e2e/home.spec.ts`.

**Interfaces:**
- Produces:
  - `type Period = 'oggi' | '30g' | 'anno'`. Il periodo si legge da `?periodo=` (predefinito `30g`). "anno" sono gli ultimi 12 mesi; il periodo di confronto è quello di uguale durata subito prima. Fuso Roma;
  - `homeStats(tx, accountId, role, period, now = new Date()): Promise<HomeStats>`, dove `HomeStats` contiene:
    - `kpis: { key: 'sales' | 'newContacts' | 'members' | 'consenting'; value: number; previous: number | null }[]`, dove `sales` è in centesimi e il KPI c'è solo se il ruolo lo vede;
    - `weekly: { weekStart: string; value: number }[]`: le ultime 8 settimane (dal lunedì, Roma) delle vendite completate, oppure dei nuovi contatti se il ruolo non vede gli ordini;
    - `todo`: le cose da fare, ognuna con `count` e `href`:
      - `pendingOrders` → `/ordini?stato=pending`;
      - `birthdaysToday` → `/fedelta#compleanni`;
      - `lapsed`: persone il cui ultimo ordine completato è di 60–365 giorni fa → `/contatti` con il filtro `orders.last_date`;
    - `sources` e `segments`, come oggi.
  - `barScale(values: number[], height: number): number[]`: altezze proporzionali, minimo 2 px per i valori maggiori di zero, 0 per zero;
  - componenti:
    - `<StatCard label value delta? />`: la variazione percentuale è formattata in italiano, verde se positiva;
    - `<BarChart data label />`: SVG con `role="img"` e `aria-label` che descrive l'andamento; l'ultima barra è nel colore `--success`;
    - `<TodoList items />`;
    - `<PeriodSwitch />`: link con `aria-current`.

- [ ] **Step 1: Test che falliscono**
  - Unit: `barScale([0, 5, 10], 100)` → `[0, 50, 100]`; `barScale([1, 1000], 100)` → `[2, 100]`.
  - Integrazione, in `home.test.ts`:
    - `period='30g'`: un ordine di 20 € di 10 giorni fa e uno di 30 € di 40 giorni fa danno `sales.value=2000` e `previous=3000`;
    - `weekly` ha 8 elementi e la settimana corrente parte dal lunedì a Roma;
    - un compleanno di oggi (Roma) è contato, ieri no;
    - `lapsed` conta chi ha l'ultimo ordine di 70 giorni fa, non chi ne ha uno di 10 giorni fa;
    - con `grantFor('marketing')` non c'è il KPI `sales`, e `weekly` sono nuovi contatti.
  - E2E (desktop e mobile):
    - la plancia mostra "Vendite", "Da fare oggi" e il grafico;
    - "Anno" cambia l'URL e i numeri;
    - il link degli ordini da ritirare apre `/ordini?stato=pending`.
- [ ] **Step 2: Verifica che falliscano** — `npm run test -- bar-chart && npm run test:int -- home && npx playwright test home` → FAIL
- [ ] **Step 3: Implementa**, come la bozza: numeri in alto, grafico e "Da fare oggi" affiancati su PC, uno sotto l'altro sul telefono.
- [ ] **Step 4: Verifica** — stessi comandi → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: pagina iniziale a plancia"`

---

### Task 11: Componenti condivisi, elenchi e schede

**Files:**
- Create: `src/components/layout/{page-header.tsx,panel.tsx,empty-state.tsx}`
- Modify:
  - `src/components/app-shell/list-page.tsx`;
  - `src/components/data-table/*`;
  - `src/components/record-layout.tsx`;
  - `src/components/ui/{button,card,input,select,badge,table,dialog,dropdown-menu}.tsx` (solo stile: raggi, bordi, stati di focus e hover con i token);
  - pagine di Contatti, Aziende, Segmenti, Importa, Cestino;
  - componenti di contatti, aziende, etichette, filtri, timeline e bulk.

**Interfaces:**
- Produces:
  - `<PageHeader title description? actions? back? />`: titolo, descrizione e azioni, con un link "indietro" facoltativo;
  - `<Panel title? actions? children />`: il riquadro su superficie con bordo, quello della bozza;
  - `<EmptyState title text action? />`: per elenchi vuoti, con il testo che invita a fare qualcosa ("Nessun contatto. Importa i tuoi clienti o aggiungine uno.").

  Ogni pagina toccata usa questi tre componenti e nessuna classe di colore scritta a mano (Global Constraints).

- [ ] **Step 1:** Prima di cambiare: `npx playwright test` → verde. È la rete di sicurezza: questo task cambia l'aspetto, non il comportamento, e i test esistenti cercano per ruolo ed etichetta.
- [ ] **Step 2: Implementa.** Controllo visivo con screenshot di ogni pagina toccata a 1280 e 375 px, in tema scuro e chiaro. Se un test e2e esistente si rompe perché cambiano testo o ruolo di un elemento, il test si aggiorna **solo** se il comportamento per l'utente è lo stesso; scrivi un Ruling.
- [ ] **Step 3: Verifica** — `npm run typecheck && npm run lint && npx playwright test` → verde
- [ ] **Step 4: Commit** — `git commit -m "feat: aspetto Studio per elenchi e schede"`

---

### Task 12: Aspetto Studio per ordini, fedeltà, impostazioni e accesso

**Files:**
- Modify:
  - `src/app/(app)/ordini/**`;
  - `src/app/(app)/fedelta/**` (cassa compresa: pulsanti alti almeno 44 px e leggibile al sole, quindi i contrasti del tema chiaro sono quelli da controllare per primi);
  - `src/app/(app)/impostazioni/**`, compresi Ruoli e Utenti del Task 7;
  - `src/app/(auth)/**`;
  - `src/app/benvenuto/**`;
  - `src/components/{loyalty,orders,consents-card.tsx}`.

**Interfaces:**
- Consumes: `PageHeader`, `Panel`, `EmptyState` (Task 11).
- L'indice delle **Impostazioni** diventa una griglia di riquadri con icona, titolo e una riga di spiegazione, raggruppati:
  - "La tua attività": parti del CRM, campi, etichette;
  - "Persone": utenti, ruoli e permessi;
  - "Fedeltà e siti";
  - "Dati": registro ed esporta tutto.

  Si vedono solo le voci permesse al ruolo.

- [ ] **Step 1:** `npx playwright test` → verde, prima di cambiare.
- [ ] **Step 2: Implementa**, con lo stesso controllo visivo del Task 11.
- [ ] **Step 3: Verifica** — `npm run typecheck && npm run lint && npx playwright test` → verde
- [ ] **Step 4: Commit** — `git commit -m "feat: aspetto Studio per ordini, fedeltà, impostazioni e accesso"`

---

### Task 13: Accessibilità, percorsi completi e chiusura della tappa

**Files:**
- Create: `tests/e2e/a11y.spec.ts`, `tests/e2e/critical-paths-3.spec.ts`
- Modify: `package.json` (`@axe-core/playwright` in devDependencies), `PROGETTO.md`, `docs/superpowers/plans/2026-10-17-roadmap.md`, `README.md`, `CLAUDE.md`

**Interfaces:**
- Consumes: tutto quanto sopra.

- [ ] **Step 1: Test che falliscono**
  - `a11y.spec.ts` (Review Focus 7): per Inizio, Contatti, scheda di un contatto, Ordini, Cassa fedeltà, Impostazioni, Ruoli e Accedi, in tema scuro e chiaro, nei progetti desktop e mobile, axe con le regole WCAG 2 A e AA → **0 violazioni**.
  - `critical-paths-3.spec.ts`:
    1. un utente nuovo trova la plancia in tema scuro, passa a chiaro, esce, rientra da un altro browser e la ritrova in chiaro;
    2. il titolare crea un ruolo, invita una persona e ne cambia il ruolo; la persona vede subito il menu del nuovo ruolo;
    3. un utente Cassa usa la cassa e non apre i segmenti;
    4. un utente Marketing esporta i contatti e non vede ordini e fedeltà nella scheda;
    5. un utente Solo lettura apre un contatto e non trova nessun pulsante per modificarlo;
    6. un utente Responsabile crea una chiave del sito, ma "Ruoli e permessi" gli mostra "Non hai accesso";
    7. un utente Collaboratore elimina un contatto singolo, ma con due contatti selezionati l'eliminazione di massa non è disponibile.
- [ ] **Step 2: Verifica che falliscano** — `npx playwright test a11y critical-paths-3` → FAIL (axe non installato o violazioni)
- [ ] **Step 3: Correggi** le violazioni trovate, con un Ruling per ogni scelta di colore cambiata.
- [ ] **Step 4: Esegui tutto** — `npm run typecheck && npm run lint && npm run test && npm run test:int && npm run test:e2e && npm run build` → tutto PASS
- [ ] **Step 5: Aggiorna i documenti**
  - PROGETTO.md: fase e registro delle sessioni.
  - Roadmap: tappa 3 completata, tappa 4 "piano da scrivere", con le cose che servono a Simone per l'invio vero (design §8.1).
  - README e CLAUDE.md: ruoli, permessi, tema, nuovi comandi.
- [ ] **Step 6: Commit** — `git commit -m "test: percorsi completi tappa 3"`
