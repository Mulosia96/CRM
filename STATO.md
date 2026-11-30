# Stato: CRM
aggiornato: 2026-11-30
fase: tappa 9 (assistente IA e piano Pro) costruita con l'IA finta sul ramo della PR #9, da rivedere e unire; tappe 5–8 in main; tappa 4 aspetta la prova di invio vero
<!-- Scheda letta dal cruscotto della Regia (C:\Users\Simone\Documents\Regia). Aggiornala a fine sessione. Non cambiare i titoli delle sezioni. -->

## In una riga
CRM per piccole attività commerciali: clienti, trattative, tessera fedeltà, email e campagne, eventi.

## Prossimo passo
Simone rivede e unisce la PR #9 (tappa 9, assistente IA con l'IA finta). Le tappe del design sono finite: cosa accendere (dominio, email, Stripe, IA vera) è in docs/da-attivare.md.

## Problemi aperti
- `npm audit` segnala altre dipendenze da aggiornare (tra cui nodemailer e mjml): compito a parte.
- Le automazioni fanno entrare solo persone con un'email, anche quelle sulle vendite.
- Abbonamenti: le tabelle create dopo la migrazione 0075 non registrano da sole le modifiche dell'assistenza (va aggiunto il trigger a ogni tabella nuova).
- Assistente IA: i costi e i pesi dei crediti sono stime finché non si fa la prova con la chiave vera.

## Aspetta Simone
- Rivedere e unire la PR #9 (tappa 9: assistente IA, chat di aiuto, gruppi proposti; tutto con l'IA finta).
- Quando vuole spendere per l'IA: account Anthropic con tetto di spesa e chiave (docs/ia.md); fino ad allora online l'assistente non si vede.
- Prima di aprire agli altri: i titolari riaccettano l'accordo sul trattamento (versione 2, per l'IA).
- Quando vuole: aprire un account Stripe in modalità di prova (gratis, senza partita IVA) e seguire docs/stripe.md; poi la prova completa insieme.
- Quando vuole: nome del prodotto e dominio, Amazon SES, DNS, CRM online in prova (lista in docs/da-attivare.md).
- Rileggere le bozze legali (docs/legale/) e farle vedere a un professionista prima di vendere.
- Fedeltà: decidere cosa succede ai punti quando un cliente revoca il consenso, e se i punti scadono.
