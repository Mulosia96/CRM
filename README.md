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
