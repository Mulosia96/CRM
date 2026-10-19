# Tappa 2 — Siti e fedeltà: piano di sviluppo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ordini, programma fedeltà configurabile (punti, premi, compleanno, livelli), cassa fedeltà da telefono, chiavi e API per i siti, modulo da incollare, filtri sul comportamento d'acquisto, Scrok collegato al CRM, backup esterni con prova di ripristino. Alla fine la pizzeria Scrok manda clienti, ordini e punti al CRM.

**Architecture:** Stesse fondamenta della tappa 1 (Next.js 16, Drizzle, Supabase, servizi `*For(ctx)` dietro server action sottili). Novità: un ruolo Postgres `crm_site` per le richieste dei siti. `withSiteDb(accountId, fn)` apre una transazione con quel ruolo, e le regole RLS dedicate ammettono solo le righe dell'account della chiave. Le API dei siti sono route handler in `src/app/api/v1/`. Le regole della fedeltà sono funzioni pure in `src/features/loyalty/rules.ts`. Il registro dei punti è solo in aggiunta e il saldo è sempre la somma dei movimenti.

**Tech Stack:** come la tappa 1. In più: `@aws-sdk/client-s3` (upload dei backup su un archivio compatibile S3 in UE), GitHub Actions (backup settimanale), `pg_dump`/`pg_restore` 17.

**Spec:** [`docs/superpowers/specs/2026-10-17-crm-design.md`](../specs/2026-10-17-crm-design.md). Questa tappa copre la riga "2. Siti e fedeltà" di §9: §5.6, §5.7, §5.8, i filtri sul comportamento di §5.4, l'adeguamento di §5.17 (oblio, export, unione) e i backup di §6.3 rimandati dalla tappa 1 ([roadmap](2026-10-17-roadmap.md)). Decisioni e convenzioni della tappa 1: [registro](2026-10-17-tappa-1-registro-esecuzione.md).

## Global Constraints

Valgono tutti i Global Constraints della tappa 1. In più:

- **Importi in centesimi interi** (`*_cents integer`) in database e codice. Si mostrano come `12,50 €` (`formatEuro`) e si leggono anche scritti `12,5`, `12.50`, `€ 12` (`parseEuroToCents`).
- **Registro dei punti solo in aggiunta.** I membri hanno `SELECT` e `INSERT`, e `UPDATE` solo sulla colonna `contact_id` (per l'unione). Niente `DELETE`. Il saldo è `sum(delta)` e non esiste una colonna "saldo".
- **Accrediti una volta sola.** Un indice unico parziale su `(order_id, kind)` per `kind in ('earn','welcome','refund')` garantisce che un ordine non accrediti né rimborsi due volte, anche con richieste ripetute.
- **Riscatti senza saldo negativo.** Ogni riscatto blocca la tessera (`select … for update` su `loyalty_cards`) prima di controllare il saldo.
- **Giorni e mesi nel fuso Europa/Roma** per bonus del giorno, compleanno, "ultimi 12 mesi" e "questo mese".
- **Chiavi dei siti:** formato `crm_site_` + 32 byte casuali in base64url. Si salva solo lo SHA-256 (`key_hash`) più i primi 12 caratteri (`prefix`) per riconoscerla. La chiave intera si mostra **una volta sola**. Una chiave revocata viene rifiutata subito (401).
- **La chiave del sito non arriva mai nel browser.** I siti la usano dal loro server (Scrok: `server.js`). Il modulo da incollare usa un identificativo pubblico del modulo, non la chiave.
- **Richieste dei siti:** solo tramite `withSiteDb`, ruolo `crm_site`, con grant esplicite e solo sulle tabelle elencate nel Task 1. `adminDb` è ammesso solo per trovare la chiave dall'hash, aggiornare `last_used_at` e trovare l'account di un modulo pubblico.
- **Risposte JSON delle API dei siti:** `{ "error": "<italiano>", "code": "unauthorized" | "forbidden" | "not_found" | "invalid" | "conflict" | "rate_limited" }` con lo stato HTTP corrispondente (401, 403, 404, 400, 409, 429).
- **Limiti di frequenza in memoria** (una sola istanza su Render): 120 richieste al minuto per chiave del sito, 10 invii al minuto per indirizzo IP per ogni modulo pubblico.
- Le nuove pagine funzionano a **375 px**. La cassa fedeltà è pensata prima di tutto per il telefono: pulsanti alti almeno 44 px.

## Review Focus

1. **Lo stesso ordine del sito arriva due volte** (il sito ripete la richiesta dopo un errore di rete), oppure "completato" arriva due volte: un solo ordine, un solo accredito di punti. → test nei Task 5 e 9.
2. **Due riscatti nello stesso momento, o con punti ancora "in arrivo":** il saldo non va mai sotto zero, e i punti di ordini non ancora completati non si possono spendere. → test nel Task 4.
3. **Ordine annullato dopo che è stato riscattato un premio:** i punti spesi tornano una volta sola, e non si accreditano punti per quell'ordine. → test nel Task 5.
4. **Fuso orario:** un ordine fatto martedì alle 23:30 UTC è mercoledì all'1:30 a Roma, quindi vale il bonus del mercoledì. Un compleanno l'1 marzo alle 00:30 di Roma è già nel mese giusto. → test nel Task 3.
5. **Chiave revocata o chiave di un'altra attività:** risposta 401, e nessuna lettura o scrittura sui dati di un altro account, nemmeno passando id di un altro account. → test nei Task 1 e 9.
6. **Compleanno il 29 febbraio, regalo già usato quest'anno, cambio d'anno:** regalo disponibile a febbraio anche negli anni non bisestili, una volta all'anno, di nuovo dal 1° gennaio. → test nel Task 3.
7. **Oblio di una persona con ordini e punti:** spariscono i dati personali e i movimenti dei punti. Gli ordini restano anonimi, quindi i totali di vendita non cambiano. → test nel Task 11.

## Rimandato ad altre tappe

- **Punti extra durante un evento** (design §5.6): gli eventi arrivano nella tappa 3. Il programma ha già `multipliers`; la tappa 3 aggiunge il bonus per evento.
- **Scadenza dei punti:** il design elenca la "scadenza" tra i tipi di movimento, ma non dà una regola. In questa tappa i punti non scadono. Il tipo `expire` si aggiunge quando Simone deciderà una regola.
- **Collegare un modulo a una campagna o a un evento** (design §5.8): nella tappa 3. Per ora il modulo aggiunge un'etichetta, che si può usare nei segmenti.
- **Pagina punti per il cliente finale senza un sito di Simone** (design §10): fase 2 del prodotto.

---

## Struttura dei file

```
src/db/schema/sites.ts          site_keys, forms
src/db/schema/orders.ts         orders, order_lines
src/db/schema/loyalty.ts        loyalty_programs, loyalty_rewards, loyalty_cards, loyalty_ledger
src/db/client.ts                withSiteDb accanto a withUserDb (stesso tipo Tx)
src/lib/money.ts                parseEuroToCents, formatEuro
src/lib/rate-limit.ts           rateLimit(key, limit, windowMs)
src/features/sites/             chiavi, autenticazione delle API, moduli pubblici
src/features/orders/            ordini manuali e dei siti, completamento, annullamento
src/features/loyalty/           rules.ts (pure), service.ts (tessere, registro, riscatti), program.ts (impostazioni)
src/features/site-api/          logica delle API v1 (testata), richiamata dai route handler
src/app/api/v1/...              route handler delle API dei siti
src/app/api/forms/[formId]/...  invio dei moduli pubblici (CORS)
src/app/f/[formId]/route.ts     script JS del modulo da incollare
src/app/(app)/ordini/...        elenco e dettaglio ordini
src/app/(app)/fedelta/...       panoramica fedeltà e cassa
src/app/(app)/impostazioni/{fedelta,siti,moduli}/
scripts/backup.ts, scripts/restore-check.ts
.github/workflows/backup.yml
```

**Nuove rotte:** `/ordini`, `/ordini/nuovo`, `/ordini/[id]`, `/fedelta`, `/fedelta/cassa`, `/impostazioni/fedelta`, `/impostazioni/siti`, `/impostazioni/moduli`. **API:** `POST /api/v1/contacts`, `GET /api/v1/loyalty/program`, `GET /api/v1/loyalty/status`, `POST /api/v1/loyalty/enroll`, `POST /api/v1/orders`, `PATCH /api/v1/orders/[externalId]`, `POST /api/forms/[formId]/submit`, `GET /f/[formId]` (script).

---

### Task 1: Ruolo dei siti, chiavi e regole di sicurezza

**Files:**
- Create: `src/db/schema/sites.ts`, `src/features/sites/{keys.ts,keys.test.ts,service.ts,actions.ts}`, `src/app/(app)/impostazioni/siti/page.tsx`, migrazione custom `drizzle/*_site_role.sql`
- Modify: `src/db/client.ts` (aggiunge `withSiteDb`), `src/lib/service-ctx.ts` (aggiunge `TxCtx`), `src/features/gdpr/consents.ts` e `src/features/timeline/service.ts` (accettano `TxCtx`), `src/db/schema/_policies.ts` (aggiunge `sitePolicies`), `src/app/(app)/impostazioni/page.tsx` (voce "Siti collegati")
- Test: `tests/integration/site-keys.test.ts`

**Interfaces:**
- Produces:
  - migrazione custom (prima delle tabelle che la usano): `create role crm_site nologin`, `grant crm_site to postgres`, `grant usage on schema public to crm_site`, funzione `public.site_account_id() returns uuid` (`stable`, legge `current_setting('app.site_account', true)::uuid`)
  - `sitePolicies(table: string, accountId: AnyPgColumn, ops: ('select'|'insert'|'update')[])`: policy `to crm_site` con `account_id = (select public.site_account_id())`. Le grant SQL per `crm_site` stanno in una migrazione custom dopo ogni tabella che lo richiede: `select, insert, update` solo dove serve. Elenco completo a fine tappa: `contacts`, `consents` (select, insert), `timeline_events` (insert), `tags` (select, insert), `entity_tags` (select, insert), `orders`, `order_lines`, `loyalty_programs` (select), `loyalty_rewards` (select), `loyalty_cards`, `loyalty_ledger` (select, insert), `forms` (select). Niente accesso a `memberships`, `audit_log`, `site_keys`, `bulk_*`, `import_uploads`
  - `withSiteDb<T>(accountId: string, fn: (tx: Tx) => Promise<T>): Promise<T>` in `src/db/client.ts`: transazione, `set local role crm_site`, `select set_config('app.site_account', $accountId, true)`
  - `type TxCtx = { accountId: string; userId: string | null }` in `src/lib/service-ctx.ts`: il contesto delle funzioni `*Tx` che girano sia per un utente sia per un sito (`userId: null`). `ServiceCtx` lo estende con `role`. `recordConsent` e le funzioni `*Tx` di questa tappa prendono `TxCtx`; `recordedBy`, `created_by` e `actor_user_id` restano `null` per le richieste dei siti
  - tabella `site_keys(id, account_id, name text, prefix text, key_hash text unique, created_by, created_at, last_used_at null, revoked_at null)` con `memberPolicies` (lettura e gestione da parte dei membri; la colonna `key_hash` non si mostra mai)
  - `generateSiteKey(): { key: string; prefix: string; hash: string }` e `hashSiteKey(key: string): string` in `keys.ts` (puri)
  - `createSiteKeyFor(ctx, name: string): Promise<ActionResult<{ id: string; key: string }>>` (solo owner, `manage_settings`), `revokeSiteKeyFor(ctx, id)`, `listSiteKeys(tx, accountId): Promise<{ id; name; prefix; createdAt; lastUsedAt; revokedAt }[]>`
  - `authenticateSiteKey(authorization: string | null): Promise<{ accountId: string; keyId: string } | null>`: cerca con `adminDb` per `key_hash`, rifiuta le chiavi revocate, aggiorna `last_used_at` al massimo una volta al minuto
  - registro attività: nuove azioni `site_key_created`, `site_key_revoked` (estende `AuditAction`)

Pagina `/impostazioni/siti`: elenco delle chiavi (nome, prefisso, ultimo uso, stato) con i pulsanti "Nuova chiave" e "Revoca". Dopo la creazione la chiave intera compare in un riquadro con "Copia" e l'avviso "Non la vedrai più: incollala ora nel server del sito".

- [ ] **Step 1: Scrivi i test che falliscono**

```ts
// keys.test.ts
test('key has the crm_site_ prefix and 43 random chars', () => expect(generateSiteKey().key).toMatch(/^crm_site_[A-Za-z0-9_-]{43}$/))
test('hash is sha256 hex and stable', () => expect(hashSiteKey('crm_site_x')).toBe(hashSiteKey('crm_site_x')))
test('prefix is the first 12 chars', () => { const k = generateSiteKey(); expect(k.prefix).toBe(k.key.slice(0, 12)) })
```
```ts
// tests/integration/site-keys.test.ts
test('a created key authenticates to its account', ...)            // authenticateSiteKey(`Bearer ${key}`) → { accountId }
test('a revoked key is refused', ...)                                // → null
test('a wrong or malformed header is refused', ...)                  // 'Basic x', 'Bearer ', null → null
test('the stored row never contains the key in clear', ...)          // select * from site_keys: no column equals the key
test('collaborator cannot create keys', ...)                         // → forbidden
test('site role sees only its account', async () => {
  // contatti in A e B; withSiteDb(A) → select da contacts restituisce solo quelli di A
})
test('site role cannot read memberships or audit_log', async () => {
  await expect(withSiteDb(a, tx => tx.select().from(memberships))).rejects.toThrow()   // permission denied
})
```

- [ ] **Step 2: Verifica che falliscano**
- [ ] **Step 3: Implementa** (migrazioni, schema, funzioni, pagina). Le grant per le tabelle dei task successivi si aggiungono nei rispettivi task
- [ ] **Step 4: Verifica** — `npm run test -- keys && npm run test:int -- site-keys` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: chiavi dei siti e ruolo database dedicato"`

---

### Task 2: Ordini

**Files:**
- Create: `src/lib/money.ts`, `src/lib/money.test.ts`, `src/db/schema/orders.ts`, `src/features/orders/{schema.ts,service.ts,actions.ts}`
- Test: `tests/integration/orders.test.ts`

**Interfaces:**
- Produces:
  - `parseEuroToCents(raw: string | number): number | null`: `'12,5'` → 1250, `'12.50'` → 1250, `'€ 12'` → 1200, `'1.234,56'` → 123456. Negativi e testo → null
  - `formatEuro(cents: number): string` → `'12,50 €'` (`Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' })`)
  - tabella `orders(id, account_id, contact_id null fk set null, company_id null fk set null, external_id text null, site_key_id null, channel text check in ('banco','sito','telefono','altro'), status text check in ('pending','completed','cancelled'), total_cents int not null check >= 0, paid_cents int not null` (totale senza i premi omaggio), `points_expected int not null default 0, ordered_at timestamptz, completed_at null, cancelled_at null, notes, created_by null, created_at, updated_at)`. Indici: unico `(account_id, external_id)` dove `external_id is not null`, poi `(account_id, contact_id, status, ordered_at)` e `(account_id, ordered_at)`. Trigger `set_updated_at`
  - tabella `order_lines(id, order_id fk cascade, account_id, name text, quantity int check > 0, unit_price_cents int check >= 0, is_reward bool default false, position int)`
  - RLS: `memberPolicies` su entrambe, più `sitePolicies` (select, insert, update) e le grant per `crm_site`
  - `type OrderInput = { contactId?: string; companyId?: string; channel: 'banco'|'sito'|'telefono'|'altro'; orderedAt?: Date; totalCents?: number; lines?: { name: string; quantity: number; unitPriceCents: number; isReward?: boolean }[]; notes?: string }`. Il totale è la somma delle righe, oppure `totalCents` se non ci sono righe
  - `createOrderFor(ctx, input: OrderInput, status: 'pending' | 'completed' = 'completed'): Promise<ActionResult<{ id: string }>>`: gli ordini inseriti a mano nascono completati. Cronologia `kind='order'` sulla persona o azienda (`TimelineKind` esteso con `'order' | 'points' | 'loyalty_joined'`)
  - `listOrders(tx, accountId, opts: { contactId?; companyId?; status?; channel?; from?: Date; to?: Date; page; pageSize }): Promise<{ rows: OrderRow[]; total: number }>` e `getOrder(tx, accountId, id): Promise<(OrderRow & { lines: OrderLineRow[] }) | null>`
  - `completeOrderTx(tx, ctx: { accountId: string; userId: string | null }, orderId: string): Promise<'completed' | 'already' | 'cancelled'>` e `cancelOrderTx(...)`: transizioni idempotenti. I punti si collegano nel Task 5, qui solo lo stato e `completed_at`/`cancelled_at`

- [ ] **Step 1: Test che falliscono**

```ts
test.each([['12,5', 1250], ['12.50', 1250], ['€ 12', 1200], ['1.234,56', 123456], ['0', 0]])('parseEuroToCents(%s)', (i, o) => expect(parseEuroToCents(i)).toBe(o))
test.each([['-3'], ['dieci'], ['']])('parseEuroToCents(%s) → null', i => expect(parseEuroToCents(i)).toBeNull())
test('formatEuro', () => expect(formatEuro(123456)).toBe('1.234,56 €'))
```
Integrazione: un ordine con righe ha `total_cents` uguale alla somma e `paid_cents` senza le righe premio. Un ordine con importo negativo è rifiutato. Completare due volte restituisce `'already'`. Annullare un ordine completato è rifiutato (`conflict`). `listOrders` non mostra ordini di altri account. Due ordini con lo stesso `external_id` nello stesso account sono rifiutati dal database.

- [ ] **Step 2: Verifica che falliscano** · **Step 3: Implementa** · **Step 4: Verifica** — `npm run test -- money && npm run test:int -- orders` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: ordini e importi in centesimi"`

---

### Task 3: Regole della fedeltà (funzioni pure)

**Files:**
- Create: `src/features/loyalty/rules.ts`, `src/features/loyalty/rules.test.ts`

**Interfaces:**
- Produces:
  ```ts
  type LevelKey = 'nuovo' | 'occasionale' | 'abituale' | 'fedele' | 'vip'
  type LevelRule = { minOrders: number; minSpentCents: number }  // livello raggiunto se ordini >= minOrders OPPURE speso >= minSpentCents
  type LoyaltyProgram = {
    pointsPerEuro: number            // > 0, anche decimale (0,5)
    rounding: 'down' | 'nearest'
    welcomeBonus: number             // punti al primo ordine completato dopo l'iscrizione
    multipliers: { weekday: 0|1|2|3|4|5|6; factor: number }[]   // 0 = domenica
    birthday: { rewardId: string | null; minDaysSinceSet: number }
    levels: Record<Exclude<LevelKey, 'nuovo'>, LevelRule>
  }
  ```
  - `DEFAULT_PROGRAM: LoyaltyProgram` = `{ pointsPerEuro: 1, rounding: 'down', welcomeBonus: 0, multipliers: [], birthday: { rewardId: null, minDaysSinceSet: 30 }, levels: { occasionale: { minOrders: 2, minSpentCents: 3000 }, abituale: { minOrders: 4, minSpentCents: 10000 }, fedele: { minOrders: 12, minSpentCents: 30000 }, vip: { minOrders: 24, minSpentCents: 60000 } } }`
  - `romeParts(d: Date): { year: number; month: number; day: number; weekday: number }` (fuso Europa/Roma, con `Intl.DateTimeFormat`)
  - `pointsForOrder(p: LoyaltyProgram, paidCents: number, orderedAt: Date, firstOrder: boolean): number`: `base = round(paidCents / 100 * pointsPerEuro)` (per difetto oppure al più vicino), moltiplicato per il fattore del giorno a Roma (1 se assente), più `welcomeBonus` se è il primo ordine
  - `birthdayStatus(card: { birthdayDay: number | null; birthdayMonth: number | null; birthdaySetAt: Date | null; birthdayUsedYear: number | null }, minDaysSinceSet: number, now: Date): { state: 'none' | 'available' | 'used' | 'too-new' | 'wait'; days?: number }`. Stessa logica di Scrok (`site/data.js` `birthdayStatus`), ma con mese e anno di Roma
  - `validBirthday(day: number, month: number): boolean` (29 febbraio ammesso)
  - `levelFor(p: LoyaltyProgram, orders12m: number, spentCents12m: number): LevelKey` (il livello più alto raggiunto)
  - `LEVEL_LABEL: Record<LevelKey, string>` = Nuovo, Occasionale, Abituale, Fedele, VIP

- [ ] **Step 1: Test che falliscono** (Review Focus 4 e 6, parità con Scrok)

```ts
const scrok: LoyaltyProgram = { ...DEFAULT_PROGRAM, welcomeBonus: 10, multipliers: [{ weekday: 3, factor: 2 }] }
test('1 point per euro, rounded down', () => expect(pointsForOrder(scrok, 1299, new Date('2026-10-13T10:00:00Z'), false)).toBe(12))   // martedì
test('wednesday doubles', () => expect(pointsForOrder(scrok, 1000, new Date('2026-10-14T10:00:00Z'), false)).toBe(20))
test('tuesday 23:30 UTC is wednesday in Rome', () => expect(pointsForOrder(scrok, 1000, new Date('2026-10-13T23:30:00Z'), false)).toBe(20))
test('welcome bonus on the first order', () => expect(pointsForOrder(scrok, 1000, new Date('2026-10-13T10:00:00Z'), true)).toBe(20))
test('nearest rounding', () => expect(pointsForOrder({ ...DEFAULT_PROGRAM, rounding: 'nearest' }, 1250, new Date('2026-10-13T10:00:00Z'), false)).toBe(13))
test('half point per euro', () => expect(pointsForOrder({ ...DEFAULT_PROGRAM, pointsPerEuro: 0.5 }, 1000, new Date('2026-10-13T10:00:00Z'), false)).toBe(5))
test('birthday available in its month', ...)          // compleanno 14/10, impostato 60 giorni fa, now 2026-10-20 → available
test('birthday used this year', ...)                   // usedYear 2026 → used
test('birthday available again next year', ...)        // usedYear 2025, now 2026-10-05 → available
test('birthday too new', ...)                          // impostato 5 giorni fa, min 30 → too-new con days 25
test('29 february in a non-leap year is available in february', ...)   // now 2027-02-10 → available
test('march 1st 00:30 Rome is already march', ...)     // compleanno 1/3, now 2026-02-28T23:30:00Z → available
test('levels', () => {
  expect(levelFor(DEFAULT_PROGRAM, 1, 500)).toBe('nuovo')
  expect(levelFor(DEFAULT_PROGRAM, 1, 3000)).toBe('occasionale')
  expect(levelFor(DEFAULT_PROGRAM, 30, 0)).toBe('vip')
})
```

- [ ] **Step 2: Verifica che falliscano** · **Step 3: Implementa** · **Step 4: Verifica** — `npm run test -- rules` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: regole pure della fedeltà"`

---

### Task 4: Tessere, premi e registro dei punti

**Files:**
- Create: `src/db/schema/loyalty.ts`, migrazioni (tabelle, grant del registro solo in aggiunta, grant `crm_site`), `src/features/loyalty/{program.ts,service.ts,actions.ts}`
- Test: `tests/integration/loyalty.test.ts`

**Interfaces:**
- Consumes: `LoyaltyProgram`, `DEFAULT_PROGRAM`, `birthdayStatus`, `levelFor` (Task 3), `recordConsent` (tappa 1), `recordTimeline`.
- Produces:
  - `loyalty_programs(account_id pk fk cascade, settings jsonb not null, updated_at)`. Senza riga si usa `DEFAULT_PROGRAM`
  - `loyalty_rewards(id, account_id, name text, cost int check > 0, active bool default true, position int, created_at)`
  - `loyalty_cards(contact_id pk fk contacts cascade, account_id, enrolled_at timestamptz, enrolled_via text check in ('cassa','sito','manuale','import'), birthday_day int null, birthday_month int null, birthday_set_at timestamptz null, birthday_used_year int null)`
  - `loyalty_ledger(id, account_id, contact_id fk cascade, delta int, kind text check in ('earn','welcome','redeem','refund','adjust','birthday'), order_id uuid null fk orders set null, reward_id uuid null fk loyalty_rewards set null, note text null, created_by uuid null, created_at)`. Indice unico parziale `(order_id, kind) where kind in ('earn','welcome','refund')`, e indice `(account_id, contact_id, created_at desc)`. Grant: membri `select, insert` e `update (contact_id)`. `crm_site`: `select, insert`
  - `getProgram(tx, accountId): Promise<LoyaltyProgram>` e `saveProgramFor(ctx, p: LoyaltyProgram): Promise<ActionResult<null>>` (owner, validato con zod: `pointsPerEuro` tra 0,01 e 100, fattori tra 1 e 10, `minDaysSinceSet` tra 0 e 365, soglie crescenti)
  - premi: `listRewards(tx, accountId, opts?: { activeOnly?: boolean })`, `createRewardFor(ctx, { name, cost })`, `updateRewardFor(ctx, id, { name, cost, active })`, `reorderRewardsFor(ctx, ids)` (owner)
  - `type CardStatus = { enrolled: boolean; enrolledAt: string | null; points: number; pendingPoints: number; level: LevelKey; orders12m: number; spentCents12m: number; birthday: { day: number; month: number } | null; birthdayState: ReturnType<typeof birthdayStatus>; rewards: { id: string; name: string; cost: number; affordable: boolean }[] }`
  - `cardStatus(tx, accountId, contactId, now = new Date()): Promise<CardStatus>`: `points` = somma del registro, `pendingPoints` = somma di `points_expected` degli ordini `pending` della persona
  - `enrollTx(tx, ctx, contactId, via: 'cassa'|'sito'|'manuale'|'import', opts?: { birthday?: { day: number; month: number }; consentSource?: string }): Promise<'enrolled' | 'already'>`: crea la tessera, registra il consenso `loyalty_profiling` granted se viene passato `consentSource`, e scrive la cronologia `loyalty_joined`
  - `setBirthdayTx(tx, ctx, contactId, { day, month }): Promise<ActionResult<null>>`: una volta sola (`conflict` se già impostato, come in Scrok); il titolare può correggerlo con `force`
  - `redeemTx(tx, ctx, contactId, rewardId, orderId?: string): Promise<ActionResult<{ ledgerId: string; points: number }>>`: blocca la riga di `loyalty_cards` (`for update`) e controlla che `cost <= somma(delta)`, altrimenti `fail('Servono N punti: ne ha M', 'conflict')`. Scrive `kind='redeem'`, `delta=-cost` e la cronologia `points`
  - `birthdayGiftTx(tx, ctx, contactId, orderId?)`: richiede lo stato `available`, scrive `kind='birthday'` con `delta=0` e il premio del programma, e imposta `birthday_used_year` all'anno di Roma
  - `adjustPointsFor(ctx, contactId, delta: number, note: string): Promise<ActionResult<null>>`: solo owner, nota obbligatoria, `kind='adjust'`
  - versioni `*For(ctx, …)` di enroll, redeem e birthday per le server action e la cassa

- [ ] **Step 1: Test che falliscono** (Review Focus 2)

```ts
test('balance is the sum of the ledger', ...)
test('redeem refuses when balance is too low', ...)                       // 10 punti, premio 15 → conflict, nessuna riga scritta
test('pending points cannot be spent', ...)                               // 0 punti + ordine pending con 50 attesi → redeem 15 rifiutato
test('two parallel redemptions never go below zero', async () => {
  // saldo 20, due redeemTx da 15 in parallelo (due withUserDb) → una ok, una conflict; saldo finale 5
})
test('ledger rows cannot be updated or deleted by members', ...)          // come i consensi
test('birthday gift once per year', ...)
test('birthday can be set once; owner can correct it with force', ...)
test('adjust requires a note and the owner', ...)
test('program falls back to the default when not saved', ...)
test('saveProgram rejects decreasing level thresholds', ...)
test('cardStatus level counts completed orders of the last 12 months only', ...)
```

- [ ] **Step 2: Verifica che falliscano** · **Step 3: Implementa** · **Step 4: Verifica** — `npm run test:int -- loyalty` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: tessere, premi e registro dei punti"`

---

### Task 5: Ordini e punti insieme

**Files:**
- Modify: `src/features/orders/service.ts` (completamento e annullamento con i punti), `src/features/loyalty/service.ts`
- Create: `src/features/orders/with-loyalty.ts`
- Test: `tests/integration/order-points.test.ts`

**Interfaces:**
- Consumes: `pointsForOrder`, `redeemTx`, `birthdayGiftTx`, `completeOrderTx`, `cancelOrderTx`.
- Produces:
  - `placeOrderTx(tx, ctx, input: OrderInput & { status: 'pending' | 'completed'; loyalty?: { join?: boolean; rewardId?: string; birthdayGift?: boolean; birthday?: { day: number; month: number }; consentSource?: string }; externalId?: string; siteKeyId?: string }): Promise<ActionResult<{ id: string; created: boolean; pointsSpent: number; pointsExpected: number }>>`
    1. Con `externalId` già presente nell'account restituisce l'ordine esistente (`created: false`) senza toccare nulla (Review Focus 1).
    2. Con `join` iscrive la persona (se non lo è) e imposta il compleanno se passato.
    3. Riscatta il premio (`redeemTx`) e/o il regalo di compleanno, collegati all'ordine, e aggiunge le righe premio con `unit_price_cents=0, is_reward=true`.
    4. Calcola `points_expected = pointsForOrder(program, paid_cents, ordered_at, primoOrdine)`, dove `primoOrdine` = nessun accredito `earn` precedente per la tessera. Vale 0 se la persona non ha la tessera.
    5. Se `status='completed'`, accredita subito (vedi sotto).
  - `completeOrderWithPointsTx(tx, ctx, orderId)`: completa (Task 2) e, se c'è una tessera, scrive `earn` (base e moltiplicatore) e `welcome` se previsto. Il conteggio usa i valori salvati, quindi lo stesso calcolo anche se il programma cambia nel frattempo. Grazie all'indice unico, un secondo completamento non accredita nulla.
  - `cancelOrderWithPointsTx(tx, ctx, orderId)`: annulla e scrive `refund` con la somma dei `redeem` dell'ordine, una volta sola (Review Focus 3). Il regalo di compleanno usato torna disponibile (`birthday_used_year` = null) se era stato usato con quell'ordine.
  - server action `createOrder(input)`, `completeOrder(id)`, `cancelOrder(id)` per la scheda e la pagina ordini

- [ ] **Step 1: Test che falliscono** (Review Focus 1 e 3)

```ts
test('completing an order earns points once', ...)                       // completa 2 volte → una riga earn
test('first order adds the welcome bonus once', ...)
test('the same externalId twice returns the same order', ...)             // created: false al secondo, una sola riga orders
test('cancel after a redemption refunds once and earns nothing', ...)     // redeem 15, cancel, cancel → saldo iniziale, una riga refund, zero earn
test('cancel gives the birthday gift back', ...)
test('a person without a card earns no points', ...)
test('points use the Rome weekday of ordered_at', ...)                    // ordine con ordered_at martedì 23:30 UTC, programma mercoledì ×2
```

- [ ] **Step 2: Verifica che falliscano** · **Step 3: Implementa** · **Step 4: Verifica** — `npm run test:int -- order-points` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: punti dagli ordini, una volta sola"`

---

### Task 6: Pagine Ordini e Fedeltà, cassa da telefono

**Files:**
- Create: `src/app/(app)/ordini/{page.tsx,nuovo/page.tsx,[id]/page.tsx}`, `src/app/(app)/fedelta/{page.tsx,cassa/page.tsx,cassa/cash-desk.tsx}`, `src/components/loyalty/{loyalty-card.tsx,points-history.tsx}`, `src/components/orders/{order-form.tsx,orders-table.tsx}`
- Modify: `src/features/accounts/modules.ts` (`BUILT_MODULES` += `loyalty`, `orders`; `NavKey` += `'orders'`; voce "Ordini" → `/ordini`), scheda persona (riquadro "Fedeltà" e "Ordini" nella colonna collegamenti), scheda azienda (riquadro "Ordini"), `src/components/timeline/timeline.tsx` (testi per `order`, `points`, `loyalty_joined`)
- Test: `tests/e2e/loyalty.spec.ts`

**Interfaces:**
- Consumes: Task 2, 4, 5. Server action `findContacts` (tappa 1).
- Produces:
  - **Cassa fedeltà** `/fedelta/cassa` (prima di tutto per il telefono):
    1. Campo grande "Telefono o nome", con risultati a pulsanti.
    2. Scheda del cliente: nome, punti, livello, stato del compleanno, premi riscattabili.
    3. Campo "Importo speso" (`parseEuroToCents`) e "Registra acquisto": crea un ordine `banco` completato e mostra "+N punti".
    4. "Riscatta" su ogni premio riscattabile e "Regalo di compleanno" quando è disponibile.
    5. Se il cliente non esiste: "Nuovo cliente" con nome, telefono, la casella "Acconsente alla raccolta punti" (obbligatoria per iscriverlo) e la casella facoltativa "email promozionali". Lo crea e lo iscrive in un passo solo.
  - **Panoramica** `/fedelta`: iscritti, punti in circolazione, clienti per livello, ultimi 20 movimenti e il pulsante grande "Apri la cassa".
  - **Ordini** `/ordini`: `ListPage` con filtri per stato, canale e periodo (questo mese, mese scorso, ultimi 12 mesi), totale del periodo. Pagine "Nuovo ordine" (righe libere o solo importo) e dettaglio ordine (righe, stato, "Segna come completato", "Annulla ordine").
  - **Scheda persona:**
    - riquadro "Fedeltà": iscritta o no ("Iscrivi alla raccolta punti" con consenso), punti, in arrivo, livello, compleanno (impostabile se manca), ultimi 10 movimenti, e "Correggi punti" (solo owner, con nota)
    - riquadro "Ordini": ultimi 5 ordini e il pulsante "Nuovo ordine"

- [ ] **Step 1: Test e2e che falliscono** (progetto mobile per la cassa)

```ts
test('cash desk: new customer, purchase, points, reward', async ({ page, loggedInOwner }) => {
  // seed: programma 1 punto/€, premio "Bibita" 15 punti
  // /fedelta/cassa → "Nuovo cliente" (nome, telefono, consenso) → "Importo speso" 20 → "Registra acquisto" → testo "+20 punti"
  // → "Riscatta" su Bibita → saldo 5
})
test('orders page shows the period total', ...)
test('owner corrects points with a note; the movement appears in the history', ...)
```

- [ ] **Step 2: Verifica che falliscano** · **Step 3: Implementa** · **Step 4: Verifica** — `npx playwright test loyalty` → PASS su desktop e mobile
- [ ] **Step 5: Commit** — `git commit -m "feat: cassa fedeltà, pagine ordini e fedeltà"`

---

### Task 7: Impostazioni della fedeltà

**Files:**
- Create: `src/app/(app)/impostazioni/fedelta/{page.tsx,program-form.tsx,rewards-manager.tsx}`
- Modify: `src/app/(app)/impostazioni/page.tsx` (voce "Fedeltà", visibile solo con la parte `loyalty` accesa)
- Test: `tests/e2e/loyalty-settings.spec.ts`

**Interfaces:**
- Consumes: `getProgram`, `saveProgramFor`, premi (Task 4), `LEVEL_LABEL`.
- Produces: pagina con:
  - Punti per euro e arrotondamento (con esempio vivo: "Una spesa di 12,50 € dà N punti").
  - Bonus di benvenuto.
  - Giorni con punti moltiplicati (giorno della settimana e fattore).
  - Premi: nome, costo, attivo, ordine.
  - Regalo di compleanno: quale premio e giorni minimi dall'inserimento della data.
  - Soglie dei livelli (ordini e speso negli ultimi 12 mesi).

  Solo il titolare salva. Il collaboratore vede le regole in sola lettura.

- [ ] **Step 1: Test e2e che fallisce** — il titolare imposta 2 punti per euro e il premio "Margherita 60" e salva. In cassa, un acquisto di 20 € mostra "+40 punti" e il premio "Margherita" compare tra quelli riscattabili con 60 punti. Il collaboratore apre la pagina e vede i campi disabilitati
- [ ] **Step 2: Verifica che fallisca** · **Step 3: Implementa** · **Step 4: Verifica** — `npx playwright test loyalty-settings` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: impostazioni del programma fedeltà"`

---

### Task 8: Logica delle API dei siti

**Files:**
- Create: `src/features/site-api/{contacts.ts,loyalty.ts,orders.ts,schemas.ts}`, `src/lib/rate-limit.ts`, `src/lib/rate-limit.test.ts`
- Test: `tests/integration/site-api.test.ts`

**Interfaces:**
- Consumes: `withSiteDb`, `placeOrderTx`, `completeOrderWithPointsTx`, `cancelOrderWithPointsTx`, `enrollTx`, `setBirthdayTx`, `cardStatus`, `getProgram`, `listRewards`, `recordConsent`, `normalizePhone`, `normalizeEmail`.
- Produces (ogni funzione prende `site: { accountId: string; keyId: string }` e restituisce `ActionResult`; il contesto per i servizi è `{ accountId, userId: null, role: 'collaborator' }` e la cronologia ha `actor_user_id = null` con `data.source = 'sito'`):
  - `type SitePerson = { email?: string; phone?: string; firstName?: string; lastName?: string; name?: string }`. `name` si divide in nome e cognome come nell'import
  - `findOrCreatePerson(tx, site, p: SitePerson): Promise<{ contactId: string; created: boolean }>`: cerca per email, poi per telefono normalizzato, tra i contatti non eliminati. Se non trova crea con `source='site'`. Se trova, completa solo i campi vuoti
  - `siteUpsertContact(site, body: SitePerson & { consents?: { email_marketing?: boolean; loyalty_profiling?: boolean }; consentText?: string })`: i consensi passati con `true` si registrano `granted` con origine "Sito". Una revoca già presente non si sovrascrive (stessa regola dell'import)
  - `siteProgram(site)` → `{ pointsPerEuro, rounding, welcomeBonus, multipliers, rewards: { id, name, cost }[], birthdayGift: { id, name } | null, minDaysSinceSet }`
  - `siteLoyaltyStatus(site, q: { phone?: string; email?: string })` → `CardStatus` della persona trovata, oppure `{ enrolled: false }` (mai 404, così un sito non rivela chi è cliente). Senza `phone` né `email` → `invalid`
  - `siteEnroll(site, body: SitePerson & { birthday?: { day; month }; consentText: string })`: `consentText` obbligatorio (registrato con il consenso `loyalty_profiling`)
  - `siteCreateOrder(site, body: { externalId: string; person: SitePerson; orderedAt?: string; status?: 'pending' | 'completed'; lines: { name; quantity; unitPriceCents }[]; notes?: string; loyalty?: { join?: boolean; rewardId?: string; birthdayGift?: boolean; birthday?: { day; month }; consentText?: string } })` → `{ orderId, created, pointsSpent, pointsExpected }`. Per gli ordini del sito `channel='sito'`. `externalId` è obbligatorio (1–100 caratteri)
  - `siteUpdateOrder(site, externalId, { status: 'completed' | 'cancelled' })`
  - schemi zod in `schemas.ts` con messaggi in italiano. Limiti: `lines` al massimo 100, `quantity` 1–999, `unitPriceCents` 0–1.000.000, testi tagliati a 200 caratteri
  - `rateLimit(key: string, limit: number, windowMs: number): boolean` (finestra scorrevole in memoria, con pulizia delle chiavi scadute)

- [ ] **Step 1: Test che falliscono** (Review Focus 1 e 5)

```ts
test('order from the site twice with the same externalId → one order, one earn after completion', ...)
test('completed twice → points once', ...)
test('a person is matched by phone written differently', ...)            // '345 123 4567' trova +393451234567
test('status of an unknown phone is { enrolled: false }', ...)
test('a reward id of another account is refused', ...)                    // not_found, nessuna riga scritta
test('the site cannot touch an order of another account by externalId', ...)  // stessa externalId in B → A non la vede
test('site upsert does not overwrite a revoked consent', ...)
test('rateLimit allows 3 then blocks the 4th in the window', ...)         // unit
```

- [ ] **Step 2: Verifica che falliscano** · **Step 3: Implementa** · **Step 4: Verifica** — `npm run test -- rate-limit && npm run test:int -- site-api` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: logica delle API dei siti"`

---

### Task 9: Route handler delle API v1

**Files:**
- Create: `src/app/api/v1/contacts/route.ts`, `src/app/api/v1/loyalty/{program,status,enroll}/route.ts`, `src/app/api/v1/orders/route.ts`, `src/app/api/v1/orders/[externalId]/route.ts`, `src/features/site-api/http.ts`, `docs/api-siti.md`
- Modify: `src/proxy.ts` (`/api/v1`, `/api/forms` e `/f` pubblici per il proxy: l'autenticazione la fa la chiave, o il modulo è pubblico)
- Test: `tests/e2e/site-api.spec.ts` (usa `request` di Playwright contro il server di sviluppo)

**Interfaces:**
- Consumes: `authenticateSiteKey`, funzioni del Task 8, `rateLimit`.
- Produces:
  - `withSite(request: Request, handler: (site) => Promise<ActionResult<T>>, okStatus = 200): Promise<Response>` in `http.ts`. Controlla la chiave (401 se manca o è revocata) e il limite di 120 al minuto per chiave (429). Traduce `ActionResult` nello stato HTTP (vedi Global Constraints) e restituisce il JSON. Il corpo è al massimo 100 KB (413 oltre)
  - le route chiamano solo `withSite` e una funzione del Task 8. `POST /api/v1/orders` risponde 201 se creato e 200 se esisteva già
  - `docs/api-siti.md`: guida per chi collega un sito, in italiano, con un esempio `curl` per ogni endpoint e la tabella degli errori

- [ ] **Step 1: Test e2e che falliscono** (Review Focus 5)

```ts
test('no key → 401, revoked key → 401', ...)
test('POST /api/v1/orders twice → 201 then 200, same orderId', ...)
test('PATCH completed then GET status shows the points', ...)
test('body over 100 KB → 413', ...)
test('key of account A cannot read status of a person of account B', ...)   // { enrolled: false }
```

- [ ] **Step 2: Verifica che falliscano** · **Step 3: Implementa** · **Step 4: Verifica** — `npx playwright test site-api --project=desktop` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: API v1 per i siti collegati"`

---

### Task 10: Modulo da incollare

**Files:**
- Create: `src/db/schema/sites.ts` (aggiunge `forms`), `src/features/sites/forms.ts`, `src/app/(app)/impostazioni/moduli/page.tsx`, `src/app/f/[formId]/route.ts`, `src/app/api/forms/[formId]/submit/route.ts`
- Test: `tests/integration/forms.test.ts`, `tests/e2e/form-embed.spec.ts`

**Interfaces:**
- Produces:
  - tabella `forms(id uuid pk, account_id, name, fields text[] check sottoinsieme di {'name','email','phone','message'}, require_consent_email bool default false, consent_text text, tag_id uuid null, success_message text, active bool, created_at)`. `memberPolicies` più `sitePolicies(select)`
  - `createFormFor(ctx, input)`, `updateFormFor`, `listForms` (owner per crea e modifica)
  - `GET /f/{formId}` → JavaScript (`Content-Type: text/javascript`, cache 5 minuti). Lo script crea il modulo dentro l'elemento `<div data-crm-form="{formId}"></div>` della pagina, con campi, casella del consenso, un campo nascosto anti-spam (`website`) e invio via `fetch`. Mostra il messaggio di conferma o l'errore. Nessuna libreria esterna
  - `POST /api/forms/{formId}/submit` (CORS `*`, anche `OPTIONS`): trova l'account del modulo (con `adminDb`, solo l'id), limita a 10 invii al minuto per IP e modulo, scarta in silenzio se il campo nascosto è pieno (risponde ok). Poi, in `withSiteDb`: trova o crea la persona (`source='form'`), registra il consenso email se spuntato (origine "Modulo: <nome>", testo `consent_text`), aggiunge l'etichetta del modulo, scrive la cronologia `kind='form'` con il messaggio (`TimelineKind` += `'form'`)
  - pagina `/impostazioni/moduli`: elenco, crea o modifica, e "Copia il codice" con lo snippet `<div data-crm-form="…"></div><script src="https://<sito-crm>/f/…" async></script>`. Lo script è nostro e cambia con gli aggiornamenti, quindi niente `integrity` (SRI): un hash fisso romperebbe i moduli già incollati

- [ ] **Step 1: Test che falliscono**

Integrazione: un invio crea la persona con origine "Modulo" e l'etichetta. Senza email né telefono → `invalid`. Il campo anti-spam pieno non crea nulla. Un modulo disattivato risponde 404. Un modulo di un altro account non si può usare per scrivere nell'account sbagliato.
E2E: una pagina HTML di prova (servita da Playwright con `page.setContent`) incolla lo snippet, compila e invia, e la persona compare in `/contatti`.

- [ ] **Step 2: Verifica che falliscano** · **Step 3: Implementa** · **Step 4: Verifica** — `npm run test:int -- forms && npx playwright test form-embed --project=desktop` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: modulo da incollare nei siti"`

---

### Task 11: Filtri sul comportamento, unione, oblio ed export

**Files:**
- Modify: `src/features/segments/{fields.ts,compile.ts,types.ts}`, `src/features/lists/load.ts` (passa il programma al compilatore), `src/features/contacts/merge.ts`, `src/features/bulk-ops/{run.ts,service.ts}`, `src/features/gdpr/{erase.ts,person-export.ts}`, `src/features/export/service.ts`, `src/features/home/stats.ts`, `src/app/(app)/inizio/page.tsx`
- Test: `tests/integration/behaviour-filters.test.ts`, aggiunte a `tests/integration/{gdpr,merge,export}.test.ts`

**Interfaces:**
- Produces:
  - campi filtro (solo persone): `orders.last_date` (data), `orders.count_12m` (numero), `orders.total_12m` (numero in euro, convertito in centesimi nel compilatore), `loyalty.points` (numero), `loyalty.enrolled` (sì/no), `loyalty.level` (scelta tra i `LEVEL_LABEL`). Il livello si calcola in SQL con le soglie del programma, passate in `CompileCtx.loyalty?: LoyaltyProgram`. Si contano solo gli ordini `completed`; i 12 mesi partono da adesso nel fuso di Roma
  - unione: ordini, movimenti dei punti e tessera passano alla persona tenuta (la tessera solo se la tenuta non ce l'ha), registrati come elementi `order`, `loyalty_entry` e `loyalty_card` dell'operazione e annullabili. `BulkEntityType` va esteso di conseguenza
  - oblio: la tessera e i movimenti dei punti si cancellano (in cascata con la persona); gli ordini restano con `contact_id = null` e `notes = null` (Review Focus 7)
  - export della persona: aggiunge `ordini` e `punti`. Export dell'account: aggiunge `ordini.csv`, `righe-ordini.csv`, `punti.csv`, `tessere.csv`, `premi.csv`
  - pagina iniziale: "Vendite di questo mese" (somma degli ordini completati, fuso Roma) e "Iscritti alla fedeltà" quando le parti sono accese

- [ ] **Step 1: Test che falliscono** (Review Focus 7)

```ts
test('filter orders.total_12m gt 100 finds who spent more than 100 € in completed orders', ...)
test('filter loyalty.level eq vip uses the program thresholds', ...)
test('orders older than 12 months do not count', ...)
test('25.000 contacts with 50.000 orders: total_12m filter under 1 second', ...)   // con gli indici del Task 2
test('erasing a person keeps their orders anonymous and the month total unchanged', ...)
test('merge moves orders, points and card; undo moves them back', ...)
test('account zip contains ordini.csv and punti.csv', ...)
```

- [ ] **Step 2: Verifica che falliscano** · **Step 3: Implementa** · **Step 4: Verifica** — `npm run test:int -- behaviour-filters gdpr merge export` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: filtri su ordini e fedeltà; unione, oblio ed export aggiornati"`

---

### Task 12: Scrok collegato al CRM

**Files (nella cartella `C:\Users\Simone\Documents\Sito web Sckrok`):**
- Create: `crm.js` (client delle API v1, solo lato server), `.gitignore` (`dati/`, `.env`), `crm.test.mjs` (test con `node --test`)
- Modify: `server.js`, `site/api.js`, `site/morsi.js`, `site/order.js`, `CLAUDE.md`, `PROGETTO.md` di Scrok
- Test: `tests/e2e/scrok.spec.ts` nel CRM (avvia Scrok se `SCROK_DIR` esiste, altrimenti `skip`)

**Interfaces:**
- Consumes: le API v1 (Task 9) e `docs/api-siti.md`.
- Produces:
  - **Prima di toccare Scrok:** `git init` nella cartella, commit di tutto lo stato attuale ("stato prima del collegamento al CRM"), escluso `dati/ordini.json`.
  - `crm.js`: `createCrmClient({ url, key }): { program(): Promise<…>; status(phone): Promise<…>; enroll(body); setBirthday(phone, b); createOrder(body); updateOrder(externalId, status) }`, con timeout di 5 s ed errori del CRM riportati in italiano.
  - `server.js`: se le variabili d'ambiente `CRM_URL` e `CRM_SITE_KEY` sono impostate (lette da `.env` con `process.loadEnvFile` se esiste), allora:
    - `POST /api/orders` invia l'ordine al CRM (`externalId` = id dell'ordine Scrok, `status: 'pending'`, adesione, premio e compleanno)
    - `PATCH … ritirato` chiama `updateOrder(…, 'completed')`
    - `POST /api/morsi` e `POST /api/morsi/compleanno` leggono e scrivono dal CRM
    - nuovo `GET /api/morsi/programma` restituisce premi, bonus, giorni moltiplicati e regalo dal CRM

    Senza variabili tutto resta com'è oggi.
  - `site/*.js`: in modalità server con il CRM, all'avvio la pagina chiede `/api/morsi/programma` e aggiorna sul posto `MORSI`, `REWARDS` e `BIRTHDAY` prima di disegnare. Le regole orarie dei premi serali di Scrok (`evening`) restano locali e si abbinano per nome del premio.
  - il file per il telefono (`per il telefono/Scrok-demo.html`) **non cambia**: funziona senza CRM e senza rete.
  - la logica duplicata dei morsi in `server.js` resta solo come modalità senza CRM, con un commento che lo dice.

- [ ] **Step 1: Test che falliscono**
  - `crm.test.mjs` (in Scrok): `createCrmClient` manda `Authorization: Bearer` e il JSON giusto (server finto con `node:http`), e traduce un 409 del CRM nel messaggio italiano.
  - `tests/e2e/scrok.spec.ts` (nel CRM): crea una chiave via seed e avvia Scrok con `CRM_URL=http://localhost:3000` e la chiave. Poi ordina una pizza spuntando i morsi, passa l'ordine a "ritirato" dal pannello negozio, e nel CRM trova la persona con l'ordine e i punti.

- [ ] **Step 2: Verifica che falliscano** · **Step 3: Implementa** · **Step 4: Verifica** — `node --test crm.test.mjs` (in Scrok) e `npx playwright test scrok --project=desktop` (nel CRM) → PASS. Controllo a mano: senza `.env` Scrok funziona come prima.
- [ ] **Step 5: Commit** in entrambi i repository — Scrok: `git commit -m "Collegamento al CRM (facoltativo)"`; CRM: `git commit -m "test: Scrok collegato al CRM"`

---

### Task 13: Backup esterni e prova di ripristino

**Files:**
- Create: `scripts/backup.ts`, `scripts/restore-check.ts`, `.github/workflows/backup.yml`, `docs/backup.md`
- Modify: `package.json` (script `backup`, `restore-check`; dipendenza `@aws-sdk/client-s3`), `docs/messa-online.md` (sezione "Fase B: prima del primo cliente reale"), `.env.example`
- Test: `tests/integration/backup.test.ts`

**Interfaces:**
- Produces:
  - `scripts/backup.ts`:
    1. `pg_dump --format=custom --no-owner --no-privileges --schema=public --schema=drizzle` su `DATABASE_URL` (binario da `PG_DUMP`, predefinito `pg_dump`) in `backup-AAAA-MM-GG.dump`.
    2. Carica il file su un archivio S3 compatibile in UE (`BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`).
    3. Cancella dall'archivio i backup più vecchi di 8 settimane.

    Stampa dimensione e nome. Senza le variabili S3 salva solo in locale (`./backups/`, nel `.gitignore`).
  - `scripts/restore-check.ts --file <dump>`: crea il database `restore_check_<timestamp>` sullo stesso server, esegue `pg_restore` (binario da `PG_RESTORE`), confronta il numero di righe di `accounts`, `contacts`, `companies`, `orders`, `loyalty_ledger` con l'originale, stampa "Ripristino riuscito" o le differenze, e cancella il database di prova. Esce con codice 1 se qualcosa non torna.
  - `.github/workflows/backup.yml`: ogni lunedì alle 02:00 UTC e anche a mano (`workflow_dispatch`). Installa `postgresql-client-17` ed esegue `npm ci && npm run backup` con i segreti del repository. Una cosa per Simone: i segreti si inseriscono in GitHub a mano, istruzioni in `docs/backup.md`.
  - `docs/backup.md`: dove sono i backup, come ripristinare passo per passo, e come provare il ripristino una volta prima del primo cliente reale (obbligatorio, design §6.3).

- [ ] **Step 1: Test che fallisce** — `backup.test.ts`: con il database locale (binari presi dal container: `PG_DUMP="docker exec -i supabase_db_CRM pg_dump"` e simile per `pg_restore`, impostati dal test) esegue `backup` senza S3 e poi `restore-check` sul file prodotto. Si aspetta codice 0 e la frase "Ripristino riuscito".
- [ ] **Step 2: Verifica che fallisca** · **Step 3: Implementa** · **Step 4: Verifica** — `npm run test:int -- backup` → PASS
- [ ] **Step 5: Commit** — `git commit -m "feat: backup settimanale esterno e prova di ripristino"`

---

### Task 14: Percorsi completi e chiusura della tappa

**Files:**
- Create: `tests/e2e/critical-paths-2.spec.ts`
- Modify: `PROGETTO.md`, `docs/superpowers/plans/2026-10-17-roadmap.md`, `README.md` (API dei siti, backup), `CLAUDE.md` (comandi nuovi)

- [ ] **Step 1: Scrivi i test e2e** (progetti desktop e mobile)
  1. Accendi la fedeltà dalle impostazioni → imposta le regole → la voce "Fedeltà" compare nel menu.
  2. Cassa da telefono: nuovo cliente, acquisto, riscatto, regalo di compleanno.
  3. Crea una chiave del sito → un ordine dall'API → la persona e l'ordine compaiono nel CRM → revoca della chiave → 401.
  4. Filtro "Livello fedeltà è VIP" → salva come segmento → esporta.
  5. Il collaboratore: usa la cassa, non può correggere punti né creare chiavi.
- [ ] **Step 2: Esegui tutto** — `npm run typecheck && npm run lint && npm run test && npm run test:int && npm run test:e2e && npm run build` → tutto PASS
- [ ] **Step 3: Aggiorna i documenti** — PROGETTO.md (fase e registro sessioni), roadmap (tappa 2 completata, tappa 3 "piano da scrivere"), README e CLAUDE.md
- [ ] **Step 4: Commit** — `git commit -m "test: percorsi completi tappa 2"`
