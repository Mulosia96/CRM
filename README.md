# CRM

CRM in abbonamento per attività commerciali, botteghe e piccole aziende.

- Memoria del progetto: [`PROGETTO.md`](PROGETTO.md)
- Design: [`docs/superpowers/specs/2026-10-17-crm-design.md`](docs/superpowers/specs/2026-10-17-crm-design.md)
- Piani di sviluppo: [`docs/superpowers/plans/`](docs/superpowers/plans/)

## Avvio in locale

1. Accendi Docker Desktop.
2. `npm install`
3. `npx supabase start`, poi copia URL e chiavi stampate in `.env.local` (vedi `.env.example`).
4. `npm run db:migrate`
5. `npm run dev` e apri http://localhost:3000

## Siti collegati

- I siti delle attività mandano persone, ordini e punti tramite le **API v1**: guida per chi collega un sito in [`docs/api-siti.md`](docs/api-siti.md). La chiave si crea in *Impostazioni → Siti collegati* e va solo nel server del sito.
- Per i siti senza server: *Impostazioni → Moduli per il sito* dà un modulo di contatto da incollare in qualsiasi pagina.

## Backup

- `npm run backup`: copia del database (in `./backups`, oppure nell'archivio S3 in UE con le variabili `BACKUP_S3_*`). Su GitHub gira da solo ogni lunedì.
- `npm run restore-check -- --file <backup.dump>`: prova di ripristino in un database temporaneo.
- Tutto spiegato in [`docs/backup.md`](docs/backup.md); messa online in [`docs/messa-online.md`](docs/messa-online.md).
