# Tappa 1 — Fondamenta e contatti: piano di sviluppo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un CRM web multi-attività in cui ogni attività gestisce persone e aziende collegate, con campi personalizzati, etichette, cronologia, ricerca unica, filtri e segmenti, import ed export, consensi GDPR, cestino e annullamento delle operazioni di massa. I dati di ogni attività sono separati dalle regole del database.

**Architecture:** Applicazione Next.js (App Router, TypeScript) che parla con PostgreSQL di Supabase. Il login usa Supabase Auth. Ogni query applicativa passa da `withUserDb`, che apre una transazione con il ruolo `authenticated` e l'id dell'utente, così le regole Row Level Security (RLS) del database decidono cosa si vede. Lo schema e le regole RLS sono scritti in Drizzle (`pgTable` + `pgPolicy`), e le migrazioni sono generate da drizzle-kit. Il codice è organizzato per funzione in `src/features/<funzione>/`.

**Tech Stack:** Node 24, npm, Next.js (ultima stabile, App Router), React, TypeScript strict, Tailwind CSS, shadcn/ui, TanStack Table, Drizzle ORM + drizzle-kit, postgres.js, @supabase/ssr, @supabase/supabase-js, Supabase CLI (`npx supabase`) con Docker Desktop, zod, libphonenumber-js, papaparse, exceljs, jszip, Vitest, Playwright.

**Spec:** [`docs/superpowers/specs/2026-10-17-crm-design.md`](../specs/2026-10-17-crm-design.md). Questa tappa copre la riga "1. Fondamenta e contatti" di §9, cioè §4, §5.1–§5.5, §5.15b, §5.17, §6.3, §7 (entità della tappa) e §8. Rimandi in [`2026-10-17-roadmap.md`](2026-10-17-roadmap.md).

## Global Constraints

- Interfaccia **solo in italiano**, testi semplici e senza gergo. Nomi di file, funzioni e tabelle in inglese.
- Ogni schermata funziona a **375 px** di larghezza (design §4.6).
- Ogni elenco ha sempre visibili in alto **Nuovo**, **Importa** ed **Esporta** (design §8). Ogni azione comune si raggiunge in **al massimo 2 clic** (design §4.1).
- Le parti spente non compaiono in menu e ricerca (design §4.5).
- **Ogni tabella con dati di un'attività** ha `account_id` e RLS attiva con la policy `is_member(account_id)`. **Nessuna tabella in `public` senza RLS.**
- Il client con privilegi di servizio (`adminDb`, chiave service role) si importa solo da `src/db/admin.ts`, mai da codice che arriva nel browser, mai per servire richieste degli utenti. Unica eccezione: l'invito dei collaboratori (Task 5), che usa l'API admin di Supabase Auth.
- Ruoli: `owner` (Titolare) e `collaborator` (Collaboratore). Solo il Titolare può: esportare, eliminare in massa, gestire utenti, gestire impostazioni (design §5.1). Il controllo avviene **sul server**.
- Valuta euro, fuso orario `Europe/Rome`, date mostrate `gg/mm/aaaa`, telefoni salvati in formato E.164 (`+39...`) (design §5.15b).
- Le email si salvano **minuscole e senza spazi**.
- Operazioni di massa annullabili per **30 giorni**. Cestino di **30 giorni**, poi cancellazione definitiva (design §4.4, §5.17).
- "Elimina definitivamente" (diritto all'oblio) cancella subito, senza cestino, e lascia solo una riga anonima in `erasure_log` (design §5.17).
- Mai `dangerouslySetInnerHTML` con dati inseriti dagli utenti.
- Elenchi e filtri sotto **1 secondo con 25.000 contatti** per account (design §6.3).
- Risultato delle server action: `type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: ActionErrorCode; data?: unknown }` con `type ActionErrorCode = 'forbidden' | 'not_found' | 'invalid' | 'conflict'`, e `error` in italiano mostrabile all'utente.

## Review Focus

1. **CSV salvato da Excel italiano**: separatore `;`, codifica Windows-1252, BOM, accenti ("Niccolò", "Città"), date `05/03/1990`. Ci si aspetta un import corretto senza caratteri rotti. → test in Task 13.
2. **Telefoni scritti in modi diversi** (`345 123 4567`, `+39 345 1234567`, `0039 3451234567`, `02 1234567`): sono lo stesso numero e devono risultare doppioni. → test in Task 7 e Task 13.
3. **Email uguali con maiuscole o spazi** (`Mario@Gmail.com ` e `mario@gmail.com`): sono doppioni. → test in Task 7.
4. **Valori che sembrano formule in un export CSV** (`=HYPERLINK(...)`, `@SUM(...)`): Excel non deve eseguirli. I telefoni `+39...` invece devono restare intatti. → test in Task 14.
5. **Utente in due attività che cambia attività**: dopo il cambio non deve vedere nessun dato dell'attività precedente, nemmeno manipolando il cookie dell'attività. → test in Task 3.
6. **Annullare un import dopo aver modificato a mano uno dei contatti importati**: l'annullamento non deve cancellare il lavoro fatto dopo. Salta quei contatti e lo dice. → test in Task 10.

---

## Struttura dei file

```
package.json, tsconfig.json, next.config.ts, vitest.config.ts, playwright.config.ts,
drizzle.config.ts, .env.example, .gitignore, README.md, render.yaml (Task 17)
supabase/config.toml                      configurazione Supabase locale
supabase/migrations/                      migrazioni generate da drizzle-kit (+ SQL custom)
src/db/schema/*.ts                        tabelle e policy, un file per area
src/db/client.ts                          withUserDb
src/db/admin.ts                           adminDb (solo sistema e test)
src/lib/supabase/{server,browser}.ts      client Supabase Auth con cookie
src/lib/context.ts                        getAppContext, switchAccount
src/lib/action-result.ts                  ActionResult, ok(), fail()
src/lib/normalize.ts                      normalizeEmail, normalizePhone, parseItalianDate
src/features/accounts/                    onboarding, parti attivabili, menu
src/features/members/                     ruoli, permessi, inviti
src/features/contacts/                    persone, doppioni, unione
src/features/companies/                   aziende, collegamenti persona–azienda
src/features/custom-fields/               definizioni e validazione
src/features/tags/                        etichette
src/features/timeline/                    cronologia e note
src/features/bulk-ops/                    operazioni annullabili, cestino
src/features/audit/                       registro delle attività
src/features/segments/                    filtri, compilazione SQL, segmenti
src/features/search/                      ricerca unica e azioni
src/features/import/                      lettura file, abbinamento colonne, import
src/features/export/                      export elenchi e account completo
src/features/gdpr/                        consensi, oblio, export della persona
src/components/app-shell/                 menu laterale, barra in basso, ListPage
src/app/...                               pagine (rotte in italiano)
tests/integration/                        test sul database locale (richiede `supabase start`)
tests/e2e/                                test Playwright
```

**Rotte:** `/accedi`, `/registrati`, `/auth/callback`, `/benvenuto`, `/inizio`, `/contatti`, `/contatti/[id]`, `/aziende`, `/aziende/[id]`, `/segmenti`, `/segmenti/[id]`, `/importa`, `/cestino`, `/impostazioni`, `/impostazioni/parti`, `/impostazioni/utenti`, `/impostazioni/campi`, `/impostazioni/etichette`, `/impostazioni/registro`, `/impostazioni/esporta`.

**Migrazioni:** cartella `drizzle/` (vedi ruling Task 2 nel ledger).

**Comandi** (definiti in Task 1): `npm run dev`, `npm run test` (unit), `npm run test:int` (integrazione), `npm run test:e2e`, `npm run db:generate`, `npm run db:migrate`, `npm run db:reset`, `npm run lint`, `npm run typecheck`.

---

### Task 1: Progetto, strumenti e database locale

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `drizzle.config.ts`, `.env.example`, `.gitignore`, `README.md`, `supabase/config.toml`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/lib/action-result.ts`
- Modify: `CLAUDE.md` (sezione "Sviluppo" con i comandi)
- Test: `src/lib/action-result.test.ts`

**Interfaces:**
- Produces: `ok<T>(data: T): ActionResult<T>`, `fail(error: string, code?: ActionErrorCode, data?: unknown): ActionResult<never>`, i tipi `ActionResult<T>` e `ActionErrorCode` (vedi Global Constraints). Gli script npm elencati sopra.

- [ ] **Step 1: Inizializza git e il progetto**

`git init`, branch `main`. Crea il progetto Next.js nella cartella attuale con `npx create-next-app@latest . --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm` (i file `PROGETTO.md`, `CLAUDE.md` e `docs/` esistenti restano). Poi `npx shadcn@latest init`. `tsconfig` con `"strict": true`.

- [ ] **Step 2: Installa le dipendenze**

Runtime: `drizzle-orm postgres @supabase/ssr @supabase/supabase-js zod libphonenumber-js papaparse exceljs jszip @tanstack/react-table`. Sviluppo: `drizzle-kit supabase vitest @vitest/coverage-v8 @playwright/test @types/papaparse dotenv`. `npx playwright install chromium`.

- [ ] **Step 3: Avvia Supabase in locale**

Docker Desktop deve essere acceso. `npx supabase init`, poi `npx supabase start`. In `.env.local` (non committato) e in `.env.example` (con valori finti) metti: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` (connessione diretta locale, utente `postgres`). `drizzle.config.ts`: `schema: './src/db/schema'`, `out: './supabase/migrations'`, `dialect: 'postgresql'`, `entities: { roles: { provider: 'supabase' } }`.

- [ ] **Step 4: Configura i test**

`vitest.config.ts` con due progetti: `unit` (`src/**/*.test.ts`, ambiente node) e `integration` (`tests/integration/**/*.test.ts`, `fileParallelism: false`, carica `.env.local`). Script: `test` → progetto unit, `test:int` → progetto integration, `test:e2e` → `playwright test`. Playwright: `webServer` = `npm run dev`, progetti `desktop` (1280×800) e `mobile` (375×812).

- [ ] **Step 5: Scrivi il test che fallisce**

```ts
// src/lib/action-result.test.ts
test('ok wraps data', () => expect(ok(5)).toEqual({ ok: true, data: 5 }))
test('fail carries italian message and code', () =>
  expect(fail('Non hai i permessi', 'forbidden')).toEqual({ ok: false, error: 'Non hai i permessi', code: 'forbidden' }))
```

- [ ] **Step 6: Esegui il test e verifica che fallisca**

Run: `npm run test -- action-result` → Expected: FAIL, `ok` non definito.

- [ ] **Step 7: Implementa `src/lib/action-result.ts`**

- [ ] **Step 8: Verifica**

Run: `npm run test && npm run typecheck && npm run lint` → Expected: tutto PASS.

- [ ] **Step 9: Aggiorna `CLAUDE.md`**

Aggiungi una sezione "Sviluppo": Docker acceso, `npx supabase start`, i comandi npm, la regola "piano attivo in `docs/superpowers/plans/`".

- [ ] **Step 10: Commit**

```bash
git add -A
git commit -m "chore: scaffold Next.js app, Supabase locale, test"
git switch -c tappa-1
```

---

### Task 2: Account, appartenenze e separazione nel database

**Files:**
- Create: `src/db/schema/accounts.ts`, `src/db/schema/index.ts`, `src/db/client.ts`, `src/db/admin.ts`, `supabase/migrations/*` (generate), `tests/integration/helpers.ts`, `tests/integration/rls.test.ts`

**Interfaces:**
- Produces:
  - tabelle `accounts(id uuid pk default gen_random_uuid(), name text not null, business_type text, sells_to text check in ('people','companies','both'), modules jsonb not null default '{}', created_at timestamptz default now())` e `memberships(account_id uuid fk cascade, user_id uuid fk auth.users cascade, role text check in ('owner','collaborator'), created_at, pk(account_id,user_id))`
  - funzione SQL `public.is_member(account uuid) returns boolean` (`security definer`, `stable`, `search_path = ''`): vero se esiste una riga in `memberships` con `user_id = auth.uid()`
  - funzione SQL `public.is_owner(account uuid) returns boolean` (stesse proprietà, con `role = 'owner'`)
  - policy su `accounts`: select se `is_member(id)`, update se `is_owner(id)`. Insert solo tramite la funzione `public.create_account_with_owner(name text) returns uuid` (`security definer`), che crea account e membership owner per `auth.uid()`
  - policy su `memberships`: select se `is_member(account_id)`, insert/update/delete se `is_owner(account_id)`
  - `type Tx` (la transazione Drizzle su postgres.js) e `withUserDb<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T>` in `src/db/client.ts`
  - `adminDb` in `src/db/admin.ts` (connessione `postgres` senza cambio di ruolo)
  - helper di test `createTestUser(email?: string): Promise<{ userId: string }>` e `createTestAccount(userId: string, name?: string): Promise<{ accountId: string }>` in `tests/integration/helpers.ts`, `resetDb()` che svuota le tabelle applicative

`withUserDb` apre una transazione, esegue `set local role authenticated` e `select set_config('request.jwt.claims', <json con sub=userId e role=authenticated>, true)`, poi chiama `fn`.

- [ ] **Step 1: Scrivi i test che falliscono** in `tests/integration/rls.test.ts`

```ts
test('user sees only accounts they belong to', async () => {
  // A in accountA, B in accountB
  const rows = await withUserDb(a.userId, tx => tx.select().from(accounts))
  expect(rows.map(r => r.id)).toEqual([accountA])
})
test('user cannot update an account they do not belong to', async () => {
  await withUserDb(a.userId, tx => tx.update(accounts).set({ name: 'x' }).where(eq(accounts.id, accountB)))
  const [row] = await adminDb.select().from(accounts).where(eq(accounts.id, accountB))
  expect(row.name).not.toBe('x')
})
test('collaborator cannot add members', async () => { /* insert in memberships fallisce con errore RLS */ })
test('create_account_with_owner makes caller owner', async () => { /* membership role === 'owner' */ })
test('every table in public schema has RLS enabled', async () => {
  const rows = await adminDb.execute(sql`select tablename from pg_tables where schemaname='public' and rowsecurity=false`)
  expect(rows).toEqual([])
})
```

- [ ] **Step 2: Verifica che falliscano** — Run: `npm run test:int -- rls` → Expected: FAIL (tabelle inesistenti).

- [ ] **Step 3: Scrivi lo schema Drizzle e le funzioni SQL**

Le funzioni `is_member`, `is_owner` e `create_account_with_owner` vanno in una migrazione custom (`npx drizzle-kit generate --custom --name=membership_functions`), **prima** delle policy che le usano. Poi `npm run db:generate` e `npm run db:migrate`.

- [ ] **Step 4: Implementa `withUserDb`, `adminDb` e gli helper di test**

- [ ] **Step 5: Verifica** — Run: `npm run test:int -- rls` → Expected: PASS.

- [ ] **Step 6: Commit** — `git commit -m "feat: account, membership e separazione RLS"`

---

### Task 3: Accesso, registrazione e attività corrente

**Files:**
- Create: `src/lib/supabase/server.ts`, `src/lib/supabase/browser.ts`, il file middleware/proxy previsto dalla versione di Next.js installata (seguendo la guida ufficiale `@supabase/ssr`), `src/lib/context.ts`, `src/app/(auth)/accedi/page.tsx`, `src/app/(auth)/registrati/page.tsx`, `src/app/auth/callback/route.ts`, `src/features/accounts/actions.ts`
- Test: `tests/integration/context.test.ts`

**Interfaces:**
- Consumes: `withUserDb`, `accounts`, `memberships` (Task 2).
- Produces:
  - `type Role = 'owner' | 'collaborator'`
  - `type Modules = { loyalty: boolean; orders: boolean; sales: boolean; campaigns: boolean; events: boolean }`
  - `type AppContext = { userId: string; account: { id: string; name: string; modules: Modules }; role: Role; accounts: { id: string; name: string }[] }`
  - `resolveAccount(userId: string, requestedAccountId: string | null): Promise<{ accountId: string; role: Role } | null>` in `src/lib/context.ts`: restituisce l'account richiesto se l'utente ne è membro, altrimenti il primo account dell'utente per data di creazione, altrimenti `null`
  - `getAppContext(): Promise<AppContext>`: legge l'utente da Supabase Auth (`getUser()`, mai solo la sessione) e il cookie `crm_account`. Senza utente → redirect `/accedi`. Senza account → redirect `/benvenuto`
  - server action `switchAccount(accountId: string): Promise<ActionResult<null>>`: verifica l'appartenenza con `resolveAccount`, imposta il cookie (`httpOnly`, `sameSite=lax`, `secure` in produzione) e invalida la cache con `revalidatePath('/', 'layout')`

- [ ] **Step 1: Scrivi i test che falliscono** (Review Focus 5)

```ts
test('resolveAccount returns requested account when member', ...)          // → { accountId: B, role: 'collaborator' }
test('resolveAccount ignores a cookie pointing to a foreign account', ...) // utente in A e B, cookie = C → A (il primo)
test('resolveAccount returns null for user without accounts', ...)
test('switchAccount refuses a foreign account', ...)                       // → { ok:false, code:'forbidden' }
```

- [ ] **Step 2: Verifica che falliscano** — `npm run test:int -- context` → FAIL.

- [ ] **Step 3: Implementa client Supabase, middleware/proxy, `resolveAccount`, `getAppContext`, `switchAccount`**

- [ ] **Step 4: Pagine `/accedi` e `/registrati`**

Email + password, e in alternativa "Mandami un link per entrare". Link "Password dimenticata". Messaggi d'errore in italiano. La registrazione porta a `/benvenuto`. In locale le email di Supabase si leggono nella casella di prova di `supabase start`.

- [ ] **Step 5: Verifica** — `npm run test:int -- context` → PASS. A mano: registrazione, uscita, accesso.

- [ ] **Step 6: Commit** — `git commit -m "feat: login, registrazione e attività corrente"`

---

### Task 4: Prima configurazione e parti attivabili

**Files:**
- Create: `src/features/accounts/modules.ts`, `src/features/accounts/modules.test.ts`, `src/app/benvenuto/page.tsx`, `src/app/(app)/impostazioni/parti/page.tsx`
- Modify: `src/features/accounts/actions.ts`

**Interfaces:**
- Consumes: `Modules`, `Role` (Task 3), `create_account_with_owner` (Task 2).
- Produces:
  - `type OnboardingAnswers = { businessName: string; businessType: string; sellsTo: 'people' | 'companies' | 'both'; wantsLoyalty: boolean }`
  - `modulesFromOnboarding(a: OnboardingAnswers): Modules`
  - `type NavItem = { key: 'home'|'contacts'|'companies'|'deals'|'campaigns'|'events'|'loyalty'|'reports'|'segments'; label: string; href: string }`
  - `navItems(modules: Modules): NavItem[]`. Nella tappa 1 le voci di parti non ancora costruite (`deals`, `campaigns`, `events`, `loyalty`, `reports`) non compaiono: la costante `BUILT_MODULES` elenca le parti costruite, e le tappe successive la estendono
  - server action `completeOnboarding(a: OnboardingAnswers): Promise<ActionResult<{ accountId: string }>>` (crea l'account, salva `modules`, imposta il cookie)
  - server action `updateModules(m: Modules): Promise<ActionResult<Modules>>` (solo owner)

`modulesFromOnboarding`: `loyalty = wantsLoyalty`, `orders = wantsLoyalty || sellsTo !== 'companies'`, `sales = sellsTo !== 'people'`, `campaigns = true`, `events = true`.

- [ ] **Step 1: Scrivi i test che falliscono**

```ts
test('pizzeria: people + loyalty', () => expect(modulesFromOnboarding({ businessName:'Scrok', businessType:'pizzeria', sellsTo:'people', wantsLoyalty:true }))
  .toEqual({ loyalty:true, orders:true, sales:false, campaigns:true, events:true }))
test('plumber: companies, no loyalty', () => expect(modulesFromOnboarding({ businessName:'Idraulica Rossi', businessType:'idraulico', sellsTo:'companies', wantsLoyalty:false }))
  .toEqual({ loyalty:false, orders:false, sales:true, campaigns:true, events:true }))
test('navItems always has home, contacts, companies, segments', ...)
test('navItems hides modules not yet built even if enabled', ...)
```

- [ ] **Step 2: Verifica che falliscano** — `npm run test -- modules` → FAIL.

- [ ] **Step 3: Implementa `modules.ts` e le azioni**

- [ ] **Step 4: Pagina `/benvenuto`**

Tre domande (design §5.1), una per schermata, più il nome dell'attività. Alla fine si va a `/inizio`. Pagina `/impostazioni/parti` con un interruttore per ciascuna parte e una frase che spiega cosa fa.

- [ ] **Step 5: Verifica** — `npm run test -- modules` → PASS.

- [ ] **Step 6: Commit** — `git commit -m "feat: prima configurazione e parti attivabili"`

---

### Task 5: Ruoli, permessi e collaboratori

**Files:**
- Create: `src/features/members/permissions.ts`, `src/features/members/permissions.test.ts`, `src/features/members/actions.ts`, `src/app/(app)/impostazioni/utenti/page.tsx`
- Test: `tests/integration/members.test.ts`

**Interfaces:**
- Consumes: `Role`, `getAppContext` (Task 3).
- Produces:
  - `type Permission = 'export' | 'bulk_delete' | 'manage_members' | 'manage_settings' | 'erase_person'`
  - `can(role: Role, p: Permission): boolean` (owner: tutto; collaborator: niente di questo elenco)
  - `requirePermission(ctx: AppContext, p: Permission): ActionResult<never> | null` (restituisce `fail('Questa azione è riservata al titolare', 'forbidden')` oppure `null`)
  - server action `inviteMember(email: string, role: Role): Promise<ActionResult<null>>`: usa `auth.admin.inviteUserByEmail` dal server. Se l'utente esiste già, crea solo la membership
  - server action `changeMemberRole(userId: string, role: Role)` e `removeMember(userId: string)`, entrambe con `ActionResult<null>`. L'ultimo owner non può essere rimosso né degradato (`code: 'conflict'`)

- [ ] **Step 1: Scrivi i test che falliscono**

Unit: `can('owner', p)` vero per ogni permesso. `can('collaborator', p)` falso per ogni permesso.
Integrazione: `removeMember` sull'unico owner → `{ ok:false, code:'conflict' }`. Un collaborator che chiama `inviteMember` → `forbidden`.

- [ ] **Step 2: Verifica che falliscano**

- [ ] **Step 3: Implementa permessi, azioni e la pagina `/impostazioni/utenti`** (elenco con ruolo, invito, cambio ruolo, rimozione con conferma)

- [ ] **Step 4: Verifica** — `npm run test -- permissions && npm run test:int -- members` → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: ruoli titolare/collaboratore e inviti"`

---

### Task 6: Struttura dell'app e pagina elenco

**Files:**
- Create: `src/components/app-shell/sidebar.tsx`, `bottom-bar.tsx`, `account-switcher.tsx`, `list-page.tsx`, `src/app/(app)/layout.tsx`, `src/app/(app)/inizio/page.tsx`
- Test: `tests/e2e/shell.spec.ts`

**Interfaces:**
- Consumes: `getAppContext`, `navItems`, `switchAccount`, `can`.
- Produces: componente `<ListPage title: string; newHref?: string; onImportHref?: string; exportHref?: string; canExport: boolean; filters?: ReactNode; bulkActions?: ReactNode; children: ReactNode>`. I pulsanti **Nuovo**, **Importa** ed **Esporta** sono sempre renderizzati nell'intestazione. Esporta è disabilitato, con il suggerimento "Solo il titolare può esportare", quando `canExport` è falso. Su schermi stretti restano visibili come icone con etichetta.

Tema chiaro e scuro, che segue il sistema e si può cambiare dal menu dell'utente (design §8). Colori come variabili di tema shadcn: un colore principale provvisorio, da sostituire quando ci saranno nome e logo. Su PC c'è il menu laterale con le voci di `navItems` e il selettore dell'attività se `accounts.length > 1`. Su telefono (< 768 px) c'è una barra in basso con al massimo 5 voci più "Altro", e la ricerca come icona fissa (design §5.3). `/inizio` mostra per ora un saluto e i numeri della tappa 1 (Task 16).

- [ ] **Step 1: Scrivi il test e2e che fallisce**

```ts
test('list header buttons visible on mobile', async ({ page }) => {
  // progetto mobile 375×812, utente di prova con account
  await page.goto('/contatti')
  for (const name of ['Nuovo', 'Importa', 'Esporta']) await expect(page.getByRole('button', { name })).toBeVisible()
})
test('bottom bar shown on mobile, sidebar on desktop', ...)
test('dark theme toggle persists after reload', ...)
```

Aggiungi in `tests/e2e/fixtures.ts` la fixture `loggedInOwner`, che crea utente e account con gli helper del Task 2 e fa il login dalla pagina `/accedi`.

- [ ] **Step 2: Verifica che fallisca** — `npm run test:e2e -- shell` → FAIL.

- [ ] **Step 3: Implementa layout, menu, selettore attività, `ListPage`** (`/contatti` per ora vuota con `ListPage`)

- [ ] **Step 4: Verifica** — `npm run test:e2e -- shell` → PASS in entrambi i progetti.

- [ ] **Step 5: Commit** — `git commit -m "feat: struttura app, menu e pagina elenco"`

---

### Task 7: Persone e aziende

**Files:**
- Create: `src/lib/normalize.ts`, `src/lib/normalize.test.ts`, `src/db/schema/contacts.ts`, `src/db/schema/companies.ts`, `src/features/contacts/{schema.ts,queries.ts,actions.ts,duplicates.ts}`, `src/features/companies/{schema.ts,queries.ts,actions.ts}`, pagine `/contatti`, `/contatti/[id]` (versione base), `/aziende`, `/aziende/[id]` (versione base)
- Test: `tests/integration/contacts.test.ts`

**Interfaces:**
- Consumes: `withUserDb`, `getAppContext`, `ListPage`.
- Produces:
  - `normalizeEmail(raw: string | null | undefined): string | null` (trim + lowercase, `null` se vuota o senza `@`)
  - `normalizePhone(raw: string | null | undefined, defaultCountry = 'IT'): string | null` (E.164 con libphonenumber-js, `null` se non valido)
  - `parseItalianDate(raw: string): string | null` (accetta `gg/mm/aaaa`, `gg-mm-aaaa`, `gg.mm.aaaa`, `aaaa-mm-gg`, restituisce `aaaa-mm-gg`, `null` se la data non esiste)
  - `type Address = { street?: string; city?: string; zip?: string; province?: string; country?: string }`
  - tabella `contacts`: `id`, `account_id`, `first_name`, `last_name`, `email`, `phone`, `birth_date date`, `address jsonb`, `notes`, `source text check in ('manual','import','site','form','event','ai')`, `custom jsonb not null default '{}'`, `created_by`, `created_at`, `updated_at`, `deleted_at`, `search_text` (colonna generata: minuscole di nome, cognome, email, telefono). Indici: `(account_id, email)`, `(account_id, phone)`, GIN `pg_trgm` su `search_text`, `(account_id, deleted_at)`
  - tabella `companies`: `id`, `account_id`, `name not null`, `vat_number`, `tax_code`, `address jsonb`, `website`, `phone`, `email`, `industry`, `notes`, `custom jsonb`, timestamp, `deleted_at`, `search_text` (nome, P.IVA, email, telefono) con indice trigram
  - tabella `contact_companies`: `account_id`, `contact_id`, `company_id`, `role text`, `is_primary bool`, pk `(contact_id, company_id)`, indice unico parziale `(contact_id) where is_primary`
  - RLS `is_member(account_id)` su tutte e tre
  - `contactInput` (zod) e `companyInput` (zod): le stringhe vuote diventano `null`, email e telefono normalizzati
  - `type DuplicateMatch = { id: string; firstName: string | null; lastName: string | null; matchedOn: 'email' | 'phone' }`
  - `findDuplicateContacts(tx: Tx, accountId: string, c: { email: string | null; phone: string | null }, excludeId?: string): Promise<DuplicateMatch[]>` (solo non eliminati)
  - trigger SQL `set_updated_at` su `contacts` e `companies`: aggiorna `updated_at` a ogni modifica. Il Task 10 se ne serve per capire cosa è cambiato dopo un'operazione di massa
  - server action `createContact(input): Promise<ActionResult<{ id: string; duplicates: DuplicateMatch[] }>>`: con `input.force !== true` e doppioni presenti, non salva e restituisce `{ ok:false, code:'conflict', error:'Esiste già un contatto con questa email o questo telefono' }` con i doppioni in `data`. Con `force` salva comunque
  - server action `updateContact(id, input)`, `createCompany(input)`, `updateCompany(id, input)`, `linkContactCompany(contactId, companyId, role: string | null, isPrimary: boolean)`, `unlinkContactCompany(contactId, companyId)`. Tutte restituiscono `ActionResult`
  - `listContacts(tx, accountId, opts: { q?: string; page: number; pageSize: number; sort?: { column: string; dir: 'asc'|'desc' }; where?: SQL }): Promise<{ rows: ContactRow[]; total: number }>` e `listCompanies` con la stessa forma. Il parametro `where` è il punto in cui il Task 11 inserisce i filtri

- [ ] **Step 1: Scrivi i test che falliscono** (Review Focus 2 e 3)

```ts
// src/lib/normalize.test.ts
test.each([['345 123 4567'],['+39 345 1234567'],['0039 3451234567'],['3451234567']])('mobile %s → +393451234567', r => expect(normalizePhone(r)).toBe('+393451234567'))
test('landline 02 1234567 → +39021234567', () => expect(normalizePhone('02 1234567')).toBe('+39021234567'))
test('garbage phone → null', () => expect(normalizePhone('ciao')).toBeNull())
test('email trimmed and lowercased', () => expect(normalizeEmail(' Mario@Gmail.com ')).toBe('mario@gmail.com'))
test('parseItalianDate 05/03/1990', () => expect(parseItalianDate('05/03/1990')).toBe('1990-03-05'))
test('parseItalianDate rejects 31/02/2020', () => expect(parseItalianDate('31/02/2020')).toBeNull())
```

```ts
// tests/integration/contacts.test.ts
test('duplicate by email ignores case and spaces', ...)       // esistente mario@gmail.com, nuovo ' Mario@Gmail.com ' → conflict
test('duplicate by phone across formats', ...)                 // esistente +393451234567, nuovo '345 123 4567' → conflict
test('force creates despite duplicates', ...)
test('deleted contacts are not reported as duplicates', ...)
test('a contact can have only one primary company', ...)
test('listContacts finds by partial name via q', ...)          // 'ross' trova 'Mario Rossi'
test('listContacts never returns other accounts rows', ...)
```

- [ ] **Step 2: Verifica che falliscano**

- [ ] **Step 3: Implementa normalizzazione, schema (`npm run db:generate && npm run db:migrate`), query e azioni**

- [ ] **Step 4: Pagine**

`/contatti` e `/aziende` usano `ListPage` con TanStack Table, paginazione lato server (50 righe) e colonne scelte dall'utente, salvate in `localStorage`. Le schede `/contatti/[id]` e `/aziende/[id]` mostrano il modulo di modifica e i collegamenti persona–azienda. Il modulo "Nuovo contatto", in caso di doppioni, mostra i contatti trovati con i pulsanti "Apri quello esistente" e "Crea comunque". Pulsante "Scrivi su WhatsApp" quando c'è il telefono: link `https://wa.me/<numero senza +>`.

- [ ] **Step 5: Verifica** — `npm run test -- normalize && npm run test:int -- contacts` → PASS.

- [ ] **Step 6: Commit** — `git commit -m "feat: persone, aziende, collegamenti e doppioni"`

---

### Task 8: Campi personalizzati ed etichette

**Files:**
- Create: `src/db/schema/custom-fields.ts`, `src/db/schema/tags.ts`, `src/features/custom-fields/{validate.ts,validate.test.ts,actions.ts}`, `src/features/tags/actions.ts`, pagine `/impostazioni/campi`, `/impostazioni/etichette`
- Modify: `src/features/contacts/actions.ts`, `src/features/companies/actions.ts` (validazione di `custom`), moduli delle schede
- Test: `tests/integration/tags.test.ts`

**Interfaces:**
- Produces:
  - tabella `custom_field_defs(id, account_id, object_type text check in ('contact','company','deal'), key text, label text, type text check in ('text','number','date','select','boolean'), options text[] default '{}', position int, created_at, unique(account_id, object_type, key))`. `key` è generata dall'etichetta (minuscole, `_`, senza accenti)
  - tabella `tags(id, account_id, name, color, unique(account_id, lower(name)))` e `entity_tags(account_id, tag_id fk cascade, entity_type text check in ('contact','company'), entity_id uuid, pk(tag_id, entity_type, entity_id))`
  - `type CustomFieldDef = { key: string; label: string; type: 'text'|'number'|'date'|'select'|'boolean'; options: string[] }`
  - `validateCustomValues(defs: CustomFieldDef[], values: Record<string, unknown>): { ok: true; values: Record<string, string|number|boolean|null> } | { ok: false; errors: Record<string, string> }`: le chiavi sconosciute sono un errore, le date si convertono con `parseItalianDate`, i valori `select` devono stare in `options`, i valori vuoti diventano `null`
  - azioni `createCustomField`, `updateCustomField`, `deleteCustomField` (solo owner; l'eliminazione rimuove la chiave da `custom` di tutti gli oggetti di quel tipo nell'account), `createTag`, `renameTag`, `deleteTag`, `setEntityTags(entityType, entityId, tagIds: string[])`, `addTagToMany(entityType, entityIds: string[], tagId)`

- [ ] **Step 1: Scrivi i test che falliscono**

```ts
test('select value must be one of options', () => expect(validateCustomValues([{key:'canale',label:'Canale',type:'select',options:['Banco','Sito']}], {canale:'Fax'}).ok).toBe(false))
test('italian date converted', () => expect(validateCustomValues([{key:'ultima_visita',label:'Ultima visita',type:'date',options:[]}], {ultima_visita:'01/10/2026'}))
  .toEqual({ ok:true, values:{ ultima_visita:'2026-10-01' } }))
test('unknown key rejected', ...)
test('empty string becomes null', ...)
```

Integrazione: le etichette con lo stesso nome a parte le maiuscole sono rifiutate. `setEntityTags` con un tag di un altro account fallisce.

- [ ] **Step 2: Verifica che falliscano**

- [ ] **Step 3: Implementa** (schema e migrazioni, validazione, azioni, pagine delle impostazioni, campi personalizzati e etichette nelle schede, colonne dei campi personalizzati negli elenchi)

- [ ] **Step 4: Verifica** — `npm run test -- validate && npm run test:int -- tags` → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: campi personalizzati ed etichette"`

---

### Task 9: Cronologia, note e registro delle attività

**Files:**
- Create: `src/db/schema/timeline.ts`, `src/db/schema/audit.ts`, `src/features/timeline/{record.ts,actions.ts,queries.ts}`, `src/features/audit/record.ts`, `src/components/timeline/timeline.tsx`, pagina `/impostazioni/registro`
- Modify: schede `/contatti/[id]` e `/aziende/[id]` (disposizione definitiva), azioni di Task 7–8 (registrano gli eventi), `src/features/members/actions.ts` e `src/features/accounts/actions.ts` (registrano inviti, ruoli e parti nel registro)
- Test: `tests/integration/timeline.test.ts`

**Interfaces:**
- Produces:
  - tabella `timeline_events(id, account_id, entity_type text check in ('contact','company'), entity_id uuid, kind text, occurred_at timestamptz default now(), actor_user_id uuid null, data jsonb default '{}')`, indice `(account_id, entity_type, entity_id, occurred_at desc)`
  - tipi di `kind` nella tappa 1: `'note' | 'created' | 'updated' | 'imported' | 'merged' | 'consent_changed' | 'company_linked' | 'tag_added'`. Le tappe successive ne aggiungono altri
  - `recordTimeline(tx: Tx, e: { accountId: string; entityType: 'contact'|'company'; entityId: string; kind: TimelineKind; actorUserId: string | null; data?: Record<string, unknown> }): Promise<void>`
  - azioni `addNote(entityType, entityId, text: string): Promise<ActionResult<{ id: string }>>`, `updateNote(id, text)`, `deleteNote(id)` (autore o owner)
  - `listTimeline(tx, accountId, entityType, entityId, cursor?: string): Promise<{ items: TimelineItem[]; nextCursor: string | null }>` (20 per pagina)
  - tabella `audit_log(id, account_id, actor_user_id, action text, entity_type text null, entity_id uuid null, details jsonb, created_at)`. RLS: select solo `is_owner`, insert `is_member`, niente update o delete
  - `recordAudit(tx: Tx, e: { accountId: string; actorUserId: string; action: AuditAction; entityType?: string; entityId?: string; details?: Record<string, unknown> }): Promise<void>` con `AuditAction = 'export' | 'bulk_delete' | 'bulk_update' | 'import' | 'undo' | 'erase_person' | 'export_person' | 'member_invited' | 'member_role_changed' | 'member_removed' | 'modules_changed' | 'custom_field_deleted' | 'account_export'`

La scheda segue il design §5.2: dati a sinistra, cronologia al centro, collegamenti a destra. Su telefono diventa una colonna sola con schede "Dati", "Cronologia", "Collegamenti".

- [ ] **Step 1: Scrivi i test che falliscono**

`createContact` registra `kind='created'`. `addNote` compare in `listTimeline` in ordine dal più recente. Un collaborator non vede `audit_log` (select restituisce 0 righe). Le azioni del Task 5 (inviti, cambi di ruolo) scrivono nel registro.

- [ ] **Step 2: Verifica che falliscano**

- [ ] **Step 3: Implementa** (schema, funzioni, collegamento alle azioni esistenti, componente cronologia con caricamento a pagine, pagina `/impostazioni/registro` con filtro per azione)

- [ ] **Step 4: Verifica** — `npm run test:int -- timeline` → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: cronologia, note e registro attività"`

---

### Task 10: Operazioni di massa, annullamento, cestino e unione dei contatti

**Files:**
- Create: `src/db/schema/bulk-ops.ts`, `src/features/bulk-ops/{run.ts,undo.ts,trash.ts,actions.ts}`, `src/features/contacts/merge.ts`, `supabase/migrations/*_purge_trash.sql` (custom), pagina `/cestino`, componente `src/components/bulk-bar.tsx`
- Test: `tests/integration/bulk-ops.test.ts`, `tests/integration/merge.test.ts`

**Interfaces:**
- Consumes: `recordAudit`, `recordTimeline`, `contacts`, `companies`, `entity_tags`, `contact_companies`.
- Produces:
  - tabella `bulk_operations(id, account_id, kind text check in ('import','bulk_update','bulk_delete','bulk_tag','merge','ai_edit'), summary text, created_by, created_at, undone_at null, item_count int)`
  - tabella `bulk_operation_items(id, operation_id fk cascade, account_id, entity_type text, entity_id uuid, before jsonb null, after jsonb null)`. `before = null` → l'operazione ha creato la riga. `after = null` → l'ha eliminata (soft)
  - `type BulkKind = 'import' | 'bulk_update' | 'bulk_delete' | 'bulk_tag' | 'merge' | 'ai_edit'`
  - `runBulkOperation<T>(tx: Tx, ctx: { accountId: string; userId: string }, kind: BulkKind, summary: string, fn: (rec: BulkRecorder) => Promise<T>): Promise<{ operationId: string; result: T }>`, dove `BulkRecorder = { created(entityType, id, after): void; updated(entityType, id, before, after): void; deleted(entityType, id, before): void }`
  - `undoBulkOperation(tx, ctx, operationId: string): Promise<{ restored: number; skipped: { entityId: string; reason: 'modified_after' | 'already_gone' }[] }>`. Una riga si salta se `updated_at` è successivo a `created_at` dell'operazione (Review Focus 6). Rifiuta (`conflict`) se sono passati più di 30 giorni o se l'operazione è già stata annullata
  - soft delete: `softDelete(tx, ctx, entityType: 'contact'|'company', ids: string[]): Promise<{ operationId: string }>` (operazione `bulk_delete`, solo owner se `ids.length > 1`). `restoreFromTrash(tx, ctx, entityType, ids)`
  - tutte le query di elenco e ricerca escludono `deleted_at is not null`
  - funzione SQL `public.purge_expired()` pianificata con `pg_cron` ogni giorno alle 03:00 Europa/Roma: elimina definitivamente persone e aziende con `deleted_at < now() - interval '30 days'` ed elimina gli `bulk_operation_items` delle operazioni più vecchie di 30 giorni
  - `mergeContacts(tx, ctx, keepId: string, mergeId: string): Promise<{ operationId: string }>`: i campi vuoti di `keep` si riempiono con quelli di `merge`. Etichette, collegamenti ad aziende, cronologia e consensi passano a `keep`. `merge` va nel cestino. Si registra la cronologia `kind='merged'`. Operazione `merge` annullabile
  - azioni server per tutte queste funzioni con i controlli di permesso (`bulk_delete` per eliminazioni multiple)

UI: la barra delle azioni di massa compare quando si selezionano righe (aggiungi etichetta, modifica un campo, elimina). Dopo ogni operazione di massa compare un avviso con "Annulla". La pagina `/cestino` ha i pulsanti "Ripristina" ed "Elimina definitivamente", e un elenco "Operazioni recenti" annullabili.

- [ ] **Step 1: Scrivi i test che falliscono**

```ts
test('undo bulk_update restores previous values', ...)
test('undo skips rows modified after the operation', async () => {
  // operazione import crea 3 contatti; poi updateContact su uno di essi
  const r = await undoBulkOperation(tx, ctx, opId)
  expect(r.restored).toBe(2)
  expect(r.skipped).toEqual([{ entityId: editedId, reason: 'modified_after' }])
})
test('undo refused after 30 days', ...)              // created_at retrodatato con adminDb
test('undo refused twice', ...)
test('soft deleted contact hidden from listContacts and restorable', ...)
test('purge_expired removes contacts deleted 31 days ago but not 29', ...)
test('collaborator cannot soft delete more than one contact', ...)
test('merge fills empty fields, moves tags and timeline, trashes the other', ...)
test('undo merge restores both contacts', ...)
```

- [ ] **Step 2: Verifica che falliscano**

- [ ] **Step 3: Implementa** (schema, funzioni, migrazione custom con `create extension if not exists pg_cron` e `cron.schedule`, UI)

- [ ] **Step 4: Verifica** — `npm run test:int -- bulk-ops merge` → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: operazioni annullabili, cestino e unione contatti"`

---

### Task 11: Filtri e segmenti

**Files:**
- Create: `src/features/segments/{types.ts,fields.ts,compile.ts,compile.test.ts,queries.ts,actions.ts}`, `src/db/schema/segments.ts`, `src/components/filter-builder/filter-builder.tsx`, pagine `/segmenti`, `/segmenti/[id]`
- Modify: `/contatti` e `/aziende` (filtri sopra l'elenco, "Salva come segmento")
- Test: `tests/integration/segments.test.ts`

**Interfaces:**
- Consumes: `listContacts`/`listCompanies` (parametro `where`), `CustomFieldDef`, `entity_tags`.
- Produces:
  - ```ts
    type FilterOp = 'eq'|'neq'|'contains'|'not_contains'|'starts_with'|'gt'|'gte'|'lt'|'lte'|'between'|'is_empty'|'is_not_empty'|'in'|'has_tag'|'not_has_tag'|'in_segment'|'linked_to_company'
    type FilterCondition = { field: string; op: FilterOp; value?: unknown }
    type FilterGroup = { match: 'all' | 'any'; conditions: (FilterCondition | FilterGroup)[] }
    type ObjectType = 'contact' | 'company'
    ```
  - `fieldCatalog(objectType: ObjectType, defs: CustomFieldDef[]): FieldSpec[]` con `FieldSpec = { field: string; label: string; type: 'text'|'number'|'date'|'select'|'boolean'|'tags'|'segment'|'company'; ops: FilterOp[]; options?: string[] }`. I campi base delle persone sono `first_name, last_name, email, phone, birth_date, address.city, address.province, source, created_at, tags, segment, company`. I campi personalizzati sono `custom.<key>`. Le tappe successive aggiungono campi di comportamento (ordini, punti, campagne)
  - `compileFilter(def: FilterGroup, ctx: { objectType: ObjectType; accountId: string; defs: CustomFieldDef[] }): SQL` (frammento Drizzle `sql` parametrizzato). Lancia `FilterError` per campo sconosciuto, operatore non ammesso per quel tipo, valore di tipo sbagliato, gruppi annidati oltre 3 livelli
  - tabella `segments(id, account_id, name, object_type, kind text check in ('dynamic','static'), definition jsonb null, created_by, created_at, updated_at)` e `segment_members(segment_id fk cascade, account_id, entity_id, pk(segment_id, entity_id))`
  - azioni `saveSegment(input: { name; objectType; kind; definition?: FilterGroup; entityIds?: string[] })`, `updateSegment`, `deleteSegment`, `addToStaticSegment(segmentId, ids)`, `removeFromStaticSegment(segmentId, ids)`
  - `countSegment(tx, accountId, segmentId): Promise<number>` e `segmentWhere(tx, accountId, segmentId): Promise<SQL>` (riusato da export, ricerca e tappe successive)

Le date nei filtri si interpretano nel fuso Europa/Roma. `contains` è senza differenza tra maiuscole e minuscole (`ilike` con escape di `%` e `_`). `in_segment` su un segmento dinamico ne inserisce la definizione, con un limite di profondità contro i cicli.

- [ ] **Step 1: Scrivi i test che falliscono**

Unit (`compile.test.ts`, confrontando il testo SQL e i parametri generati con `PgDialect().sqlToQuery`):
```ts
test('unknown field throws FilterError', ...)
test('field name never interpolated: "first_name; drop table" throws', ...)
test('contains escapes % and _', ...)                 // valore '50%' → parametro '%50\%%'
test('custom select field uses jsonb text extraction', ...)
test('gt on text field throws', ...)
test('nesting deeper than 3 throws', ...)
```
Integrazione: `city eq Milano AND has_tag VIP` restituisce le righe giuste. Un gruppo `any` funziona. Un segmento dinamico si aggiorna dopo un `updateContact`. Un segmento fisso no. `in_segment` con un segmento di un altro account non trova nulla. **Prestazioni:** con 25.000 contatti generati da `adminDb`, il filtro `address.city eq` + `has_tag` + paginazione risponde in meno di 1 secondo (`performance.now()`).

- [ ] **Step 2: Verifica che falliscano**

- [ ] **Step 3: Implementa** (compilatore, schema, azioni, costruttore di filtri con "+ condizione" e "+ gruppo", pagina segmenti con conteggio, pulsante "Salva come segmento" sopra gli elenchi, filtro per segmento negli elenchi)

Aggiungi gli indici che servono al test di prestazioni (per esempio `(account_id, (address->>'city'))`) e annota nel commit cosa hai aggiunto.

- [ ] **Step 4: Verifica** — `npm run test -- compile && npm run test:int -- segments` → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: filtri e segmenti dinamici e fissi"`

---

### Task 12: Ricerca unica e azioni

**Files:**
- Create: `src/features/search/{actions-registry.ts,actions-registry.test.ts,search.ts}`, `src/components/command-palette.tsx`
- Modify: layout dell'app (barra di ricerca in alto e `Ctrl+K`; icona sul telefono)
- Test: `tests/integration/search.test.ts`

**Interfaces:**
- Consumes: `Modules`, `Role`, `can`, `search_text` con indici trigram.
- Produces:
  - `type AppAction = { id: string; label: string; keywords: string[]; href: string; module?: keyof Modules; permission?: Permission }`
  - `APP_ACTIONS: AppAction[]` per la tappa 1: nuovo contatto, nuova azienda, importa, esporta contatti, esporta aziende, esporta segmento, nuovo segmento, cestino, impostazioni parti/utenti/campi/etichette, registro, esporta tutto l'account
  - `matchActions(q: string, modules: Modules, role: Role): AppAction[]`: confronto senza accenti né maiuscole su etichetta e parole chiave, nasconde le azioni di parti spente e quelle senza permesso, massimo 5
  - `searchAll(tx, accountId, q: string): Promise<{ type: 'contact'|'company'|'segment'; id: string; title: string; subtitle: string; href: string }[]>`: almeno 2 caratteri, massimo 8 per tipo. Per il telefono confronta anche la versione normalizzata del testo cercato

- [ ] **Step 1: Scrivi i test che falliscono**

```ts
test('"esporta" finds export actions for owner', ...)
test('export actions hidden for collaborator', ...)
test('accent-insensitive: "citta" matches "Città"', ...)
test('actions of disabled modules hidden', ...)
```
Integrazione: "345 123" trova il contatto `+393451234567`. Una P.IVA trova l'azienda. Nessun risultato da altri account.

- [ ] **Step 2: Verifica che falliscano**

- [ ] **Step 3: Implementa** (registro azioni, query, finestra di ricerca con risultati raggruppati "Azioni", "Persone", "Aziende", "Segmenti", e navigazione da tastiera)

- [ ] **Step 4: Verifica** — `npm run test -- actions-registry && npm run test:int -- search` → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: ricerca unica di dati e azioni"`

---

### Task 13: Import da CSV ed Excel

**Files:**
- Create: `src/features/import/{decode.ts,parse.ts,mapping.ts,preview.ts,run.ts,*.test.ts}`, pagina `/importa` (procedura a passi), `tests/fixtures/excel-it-1252.csv`, `tests/fixtures/contatti.xlsx`
- Test: `tests/integration/import.test.ts`

**Interfaces:**
- Consumes: `normalizeEmail`, `normalizePhone`, `parseItalianDate`, `validateCustomValues`, `findDuplicateContacts`, `runBulkOperation`, `recordTimeline`, `addTagToMany`.
- Produces:
  - `decodeText(bytes: Uint8Array): string`: rimuove il BOM, prova UTF-8 rigoroso e altrimenti Windows-1252
  - `detectDelimiter(sample: string): ';' | ',' | '\t'`
  - `parseFile(name: string, bytes: Uint8Array): Promise<{ headers: string[]; rows: string[][] }>`: CSV con papaparse, `.xlsx` con exceljs (primo foglio; date di Excel convertite in `aaaa-mm-gg`). Limite di 25.000 righe e 10 MB, oltre il quale esce un errore in italiano
  - `type MappingTarget = 'first_name'|'last_name'|'full_name'|'email'|'phone'|'birth_date'|'address.street'|'address.city'|'address.zip'|'address.province'|'notes'|'company_name'|'vat_number'|'tags'|`custom.${string}`|'ignore'`
  - `suggestColumnMapping(headers: string[], defs: CustomFieldDef[]): Record<string, MappingTarget>`. Sinonimi senza accenti né maiuscole: nome→first_name; cognome→last_name; "nome e cognome"/"nominativo"→full_name; email/e-mail/mail/posta→email; telefono/cellulare/cell/tel/mobile/whatsapp→phone; "data di nascita"/compleanno/nascita→birth_date; indirizzo/via→address.street; città/comune→address.city; cap→address.zip; provincia/prov→address.province; note→notes; azienda/società/"ragione sociale"→company_name; "p.iva"/"partita iva"/piva→vat_number; etichette/tag/categoria→tags; l'etichetta di un campo personalizzato→`custom.<key>`; tutto il resto→ignore
  - `buildPreview(rows, mapping, ctx): Promise<{ valid: ImportRow[]; errors: { row: number; messages: string[] }[]; duplicates: { row: number; existingId: string; matchedOn: 'email'|'phone' }[]; duplicatesInFile: { rows: number[]; matchedOn: 'email'|'phone' }[] }>` (`row` contato da 2, come in Excel). `full_name` si divide alla prima parola. Le etichette si separano con `,` o `;`
  - `runImport(tx, ctx, preview, strategy: 'skip' | 'update' | 'create'): Promise<{ operationId: string; created: number; updated: number; skipped: number }>`: dentro `runBulkOperation('import', ...)`. Con `update` si riempiono e sovrascrivono solo i campi mappati e non vuoti. `company_name` crea o riusa l'azienda (stesso nome senza differenza di maiuscole, oppure stessa P.IVA) e la collega come principale. `source='import'`. Cronologia `kind='imported'`. Registro `action='import'`

Procedura `/importa`: 1) scegli il file e se sono persone o aziende → 2) abbinamento colonne, con l'anteprima di 5 righe per colonna → 3) riepilogo con il numero di validi, errori, doppioni nel CRM, doppioni nel file, la scelta per i doppioni e l'eventuale etichetta da aggiungere a tutti → 4) risultato con il pulsante "Annulla import". Nella tappa 1 l'import di aziende supporta: name, vat_number, tax_code, email, phone, website, indirizzo, tags, campi personalizzati.

- [ ] **Step 1: Scrivi i test che falliscono** (Review Focus 1 e 2)

```ts
test('decodes windows-1252 with BOM-less Excel export', async () => {
  const { rows } = await parseFile('excel-it-1252.csv', readFixture('excel-it-1252.csv'))
  expect(rows[0]).toContain('Niccolò'); expect(rows[0]).toContain('Città di Castello')
})
test('detects semicolon delimiter', () => expect(detectDelimiter('Nome;Cognome;Telefono\nMario;Rossi;345')).toBe(';'))
test('strips UTF-8 BOM', ...)
test('maps italian headers', () => expect(suggestColumnMapping(['Nome','Cognome','E-mail','Cellulare','Città','P.IVA','Data di nascita'], []))
  .toEqual({ 'Nome':'first_name','Cognome':'last_name','E-mail':'email','Cellulare':'phone','Città':'address.city','P.IVA':'vat_number','Data di nascita':'birth_date' }))
test('xlsx dates become ISO', ...)
test('row errors reported with excel row numbers', ...)        // email "mario@" alla riga 3 → errors[0].row === 3
test('in-file duplicates by phone across formats', ...)        // '345 1234567' e '+39 345 123 4567'
```
Integrazione: `strategy='skip'` non tocca i contatti esistenti. `update` sovrascrive solo i campi mappati. Annullare l'import elimina i nuovi contatti e ripristina gli aggiornati. 1.000 righe si importano in meno di 10 secondi.

- [ ] **Step 2: Verifica che falliscano**

- [ ] **Step 3: Crea i file di prova**

`excel-it-1252.csv` salvato in Windows-1252, con `;`, intestazioni italiane, accenti, date `gg/mm/aaaa`, telefoni in formati diversi e una riga con email sbagliata. `contatti.xlsx` con una colonna di date in formato data di Excel.

- [ ] **Step 4: Implementa** i moduli e la procedura `/importa`. La lettura del file avviene sul server: il file si carica con una server action, con il limite di 10 MB. L'anteprima resta in memoria lato client, tra un passo e l'altro, come JSON.

- [ ] **Step 5: Verifica** — `npm run test -- import && npm run test:int -- import` → PASS.

- [ ] **Step 6: Commit** — `git commit -m "feat: import CSV/Excel con anteprima, doppioni e annullamento"`

---

### Task 14: Export di elenchi e dell'intero account

**Files:**
- Create: `src/features/export/{csv.ts,csv.test.ts,xlsx.ts,account-export.ts}`, `src/app/(app)/esporta/route.ts`, pagina `/impostazioni/esporta`
- Modify: `ListPage` (il pulsante Esporta apre la scelta "CSV" o "Excel" ed esporta l'elenco con i filtri e le colonne attuali)
- Test: `tests/integration/export.test.ts`

**Interfaces:**
- Consumes: `listContacts`/`listCompanies`, `compileFilter`, `segmentWhere`, `requirePermission('export')`, `recordAudit`.
- Produces:
  - `escapeCsvCell(v: string): string`: aggiunge `'` davanti se il valore inizia con `=`, `@`, tab o a capo, oppure se inizia con `+` o `-` e non è solo cifre, spazi, `+`, `-`, `(`, `)` e `.`. Mette le virgolette se servono
  - `toCsv(headers: string[], rows: string[][]): string`: separatore `;` (Excel italiano), BOM UTF-8, `\r\n`
  - `toXlsx(headers: string[], rows: (string|number|Date|null)[][]): Promise<Uint8Array>`: tutti i testi come stringa, mai come formula
  - route `GET /esporta?object=contact|company&format=csv|xlsx&segment=<id>&filter=<json codificato>&columns=<csv>`: owner soltanto (altrimenti 403), registro `action='export'` con oggetto e numero di righe, nome file `contatti-AAAA-MM-GG.csv`
  - `buildAccountExport(tx, accountId): Promise<Uint8Array>` (zip con jszip): un CSV per tabella (persone, aziende, collegamenti, etichette, campi personalizzati, cronologia, consensi, segmenti) più `LEGGIMI.txt` che spiega i file. Azione server `exportAccount()` da `/impostazioni/esporta`, solo owner, registro `action='account_export'`

- [ ] **Step 1: Scrivi i test che falliscono** (Review Focus 4)

```ts
test.each([
  ['=HYPERLINK("http://x")', `'=HYPERLINK("http://x")`],
  ['@SUM(A1)', `'@SUM(A1)`],
  ['-2+3', `'-2+3`],
  ['+393451234567', '+393451234567'],
  ['+39 345 123 4567', '+39 345 123 4567'],
  ['Mario', 'Mario'],
])('escapeCsvCell(%s)', (i, o) => expect(escapeCsvCell(i)).toBe(o))
test('toCsv uses ; , BOM and CRLF', ...)
test('toCsv quotes values containing ; or quotes', ...)
```
Integrazione: un collaborator riceve 403 da `/esporta`. L'export rispetta il filtro passato. Ogni export lascia una riga nel registro. Lo zip dell'account contiene `persone.csv` e `LEGGIMI.txt` e nessuna riga di altri account.

- [ ] **Step 2: Verifica che falliscano**

- [ ] **Step 3: Implementa**

- [ ] **Step 4: Verifica** — `npm run test -- csv && npm run test:int -- export` → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: export CSV/Excel e export completo dell'account"`

---

### Task 15: Consensi, diritto all'oblio ed export della persona

**Files:**
- Create: `src/db/schema/gdpr.ts`, `src/features/gdpr/{consents.ts,erase.ts,person-export.ts,actions.ts}`, componente `src/components/consents-card.tsx`
- Modify: scheda persona (riquadro "Privacy" con consensi, "Esporta i dati di questa persona", "Elimina definitivamente"), moduli di nuovo contatto e import (consenso opzionale con origine), `fieldCatalog` (campo filtro `consent.email_marketing`)
- Test: `tests/integration/gdpr.test.ts`

**Interfaces:**
- Produces:
  - `type ConsentPurpose = 'email_marketing' | 'loyalty_profiling'`
  - tabella `consents(id, account_id, contact_id fk cascade, purpose text, status text check in ('granted','revoked'), source text, notice_text text, recorded_at timestamptz default now(), recorded_by uuid null)`. È solo in aggiunta: nessun update o delete tramite RLS. Lo stato attuale è l'ultima riga per `(contact_id, purpose)`
  - `recordConsent(tx, ctx, contactId, purpose, status, source: string, noticeText: string): Promise<void>` (scrive anche la cronologia `consent_changed`)
  - `currentConsents(tx, accountId, contactId): Promise<Record<ConsentPurpose, { status: 'granted'|'revoked'|'unknown'; recordedAt: string | null; source: string | null }>>`
  - filtro `consent.email_marketing` con `eq granted|revoked|unknown` in `fieldCatalog` e `compileFilter`
  - tabella `erasure_log(id, account_id, erased_at, erased_by, reference text)`, dove `reference` è un hash SHA-256 di `contactId` e non contiene dati personali
  - `erasePerson(tx, ctx, contactId): Promise<void>`: solo owner (`erase_person`). Cancella con `delete` la persona e, a cascata, consensi, etichette, collegamenti, cronologia e voci delle operazioni di massa che contengono quella persona in `before` o `after`. Scrive `erasure_log` e il registro `erase_person` senza dati personali
  - `exportPerson(tx, accountId, contactId): Promise<{ filename: string; json: string }>`: dati, campi personalizzati, etichette, aziende collegate, cronologia, consensi. Registro `export_person`

- [ ] **Step 1: Scrivi i test che falliscono**

```ts
test('latest consent row wins', ...)               // granted poi revoked → revoked
test('consents cannot be updated or deleted by members', ...)
test('erasePerson leaves no row mentioning the contact', async () => {
  // persona con note, etichette, consenso, inclusa in un'operazione di import
  await erasePerson(tx, ctx, id)
  // nessuna riga in contacts, timeline_events, entity_tags, consents, contact_companies, bulk_operation_items con il suo id
  // audit_log e erasure_log non contengono nome, email o telefono
})
test('collaborator cannot erase', ...)
test('exportPerson includes consents and timeline', ...)
test('filter consent.email_marketing eq unknown finds people with no consent rows', ...)
```

- [ ] **Step 2: Verifica che falliscano**

- [ ] **Step 3: Implementa**

"Elimina definitivamente" chiede di scrivere `ELIMINA` per confermare e spiega che non si può annullare. Nel nuovo contatto c'è la casella "Ha dato il consenso a ricevere email promozionali", con l'origine predefinita "Raccolto di persona".

- [ ] **Step 4: Verifica** — `npm run test:int -- gdpr` → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: consensi, diritto all'oblio ed export della persona"`

---

### Task 16: Pagina iniziale della tappa 1

**Files:**
- Create: `src/features/home/stats.ts`
- Modify: `src/app/(app)/inizio/page.tsx`
- Test: `tests/integration/home.test.ts`

**Interfaces:**
- Produces: `homeStats(tx, accountId): Promise<{ contacts: number; companies: number; newContactsThisMonth: number; bySource: { source: string; count: number }[]; withEmailConsent: number; segments: { id: string; name: string; count: number }[] }>`. "Questo mese" si calcola nel fuso Europa/Roma. Esclude il cestino.

La pagina mostra queste schede numeriche, i segmenti con il conteggio e, se l'account è vuoto, un invito con tre pulsanti grandi: "Importa i tuoi clienti", "Aggiungi un contatto", "Crea un'etichetta". Il pannello completo arriva nella tappa 5.

- [ ] **Step 1: Scrivi il test che fallisce** — un contatto creato alle 00:30 del 1° del mese, ora di Roma (23:30 UTC del giorno prima), conta nel mese nuovo. I contatti nel cestino non contano.
- [ ] **Step 2: Verifica che fallisca**
- [ ] **Step 3: Implementa**
- [ ] **Step 4: Verifica** — `npm run test:int -- home` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: pagina iniziale con i numeri principali"`

---

### Task 17: Percorsi completi, controllo finale e preparazione alla messa online

**Files:**
- Create: `tests/e2e/critical-paths.spec.ts`, `render.yaml`, `docs/messa-online.md`
- Modify: `README.md`, `PROGETTO.md` (stato della tappa 1, registro sessioni), `docs/superpowers/plans/2026-10-17-roadmap.md` (tappa 1 completata)

**Interfaces:**
- Consumes: tutto quanto sopra.

- [ ] **Step 1: Scrivi i test e2e** (progetti desktop e mobile)

1. Registrazione → `/benvenuto` (pizzeria, persone, fedeltà sì) → `/inizio` con invito all'import.
2. Import di `excel-it-1252.csv` → riepilogo con errori e doppioni → importa → "Annulla import" → elenco vuoto.
3. Nuovo contatto con un telefono già presente → avviso doppione → "Crea comunque".
4. Filtro "Città è Milano" + etichetta → "Salva come segmento" → esporta CSV (download avviato).
5. Ricerca `Ctrl+K` "esporta" → azione → pagina export.
6. Collaboratore: il pulsante Esporta è disabilitato e `/esporta` risponde 403.
7. Utente in due attività: cambia attività e i contatti della prima non compaiono.

- [ ] **Step 2: Esegui tutto**

Run: `npm run typecheck && npm run lint && npm run test && npm run test:int && npm run test:e2e` → Expected: tutto PASS. Correggi e ripeti finché non passa.

- [ ] **Step 3: Prepara la messa online, senza pubblicare**

`render.yaml`: servizio web Node, regione `frankfurt`, piano `free`, build `npm ci && npm run build`, start `npm start`, variabili d'ambiente come in `.env.example` (valori da inserire nella dashboard). `docs/messa-online.md`: i passi per Simone, in parole semplici (creare il progetto Supabase in regione UE, eseguire le migrazioni, creare il servizio Render dal repository, impostare le variabili, configurare gli URL di autenticazione). Nella fase A non ci sono dati reali, e c'è il promemoria che **prima dei dati di un cliente reale** serve il piano con backup (PROGETTO.md §9).

- [ ] **Step 4: Aggiorna i documenti**

`PROGETTO.md`: fase attuale, tappa 1 completata, registro sessioni. Roadmap: tappa 1 → completata, tappa 2 → "piano da scrivere".

- [ ] **Step 5: Commit** — `git commit -m "test: percorsi completi tappa 1 e preparazione messa online"`
