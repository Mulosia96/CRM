# Stato: CRM
aggiornato: 2026-12-06
fase: tappe 1–13 in main; tappa 14 (contratti) costruita, PR #15 da rivedere; tappe 15–16 pianificate; tappa 4 aspetta la prova di invio vero
<!-- Scheda letta dal cruscotto della Regia (C:\Users\Simone\Documents\Regia). Aggiornala a fine sessione. Non cambiare i titoli delle sezioni. -->

## In una riga
CRM per piccole attività commerciali: clienti, trattative, contratti, tessera fedeltà, email e campagne, eventi.

## Prossimo passo
Simone rivede e unisce la PR #15 della tappa 14 (contratti); poi il piano della tappa 15. Le tappe del design sono finite: cosa accendere (dominio, email, Stripe, IA vera) è in docs/da-attivare.md.

## Problemi aperti
- `npm audit` segnala altre dipendenze da aggiornare (tra cui nodemailer e mjml): compito a parte.
- Le automazioni fanno entrare solo persone con un'email, anche quelle sulle vendite.
- Abbonamenti: le tabelle create dopo la migrazione 0075 non registrano da sole le modifiche dell'assistenza (va aggiunto il trigger a ogni tabella nuova).
- Assistente IA: i costi e i pesi dei crediti sono stime finché non si fa la prova con la chiave vera.

## Aspetta Simone
- Rivedere e unire la PR #15 della tappa 14 (contratti). Il nome del CRM quando vuole.
- Quando c'è il dominio: chiavi gratuite di Cloudflare Turnstile per i moduli (docs/da-attivare.md).
- Quando vuole spendere per l'IA: account Anthropic con tetto di spesa e chiave (docs/ia.md); fino ad allora online l'assistente non si vede.
- Prima di aprire agli altri: i titolari riaccettano l'accordo sul trattamento (versione 2, per l'IA).
- Quando vuole: aprire un account Stripe in modalità di prova (gratis, senza partita IVA) e seguire docs/stripe.md; poi la prova completa insieme.
- Quando vuole: nome del prodotto e dominio, Amazon SES, DNS, CRM online in prova (lista in docs/da-attivare.md).
- Rileggere le bozze legali (docs/legale/) e farle vedere a un professionista prima di vendere.
- Fedeltà: decidere cosa succede ai punti quando un cliente revoca il consenso, e se i punti scadono.
