# Da attivare quando arrivano nome e dominio

Simone ha deciso il 2026-11-27 di rimandare il Task 0 (nome, dominio, Amazon SES, CRM online) e di andare avanti con tutto il resto. Questa è la lista unica di quello che resta da accendere, in ordine. Ogni riga dice dove sta la guida.

## 1. Nome e dominio

- [ ] Scegliere il nome del prodotto e comprare il dominio.
- [ ] Sostituire i segnaposto in `docs/legale/` (cerca `[`): nome, dominio, dati del fornitore, email privacy, PEC, data. Guida: [`legale/LEGGIMI.md`](legale/LEGGIMI.md).

## 2. CRM online in prova (fase A)

- [ ] Account Supabase (Francoforte) e Render (Francoforte), CRM online solo per Simone (iscrizioni chiuse, pagamento finto). Guida: [`messa-online.md`](messa-online.md).
- [ ] Collegare il dominio del CRM a Render e aggiornare `NEXT_PUBLIC_SITE_URL` e gli URL di Supabase.
- [ ] Landing page (tappa 13): i link `/p/<attività>/<pagina>` e i QR code seguono `NEXT_PUBLIC_SITE_URL` da soli. "Collega una landing page" nelle email compare solo con l'indirizzo in https. Se in futuro il dominio cambia, i QR già stampati vanno rifatti o serve un redirect dal vecchio indirizzo.
- [ ] Cloudflare Turnstile (gratuito, scelta 5B della tappa 13): creare il widget per il dominio del CRM e mettere `NEXT_PUBLIC_TURNSTILE_SITE_KEY` e `TURNSTILE_SECRET_KEY` (locale e Render). Senza le due chiavi resta acceso solo il nostro anti-spam.

- [ ] Analisi SEO (tappa 15, scelta 3A): chiave gratuita di Google PageSpeed per il CRM (Google Cloud → API PageSpeed Insights → credenziali), limitata a quella API, in `PAGESPEED_API_KEY` (locale e Render, web e worker). Senza la chiave la velocità si misura solo dal nostro server e manca il controllo "Velocità misurata da Google". Guida: [`guida/seo.md`](guida/seo.md).

## 3. Email vere

- [ ] Amazon SES in `eu-central-1`, verifica del dominio, record DNS (SPF, DKIM, DMARC), uscita dalla modalità di prova. Guida: [`email-invio.md`](email-invio.md).
- [ ] Task 17 della tappa 4: prima campagna vera solo agli indirizzi di `EMAIL_TEST_ALLOWLIST`.

## 4. Sito (repository Sito-web)

- [ ] Netlify: collegare il dominio del sito (se diverso da `simonemulonia.netlify.app`) e cambiare gli indirizzi in `canonical`, `og:url`, `sitemap.xml` e `robots.txt`.
- [ ] `sito/config.js`: mettere `crm.disponibile: true` quando il CRM si può comprare, e controllare prezzi e limiti.
- [ ] `sito/config.js`: chiave gratuita di Google PageSpeed (`pagespeedKey`), limitata al dominio. Guida: `netlify/LEGGIMI.md`.
- [ ] Scheda Google Business Profile dell'attività di Simone.

## 4b. Farsi trovare (tappa 17)

- [ ] Nel pannello, accendere **Farsi trovare** sull'account di Simone; poi in `/farsi-trovare` premere **Prepara il collegamento**.
- [ ] Netlify del sito: variabili `CRM_URL` e `CRM_FORM_ID` (i valori li mostra la pagina), più `GOOGLE_PLACES_API_KEY` con tetto di 30 richieste al giorno. Guida: `netlify/LEGGIMI.md` del sito.
- [ ] Leggere e accendere l'automazione **Consigli dopo l'analisi** (solo con SES attivo).
- [ ] Accendere **Due post a settimana** con il link della pagina dell'analisi.
- [ ] Il worker deve poter raggiungere `overpass-api.de` (studio di mercato). Guida: [`guida/farsi-trovare.md`](guida/farsi-trovare.md).

## 5. Assistente IA (quando Simone decide di pagarlo)

Scelta del 2026-11-30: l'assistente è costruito e si prova con l'IA finta; il collegamento vero aspetta.

- [ ] Account sulla Console di Anthropic, tetto di spesa mensile, chiave in `ANTHROPIC_API_KEY` (locale e Render, web e worker); poi `npm run ai:check`. Guida: [`ia.md`](ia.md).
- [ ] Prova completa sul CRM online e controllo dei costi veri in `/pannello` (`ia.md`, punto 5).
- [ ] Segnaposto `[GIORNI]` nei documenti legali; avviso ai clienti 30 giorni prima del nuovo sub-responsabile.

## 5b. Social: pubblicazione diretta (tappa 16, passo 2)

Scelta 8A del 2026-12-06: oggi il CRM prepara i post, avvisa e registra; la pubblicazione la fa la persona. Per farla fare al CRM servono il dominio, il CRM online e l'approvazione di ogni social (pagina **Impostazioni → Social**). Nel codice c'è già l'interfaccia `SocialPublisher` (`src/features/social/publisher.ts`).

- [ ] Facebook e Instagram: app su Meta for Developers, verifica dell'attività di Simone, informativa privacy pubblica sul dominio, revisione dei permessi `pages_manage_posts` e `instagram_content_publish` (di solito 2–6 settimane). Servono la pagina Facebook e un account Instagram Business collegato.
- [ ] LinkedIn: richiesta della Community Management API per le pagine aziendali (qualche settimana).
- [ ] TikTok: Content Posting API con verifica dell'app (qualche settimana).
- [ ] Google: Business Profile API su richiesta.
- [ ] Poi una tappa per collegare gli account (token cifrati in `social_accounts`) e i publisher veri.

## 6. Prima di vendere il CRM (fase B)

- [ ] Rilettura dei documenti legali da un professionista.
- [ ] Partita IVA e fatturazione elettronica (rimandato per ora).
- [ ] Stripe in prova: account, prodotti e prezzi, carta + PayPal + SEPA, portale clienti, webhook, chiavi; poi `npm run stripe:check` e la prova completa (con il CRM online in prova). Guida: [`stripe.md`](stripe.md).
- [ ] Stripe vero: attivazione dell'account e stesse impostazioni nell'ambiente reale (`stripe.md`, sezione 10).
- [ ] Supabase Pro e Render a pagamento per backup e server sempre acceso (`messa-online.md`, ultima sezione).
- [ ] Togliere `EMAIL_TEST_ALLOWLIST`.
