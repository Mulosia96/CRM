# Messa online della tappa 1 (fase A: prove, senza dati reali)

Questa guida porta il CRM su internet **per provarlo**. Nella fase A non devono entrare dati di clienti veri.

> **Prima di inserire i dati di un cliente reale** (anche la pizzeria in prova gratuita) serve la **fase B**: database a pagamento con backup giornalieri, più la copia settimanale e una prova di ripristino (tappa 2). Vedi `PROGETTO.md` §9.

Servono tre account intestati a te: **GitHub** (per il codice), **Supabase** (database e login) e **Render** (il server). Tutti hanno un piano gratuito.

## 1. Il codice su GitHub

1. Crea un repository **privato** su GitHub, per esempio `crm`.
2. Dalla cartella del progetto:
   ```bash
   git remote add origin https://github.com/<tuo-utente>/crm.git
   git push -u origin main tappa-1
   ```

## 2. Il database su Supabase (in Europa)

1. Su supabase.com crea un nuovo progetto. **Regione: Central EU (Frankfurt)**. Salva in un posto sicuro la password del database che ti chiede.
2. In *Project Settings → API* copia:
   - **Project URL** → sarà `NEXT_PUBLIC_SUPABASE_URL`
   - chiave **anon / publishable** → sarà `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - chiave **service_role / secret** → sarà `SUPABASE_SERVICE_ROLE_KEY` (non va mai mostrata a nessuno)
3. In *Project Settings → Database → Connection string* copia la stringa **Session pooler** (porta 5432) con la tua password → sarà `DATABASE_URL`.
4. Crea le tabelle: dalla cartella del progetto, sul tuo PC, esegui una volta (la stringa è quella del punto 3):
   ```bash
   DATABASE_URL="postgresql://..." npx drizzle-kit migrate
   ```
   Le migrazioni attivano anche `pg_cron`, che pulisce il cestino ogni notte. Se Supabase rifiuta `pg_cron`, attivalo da *Database → Extensions* e riesegui il comando.
5. In *Authentication → URL Configuration*:
   - **Site URL**: l'indirizzo che Render darà al servizio (punto 3.3), per esempio `https://crm-xxxx.onrender.com`
   - **Redirect URLs**: aggiungi `https://crm-xxxx.onrender.com/**`
6. In *Authentication → Emails → Invite user* sostituisci il link del modello con:
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/password/nuova`
   (è il modello di `supabase/templates/invite.html`: senza questo, chi viene invitato non riesce a entrare).
7. **Spegni la Data API**: *Project Settings → Data API* → disattiva *Enable Data API* (oppure togli `public` dagli *Exposed schemas*). Il CRM usa Supabase solo per i login e parla con il database direttamente: la Data API non serve, e lasciarla accesa permetterebbe a un utente esperto di scrivere nelle tabelle saltando i controlli dell'app (per esempio aggiungere punti).
8. Per i login vanno bene le email di Supabase (hanno un limite di poche email all'ora). Le email delle campagne partono da Amazon SES: vedi [`email-invio.md`](email-invio.md).

## 3. Il server su Render (Francoforte)

1. Su render.com scegli **New → Blueprint** e collega il repository GitHub. Render legge `render.yaml` e propone il servizio `crm` a Francoforte, piano gratuito.
2. Inserisci le quattro variabili d'ambiente copiate da Supabase, più `NEXT_PUBLIC_SITE_URL` con l'indirizzo del sito su Render (lo vedi al punto 3.3; all'inizio puoi rimetterlo dopo il primo avvio).
3. Avvia. Alla fine Render mostra l'indirizzo del sito (`https://crm-xxxx.onrender.com`): rimettilo nel punto 2.5 se non l'avevi ancora.
4. Il piano gratuito "si addormenta" dopo un po' di inattività: la prima apertura può richiedere circa un minuto. Per i clienti veri si passa al piano a pagamento (fase B).

## 4. Prova

Apri l'indirizzo, crea un account con una tua email, rispondi alle tre domande e prova import, filtri, segmenti ed export con dati inventati.

## Invio delle email

Per mandare email vere (Amazon SES, dominio, record DNS, notifiche di rimbalzi e spam) segui [`email-invio.md`](email-invio.md). In fase A tieni impostato `EMAIL_TEST_ALLOWLIST`: il CRM manda solo alle tue caselle di prova.

## Fase B: prima del primo cliente reale

Il giorno in cui entrano i dati di un'attività vera (anche in prova gratuita), **prima** di importarli:

1. **Supabase Pro** (circa 25 $/mese): backup giornalieri tenuti 7 giorni. *Organization → Billing*.
2. **Render a pagamento** (piano Starter): il server non si addormenta più.
3. **Copia settimanale esterna**: archivio in UE e segreti su GitHub come in `docs/backup.md`, poi un primo backup a mano (*Actions → Backup settimanale → Run workflow*).
4. **Prova di ripristino** una volta, come in `docs/backup.md`: solo quando stampa "Ripristino riuscito" si possono inserire dati veri. Annota la data in `PROGETTO.md`.
5. Se l'attività ha un sito collegato: `NEXT_PUBLIC_SITE_URL` deve essere l'indirizzo vero del CRM (serve per i moduli da incollare), e la chiave del sito va **solo** nel server del sito.

## Cosa NON fare in fase A

- Non importare i clienti di un'attività reale.
- Non condividere la chiave `service_role`.
- Non usare il marchio di attività reali senza il loro consenso.
