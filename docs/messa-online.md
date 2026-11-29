# Messa online (fase A: solo per Simone, senza dati reali)

Questa guida porta il CRM su internet **per usarlo e provarlo tu**, senza Docker sul computer. Nessun altro può iscriversi. Nella fase A non devono entrare dati di clienti veri.

Servono due account a tuo nome, entrambi con piano gratuito: **Supabase** (database e login) e **Render** (il server). Il codice è già su GitHub (`Mulosia96/crm`).

Cosa funziona online in fase A:
- tutto il CRM, con il pagamento finto (nessun addebito vero);
- le email di accesso (conferma, password dimenticata, inviti), mandate da Supabase;
- **non** partono le email del CRM (campagne, automazioni, avvisi): serve Amazon SES, vedi [`email-invio.md`](email-invio.md).

## 1. Il database su Supabase (in Europa)

1. Su supabase.com crea un nuovo progetto. **Regione: Central EU (Frankfurt)**. Salva in un posto sicuro la password del database che ti chiede.
2. In *Project Settings → API* copia:
   - **Project URL** → sarà `NEXT_PUBLIC_SUPABASE_URL`
   - chiave **anon / publishable** → sarà `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - chiave **service_role / secret** → sarà `SUPABASE_SERVICE_ROLE_KEY` (non va mai mostrata a nessuno)
3. In alto premi **Connect** e copia la stringa **Session pooler** (porta 5432), mettendo la tua password al posto di `[YOUR-PASSWORD]` → sarà `DATABASE_URL`.
4. In *Database → Extensions* accendi **pg_cron** (pulisce il cestino ogni notte).
5. **Spegni la Data API**: *Project Settings → Data API* → disattiva *Enable Data API*. Il CRM parla con il database direttamente: lasciarla accesa permetterebbe a un utente esperto di saltare i controlli del CRM.
6. In *Authentication → Emails → Invite user* sostituisci il link del modello con:
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/password/nuova`
   (senza questo, chi viene invitato non riesce a entrare).

Le tabelle non le crei tu: le crea Render a ogni pubblicazione.

## 2. Il server su Render (Francoforte)

1. Su render.com entra con GitHub e scegli **New → Blueprint**, poi il repository `Mulosia96/crm`. Render legge `render.yaml` e propone il servizio `crm` a Francoforte, piano gratuito.
2. Render chiede le variabili da riempire:
   - le quattro di Supabase (punti 1.2 e 1.3);
   - `SIGNUP_ALLOWLIST`: la tua email. **Solo questo indirizzo potrà iscriversi**;
   - `NEXT_PUBLIC_SITE_URL`: per ora `https://crm.onrender.com`, lo correggi al punto 4.
   Le altre (`BILLING_FAKE_ALLOWED`, `WORKER_IN_WEB`, `EMAIL_LINK_SECRET`) sono già pronte.
3. Premi **Apply**. La prima pubblicazione dura qualche minuto: crea le tabelle e costruisce il CRM.
4. In alto Render mostra l'indirizzo vero (per esempio `https://crm-ab12.onrender.com`). Mettilo:
   - su Render, in *Environment* → `NEXT_PUBLIC_SITE_URL` (Render ripubblica da solo);
   - su Supabase, in *Authentication → URL Configuration*: **Site URL** = l'indirizzo, e in **Redirect URLs** aggiungi `https://<indirizzo>/**`.

Il piano gratuito "si addormenta" dopo 15 minuti senza visite: la prima apertura può richiedere circa un minuto.

## 3. Il tuo account

1. Apri l'indirizzo, vai su **Registrati** con l'email di `SIGNUP_ALLOWLIST`, conferma dal link nell'email e rispondi alle tre domande.
2. **Chiudi le iscrizioni anche su Supabase**: *Authentication → Sign In / Providers* → spegni **Allow new users to sign up**. Gli inviti continuano a funzionare.
3. **Diventa amministratore** (per il pannello `/pannello`): su Supabase apri *SQL Editor* ed esegui, con la tua email:
   ```sql
   insert into public.platform_admins (user_id)
   select id from auth.users where email = 'la-tua-email@esempio.it';
   ```
4. Apri `/pannello`, entra nel tuo account e dai a te stesso dei **mesi gratis** (per esempio 120): così la prova non finisce e il CRM non passa in sola lettura.

## 4. Aggiornamenti

Ogni volta che una modifica viene unita in `main`, Render ripubblica da solo e aggiorna le tabelle. Non devi fare niente.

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
