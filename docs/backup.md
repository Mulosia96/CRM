# Backup del CRM

I dati delle attività sono protetti in due modi (design §6.3):

1. **Backup giornalieri di Supabase** (piano Pro, fase B): Supabase li fa da solo e li tiene 7 giorni. Si ripristinano da *Database → Backups* nel pannello di Supabase.
2. **Copia settimanale esterna**: ogni lunedì alle 02:00 (ora UTC) GitHub esegue `npm run backup` e mette una copia del database in un archivio separato in Europa. Le copie restano **8 settimane**, poi si cancellano da sole.

La copia settimanale serve se succede qualcosa di grave al progetto Supabase (account bloccato, progetto cancellato per sbaglio, errore che rovina i dati e che si scopre dopo più di 7 giorni).

## Cosa contiene

Un file `backup-AAAA-MM-GG.dump` (formato di `pg_dump`) con:

- **i dati del CRM** (schema `public`): attività, persone, aziende, ordini, punti, consensi, cronologia…
- **l'elenco delle migrazioni eseguite** (schema `drizzle`)
- **i login** (schema `auth` di Supabase): email e password cifrate degli utenti. Senza, i dati ripristinati non saprebbero più a chi appartengono.

Il file contiene dati personali: l'archivio deve essere **privato**, in **Europa**, con accesso solo tuo.

## Preparazione (una volta sola)

### 1. L'archivio

Va bene qualsiasi archivio "compatibile S3" con sede in UE. Il più economico per pochi GB è **Backblaze B2** (regione `eu-central-003`, Amsterdam: i primi 10 GB sono gratuiti):

1. Crea un account su backblaze.com e un **bucket privato** (es. `crm-backup`) nella regione EU.
2. Crea una **Application Key** limitata a quel bucket, con permesso di lettura e scrittura. Annota `keyID` e `applicationKey`.
3. L'**endpoint** è quello mostrato nella pagina del bucket, per esempio `https://s3.eu-central-003.backblazeb2.com`; la **regione** è la parte centrale (`eu-central-003`).

### 2. I segreti su GitHub

Nel repository su GitHub: *Settings → Secrets and variables → Actions → New repository secret*. Inserisci:

| Nome del segreto | Valore |
|---|---|
| `BACKUP_DATABASE_URL` | La stringa di connessione di Supabase (*Project Settings → Database → Connection string → Session pooler*, porta 5432) con la password |
| `BACKUP_S3_ENDPOINT` | es. `https://s3.eu-central-003.backblazeb2.com` |
| `BACKUP_S3_REGION` | es. `eu-central-003` |
| `BACKUP_S3_BUCKET` | es. `crm-backup` |
| `BACKUP_S3_ACCESS_KEY_ID` | il `keyID` della Application Key |
| `BACKUP_S3_SECRET_ACCESS_KEY` | la `applicationKey` |

### 3. Primo backup a mano

Su GitHub: *Actions → Backup settimanale → Run workflow*. Dopo un paio di minuti il lavoro diventa verde e nell'archivio compare il file `backup-…dump`. Se diventa rosso, apri il lavoro: il messaggio dice cosa manca (di solito un segreto scritto male).

## Prova di ripristino (obbligatoria prima del primo cliente reale)

Si fa **una volta prima di inserire i dati di un cliente vero**, e poi ogni tanto (per esempio ogni tre mesi). Serve a sapere che il backup funziona davvero, non solo che esiste.

1. Scarica dall'archivio l'ultimo `backup-…dump` nella cartella del progetto.
2. Servono gli strumenti di Postgres 17 (`pg_restore`). Il modo più semplice, con Docker Desktop acceso:
   ```bash
   PG_RESTORE="docker run --rm -i postgres:17 pg_restore" DATABASE_URL="postgresql://..." npm run restore-check -- --file backup-2026-10-19.dump
   ```
   (`DATABASE_URL` è la stessa stringa di `BACKUP_DATABASE_URL`.)
3. Lo script crea sul server un database temporaneo `restore_check_…`, ci ripristina il backup, controlla che i **permessi** siano tornati (registro dei punti e consensi solo in aggiunta, diritti dei siti collegati), confronta il numero di attività, persone, aziende, ordini e movimenti dei punti con quelli attuali, e poi **cancella il database temporaneo**.
4. Se stampa **"Permessi ripristinati"** e **"Ripristino riuscito"**, annota la data in `PROGETTO.md`. Se stampa delle differenze nel numero di righe, controlla se è normale (un backup di una settimana fa ha meno righe di oggi) oppure scrivimi. Se dice che i permessi sono sbagliati, il backup non va bene: scrivimi.

In locale (database di sviluppo in Docker) la stessa prova si fa con gli strumenti dentro il container:

```bash
PG_DUMP="docker exec -i supabase_db_CRM pg_dump" BACKUP_DB_URL="postgresql://postgres:postgres@127.0.0.1:5432/postgres" npm run backup
PG_RESTORE="docker exec -i supabase_db_CRM pg_restore" BACKUP_DB_URL="postgresql://postgres:postgres@127.0.0.1:5432/postgres" npm run restore-check -- --file backups/backup-2026-10-19.dump
```

## Ripristino vero (se succede il disastro)

Prima prova sempre i backup giornalieri di Supabase (punto 1 in alto): sono più recenti e si ripristinano con un clic. La copia settimanale serve quando quelli non ci sono più.

Il backup contiene anche i **permessi** (chi può fare cosa sulle tabelle): sono parte della protezione dei dati, per esempio impediscono di cancellare i movimenti dei punti. Per questo il ripristino va fatto in quest'ordine.

1. **Ferma il CRM** su Render (*Suspend*), così nessuno scrive mentre ripristini.
2. Crea un **nuovo progetto Supabase** in Europa.
3. Nel nuovo progetto, *SQL Editor*, esegui una volta (è la preparazione che fa la migrazione `0016_site_role`):
   ```sql
   create role crm_site nologin;
   grant crm_site to postgres;
   create extension if not exists pg_trgm with schema extensions;
   ```
4. Ripristina i dati del CRM **con i loro permessi** (la stringa è quella del nuovo progetto, *Session pooler*):
   ```bash
   docker run --rm -i postgres:17 pg_restore --no-owner -n public -n drizzle --dbname="postgresql://..." < backup-2026-10-19.dump
   ```
   Sono normali, e si possono ignorare, solo questi messaggi: `schema "public" already exists` e `permission denied to change default privileges`. Qualsiasi altro errore: fermati e scrivimi.
5. Ripristina i **login** (solo i dati degli utenti, il resto dello schema `auth` lo ha già Supabase):
   ```bash
   docker run --rm -i postgres:17 pg_restore --no-owner --data-only -n auth -t users -t identities --dbname="postgresql://..." < backup-2026-10-19.dump
   ```
6. Attiva `pg_cron` da *Database → Extensions* e rimetti la pulizia notturna del cestino (*SQL Editor*):
   ```sql
   select cron.schedule('purge-expired', '0 1 * * *', 'select public.purge_expired()');
   ```
7. Rifai i passi 2.5–2.6 di `docs/messa-online.md` (indirizzi per i login e modello dell'email di invito) e **spegni la Data API** come indicato lì.
8. Su Render aggiorna `DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL` e le chiavi con quelle del nuovo progetto, poi riavvia il servizio.
9. Entra con il tuo account e controlla persone, ordini e punti di un paio di attività. I siti collegati continuano a funzionare con le loro chiavi (le chiavi sono nel backup).

Se qualcosa non torna, non cancellare nulla: scrivimi con il messaggio di errore.
