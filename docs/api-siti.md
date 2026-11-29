# Collegare un sito al CRM (API v1)

Questa guida è per chi collega il sito di un'attività al CRM: il sito manda le persone, gli ordini e la raccolta punti, e legge i punti di un cliente.

## Prima di tutto: la chiave

1. Nel CRM il titolare apre **Impostazioni → Siti collegati** e crea una chiave (per esempio "Sito pizzeria").
2. La chiave (`crm_site_…`) si vede **una volta sola**: va copiata subito nelle variabili d'ambiente del **server** del sito, per esempio `CRM_SITE_KEY`.
3. La chiave **non deve mai arrivare nel browser**: niente chiave nel codice JavaScript delle pagine, nell'HTML o nelle app. Le chiamate al CRM partono dal server del sito.
4. Se la chiave finisce in mani sbagliate, il titolare la revoca dalla stessa pagina: da quel momento ogni richiesta con quella chiave riceve `401`.

Ogni richiesta porta l'intestazione:

```
Authorization: Bearer crm_site_…
```

L'indirizzo di base è quello del CRM, per esempio `https://crm.example.it`. Negli esempi: `$CRM_URL` e `$CRM_SITE_KEY`.

## Regole generali

- Corpo delle richieste in JSON (`Content-Type: application/json`), al massimo **100 KB**.
- Al massimo **120 richieste al minuto** per chiave.
- Gli importi sono in **centesimi interi**: 12,50 € si scrive `1250`.
- Le persone si riconoscono dall'**email** o dal **telefono** (scritto in qualunque modo: `345 123 4567`, `+39 345 1234567`, `0039…`). Serve almeno uno dei due.
- I testi troppo lunghi (nomi, righe) vengono tagliati a 200 caratteri.
- Il CRM non sovrascrive mai i dati scritti dall'attività: di una persona già nota completa solo i campi vuoti.

## Endpoint

### Persone — `POST /api/v1/contacts`

Crea la persona o completa quella che esiste già, e registra i consensi dati sul sito.

```bash
curl -X POST "$CRM_URL/api/v1/contacts" \
  -H "Authorization: Bearer $CRM_SITE_KEY" -H "Content-Type: application/json" \
  -d '{
    "name": "Anna Rossi",
    "email": "anna@example.com",
    "phone": "345 123 4567",
    "consents": { "email_marketing": true },
    "consentText": "Voglio ricevere le offerte via email"
  }'
```

Risposta `200`: `{ "contactId": "…", "created": true }`. `created: false` vuol dire che la persona era già nei contatti: questa risposta è per il server del sito, non va mostrata al visitatore.

Si possono mandare `firstName` e `lastName` al posto di `name`. Un consenso con `true` si registra con origine "Sito" e con il testo di `consentText`. Se la persona aveva già revocato quel consenso, la revoca resta: il CRM non la sovrascrive.

### Regole della fedeltà — `GET /api/v1/loyalty/program`

```bash
curl "$CRM_URL/api/v1/loyalty/program" -H "Authorization: Bearer $CRM_SITE_KEY"
```

Risposta `200`:

```json
{
  "pointsPerEuro": 1,
  "rounding": "down",
  "welcomeBonus": 0,
  "multipliers": [{ "weekday": 2, "factor": 2 }],
  "rewards": [{ "id": "…", "name": "Bibita", "cost": 15 }],
  "birthdayGift": { "id": "…", "name": "Dolce" },
  "minDaysSinceSet": 30
}
```

`weekday`: 0 = domenica … 6 = sabato (giorni di Roma).

### Punti di una persona — `GET /api/v1/loyalty/status`

```bash
curl "$CRM_URL/api/v1/loyalty/status?phone=3451234567" -H "Authorization: Bearer $CRM_SITE_KEY"
```

Con `?phone=` oppure `?email=`. Se la persona non esiste, o esiste ma non è iscritta alla raccolta punti, la risposta è sempre `200` con `{ "enrolled": false }`: da questa chiamata non si capisce chi è nei contatti dell'attività. Per chi è iscritto, invece, la risposta dice che è iscritto e quanti punti ha: leggi **Riconoscere la persona** qui sotto prima di mostrarla.

Per un iscritto:

```json
{
  "enrolled": true,
  "points": 35,
  "pendingPoints": 12,
  "level": "abituale",
  "hasBirthday": true,
  "birthdayState": { "state": "wait", "days": 120 },
  "rewards": [{ "id": "…", "name": "Bibita", "cost": 15, "affordable": true }]
}
```

`pendingPoints` sono i punti degli ordini non ancora ritirati: si possono spendere solo dopo il ritiro. `hasBirthday` dice solo se il compleanno è registrato: la data, la spesa e il numero degli ordini non escono mai dal CRM.

#### Riconoscere la persona

Il CRM si fida del sito: chi ha la chiave può leggere i punti di un numero e spenderli con un ordine. **Riconoscere il cliente è compito del sito.** Prima di mostrare il saldo o di usare i punti in un ordine, il sito deve essere ragionevolmente sicuro che sia davvero quella persona, per esempio:

- un codice mandato per SMS o email al numero o all'indirizzo, da riscrivere sul sito;
- oppure l'accesso con un account del sito.

Chiedere solo il numero di telefono va bene per una demo, non con clienti veri: chiunque conosca il numero di un vicino vedrebbe i suoi punti e potrebbe spenderli.

### Iscrizione alla raccolta punti — `POST /api/v1/loyalty/enroll`

```bash
curl -X POST "$CRM_URL/api/v1/loyalty/enroll" \
  -H "Authorization: Bearer $CRM_SITE_KEY" -H "Content-Type: application/json" \
  -d '{
    "firstName": "Anna",
    "phone": "345 123 4567",
    "birthday": { "day": 29, "month": 2 },
    "consentText": "Acconsento alla raccolta punti e al trattamento dei miei acquisti"
  }'
```

`consentText` è obbligatorio: è il testo che la persona ha accettato e resta registrato con il consenso. Risposta `200`: `{ "contactId": "…", "enrolled": true, "already": false }` (`already: true` se era già iscritta).

### Compleanno — `POST /api/v1/loyalty/birthday`

Registra giorno e mese del compleanno di una persona già iscritta. Si registra **una volta sola**: per cambiarlo la persona chiede all'attività.

```bash
curl -X POST "$CRM_URL/api/v1/loyalty/birthday"   -H "Authorization: Bearer $CRM_SITE_KEY" -H "Content-Type: application/json"   -d '{ "phone": "345 123 4567", "birthday": { "day": 14, "month": 3 } }'
```

Risposta `200`: `null`. `404` se la persona non è iscritta, `409` se il compleanno c'è già, `400` se la data non esiste (il 29 febbraio va bene).

### Nuovo ordine — `POST /api/v1/orders`

```bash
curl -X POST "$CRM_URL/api/v1/orders" \
  -H "Authorization: Bearer $CRM_SITE_KEY" -H "Content-Type: application/json" \
  -d '{
    "externalId": "ordine-1042",
    "person": { "name": "Anna Rossi", "phone": "345 123 4567" },
    "status": "pending",
    "lines": [
      { "name": "Margherita", "quantity": 2, "unitPriceCents": 750 },
      { "name": "Coca-Cola", "quantity": 1, "unitPriceCents": 300 }
    ],
    "notes": "Ritiro alle 20:30",
    "loyalty": {
      "join": true,
      "consentText": "Acconsento alla raccolta punti",
      "rewardId": "…",
      "birthdayGift": false
    }
  }'
```

- `externalId` (obbligatorio, 1–100 caratteri) è il numero dell'ordine nel sito. **Se il sito ripete la stessa richiesta** (per un errore di rete), il CRM risponde con l'ordine già creato e non lo duplica: `201` la prima volta, `200` le volte dopo, con lo stesso `orderId`.
- `status`: `pending` (da ritirare, è il valore normale) o `completed` (già pagato e consegnato).
- `lines`: da 1 a 100 righe; `quantity` da 1 a 999; `unitPriceCents` da 0 a 1.000.000.
- `loyalty.join`: iscrive la persona (serve `consentText`). `rewardId`: riscatta un premio (diventa una riga "Omaggio"). `birthdayGift`: usa il regalo di compleanno. `birthday`: registra il compleanno se manca.
- Se un premio non si può riscattare (punti insufficienti, premio di un'altra attività) l'ordine **non viene creato** e niente cambia.

Risposta: `{ "orderId": "…", "created": true, "pointsSpent": 15, "pointsExpected": 18 }`. I punti dell'ordine (`pointsExpected`) arrivano quando l'ordine è completato.

### Ordine ritirato o annullato — `PATCH /api/v1/orders/{externalId}`

```bash
curl -X PATCH "$CRM_URL/api/v1/orders/ordine-1042" \
  -H "Authorization: Bearer $CRM_SITE_KEY" -H "Content-Type: application/json" \
  -d '{ "status": "completed" }'
```

- `completed`: l'ordine è stato ritirato e i punti vengono accreditati (una volta sola, anche se la richiesta si ripete).
- `cancelled`: l'ordine da ritirare è annullato; i punti spesi per i premi tornano alla persona (una volta sola). Un ordine già completato non si può annullare (`409`).

Risposta `200`: `{ "status": "completed" }`.

## Errori

Ogni errore risponde in JSON con un messaggio in italiano e un codice:

```json
{ "error": "L’ordine ha bisogno di almeno una riga", "code": "invalid" }
```

| Stato | `code`              | Quando                                                                                                                 |
| ----- | ------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 400   | `invalid`           | Dati mancanti o sbagliati, JSON non valido                                                                             |
| 401   | `unauthorized`      | Chiave mancante, sbagliata o revocata                                                                                  |
| 403   | `forbidden`         | Operazione non permessa                                                                                                |
| 403   | `account_read_only` | Il CRM dell'attività è in sola lettura (prova finita o abbonamento non pagato): le letture funzionano, le scritture no |
| 404   | `not_found`         | Ordine o premio inesistente (o di un'altra attività)                                                                   |
| 409   | `conflict`          | Operazione in conflitto con lo stato attuale (es. annullare un ordine completato)                                      |
| 413   | `invalid`           | Corpo della richiesta oltre 100 KB                                                                                     |
| 429   | `rate_limited`      | Più di 120 richieste in un minuto con la stessa chiave                                                                 |
| 500   | `internal`          | Errore del CRM: riprovare più tardi                                                                                    |

Con `429` e `500` conviene riprovare dopo qualche secondo: grazie a `externalId` ripetere un ordine non lo duplica.
