# Stato: CRM
aggiornato: 2026-11-29
fase: tappa 8 (abbonamenti) completata sul ramo della PR #5, da rivedere e unire; tappe 5, 6 e 7 in main; tappa 4 aspetta la prova di invio vero
<!-- Scheda letta dal cruscotto della Regia (C:\Users\Simone\Documents\Regia). Aggiornala a fine sessione. Non cambiare i titoli delle sezioni. -->

## In una riga
CRM per piccole attività commerciali: clienti, trattative, tessera fedeltà, email e campagne, eventi.

## Prossimo passo
Simone rivede e unisce la PR #5 (tappa 8). Poi il piano della tappa 9 (assistente IA e piano Pro). Cosa accendere col dominio e con Stripe: docs/da-attivare.md.

## Problemi aperti
- `npm audit` segnala altre dipendenze da aggiornare (tra cui nodemailer e mjml): compito a parte.
- Le automazioni fanno entrare solo persone con un'email, anche quelle sulle vendite.
- Abbonamenti: le tabelle create dopo la migrazione 0075 non registrano da sole le modifiche dell'assistenza (va aggiunto il trigger a ogni tabella nuova).

## Aspetta Simone
- Rivedere e unire la PR #5 (tappa 8: abbonamenti, pannello, assistenza, guida).
- Quando vuole: aprire un account Stripe in modalità di prova (gratis, senza partita IVA) e seguire docs/stripe.md; poi la prova completa insieme.
- Quando vuole: nome del prodotto e dominio, Amazon SES, DNS, CRM online in prova (lista in docs/da-attivare.md).
- Rileggere le bozze legali (docs/legale/) e farle vedere a un professionista prima di vendere.
- Fedeltà: decidere cosa succede ai punti quando un cliente revoca il consenso, e se i punti scadono.
