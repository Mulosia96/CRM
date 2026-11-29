# Collegare Stripe (abbonamenti)

Guida per Simone. Il CRM incassa gli abbonamenti con **Stripe Checkout**: carta, PayPal e addebito SEPA. Il CRM non vede né salva mai i dati della carta, di PayPal o del conto: li tiene Stripe. Nel CRM restano solo il piano, lo stato e gli identificativi di Stripe.

Finché queste righe non sono fatte, il CRM usa il **pagamento finto** (in locale e nella prova online con `BILLING_FAKE_ALLOWED=1`).

## 1. Account in modalità di prova

1. Apri un account su stripe.com (paese: Italia, valuta: euro).
2. In alto a sinistra resta nell'**ambiente di prova** (sandbox): niente soldi veri, carte e conti di prova.

## 2. I due prodotti e i quattro prezzi

In **Catalogo prodotti → Aggiungi prodotto**:

| Prodotto | Prezzo | Ricorrenza | Chiave di ricerca (lookup key) |
|---|---|---|---|
| CRM Base | 19,00 € | mensile | `crm_base_month` |
| CRM Base | 190,00 € | annuale | `crm_base_year` |
| CRM Pro | 39,00 € | mensile | `crm_pro_month` |
| CRM Pro | 390,00 € | annuale | `crm_pro_year` |

- La **chiave di ricerca** si scrive nelle opzioni avanzate del prezzo. È quella che il CRM cerca: il nome del prodotto si può cambiare liberamente.
- I prezzi devono essere uguali a quelli del pannello (**Pannello → Piani**). Se cambi un prezzo nel pannello, in Stripe crea un **nuovo prezzo** e spostaci la chiave di ricerca (Stripe chiede "trasferire la chiave?": sì). Chi ha già un abbonamento resta al prezzo vecchio finché non cambia piano.
- Le imposte si sistemano quando c'è la partita IVA (vedi `da-attivare.md`, sezione 5).

## 3. Modi di pagamento

In **Impostazioni → Pagamenti → Metodi di pagamento** accendi:

- **Carte** (di solito già acceso);
- **PayPal** (Stripe può chiedere qualche dato in più prima di attivarlo);
- **Addebito diretto SEPA**.

Il CRM non ha codice per ogni modo: la pagina di pagamento di Stripe mostra quelli accesi. Con l'addebito SEPA la banca conferma il pagamento dopo qualche giorno: intanto il CRM funziona e la pagina Abbonamento dice "L'addebito sul conto è in corso".

## 4. Portale clienti

In **Impostazioni → Fatturazione → Portale clienti** attiva e salva:

- cambiare il modo di pagamento;
- vedere e scaricare le ricevute;
- disdire **alla fine del periodo** (non subito);
- cambiare piano tra i quattro prezzi (prodotti CRM Base e CRM Pro).

Il titolare ci arriva dal pulsante **Gestisci pagamento e ricevute** nella pagina Abbonamento.

## 5. Pagamenti non riusciti

In **Impostazioni → Fatturazione → Abbonamenti e email → Gestisci i pagamenti non riusciti**:

- tentativi: lascia quelli consigliati da Stripe (più tentativi in circa 2 settimane);
- dopo l'ultimo tentativo: **annulla l'abbonamento**.

Nel CRM: al primo pagamento non riuscito l'account resta attivo con un avviso ("controlla il modo di pagamento"); quando Stripe annulla, il CRM passa in sola lettura e i dati si cancellano dopo il periodo indicato nella pagina Abbonamento, con avvisi email 7 giorni e 1 giorno prima.

## 6. Webhook

Stripe avvisa il CRM di ogni pagamento. In **Sviluppatori → Webhook → Aggiungi endpoint**:

- indirizzo: `https://<indirizzo del CRM>/api/billing/webhook`
- eventi:
  - `checkout.session.completed`
  - `checkout.session.async_payment_succeeded`
  - `checkout.session.async_payment_failed`
  - `customer.subscription.created`
  - `customer.subscription.updated`
  - `customer.subscription.deleted`
  - `invoice.paid`
  - `invoice.payment_failed`

Poi copia la **chiave di firma** (`whsec_…`). Il webhook serve un indirizzo pubblico: si fa quando il CRM è online in prova (vedi `messa-online.md`). In locale si usa la Stripe CLI (sezione 9).

## 7. Le chiavi nel CRM

Sul server (Render → Environment), o in `.env.local` in locale:

```
BILLING_PROVIDER=stripe
STRIPE_SECRET_KEY=sk_test_…        (Sviluppatori → Chiavi API → Chiave segreta)
STRIPE_WEBHOOK_SECRET=whsec_…      (dalla sezione 6)
NEXT_PUBLIC_SITE_URL=https://…     (l'indirizzo del CRM)
```

Le chiavi non vanno mai in un file del repository, in un'email o in una chat. Se una chiave finisce dove non deve, in Stripe si **ruota** (Sviluppatori → Chiavi API) e si aggiorna la variabile.

## 8. Controllo automatico

```
npm run stripe:check
```

Controlla le variabili, i quattro prezzi (importo, euro, ricorrenza, chiave di ricerca) confrontati con il pannello, il webhook con tutti gli eventi, il portale clienti e i modi di pagamento accesi. Per ogni cosa che manca dice dove sistemarla. Legge solo impostazioni, mai clienti o pagamenti, e non stampa le chiavi.

## 9. Prova completa

Con l'ambiente di prova, da un account nuovo del CRM:

1. **Carta**: Pro mensile con la carta `4242 4242 4242 4242`, una data futura qualsiasi, CVC qualsiasi. La pagina Abbonamento mostra "Pro, mensile · Attivo".
2. **Cambio piano**: dal portale passa a Base annuale. Il CRM mostra il piano nuovo, mette in pausa le automazioni (il Base non le ha) e applica i limiti del Base.
3. **Pagamento rifiutato**: nel portale cambia la carta con `4000 0000 0000 0341` (si salva, ma l'addebito non riesce) e da Stripe fai partire il rinnovo (dall'abbonamento: "Aggiorna il periodo" o con un orologio di prova, *test clock*). Il CRM mostra "pagamento non riuscito".
4. **PayPal**: un altro account, Base mensile con PayPal: Stripe apre una pagina di prova dove scegli "Autorizza".
5. **SEPA**: un altro account, con l'IBAN di prova `AT61 1904 3002 3457 3201`: il CRM dice che l'addebito è in corso e dopo qualche minuto diventa attivo.
6. **Disdetta**: dal portale, disdici. Il CRM mostra "Disdetto, attivo fino al …"; alla fine del periodo passa in sola lettura.

In locale, senza indirizzo pubblico, installa la **Stripe CLI** e lascia aperto:

```
stripe listen --forward-to localhost:3000/api/billing/webhook
```

Stampa una chiave `whsec_…` da mettere in `STRIPE_WEBHOOK_SECRET`. In questo caso `npm run stripe:check` dice che manca il webhook: è normale.

## 10. Pagamenti veri (fase B)

Quando si vende davvero: attiva l'account Stripe (dati dell'attività e conto per gli accrediti), rifai le sezioni 2-6 nell'**ambiente reale**, metti la chiave `sk_live_…` e la nuova chiave del webhook, togli `BILLING_FAKE_ALLOWED` e rilancia `npm run stripe:check`.
