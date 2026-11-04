# Invio vero delle email (tappa 4)

Questa guida prepara tutto quello che serve perché le email del CRM arrivino davvero nelle caselle delle persone. Sono passi da fare **con i tuoi account**: Claude non può farli al posto tuo.

Alcuni passi richiedono giorni di attesa: Amazon risponde alla richiesta di uscire dalla "sandbox" in 1–3 giorni lavorativi. Conviene partire subito, mentre il resto della tappa va avanti con la casella finta (Mailpit, vedi in fondo).

> **Chiavi e password non vanno mai incollate in chat, nelle email o nei file del progetto.** Si scrivono solo nelle impostazioni di Render (o nel tuo `.env.local`, che non finisce su GitHub).

## 1. Nome del CRM e dominio

1. Scegli il nome del CRM. Il logo e il nome definitivi si possono cambiare anche dopo.
2. Compra il dominio, per esempio `nomecrm.it`, da un registrar che ti lascia modificare i **record DNS** (Aruba, Register.it, OVH, Cloudflare...). Costa pochi euro l'anno.
3. Le email partiranno da un **sottodominio solo per gli invii**: `invii.nomecrm.it`. Così, se un giorno un'attività manda email che finiscono nello spam, la reputazione del sito del CRM non ne risente. Il sottodominio non si compra: si crea con i record DNS del passo 3.

## 2. Account Amazon Web Services e Amazon SES

1. Su https://aws.amazon.com crea un account (serve una carta; i costi di SES sono di circa 0,10 $ ogni 1.000 email).
2. In alto a destra nella console scegli la regione **Europe (Frankfurt) `eu-central-1`**: è la stessa città del database e del server. Va bene anche Europe (Milan) `eu-south-1`, ma usa sempre la stessa regione.
3. Apri **Amazon SES** → *Identities* → *Create identity*:
   - tipo **Domain**, dominio `invii.nomecrm.it`;
   - *Advanced DKIM settings*: **Easy DKIM**, chiave **RSA 2048 bit**;
   - spunta **Use a custom MAIL FROM domain** e scrivi `bounce` (diventa `bounce.invii.nomecrm.it`);
   - *Create identity*. SES mostra i record DNS da aggiungere: tienili aperti per il passo 3.
4. Sempre in SES → *Account dashboard* → **Request production access** (uscita dalla sandbox). Compila così:
   - *Mail type*: **Marketing** (le email transazionali sono comprese);
   - *Website URL*: l'indirizzo del CRM o del tuo sito;
   - *Use case description*: incolla questo testo (in inglese, perché lo legge il supporto di Amazon), cambiando il nome:

     > NomeCRM is a CRM for small Italian businesses (shops, restaurants, studios). Each business sends newsletters and promotions only to its own customers who gave explicit consent (recorded with date, source and notice text). Website sign-up forms use double opt-in. Every promotional email has a one-click unsubscribe (RFC 8058 List-Unsubscribe headers) and a preference page. Hard bounces are suppressed automatically across all accounts, complaints remove the person's consent, new accounts have a daily sending ramp-up, and an account is suspended automatically when complaints exceed 0.3%. We receive bounce and complaint notifications through SNS. Expected volume at start: a few thousand emails per month.
   - invia e aspetta la risposta (di solito 1–3 giorni lavorativi). Finché non arriva puoi mandare email solo a indirizzi verificati in SES: per le prove basta verificare le tue caselle in *Identities* → *Create identity* → *Email address*.

## 3. I record DNS

Nel pannello del registrar del dominio aggiungi:

1. i **3 record CNAME di DKIM** che SES ha mostrato al passo 2.3 (nome e valore come li dà SES);
2. per il **MAIL FROM** (`bounce.invii.nomecrm.it`), i due record che SES mostra:
   - un record **MX** verso `feedback-smtp.eu-central-1.amazonses.com` con priorità 10;
   - un record **TXT** `v=spf1 include:amazonses.com ~all`;
3. il record **DMARC**: tipo **TXT**, nome `_dmarc.invii.nomecrm.it`, valore
   `v=DMARC1; p=none; rua=mailto:<la tua email>`
   (all'inizio `p=none` raccoglie solo i rapporti; dopo qualche settimana di invii puliti si può passare a `p=quarantine`).

I record impiegano da pochi minuti a qualche ora a diventare attivi. In SES l'identità passa a **Verified** quando DKIM funziona.

## 4. Notifiche di consegna, rimbalzo e spam

Il CRM deve sapere quando un'email rimbalza o viene segnalata come spam: così blocca gli indirizzi sbagliati e protegge la reputazione di tutte le attività.

1. Apri **Amazon SNS** (stessa regione) → *Topics* → *Create topic*: tipo **Standard**, nome `crm-email-events`.
2. *Subscriptions* → *Create subscription*: topic `crm-email-events`, protocollo **HTTPS**, endpoint `https://<indirizzo del CRM online>/api/email/ses`. Si fa quando il CRM è online (passo 6) **e dopo** aver messo su Render la variabile `SES_SNS_TOPIC_ARN` con l'ARN di questo argomento: il CRM conferma l'abbonamento da solo, ma solo per il suo argomento.
3. In **SES** → *Configuration sets* → *Create set*: nome `crm`. Poi nel set → *Event destinations* → *Add destination*: eventi **Delivery**, **Bounce**, **Complaint** (anche **Reject**), destinazione **Amazon SNS**, topic `crm-email-events`.

## 5. Un utente solo per mandare email

1. Apri **IAM** → *Users* → *Create user*: nome `crm-ses-sender`, senza accesso alla console.
2. *Permissions* → *Create inline policy* → scheda **JSON**, incolla (cambia regione, numero dell'account e dominio):

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["ses:SendEmail", "ses:SendRawEmail"],
         "Resource": [
           "arn:aws:ses:eu-central-1:<numero-account>:identity/invii.nomecrm.it",
           "arn:aws:ses:eu-central-1:<numero-account>:configuration-set/crm"
         ]
       }
     ]
   }
   ```
3. Nell'utente → *Security credentials* → *Create access key* → "Application running outside AWS". Copia **Access key** e **Secret access key** in un posto sicuro (un gestore di password): la seconda si vede una volta sola.

## 6. Variabili da mettere su Render

Con il CRM online in fase A (`docs/messa-online.md`), in *Render → crm → Environment* aggiungi:

| Variabile | Valore |
|---|---|
| `EMAIL_TRANSPORT` | `ses` |
| `AWS_REGION` | `eu-central-1` (o la regione scelta) |
| `AWS_ACCESS_KEY_ID` | la Access key del passo 5 |
| `AWS_SECRET_ACCESS_KEY` | la Secret access key del passo 5 |
| `SES_CONFIGURATION_SET` | `crm` |
| `SES_SNS_TOPIC_ARN` | l’ARN dell’argomento SNS `crm-email-events` (in *SNS → Topics*, comincia con `arn:aws:sns:`): il CRM ascolta solo le notifiche di questo argomento |
| `EMAIL_FROM_DOMAIN` | `invii.nomecrm.it` |
| `EMAIL_LINK_SECRET` | 32 caratteri casuali (per esempio da un gestore di password) |
| `ADMIN_ALERT_EMAIL` | la tua email, per gli avvisi di invii sospesi |
| `EMAIL_TEST_ALLOWLIST` | le tue caselle di prova, separate da virgole |
| `WORKER_IN_WEB` | `1` (in fase A il processo degli invii gira dentro il server web) |

Finché c'è `EMAIL_TEST_ALLOWLIST`, il CRM manda **solo** a quegli indirizzi: in fase A non partono email a persone vere per sbaglio.

## In locale: la casella finta (Mailpit)

Sul tuo PC le email non escono mai: vanno nella casella finta di Supabase locale, che si apre su http://127.0.0.1:54324. In `.env.local` bastano `EMAIL_TRANSPORT=smtp` e `SMTP_URL=smtp://127.0.0.1:54325` (vedi `.env.example`).

## Se gli invii di un'attività vengono sospesi

Con troppe segnalazioni di spam il CRM sospende gli invii promozionali dell'attività e ti manda un'email. Finché non c'è il pannello di Simone (tappa 8), dopo aver parlato con l'attività li riattivi dal SQL editor di Supabase:

```sql
update email_settings set suspended_at = null, suspended_reason = null where account_id = '<id dell''attività>';
```
