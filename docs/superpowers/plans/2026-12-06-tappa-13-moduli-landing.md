# Tappa 13 — Moduli e landing page: piano di sviluppo

> **Stato (2026-12-06):** proposta generale approvata da Simone il 2026-11-30 ([nuove richieste](2026-11-30-nuove-richieste.md) §Tappa 13). Questo è il piano dettagliato. Scelte confermate da Simone il 2026-12-06: 1A, 2A, 3A, 4A+B, 5A+B, 6A, 7A, 8A.

**Goal:** chi non sa fare un sito si costruisce da solo una pagina con un modulo (raccolta contatti, iscrizione a una newsletter o a un evento, richiesta di preventivo, promozione), la pubblica con un link o un QR code e vede quante persone la visitano e la compilano. Chi compila entra nel CRM con le regole di sempre (consensi, doppia conferma) e fa partire quello che serve: lista, fase, etichetta, automazione, attività, email di ringraziamento.

**Cosa c'è già oggi** (e non si rifà da capo):
- moduli per il sito (`forms`, `/contatti/moduli`): solo 4 campi fissi (nome, email, telefono, messaggio), consenso alle email promozionali, etichetta, lista con doppia conferma, messaggio finale; codice da incollare (`/f/[formId]`) con campo nascosto anti-bot e limite di invii per indirizzo;
- la partenza di automazione "Ha compilato un modulo" (`form_submitted`);
- l'editor a blocchi delle email (titolo, testo, immagine, pulsante, colonne, divisore, spazio, social, logo, piè di pagina) con trascinamento, tastiera, stile dell'attività (`brand.ts`) e caricamento delle immagini;
- i campi personalizzati delle persone, le fasi, le etichette, le liste, le attività;
- la fonte "Moduli" dei report (tappa 12), che conta gli invii; mancano le visite.

**Architecture:** stesse fondamenta delle tappe 1–12. Tabelle nuove `landing_pages` (blocchi in JSON, nome nel link, stato, titolo e descrizione per Google e i social) e `page_visits` (conteggi per giorno, senza dati personali); `forms` si allarga (campi scelti, azioni dopo l'invio). L'editor delle landing riusa i pezzi dell'editor delle email (`src/components/email-editor/`) con blocchi in più. Le pagine pubbliche si disegnano sul server, senza JavaScript tranne il modulo e il conto alla rovescia. Le richieste pubbliche passano da `withSiteDb` come i moduli di oggi. Permessi: l'area `sites` diventa "Sito, moduli e landing page" (vedere / modificare), più un'azione `send` per pubblicare.

## Global Constraints

Valgono tutti quelli delle tappe 1–12. In più:

- **Niente si rompe.** Il codice dei moduli già incollato nei siti dei clienti continua a funzionare, con lo stesso indirizzo.
- **Consensi come la legge chiede.** Il consenso alle email promozionali non è mai già spuntato; il testo dell'informativa e il link alla privacy dell'attività sono obbligatori su ogni modulo che raccoglie dati; doppia conferma per le liste come oggi.
- **Pagine leggere e accessibili.** Le pagine pubbliche passano `a11y` a 0 problemi, si leggono bene sul telefono e pesano poco (niente librerie nel browser per i blocchi fissi).
- **Nessun cookie senza consenso** nelle pagine pubbliche: le visite si contano senza cookie; il cookie per le persone diverse solo dopo il sì del banner (scelta 4).
- **Una pagina pubblicata non cambia da sola**: le modifiche restano in bozza finché non si preme "Pubblica".

## Task

### Task 1: I moduli nuovi

- Un modulo sceglie i suoi campi: quelli del CRM (nome, cognome, email, telefono, azienda, città, provincia, data di nascita, messaggio) e i campi personalizzati delle persone; per ognuno etichetta, obbligatorio sì/no, testo d'aiuto. Al massimo 20 campi.
- Consensi: email promozionali (mai già spuntato), SMS/WhatsApp se servirà, più l'informativa obbligatoria con il link alla privacy.
- I moduli di oggi diventano moduli nuovi con gli stessi campi (scelta 3): stessi id, stesso codice da incollare.
- La persona che compila: se c'è già (stessa email o telefono) si aggiorna senza cancellare quello che c'è; altrimenti si crea con origine "Modulo".

### Task 2: Cosa succede dopo l'invio

Per ogni modulo, una lista di azioni (tutte facoltative):
- entra in una lista (con doppia conferma se la lista è per le email promozionali);
- prende una fase (solo in avanti, come i passaggi automatici) e una o più etichette;
- entra in un'automazione che parte a mano (tappa 11) o fa partire quelle "Ha compilato un modulo";
- si crea un'attività per un collega ("Richiamare Anna Rossi", con scadenza);
- riceve un'email di ringraziamento (scelta 7);
- il messaggio finale o un'altra pagina dove andare.

### Task 3: Il costruttore delle landing page

- `/landing` (menu Marketing): elenco delle pagine con stato (bozza, pubblicata, spenta), visite, invii, percentuale.
- **Nuova pagina**: pagina bianca o un modello (Task 4).
- **Editor** (scelta 2): la pagina è fatta di **sezioni** una sotto l'altra (sfondo chiaro, scuro, colore dell'attività o immagine); ogni sezione ha 1, 2 o 3 colonne con i blocchi dentro. Blocchi: titolo, testo, immagine, pulsante, video (YouTube o Vimeo, caricato solo al clic), modulo, conto alla rovescia, recensioni (scritte a mano), spazio, divisore, logo, piè di pagina. Si trascinano tra sezioni e colonne; con la tastiera "Sposta su/giù" e "Sposta nella sezione…".
- Lo **stile dell'attività** (logo, colori, carattere) vale per tutte le pagine; ogni pagina può cambiare il colore principale.
- **Anteprima** telefono e computer; salvataggio della bozza ogni 30 secondi come le campagne.
- **Impostazioni della pagina**: nome nel link, titolo e descrizione per Google e i social, immagine di condivisione, "non mostrare su Google".

### Task 4: Modelli

- Cinque modelli pronti: raccolta contatti, iscrizione alla newsletter, iscrizione a un evento (collegata a un evento del CRM: chi si iscrive diventa "Iscritto"), richiesta di preventivo (crea una trattativa se le vendite sono accese), promozione con conto alla rovescia.
- "Salva come modello" per le pagine proprie.

### Task 5: Pubblicazione

- **Link** (scelta 1) e **QR code** da scaricare in PNG e SVG (scelta 8).
- "Pubblica" copia la bozza nella versione pubblica; "Spegni" la toglie (chi apre il link legge "Questa pagina non è più disponibile").
- Il **modulo da solo** si incolla nel proprio sito come oggi, oppure come pagina con solo il modulo.
- Nelle campagne e nelle automazioni il pulsante "Collega una landing page" sceglie tra le pagine pubblicate.

### Task 6: Anti-spam

- Scelta 5: campo nascosto, tempo minimo di compilazione (2 secondi), limite di invii per indirizzo e per modulo (già oggi), email controllata nel formato e nel dominio (esiste e riceve posta).
- Gli invii scartati non creano persone; il titolare vede quanti ne sono stati fermati.

### Task 7: Risultati

- Per ogni pagina: visite, invii, percentuale, per giorno, e da dove arrivano (campagna, social, QR code, altro) leggendo i parametri del link (`utm_source`).
- Le visite entrano nella fonte "Moduli" dei report (con le percentuali) e nella dashboard pronta "Liste e moduli" (tappa 12, scelta 5A).
- Nella scheda della persona, nella cronologia: "Ha compilato *Richiesta preventivo* dalla pagina *Promo di Natale*".

### Task 8: Collegamenti, piani, menu, guida

- "Collegato a" (tappa 10): una pagina mostra le liste, le automazioni, gli eventi e le campagne che usa o che la usano; non si elimina una pagina pubblicata usata in un'automazione accesa.
- Limiti del piano (scelta 6) con `checkLimit`.
- Ricerca Ctrl+K: "Nuova landing page", "Moduli".
- Guida `docs/guida/landing.md` e aggiornamento di `docs/guida/moduli.md` (o della sezione moduli dove si trova oggi).

### Task 9: Prove e chiusura

- Integrazione: moduli con campi personalizzati, persone già presenti, consensi, azioni dopo l'invio, anti-spam, permessi, separazione tra account, sola lettura, limiti del piano; il codice dei vecchi moduli funziona ancora.
- Unit: schema dei blocchi e delle sezioni, rendering della pagina pubblica, nome nel link.
- e2e: una pagina dal modello alla pubblicazione, compilata da fuori, con la persona nel CRM e la lista giusta; trascinamento e tastiera nell'editor; anteprima telefono.
- `a11y` a 0 problemi sull'editor e sulle pagine pubbliche, nei due temi dell'app.
- Aggiornare `PROGETTO.md`, `STATO.md`, `CLAUDE.md`; aprire la PR.

## Scelte (confermate il 2026-12-06)

1. **Link prima del dominio.** A: le pagine si pubblicano subito sull'indirizzo del CRM (`…/p/<attività>/<pagina>`); quando avrai il dominio il link cambia da solo e i vecchi portano ai nuovi. B: finché non c'è il dominio si vede solo l'anteprima.
2. **Editor.** A: sezioni una sotto l'altra con colonne e blocchi in fila, come l'editor delle email (leggero, accessibile, sempre ordinato sul telefono). B: blocchi posizionati liberamente sulla pagina, come Canva (più libertà, ma più difficile e peggio sul telefono).
3. **Moduli di oggi.** A: diventano moduli nuovi da soli, con gli stessi campi e lo stesso codice incollato. B: restano a parte e i moduli nuovi sono un'altra cosa.
4. **Visite (4A+B).** Sempre contate senza cookie; se il visitatore accetta il banner dei cookie si contano anche le persone diverse (cookie solo con il consenso). Le opzioni erano: A: contate senza cookie (una visita = una pagina aperta, i bot esclusi), nessun banner da mostrare. B: con un cookie per contare le persone diverse (serve il banner dei cookie).
5. **Anti-spam (5A+B).** I controlli nostri subito; Cloudflare Turnstile pronto ma spento, si accende con le chiavi insieme al dominio (`docs/da-attivare.md`). Le opzioni erano: A: solo controlli nostri (campo nascosto, tempo minimo, limiti, email che esiste), gratis e senza servizi esterni. B: in più Cloudflare Turnstile (gratis, ma un servizio esterno da attivare insieme al dominio).
6. **Piani.** A: moduli e landing in tutti i piani; nel Base al massimo 3 pagine pubblicate, nel Pro senza limite. B: tutto in tutti i piani, senza limiti. C: moduli per tutti, landing page solo nel Pro.
7. **Email di ringraziamento.** A: scritta con l'editor delle email, parte solo a chi ha appena compilato (email di servizio, anche senza consenso alle promozioni, senza offerte dentro). B: un testo semplice senza editor.
8. **QR code.** A: per ogni pagina pubblicata, da scaricare in PNG e SVG. B: non ora.

## Rimandato

- Test A/B tra due versioni della stessa pagina, domini diversi per ogni pagina, pagamenti dentro la pagina: non richiesti.
- Il dominio vero e i link definitivi: con il Task 0 di Simone (`docs/da-attivare.md`).
