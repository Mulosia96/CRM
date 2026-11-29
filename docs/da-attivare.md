# Da attivare quando arrivano nome e dominio

Simone ha deciso il 2026-11-27 di rimandare il Task 0 (nome, dominio, Amazon SES, CRM online) e di andare avanti con tutto il resto. Questa è la lista unica di quello che resta da accendere, in ordine. Ogni riga dice dove sta la guida.

## 1. Nome e dominio

- [ ] Scegliere il nome del prodotto e comprare il dominio.
- [ ] Sostituire i segnaposto in `docs/legale/` (cerca `[`): nome, dominio, dati del fornitore, email privacy, PEC, data. Guida: [`legale/LEGGIMI.md`](legale/LEGGIMI.md).

## 2. CRM online in prova (fase A)

- [ ] Account Supabase (Francoforte) e Render (Francoforte), CRM online solo per Simone (iscrizioni chiuse, pagamento finto). Guida: [`messa-online.md`](messa-online.md).
- [ ] Collegare il dominio del CRM a Render e aggiornare `NEXT_PUBLIC_SITE_URL` e gli URL di Supabase.

## 3. Email vere

- [ ] Amazon SES in `eu-central-1`, verifica del dominio, record DNS (SPF, DKIM, DMARC), uscita dalla modalità di prova. Guida: [`email-invio.md`](email-invio.md).
- [ ] Task 17 della tappa 4: prima campagna vera solo agli indirizzi di `EMAIL_TEST_ALLOWLIST`.

## 4. Sito (repository Sito-web)

- [ ] Netlify: collegare il dominio del sito (se diverso da `simonemulonia.netlify.app`) e cambiare gli indirizzi in `canonical`, `og:url`, `sitemap.xml` e `robots.txt`.
- [ ] `sito/config.js`: mettere `crm.disponibile: true` quando il CRM si può comprare, e controllare prezzi e limiti.
- [ ] `sito/config.js`: chiave gratuita di Google PageSpeed (`pagespeedKey`), limitata al dominio. Guida: `netlify/LEGGIMI.md`.
- [ ] Scheda Google Business Profile dell'attività di Simone.

## 5. Prima di vendere il CRM (fase B)

- [ ] Rilettura dei documenti legali da un professionista.
- [ ] Partita IVA e fatturazione elettronica (rimandato per ora).
- [ ] Stripe in prova: account, prodotti e prezzi, carta + PayPal + SEPA, portale clienti, webhook, chiavi; poi `npm run stripe:check` e la prova completa (con il CRM online in prova). Guida: [`stripe.md`](stripe.md).
- [ ] Stripe vero: attivazione dell'account e stesse impostazioni nell'ambiente reale (`stripe.md`, sezione 10).
- [ ] Supabase Pro e Render a pagamento per backup e server sempre acceso (`messa-online.md`, ultima sezione).
- [ ] Togliere `EMAIL_TEST_ALLOWLIST`.
