# Progetto CRM — Documento di progetto

> **Questo file è la memoria del progetto.** Ogni sessione di lavoro con Claude parte leggendo questo documento e finisce aggiornandolo.
> Regola: quello che decide Simone va in "Decisioni"; quello che propone Claude e Simone non ha ancora confermato è marcato **[ipotesi]**.

- **Creato:** 2026-10-17
- **Ultimo aggiornamento:** 2026-12-07 (tappa 17, Farsi trovare, costruita sul ramo `claude/project-thread-j7z6yn`)
- **Fase attuale:** 17 — **tappa 17 (Farsi trovare) costruita**, PR da rivedere e unire: collegamento con l'analisi gratuita del sito (modulo, grazie, attività "Prepara la bozza", 4 email di consigli spente), studio di mercato da OpenStreetMap (solo numeri), due post a settimana nel calendario social, passaparola con codice e "Regala il mese", report pronto "Da dove arrivano i clienti"; si accende solo dal pannello. Piano: [`2026-12-07-tappa-17-farsi-trovare.md`](docs/superpowers/plans/2026-12-07-tappa-17-farsi-trovare.md). **Tappa 16 (calendario social, passo 1)** unita (PR #17): post per Facebook, Instagram, LinkedIn, TikTok e scheda Google con testo (anche per canale), fino a 10 foto o un video con ritaglio, controlli mentre si scrive e anteprima; calendario mese/settimana con occasioni ed eventi, trascina con Annulla, elenco con filtri ed Excel; all'ora del post attività, notifica ed email a chi pubblica, pagina "Da pubblicare" per il telefono con Copia, Scarica e Segna pubblicato; assistente (scrivi, adatta, idee del mese); numeri a mano e visite dalle landing; fonte e modello pronto "Social" nei report; limiti Base 30 post al mese e 1 GB; pubblicazione diretta solo preparata. Piano: [`2026-12-06-tappa-16-social.md`](docs/superpowers/plans/2026-12-06-tappa-16-social.md). **Tappa 15 (analisi SEO)** unita in `main` (PR #16): analisi di un sito dal CRM (25 controlli della pagina iniziale più link rotti, doppioni, pagine nascoste, lente, canonical e robots su fino a 50 pagine), punteggio con i problemi in ordine e come si risolvono, analisi ogni mese con il confronto e l'avviso se peggiora, PDF con logo e invio per email, riquadro Sito sulle aziende, punteggio nei filtri, segmenti e report. Piano: [`2026-12-06-tappa-15-seo.md`](docs/superpowers/plans/2026-12-06-tappa-15-seo.md). **Tappa 14 (contratti)** unita in `main` (PR #15): contratti con cliente, valore e frequenza, date, rinnovo tacito e preavviso; avvisi del mattino (attività al responsabile ed email "Contratti da guardare"); rinnovo con un clic (il CRM non rinnova mai da solo); disdetta; file privati; elenco con totali, calendario, Excel; "Crea contratto" da una trattativa vinta; fonte e dashboard pronta nei report; automazione "Un contratto sta per finire". Piano: [`2026-12-06-tappa-14-contratti.md`](docs/superpowers/plans/2026-12-06-tappa-14-contratti.md). **Tappa 13 (moduli e landing page)** unita in `main` (PR #14): moduli con i campi scelti (anche personalizzati), consensi con informativa obbligatoria, azioni dopo l’invio, anti-spam; landing page con editor a sezioni, 5 modelli pronti, link `/p/<attività>/<pagina>`, visite senza cookie, QR code, report. Piano: [`2026-12-06-tappa-13-moduli-landing.md`](docs/superpowers/plans/2026-12-06-tappa-13-moduli-landing.md). **Tappa 12 (report a 360°)** unita in `main` (PR #13): fonti nuove (eventi, attività, fasi con il passato stimato, moduli, prodotti, prodotti comprati insieme), 7 dashboard pronte nuove, pagina "Report pronti" con anteprima e "Tienila", "Vedi i numeri" da evento, lista, campagna e modulo, report a parole sulle fonti nuove. Piano: [`2026-12-06-tappa-12-report.md`](docs/superpowers/plans/2026-12-06-tappa-12-report.md). **Tappa 11 (campagne e automazioni)** unita in `main` (PR #12). **Tappa 10 (riordino e collegamenti)** unita in `main` (PR #11). Tappe 11–16 nel piano [`2026-11-30-nuove-richieste.md`](docs/superpowers/plans/2026-11-30-nuove-richieste.md). **Tappa 9 (assistente IA e piano Pro)** unita in `main` con l’**IA finta**; il collegamento vero con Anthropic aspetta la decisione di Simone di pagarlo ([`docs/ia.md`](docs/ia.md)). **Tappa 8 (abbonamenti e piano Base) completata** (PR #5); manca solo la prova con Stripe vero (serve l'account di prova di Simone, guida [`docs/stripe.md`](docs/stripe.md)). **Tappe 5, 6 e 7** unite in `main` (PR #2, #3 e #4). Tappa 4: Tappe 1, 2 e 3 su GitHub (`main`). **Tappa 4 (email, liste, campagne ed eventi): codice completato**, unito in `main` e su GitHub il 2026-11-04: editor delle email a blocchi con stile dell’attività e 24 modelli pronti, mailing list (anche da segmenti), iscrizione dal modulo del sito con doppia conferma, campagne con riepilogo obbligatorio, invio subito o programmato, risultati (clic, aperture indicative, vendite generate), disiscrizione con un clic, Amazon SES con rimbalzi e segnalazioni di spam, email singola dalla scheda, eventi con persone e campagne, calendario delle occasioni e promemoria nella pagina iniziale. Revisione finale fatta e correzioni applicate. Manca la **prova di invio vero** (Task 17), che si fa dopo il Task 0 di Simone (dominio, Amazon SES, DNS, CRM online in prova: [`docs/email-invio.md`](docs/email-invio.md)).
- **Codice:** repository privato https://github.com/Mulosia96/crm (ramo `main`). Pull Request della tappa 1: https://github.com/Mulosia96/crm/pull/1
- **Piani di sviluppo:** [`docs/superpowers/plans/2026-10-17-roadmap.md`](docs/superpowers/plans/2026-10-17-roadmap.md) (un piano per tappa). Tappe 5 e 6 unite in `main`. [`Tappa 7`](docs/superpowers/plans/2026-11-29-tappa-7-vendite.md) (vendite) unita con la PR #4. [`Tappa 8`](docs/superpowers/plans/2026-11-29-tappa-8-abbonamenti.md) (abbonamenti) completata sul ramo della PR #5. [`Tappa 9`](docs/superpowers/plans/2026-11-29-tappa-9-assistente-ia.md) (assistente IA) costruita sul ramo della PR #9 con l’IA finta. Tappa 4: Task 17 (invio vero) in attesa.
- **Contesto chiaro:** ~95% (raggiunto)
- **Documento di design:** [`docs/superpowers/specs/2026-10-17-crm-design.md`](docs/superpowers/specs/2026-10-17-crm-design.md), aggiornato da [`2026-11-02-aspetto-ruoli-email-automazioni-report-design.md`](docs/superpowers/specs/2026-11-02-aspetto-ruoli-email-automazioni-report-design.md) (vale il più recente). Dove design e questo file non coincidono, vale il design.

---

## 1. Idea in una frase

Un CRM da vendere ad attività commerciali, insieme ai siti web che Simone realizza oppure da solo, con l'ambizione di coprire quello che fa HubSpot "o anche di più", con un'**IA integrata** che aiuta a gestire il lavoro.

## 2. Chi è Simone (contesto)

- Sviluppa tool per conto proprio, per passione e per vendita.
- Ha iniziato a realizzare siti web da vendere ad attività commerciali. **Non ne ha ancora venduto nessuno.**
- Nella divisione dei compiti (da `Portfolio/PIANO.md`): **Claude fa la parte tecnica e creativa, Simone trova i clienti, ci parla e incassa.**
- **Usa HubSpot per lavoro** e lo conosce bene: è il riferimento principale per come deve funzionare il CRM.
  - **Cosa gli piace di HubSpot:**
    1. la gestione dei dati di **persone e aziende** collegate
    2. i **report con grafici**
    3. i **segmenti** e la sensazione di "avere tutto sotto controllo"
    4. come sono strutturate **email e campagne**, con il **monitoraggio** di tutto (aperture, clic, risultati)
  - **Cosa non gli piace di HubSpot:** a volte è **complicato trovare quello che si cerca**, per esempio il tasto per esportare.
- Livello tecnico personale: **da chiarire** (le scelte tecniche le fa comunque Claude, §8).

### Progetti collegati (letti il 2026-10-17)

| Progetto | Cartella | Cosa contiene |
|---|---|---|
| Sito promozionale di Simone | `C:\Users\Simone\Documents\Portfolio` | Sito statico (HTML/CSS/JS, nessuna build) in `sito/`. Servizi: siti, landing page, correzione bug, automazioni. Piano commerciale in `PIANO.md`: città obiettivo **Reggio Calabria** (B&B, ristoranti, lidi), **Vasto**, **Milano** (professionisti). Prezzi di lancio: sito di una pagina 150–200 €, sito di più pagine 250–400 €, manutenzione 10–15 €/mese. Canali paralleli: Fiverr, Upwork, Malt. |
| Sito demo pizzeria **SCROK** (Affori, Milano) | `C:\Users\Simone\Documents\Sito web Sckrok` | HTML/CSS/JS vanilla + `server.js` Node **senza dipendenze**, dati in file JSON (`dati/ordini.json`). Ha già: **ordini con ritiro**, **pannello del negozio** in tempo reale, **tessera fedeltà "Morsi"** (1 punto/€, premi), **regalo di compleanno**, installabile sul telefono. Non pubblicato (usa il marchio di un'attività reale). |

**Osservazione importante:** il sito Scrok contiene già dei pezzi di CRM (dati clienti, fedeltà, compleanni, ordini). Il CRM può nascere proprio da qui.

## 3. Prima valutazione di fattibilità (Claude)

- **Clonare tutto HubSpot da soli: non realistico come prima versione.** HubSpot è il lavoro di migliaia di persone in quasi 20 anni (CRM, marketing, vendite, assistenza, CMS, operations, centinaia di integrazioni).
- **Un CRM che per un certo tipo di cliente sia *meglio* di HubSpot: realistico.** Il vantaggio non sta nel fare tutto, ma nel fare benissimo le cose che servono a quel cliente, a un prezzo e con una semplicità che HubSpot non offre.
- **Vantaggio già in mano:** Simone vende i siti → il CRM può ricevere in automatico contatti, ordini e iscrizioni alla fedeltà dal sito. HubSpot fa pagare caro questo collegamento e va configurato a mano.
- **[ipotesi]** Strategia: partire da un nucleo piccolo e solido, poi aggiungere moduli.

## 4. Clienti target

- **Chi compra e usa il CRM (deciso):** le **attività**, cioè titolari e personale. Target: **attività commerciali varie, piccole aziende, botteghe**. Primo caso concreto: la pizzeria Scrok.
- Nel piano commerciale compaiono già: B&B e case vacanza, ristoranti, pizzerie, lidi, professionisti.
- **Chi sta *dentro* il CRM come contatto (deciso):** i clienti dell'attività, sia **persone** sia **aziende**, collegate tra loro (stile HubSpot: Contatti + Aziende). Servono entrambi i modi di lavorare, con la stessa importanza:
  - **fedeltà e marketing** per chi vende a tante persone (pizzeria, bottega)
  - **trattative e preventivi** per chi vende ad altre aziende o fa lavori su commessa (piccole aziende, artigiani)
- **Stesso prodotto per tutti i settori (deciso):** pizzeria e idraulico trovano lo stesso CRM, senza versioni o pacchetti per mestiere.
  - **[ipotesi]** Ogni attività lo adatta a sé con strumenti generici: campi personalizzati, etichette, fasi delle trattative modificabili.
  - **[ipotesi]** Le parti principali si possono **accendere o spegnere** dalle impostazioni (es. la pizzeria accende la fedeltà, l'idraulico le trattative). Il prodotto resta uno solo, ma ognuno vede solo quello che usa. Aiuta anche l'anti-obiettivo "non si trova niente".
- **[ipotesi] Prezzo e cliente:** i clienti di Simone pagano 150–700 € per un sito. Un CRM per loro deve probabilmente costare **decine di euro al mese, non centinaia**, e deve essere semplicissimo da usare.
- Dimensione (persone che userebbero il CRM): **da chiarire**
- Cosa usano oggi: **da chiarire**

## 5. Obiettivi, non-obiettivi, anti-obiettivi

- **Obiettivi (detti da Simone):** il titolare usa il CRM per:
  1. salvare i dati dei clienti: contatti, email, classificazioni di vario tipo
  2. creare report
  3. usare filtri e dividere i clienti in **segmenti**
  4. **import ed export** dei dati
  5. monitorare il **grado di fedeltà**
  6. mandare **email di marketing e promozionali**
  7. creare **campagne ed eventi**
  8. avere un'**IA funzionale** che aiuti nella gestione
- **Successo a un anno (detto da Simone):** il CRM **vende bene** e ha **buone recensioni**.
  - **[ipotesi]** Da tradurre in numeri: quante attività paganti, con che incasso mensile. Buone recensioni = prodotto facile da usare e affidabile, quindi semplicità e stabilità contano più del numero di funzioni.
- **Non-obiettivi:** vedi design §3.
- **Anti-obiettivi:**
  - **Un CRM in cui non si trova quello che si cerca.** È il difetto di HubSpot che Simone nota di più (§2). Simone non ha altri anti-obiettivi (2026-10-17). Claude ne ha aggiunti tre tecnici nel design §3.
- **[ipotesi] Principi di design che ne derivano:**
  - Le azioni più usate (esporta, importa, filtra, nuova email, nuovo contatto) sono **sempre visibili** nella pagina dove servono, non nascoste in menu.
  - Una **barra di ricerca unica** trova sia i dati ("Rossi srl") sia le azioni ("esporta clienti").
  - Si può anche **chiedere all'IA** di fare un'azione, per esempio "esporta i clienti fedeli in Excel".
  - Regola pratica: ogni azione comune si raggiunge in **al massimo 2 clic**.

## 6. Mappa funzionalità (riferimento HubSpot)

Legenda priorità: **M** = prima versione · **2** = seconda fase · **F** = futuro · **X** = escluso · **?** = da decidere
**[ipotesi]** = priorità proposta da Claude in base alle risposte, non ancora confermata.

| Area | Funzionalità | Priorità |
|---|---|---|
| Contatti | Anagrafica **persone e aziende** collegate, campi personalizzati, tag/classificazioni, import/export | **M** (chiesto) |
| Contatti | Filtri e segmenti | **M** (chiesto) |
| Contatti | Storico attività per cliente (ordini, visite, email, note) | M [ipotesi] |
| Fedeltà | Punti / tessera, livelli, premi, compleanni (esiste già in Scrok) | **M** (chiesto) |
| Marketing | Email promozionali e newsletter | **M** (chiesto) |
| Marketing | Campagne ed eventi, con **monitoraggio dei risultati** (aperture, clic, vendite generate) come in HubSpot. Vedi §6c | **M** (chiesto) |
| Marketing | Moduli e ordini dal sito → clienti nel CRM in automatico | M [ipotesi] |
| Marketing | Automazioni (se succede X → fai Y, es. "non ordina da 30 giorni → manda sconto") | ? |
| Reportistica | Report e dashboard **con grafici**, stile HubSpot | **M** (chiesto) |
| AI | Assistente IA: scrive email, compila dati in massa, aiuta a creare report, divide i clienti in gruppi in automatico (vedi §6b) | **M** nel piano Pro (chiesto) |
| Comunicazione | WhatsApp / SMS | **2** (deciso; nella prima versione solo il tasto "scrivi su WhatsApp") |
| Vendite | Pipeline / trattative a colonne (kanban) | **M** (deciso: serve per le piccole aziende) |
| Vendite | Preventivi e offerte (PDF), catalogo prodotti/servizi | **M** (deciso) |
| Vendite | Attività, promemoria, calendario, prenotazioni | ? |
| Assistenza | Ticket / richieste clienti, chat sul sito | ? |
| Fatturazione | Fatture / pagamenti (in Italia c'è la fatturazione elettronica SDI) | ? |
| Piattaforma | Più utenti per azienda, ruoli e permessi | ? |
| Piattaforma | App mobile / uso da telefono | sito ottimizzato per il telefono **M**, app negli store **F** (deciso) |
| Piattaforma | Integrazioni (Google, Stripe, social, Just Eat...) e API | ? |
| Legale | GDPR: consensi marketing, diritto all'oblio, registro trattamenti | **M obbligatorio** (senza consenso non si possono mandare email promozionali) |

## 6b. Assistente IA

**Cosa deve fare (detto da Simone):**
1. **Scrivere email**: bozze di email promozionali, risposte, solleciti per un preventivo.
2. **Compilare dati in massa**: per esempio incollare un elenco disordinato e farlo diventare una lista di contatti ordinata, completare campi mancanti, trovare doppioni.
3. **Aiutare a creare report**: il titolare chiede a parole ("quanto ho venduto a ottobre ai clienti nuovi?") e ottiene il report.
4. **Dividere i clienti in gruppi in automatico**: per esempio "clienti fedeli", "a rischio di non tornare", "spendono molto".

**[ipotesi] Regole proposte da Claude:**
- L'IA **propone e il titolare conferma**. Nessuna email parte e nessuna modifica di massa viene salvata senza un clic di conferma, con anteprima delle modifiche.
- Ogni modifica di massa fatta dall'IA si può **annullare**.
- L'IA lavora solo sui dati dell'attività che la sta usando. Mai dati di altre attività.
- Ogni uso dell'IA ha un costo, quindi c'è un tetto mensile per piano (vedi §7).
- Quale servizio IA usare: da decidere nella parte tecnica.

**Com'è stato fatto (tappa 9, 2026-11-30):** Claude di Anthropic, dietro un'IA finta per sviluppo e prove. Bozze di email (campagne, automazioni, solleciti, risposte), "Sistema un elenco" verso l'anteprima dell'import, "Completa e uniforma" (annullabile), biglietti da visita, doppioni, report a parole, gruppi proposti dai soli numeri aggregati, chat "Chiedi all'aiuto" per tutti i piani con i casi gravi passati all'assistenza. Crediti: Pro 300, prova 100, Base 0; chat gratuita con tetto di 100 domande al mese. Il titolare può spegnere l'assistente.

## 6c. Eventi

**Cosa intende Simone (esempi suoi):**
- **Ricorrenze dell'attività**: l'anniversario, con promozioni particolari.
- **Date commerciali**: Black Friday e simili.
- **Eventi dal vivo**: fiere ed eventi di settore.

**[ipotesi] Come funziona un evento nel CRM:**
- Un evento ha nome, date, tipo (promozione oppure evento dal vivo), note.
- All'evento si collegano una o più **campagne email** (annuncio, promemoria, "ultimo giorno").
- All'evento si collegano i **contatti**: invitati, iscritti, presenti.
- **Fiere:** chi lavora allo stand aggiunge al volo dal telefono i contatti conosciuti. L'IA legge la **foto di un biglietto da visita** e crea persona e azienda. I contatti restano legati alla fiera, e dopo si vede cosa ha prodotto (trattative aperte, vendite).
- **Risultati** dell'evento in un report: quanti contatti, clic, vendite e trattative generate.
- **Calendario delle occasioni:** il CRM ricorda in anticipo le date in arrivo (anniversario, Black Friday, Natale) e l'IA propone una bozza di campagna.

## 7. Modello di business

- **Forma di pagamento (indicazione di Simone):** **abbonamento**, mensile o annuale. Simone chiede a Claude una proposta di prezzo.

### Prezzi della concorrenza (ricerca del 2026-10-17, da verificare sui siti ufficiali)

| CRM | Prezzo d'ingresso | Note |
|---|---|---|
| HubSpot | gratis, poi ~15–20 $/utente/mese (Starter) | prezzi che salgono molto nei piani superiori |
| Pipedrive | ~14 €/utente/mese (Lite), ~39–45 €/utente nei piani medi | nessun piano gratuito; add-on a pagamento |
| Zoho CRM | ~14 €/utente/mese, gratis fino a 3 utenti | |
| Freshsales | ~9 €/utente/mese | |
| monday CRM | ~12 €/utente/mese (annuale), 18 € mensile | |
| Bitrix24 | ~49 $/mese per azienda, 5 utenti inclusi | prezzo per azienda, non per utente |

Ordine di grandezza per le piccole imprese: **20–100 €/mese**. Il pagamento mensile costa di solito il 10–20% in più dell'annuale.
Fonti: [Clientify – quanto costa un CRM](https://clientify.com/it/blog/crm/quanto-costa-un-crm), [Croclub – prezzi CRM](https://croclub.com/it/dati-e-reportistica/prezzi-crm/), [AIMultiple – CRM pricing](https://aimultiple.com/it/crm-pricing), [Omid Saffari – alternative a HubSpot](https://omidsaffari.com/it/blog/alternative-a-hubspot), [Subger – HubSpot](https://subger.com/it/service/hubspot-crm).

### Proposta approvata da Simone il 2026-10-17

- **Un'unica piattaforma online per tutti i clienti** (SaaS): ogni attività ha il suo spazio separato. Aggiornamenti e backup si fanno una volta sola per tutti.
- **Prezzo per attività, non per utente.** La concorrenza fa pagare ogni persona che usa il CRM. Una bottega con 3 dipendenti con noi paga sempre lo stesso prezzo. È semplice da spiegare e diventa un argomento di vendita.
- **Due piani:**
  - **Base ~19 €/mese:** persone e aziende, gruppi, fedeltà, trattative, preventivi, report, fino a 3 utenti, un numero limitato di email promozionali al mese.
  - **Pro ~39 €/mese:** automazioni, assistente IA, più email, più utenti.
  - **Annuale:** 2 mesi gratis (Base 190 €/anno, Pro 390 €/anno).
- **Attivazione una tantum ~50–150 €:** importare i dati del cliente da Excel o quaderno e una breve spiegazione dal vivo. Si sposa con il servizio che Simone già offre.
- **Con il sito:** chi compra un sito da Simone riceve il CRM già collegato al sito (moduli, ordini, fedeltà) e 2–3 mesi gratis.
- **Prezzi di lancio** più bassi per i primi clienti, in cambio di una recensione (come già previsto nel piano dei siti).
- **Perché i piani hanno dei limiti:** l'invio di email e le richieste all'IA hanno un costo per Simone a ogni utilizzo. I limiti evitano che un cliente costi più di quanto paga.

### Assistenza ai clienti (deciso 2026-10-17)

- **Primo livello: l'IA.** Risponde dentro il CRM alle domande tranquille ("come esporto i contatti?", "come creo un segmento?").
- **Problemi gravi: Simone, con l'aiuto di Claude.**
- **[ipotesi] Come funziona in pratica:**
  - L'IA di assistenza conosce una **guida del CRM** scritta da noi, così risponde in modo corretto e non inventa.
  - Sono **gravi**: dati spariti o sbagliati, impossibile entrare, email partite per errore, problemi di pagamento, qualsiasi dubbio sulla privacy. In questi casi l'IA **non prova a risolvere**: avvisa il cliente che passa la richiesta a una persona e manda subito una segnalazione a Simone con tutti i dettagli.
  - Il cliente può sempre scrivere "voglio parlare con una persona".
  - L'IA di assistenza **non modifica** mai dati, account o pagamenti del cliente.
  - Tempi di risposta per i casi gravi: da decidere (proposta: entro un giorno lavorativo).

### Ancora da chiarire
- Pagamenti online degli abbonamenti (es. Stripe) e fatturazione: serve una partita IVA, vedi §7 di `Portfolio/PIANO.md`

## 8. Scelte tecniche

- I siti di Simone sono in **HTML/CSS/JS vanilla senza build**. Scrok usa un server **Node senza dipendenze** con dati in file JSON.
- **[ipotesi]** Un CRM venduto a più clienti richiede invece un vero database, accessi con password, backup e hosting sempre online. È un salto rispetto ai siti attuali, da discutere.
- Rapporto con i siti: i siti mandano dati al CRM, che gestisce clienti e fedeltà (§8b).
- **Chi decide (deciso 2026-10-17):** le scelte tecniche le fa **Claude** e le spiega a Simone in parole semplici. Nel design vanno indicate come "scelta di Claude".
- **[ipotesi] Direzione di massima** (da dettagliare nel design):
  - **Applicazione web**: si apre dal browser su PC, tablet e telefono, senza installare niente.
  - **Database vero** con ogni attività separata dalle altre, **backup automatici** e **server in Europa** (GDPR).
  - **Servizi esterni** invece di reinventare tutto: invio email, pagamenti degli abbonamenti, IA.
  - I siti come Scrok **mandano i dati al CRM** (contatti, ordini, iscrizioni alla fedeltà) tramite un collegamento.

## 8b. Scelte di base (proposte da Claude, approvate da Simone il 2026-10-17)

- **Telefono:** nella prima versione nessuna app da scaricare. Il CRM è un sito che funziona bene sul telefono e si può aggiungere alla schermata Home, come già fa Scrok. Un'app vera negli store, se servirà, in una fase successiva.
- **Lingua:** solo **italiano** all'inizio, con la struttura già pronta per aggiungere altre lingue.
- **WhatsApp:** **seconda fase**. Mandare promozioni su WhatsApp a molte persone richiede l'API ufficiale di Meta, un'approvazione e un costo per ogni messaggio. Nella prima versione basta un tasto "scrivi su WhatsApp" sul contatto.
- **Scrok e i siti di Simone:** il CRM diventa **il posto dove vivono clienti e fedeltà**. Il sito manda al CRM contatti, ordini e punti fedeltà. Le regole della fedeltà (punti, premi, compleanni) si gestiscono dal CRM, non più dentro il sito.

## 9. Vincoli

- **Budget (deciso 2026-10-17):** spendere **il minimo possibile** finché non arrivano incassi da reinvestire. Stima di Claude qui sotto.

### Stima dei costi mensili (Claude, 2026-10-17, prezzi da ricontrollare quando si sceglie il fornitore)

**Fase A: sviluppo e prove, nessun dato reale di clienti**

| Voce | Costo | Note |
|---|---|---|
| Database | 0 € | piano gratuito (es. Supabase Free: 500 MB, ma si mette in pausa dopo una settimana senza uso e non ha backup giornalieri) |
| Server dell'applicazione | 0 € | piano gratuito di un hosting |
| Invio email | 0 € | piano gratuito (es. Brevo: 300 email al giorno) |
| IA | 0–5 € | si paga solo quello che si usa, per le prove |
| Dominio | ~1 €/mese | ~10–15 € all'anno |
| **Totale** | **~1–6 €/mese** | |

**Fase B: dal primo cliente vero (anche gratuito, es. la pizzeria) a ~10 clienti**

| Voce | Costo | Note |
|---|---|---|
| Database con backup giornalieri | ~23 €/mese | es. Supabase Pro 25 $/mese, backup conservati 7 giorni. **Obbligatorio appena entrano dati veri** |
| Server dell'applicazione | 0–10 €/mese | |
| Invio email | ~8–30 €/mese | dipende da quante email mandano i clienti (es. Brevo Starter da 9 $/mese per 5.000 email) |
| IA | ~5–20 €/mese | solo per i clienti Pro, con tetto mensile |
| Pagamenti abbonamenti | nessun canone | il servizio di pagamento trattiene una piccola percentuale su ogni incasso |
| **Totale** | **~40–80 €/mese** | coperto da **3–4 clienti Base** (19 €) o 2 clienti Pro (39 €) |

**Regola:** si passa dalla fase A alla fase B **il giorno in cui entrano dati di un cliente reale**. Mai dati veri senza backup.

Fonti: [Supabase – guida prezzi 2026](https://www.jetadmin.io/blog/supabase-pricing-2026-guide-to-plans-limits-and-real-world-costs/), [Supabase – piani](https://focusreactive.com/blog/supabase-price/), [Brevo – prezzi 2026](https://www.sendx.io/blog/brevo-pricing-plans-costs-alternatives-2026), [Brevo – piano gratuito e a pagamento](https://dreamlit.ai/blog/brevo-review). I fornitori sono esempi: la scelta finale si fa nel design.
- Lingua dell'interfaccia: italiano (§8b).
- Scadenze: **nessuna** (deciso 2026-10-17: "abbiamo tutto il tempo").
  - **[ipotesi]** Anche senza scadenza conviene uscire a **tappe**: ogni tappa è una versione che funziona davvero e si può mostrare. Così si evita di lavorare per mesi senza mai far provare il prodotto a nessuno.

## 10. Decisioni prese

| Data | Decisione | Motivo |
|---|---|---|
| 2026-10-17 | **Documento di design approvato**, comprese le scelte di Claude (design §13) | Approvazione di Simone |
| 2026-10-17 | Il progetto vive in `C:\Users\Simone\Documents\CRM`, separato da CareerRadar | Richiesta di Simone |
| 2026-10-17 | Il CRM è uno strumento **per le attività** (lo usano titolari e personale). Target: attività commerciali varie, piccole aziende, botteghe | Risposta di Simone |
| 2026-10-17 | **IA** con quattro compiti: scrivere email, compilare dati in massa, aiutare nei report, dividere i clienti in gruppi in automatico (§6b) | Richiesta di Simone |
| 2026-10-17 | **Scelte tecniche delegate a Claude**, che le spiega in parole semplici | Richiesta di Simone |
| 2026-10-17 | **Nessuna scadenza** | Risposta di Simone |
| 2026-10-17 | **Anti-obiettivo:** il CRM non deve mai far fatica a trovare le cose (difetto di HubSpot) | Esperienza di Simone con HubSpot |
| 2026-10-17 | **Stesso CRM per tutti i settori**, nessun pacchetto per mestiere | Risposta di Simone |
| 2026-10-17 | **Scelte di base:** niente app negli store (sito ottimizzato per telefono), solo italiano all'inizio, WhatsApp in seconda fase, clienti e fedeltà vivono nel CRM e i siti gli mandano i dati (§8b) | Proposta di Claude approvata da Simone |
| 2026-10-17 | **Budget minimo**: piani gratuiti in sviluppo, servizi a pagamento (con backup) solo quando entrano dati di clienti reali (§9) | Richiesta di Simone |
| 2026-10-17 | **Assistenza**: l'IA risponde alle domande tranquille, i problemi gravi passano a Simone (con Claude) (§7) | Richiesta di Simone |
| 2026-10-17 | **Prezzi**: abbonamento per attività (non per utente). Base ~19 €/mese, Pro ~39 €/mese, annuale con 2 mesi gratis, attivazione una tantum 50–150 €, mesi gratis per chi compra il sito, prezzi di lancio per i primi clienti (§7) | Proposta di Claude approvata da Simone |
| 2026-10-17 | Il CRM gestisce clienti **privati e aziende** (Contatti + Aziende collegati). Servono sia **fedeltà/marketing** sia **trattative/preventivi** | Target misto: botteghe e piccole aziende |
| 2026-11-02 | **Aspetto "Studio"**: pagina iniziale a plancia, menu con icone e scritte, tema Scuro/Chiaro/Automatico scelto da ogni utente | Scelto da Simone fra tre bozze (Bancone, Vetrina, Studio) |
| 2026-11-02 | **Ruoli con permessi**: ruoli pronti (Titolare, Responsabile, Cassa, Marketing, Solo lettura, Collaboratore) e ruoli personalizzati con permessi per parte del CRM | Richiesta di Simone |
| 2026-11-02 | **Email**: editor a blocchi facilitato, **mailing list** (anche create da segmenti), **automazioni** (programmate, sequenze, newsletter fissa, "quando succede X") portate nella prima versione | Richiesta di Simone; non solo per pizzerie, anche piccole imprese |
| 2026-11-02 | **Report**: grafico a scelta (barre, linee, torta, tabella, pivot, mappa), divisione per posizione geografica e fasce di fatturato, dashboard componibili | Richiesta di Simone (come usa HubSpot al lavoro) |
| 2026-11-02 | **Ordine delle tappe**: 3 aspetto e ruoli, 4 email/liste/campagne/eventi (con invio vero delle email), 5 automazioni, 6 report, poi vendite, abbonamenti, IA | Proposta di Claude approvata da Simone |
| 2026-11-04 | **Export dei dati di una persona**: contiene solo quello che il ruolo di chi esporta può vedere (ordini, punti, liste, email, eventi) | Decisione di Simone: se la persona non li vede non ha senso inserirli |
| 2026-11-04 | **Annullare un import** non toglie dalle liste chi c’era già: per toglierlo serve un passaggio a parte (a mano) | Decisione di Simone |
| 2026-11-04 | **Il ruolo Cassa** non vede nella cronologia le email (nemmeno quelle che scrive) | Decisione di Simone |
| 2026-11-27 | **3 email promozionali a settimana per persona: un consiglio, non un limite** (avvisi nei riepiloghi, "Togli queste persone dal pubblico") | Decisione di Simone |
| 2026-11-27 | **Automazioni in pausa:** alla ripresa niente email arretrate. **All'accensione su un segmento** entrano solo i nuovi | Decisione di Simone |
| 2026-11-29 | **Tappa 7 (vendite)**: piano e 8 scelte di Claude approvati (una parte di permessi "Trattative e preventivi" con "Inviare", PDF fatto sul server, numero all'invio, preventivo come email di servizio, niente ordine automatico, avviso del mattino alle 8) | Approvazione di Simone |
| 2026-11-29 | **Prove lunghe** (suite complete, build) nel cloud, subito | Scelta di Simone |
| 2026-11-29 | **Tappa 8 (abbonamenti)**: piano e 8 scelte di Claude approvati. Modi di pagamento: carta, **PayPal** e addebito SEPA, tutti tramite Stripe | Decisione di Simone |
| 2026-11-30 | **Tappa 9 (assistente IA)**: piano approvato. **Nessuna spesa per l'IA adesso**: si costruisce tutto con l'IA finta, la chiave di Anthropic e la prova vera quando il CRM comincia a guadagnare | Decisione di Simone |
| 2026-12-06 | **Tappa 11**: newsletter nelle campagne = un'uscita sola (quella ricorrente nelle automazioni); bozza salvata con Avanti/Indietro e ogni 30 secondi; orario consigliato dai clic degli ultimi 6 mesi (almeno 200) o martedì–giovedì alle 10; una pagina con `?passo=`; diagramma in HTML/CSS con blocchi in fila; togliendo un "se… allora…" si sceglie il ramo da tenere; partenza da un evento solo per le sue persone; "a mano" senza limite (oltre 1.000 a blocchi con avviso) | Scelte di Simone (1A–7A, 8B) |
| 2026-12-06 | **Tappa 12**: un report pronto si apre in anteprima e si salva solo con "Tienila"; le fasi prima del 30/11/2026 si **stimano** (Lead alla creazione, Opportunità alla prima trattativa, Cliente al primo ordine, Cliente fedele al terzo) e si vedono come stimate; tempo tra le fasi = **mediana** ("tempo tipico"); i numeri del team li vede chi vede i report, ognuno i propri nelle Attività; moduli: per ora solo gli invii (visite con la tappa 13); contratti e landing aggiunti nelle tappe 13–14; venduto = ordini e preventivi accettati; le fonti nuove anche con l'IA finta | Scelte di Simone (1A, 2B, 3A, 4A, 5A, 6A, 7A, 8A) |
| 2026-12-06 | **Tappa 13**: link sull'indirizzo del CRM (`/p/<attività>/<pagina>`); editor a sezioni con 1–3 colonne; vecchi moduli spostati da soli (stesso codice da incollare); visite senza cookie più le persone diverse solo dopo il sì al banner; anti-spam nostro adesso e Cloudflare Turnstile pronto ma spento finché non ci sono le chiavi; Base al massimo 3 pagine pubblicate, Pro senza limite; email di ringraziamento con l'editor delle email (email di servizio); QR code in PNG e SVG | Scelte di Simone (1A, 2A, 3A, 4A e B, 5A e B, 6A, 7A, 8A) |
| 2026-12-06 | **Tappa 15**: sezione "Analisi SEO" nel menu Marketing più riquadro sulla scheda dell'azienda; pagina iniziale più fino a 50 pagine; Google PageSpeed con una chiave gratuita quando Simone vuole; i siti seguiti si rianalizzano ogni mese con l'avviso se peggiorano; PDF con logo e dati dell'attività, anche per email; punteggio sulla scheda, nei filtri, segmenti e report (niente analisi in blocco); Base 5 siti e 30 analisi al mese, Pro 50 e 500; codice dell'analisi portato nel CRM | Scelte di Simone (1A–8A) |
| 2026-12-06 | **Tappa 14**: i contratti sono una parte a sé ("Contratti" nel menu principale), accesa da sola per chi vende ad aziende; stessi permessi delle trattative; un importo con frequenza (una volta, al mese, all'anno); il CRM **non rinnova mai da solo**: avvisa e il rinnovo è un clic; avvisi 60 e 30 giorni prima della fine e 15 giorni prima dell'ultimo giorno per la disdetta, modificabili, come attività ed email del mattino; file PDF o immagini, 10 MB l'uno, 10 per contratto; "Crea contratto" da una trattativa vinta; Base fino a 10 contratti attivi, Pro senza limite | Scelte di Simone (1A, 2B, 3A, 4B, 5A, 6A, 7A, 8C) |
| 2026-11-30 | **Tappe 10–16**: ordine come il piano; **P.IVA obbligatoria** per ogni azienda, anche estera (le vecchie restano con un avviso); **8 fasi del lead** con passaggi automatici accesi, solo in avanti; **prodotti** in tutti i piani, costo e listini solo Pro; **attività** separate dai promemoria; social in due passi; SEO senza parole chiave a pagamento; piani decisi parte per parte. Nome del CRM rimandato | Scelte di Simone |
| 2026-12-07 | Niente contatto a freddo (email/PEC alle aziende vietate senza consenso, Simone non vuole telefonare): "farsi trovare" | Scelta di Simone |
| 2026-12-07 | Tappa 17: 1A studio di mercato solo numeri, 2A analisi del sito allargata a social e Google con contatti nel CRM, 3 regalo del passaparola = un mese di CRM e della suite, 4A pubblicità e siti di preventivi dopo 2 mesi; automatizzare il più possibile | Scelte di Simone |

## 11. Domande aperte

**In corso**
1. Revisione del piano di sviluppo della tappa 1 e scelta di come eseguirlo.

**Da fare (non bloccano il design)**
2. **Nome del prodotto e dominio**: servono all'inizio della tappa 4 (email), insieme all'account Amazon SES e al CRM online in prova (design 2026-11-02 §8.1).
3. ~~Piano Pro senza automazioni al lancio?~~ → Le automazioni sono nella prima versione (tappa 5). In quale piano stanno si decide alla tappa degli abbonamenti.
4. Perché un CRM proprio adesso? (curiosità, non cambia il design)

**Risposte già date**
- ~~Che tipo di attività sono i clienti?~~ → Attività commerciali varie, piccole aziende, botteghe. Il CRM lo usano le attività.
- ~~Cosa farebbe il titolare con il CRM?~~ → §5 Obiettivi.
- ~~Clienti privati e aziende, con trattative e preventivi?~~ → Sì, entrambi.
- ~~Cosa vuol dire successo tra un anno?~~ → Vende bene e ha buone recensioni.
- ~~Quanto paga un'attività?~~ → Abbonamento, proposta di Claude approvata (§7).
- ~~Cosa deve fare l'IA?~~ → §6b. Altre funzioni IA si aggiungeranno in seguito.
- ~~Chi fa assistenza?~~ → L'IA per le cose tranquille, Simone con Claude per i problemi gravi (§7).
- ~~Budget?~~ → Il minimo finché non ci sono incassi. Stima in §9: ~1–6 €/mese in sviluppo, ~40–80 €/mese con i primi clienti.
- ~~Telefono, lingua, WhatsApp, Scrok?~~ → Approvate le scelte di Claude (§8b).
- ~~Cosa sono gli eventi?~~ → Ricorrenze dell'attività, date commerciali come il Black Friday, fiere ed eventi di settore (§6c).
- ~~Stessa cosa per tutti i settori o versioni per mestiere?~~ → Stessa cosa per tutti (§4).
- ~~Cosa non ti piace di HubSpot?~~ → È difficile trovare le cose, per esempio il tasto per esportare (§5 Anti-obiettivi).
- ~~Hai usato altri CRM?~~ → Usa HubSpot per lavoro. Gli piacciono persone/aziende, report con grafici, segmenti, email e campagne monitorate (§2). Non gli piace che sia difficile trovare le cose, che diventa il primo anti-obiettivo (§5).
- ~~Altri anti-obiettivi?~~ → No.
- ~~Entro quando mostrarlo a un cliente?~~ → Nessuna scadenza.
- ~~Chi decide la parte tecnica?~~ → Claude, spiegando le scelte in parole semplici (§8).
- **Fedeltà (dalla tappa 2):** quando un cliente revoca il consenso alla raccolta punti, la tessera va chiusa (e i punti persi) o solo fermata? I punti devono scadere (dopo quanti mesi, con avviso)?
- **Siti collegati:** prima di usare il collegamento con clienti veri, il sito deve riconoscere la persona (codice via SMS o email): con chi farlo e con che costo? (oggi basta il numero, va bene solo per la demo)

## 12. Registro sessioni

### 2026-10-17 — Sessione 1
- Simone presenta l'idea. Claude crea questo documento e dà una prima valutazione di fattibilità (§3).
- Progetto spostato in una cartella dedicata: `C:\Users\Simone\Documents\CRM`.
- Risposte: nessun sito venduto finora, un sito pronto per una pizzeria, un sito che promuove il servizio di Simone, CRM da vendere a realtà diverse.
- Simone elenca cosa farebbe il titolare con il CRM (§5) e chiede un'IA integrata.
- Claude legge i progetti Portfolio e Scrok (§2).
- Chiarito un equivoco: il CRM è **per le attività** (sono loro a usarlo), target misto: attività commerciali, piccole aziende, botteghe (§4).
- Deciso: clienti privati e aziende, con fedeltà/marketing e anche trattative/preventivi nella prima versione.
- Successo a un anno: vendere bene e avere buone recensioni.
- Modello: abbonamento. Claude ha cercato i prezzi della concorrenza e proposto due piani (Base ~19 €, Pro ~39 €), con prezzo per attività e non per utente (§7). Approvato da Simone.
- IA: scrivere email, compilare dati in massa, aiutare nei report, dividere i clienti in gruppi (§6b). Approvato. Altre funzioni in seguito.
- Le scelte tecniche le fa Claude (§8).
- Nessuna scadenza (§9).
- Simone usa HubSpot per lavoro: gli piacciono persone/aziende, report con grafici, segmenti, email e campagne monitorate (§2).
- Simone non ha altri anti-obiettivi. Stesso CRM per tutti i settori (§4).
- Eventi: ricorrenze, Black Friday, fiere (§6c). Scelte di base su telefono, lingua, WhatsApp e Scrok (§8b): approvate.
- Budget minimo. Stima ~1–6 €/mese in sviluppo e ~40–80 €/mese con i primi clienti (§9). Nel design, con Amazon SES per le email, la fase B scende a ~35–60 €/mese.
- Assistenza: IA per le cose tranquille, Simone con Claude per i problemi gravi (§7).
- Contesto chiaro al 95%. Claude scrive il documento di design (`docs/superpowers/specs/2026-10-17-crm-design.md`), lo rilegge come lo leggerebbe chi deve costruire e aggiunge le convenzioni mancanti (come nasce un account, IVA esclusa, euro, fuso orario). In attesa di approvazione.
- Simone approva il design. Si passa al piano di sviluppo: un piano per ogni tappa, a partire dalla tappa 1.
- Claude scrive la roadmap dei piani (uno per tappa) e il piano dettagliato della tappa 1 (17 task). Backup esterno rimandato alla tappa 2, coda di lavori alla tappa 3 (vedi roadmap).
- Esecuzione del piano della tappa 1 in sessione: task 1–8 completati (progetto, database con separazione RLS, accesso, prima configurazione, ruoli, struttura dell'app, persone e aziende, campi personalizzati ed etichette). Tutti i test passano. Interrotto per limite di utilizzo.
- Tappa 1 completata (17 task): persone e aziende collegate, campi personalizzati, etichette, cronologia e note, ricerca unica (Ctrl+K), filtri e segmenti dinamici/fissi, import CSV/Excel con anteprima e annullamento, export CSV/Excel e zip dell'account, cestino e annullamento di massa, unione doppioni, consensi GDPR, oblio, export della persona, ruoli titolare/collaboratore, pagina iniziale. Test: 97 unitari, 93 di integrazione, 18 end-to-end, tutti verdi; build di produzione riuscita.
- Correzioni importanti emerse dai test: email incomplete come "mario@" accettate (corretto); regole di sicurezza del database che rallentavano gli elenchi grandi (da ~650 ms a ~55 ms con 25.000 contatti).
- Preparati `render.yaml` e `docs/messa-online.md` (messa online di prova, fase A, senza dati reali). Niente pubblicato.

### 2026-10-18 — Sessione 2
- Revisione finale indipendente del branch `tappa-1`: giudizio "pronto con correzioni". Corretti con test: annullamento di un import che cancellava il lavoro fatto dopo (critico); segmenti rotti dopo l'eliminazione di un campo; invito di nuovi collaboratori che non funzionava; annullamento di un'unione dopo lo svuotamento del cestino; import "aggiorna" con righe doppie; oblio che lasciava i doppioni uniti; import che riattivava consensi revocati; collaboratori che potevano eliminare etichette.
- Test: 97 unitari, 102 di integrazione, 19 end-to-end, tutti verdi; build riuscita. 8 problemi minori rimandati (elenco in `docs/superpowers/plans/2026-10-17-tappa-1-registro-esecuzione.md`).
- In locale Studio e Analytics di Supabase sono disattivati (bloccavano l'avvio).
- Creato il repository privato GitHub `Mulosia96/crm`, aperta la Pull Request #1 e unita `tappa-1` in `main` (test verdi sul risultato dell'unione).
- Scritto il piano della tappa 2: ruolo database dedicato ai siti e chiavi revocabili, ordini in centesimi, regole fedeltà come Scrok ma configurabili (punti per euro, benvenuto, giorni moltiplicati, premi, compleanno, livelli), cassa da telefono, API v1 per i siti, modulo da incollare, filtri su ordini e fedeltà, Scrok collegato (facoltativo, la demo offline resta uguale), backup settimanale esterno con prova di ripristino. Rimandati: bonus durante gli eventi e collegamento moduli-campagne (tappa 3), scadenza dei punti (manca una regola).

### 2026-10-18/19 — Sessione 3 (esecuzione tappa 2)
- Eseguito il piano della tappa 2 sul ramo `tappa-2`, 14 task: ruolo `crm_site` e chiavi dei siti revocabili; ordini (in centesimi) con pagine Ordini, nuovo ordine e dettaglio; regole fedeltà configurabili (punti per euro, arrotondamento, benvenuto, giorni moltiplicati, premi, regalo di compleanno, livelli) con pagina nelle impostazioni; registro punti solo in aggiunta; **cassa fedeltà da telefono**; riquadri Fedeltà e Ordini sulle schede; **API v1 per i siti** (persone, regole, stato punti, iscrizione, compleanno, ordini) con guida `docs/api-siti.md`; **modulo da incollare** in qualsiasi sito (`/impostazioni/moduli`); filtri su ordini e fedeltà (ultimo ordine, ordini e speso negli ultimi 12 mesi, punti, iscritto, livello); unione, oblio ed export aggiornati con ordini e punti; numeri della pagina iniziale (vendite del mese, iscritti); **backup settimanale esterno** (GitHub Actions + archivio S3 in UE) con **prova di ripristino** (`docs/backup.md`).
- **Scrok collegato al CRM (facoltativo)**: creato un repository git locale nella cartella di Scrok (nessun remoto, niente pubblicato). Con `CRM_URL` e `CRM_SITE_KEY` il server di Scrok manda ordini, tessere e compleanni al CRM; senza, tutto come prima. Il file per il telefono non è cambiato.
- Aggiunto all'API un endpoint non previsto dal piano: `POST /api/v1/loyalty/birthday` (serviva a Scrok).
- Test: 145 unitari, 191 di integrazione, 57 end-to-end (desktop e telefono), build riuscita. Decisioni prese durante l'esecuzione in `docs/superpowers/plans/2026-10-18-tappa-2-registro-esecuzione.md`.
- Revisione finale indipendente: "pronta con correzioni", nessun problema critico. Corretti con test: chiavi dei siti, premi, regole fedeltà e moduli ora scrivibili **solo dal titolare anche nel database**; il messaggio scritto nel modulo del sito ora si vede nella cronologia; limite anti-spam del modulo non più aggirabile; lo stato dei punti dato ai siti non comprende più data del compleanno, spesa e numero di ordini; backup con i **permessi** e prova di ripristino che li controlla (guida al ripristino riscritta); corpo delle richieste letto a pezzi. 10 problemi minori rimandati (elenco nel registro di esecuzione). Nella guida di messa online: **spegnere la Data API di Supabase** (il CRM non la usa).
- Test dopo le correzioni: 148 unitari, 196 di integrazione, 57 end-to-end, build riuscita.
- Unita `tappa-2` in `main` in locale (scelta di Simone), con le stesse suite verdi sul risultato; ramo `tappa-2` eliminato. Non fatto il push su GitHub.
- **Prima del primo cliente reale** (fase B, `docs/messa-online.md`): Supabase Pro, archivio dei backup, segreti su GitHub e **una prova di ripristino riuscita**.

### 2026-11-02 — Sessione 4 (nuovo design)
- Simone trova il CRM **troppo statico**: vuole un aspetto moderno, facile da navigare e da capire, più email con editor facilitato, mailing list, automazioni per invii di massa, report e dashboard, e ruoli con permessi per le persone dell'organizzazione.
- Mostrate tre bozze dell'aspetto nel browser (Bancone, Vetrina, Studio): scelto **Studio**, con tema scuro/chiaro a scelta dell'utente.
- Scritto e approvato il design [`2026-11-02-aspetto-ruoli-email-automazioni-report-design.md`](docs/superpowers/specs/2026-11-02-aspetto-ruoli-email-automazioni-report-design.md), controllato da un revisore indipendente. Simone ha deciso che la tappa delle email deve finire con **invii veri** (servono nome, dominio, Amazon SES e CRM online in prova).
- Nuovo ordine delle tappe e piano della tappa 3 (aspetto e ruoli) sul ramo `tappa-3-aspetto-ruoli`.

### 2026-11-02 — Sessione 5 (esecuzione tappa 3)
- Eseguito il piano della tappa 3 in 13 passi, ognuno con le sue prove e il suo commit sul ramo `tappa-3-aspetto-ruoli`.
- **Ruoli e permessi:** ruoli pronti (Titolare, Responsabile, Collaboratore, Cassa / banco, Marketing, Solo lettura) e ruoli personalizzati in *Impostazioni → Ruoli e permessi* (solo il titolare). I permessi sono controllati nei servizi **e** nel database (RLS); quello che un ruolo non vede sparisce da menu, ricerca, filtri, cronologia e schede.
- **Aspetto Studio:** colori nuovi in tema scuro e chiaro (contrasti controllati), carattere Onest, tema salvato nel profilo, menu con il gruppo "Marketing" che si restringe a sole icone, barra "Cerca o scrivi un’azione" (trova anche gli ordini; azioni come "Apri la cassa" o "Tema chiaro"), pagina iniziale con numeri del periodo (oggi, 30 giorni, anno) e confronto, grafico delle 8 settimane e "Da fare oggi". Impostazioni raggruppate in riquadri.
- Durante le prove trovato e corretto un buco: un ruolo "Solo lettura" poteva spostare un singolo contatto nel cestino. Ora serve il permesso di modifica, e chi può solo guardare vede la scheda senza pulsanti che la cambiano.
- Prove: unit, integrazione, e2e su computer e telefono, controllo di accessibilità (WCAG 2 A e AA, 0 problemi) sulle pagine principali in entrambi i temi, 7 percorsi completi per ruolo.
- Revisione finale indipendente: nessun problema critico, 5 importanti corretti (dati di ordini e punti leggibili dal database, ordini visibili a chi ha solo la cassa, segmenti con dati non visibili presentati come rotti, export della persona tolto al Collaboratore, chiavi del sito create con il solo permesso sui siti). Le decisioni prese e le cose minori rimandate sono nel registro: `docs/superpowers/plans/2026-11-02-tappa-3-registro.md`.


### 2026-11-03 — Sessione 6 (piano della tappa 4)
- Tappa 3 unita in `main` e pubblicata su GitHub.
- Scritto il piano della tappa 4 (email, mailing list, campagne ed eventi, con invio vero), 18 compiti. Il Task 0 è per Simone: dominio, Amazon SES in UE con uscita dalla sandbox, DNS (SPF, DKIM, DMARC), CRM online in fase A. Va avviato subito perché Amazon risponde in 1–3 giorni.
- Scelte di Claude nel piano, da controllare: coda degli invii come tabella su PostgreSQL (senza pg-boss); worker dentro il server web nella fase A (`WORKER_IN_WEB=1`); Mailpit come casella finta in locale; eventi dentro la parte "Email e campagne" dei permessi; tetto di rampa per gli account nuovi (200 al giorno la prima settimana, 1.000 fino al 30° giorno); sospensione con ≥ 3 segnalazioni e tasso ≥ 0,3%; una riga interrotta da un riavvio non si rimanda (meglio un'email persa che una doppia); tetto settimanale e fascia oraria rimandati alla tappa 5.

### 2026-11-03/04 — Sessione 7 (esecuzione tappa 4)
- Eseguito il piano della tappa 4 sul ramo `tappa-4-email`, Task 0–16, ognuno con le sue prove e il suo commit. Il Task 0 è la guida per Simone (`docs/email-invio.md`); il Task 17 (invio vero) aspetta che Simone lo completi.
- **Email:** coda degli invii nel database con processo in background (`npm run worker`, o dentro il server web con `WORKER_IN_WEB=1`), ruolo del database dedicato (`crm_mail`), link firmati per clic, aperture, disiscrizione e conferma, Mailpit in locale, Amazon SES online. Tetto di rampa per gli account nuovi, sospensione automatica con troppe segnalazioni di spam e avviso a Simone. In prova (fase A) partono solo le email agli indirizzi di `EMAIL_TEST_ALLOWLIST`.
- **Risultati della campagna:** clic prima delle aperture (che sono indicative), persone dietro ogni numero, "Crea un segmento con queste persone", "Scarica i destinatari" per Excel, vendite generate (ordini entro 7 giorni dal clic, solo per l’ultima campagna cliccata, visibili solo a chi vede gli ordini).
- **Eventi:** promozioni ed eventi dal vivo con persone (invitato, iscritto, presente), aggiunta veloce dal telefono allo stand (trova la persona se c’è già), campagne collegate e numeri. Calendario delle date italiane (Pasqua, Festa della mamma, Black Friday…) e delle ricorrenze dell’attività, con promemoria 21 giorni prima.
- Durante il lavoro trovati e corretti: una campagna poteva essere collegata all’evento di un’altra attività; l’unione di due contatti non spostava iscrizioni, email ed eventi (ora li sposta, vince sempre la disiscrizione, e si può annullare); un problema di accessibilità nell’anteprima dell’editor.
- Prove: 286 unitari, 379 di integrazione, e2e su computer e telefono, accessibilità (WCAG 2 A e AA) sulle pagine nuove in entrambi i temi, 7 percorsi completi della tappa 4.
- Da portare a Simone: oggi chi ha il ruolo Cassa può scrivere un’email a un contatto ma non la vede nella cronologia (le voci email sono nascoste a chi non vede le campagne).

- Revisione finale indipendente: "pronta con correzioni", 2 problemi critici e 5 importanti, tutti corretti con test: un segmento rotto (campo cancellato) bloccava gli invii di tutte le attività; le notifiche di Amazon erano accettate da qualsiasi argomento SNS (ora serve `SES_SNS_TOPIC_ARN`); consenso, iscrizione, cestino e indirizzo ora ricontrollati quando l'email parte; "Annulla iscrizione" ora funziona anche per chi arriva da un segmento; riepilogo corretto per il ruolo Marketing; regole di sospensione, invio ed email di prova anche nel database; un clic dopo l'ordine non toglie più la vendita. 13 cose minori rimandate; elenco completo nel registro `docs/superpowers/plans/2026-11-03-tappa-4-registro.md`.
- Simone ha deciso le tre domande aperte (§10, 2026-11-04): l'export della persona contiene solo quello che il ruolo di chi esporta vede (corretto: prima liste, email ed eventi c'erano sempre); annullare un import non toglie dalle liste chi c'era già; la Cassa non vede le email nella cronologia.
- Simone ha scelto di unire la tappa 4 in `main` e pubblicarla su GitHub (2026-11-04), con le suite verdi (unit 287, integrazione 394, e2e 118) e la build riuscita. Prossimo passo: il Task 0 di Simone (dominio, Amazon SES, DNS, CRM online in prova) e poi il Task 17, la prova di invio vero.

### 2026-11-27 — Sessione 8 (documenti legali, Task 0 rimandato)
- Simone ha deciso di rimandare il Task 0 (nome, dominio, Amazon SES, CRM online) e di andare avanti con il resto. La lista unica di cosa accendere dopo è `docs/da-attivare.md`.
- Scritte le bozze dei documenti legali in `docs/legale/`: condizioni del servizio, accordo art. 28, elenco dei sub-responsabili, informativa privacy del CRM, modello di informativa che le attività danno ai propri clienti. Hanno segnaposto tra parentesi quadre (nome, dominio, dati del fornitore) e vanno fatte rileggere da un professionista prima di vendere.
- Scelte di Claude nelle bozze, da controllare: sola lettura dopo 14 giorni di pagamento fallito; avviso di violazione entro 48 ore; registro accessi tenuto 12 mesi; foro del fornitore; nessun dato particolare (art. 9) nel CRM; Anthropic come fornitore IA solo dal piano Pro.
- Sul sito (repository Sito-web) c'è ora la pagina `crm.html` con piani e prezzi letti da `config.js` (Base 19, Pro 39, Sito + CRM con 3 mesi gratis), con l'avviso "in prova con i primi clienti" finché `crm.disponibile` è falso.
- Scritto il piano della tappa 5 (automazioni), 15 compiti: `docs/superpowers/plans/2026-11-27-tappa-5-automazioni.md`. Si sviluppa senza dominio, con Mailpit. Scelte di Claude da controllare in fondo al piano (segnali con trigger del database, pausa senza arretrati, segmenti che fanno entrare solo i nuovi, tetto settimanale anche per le campagne).
- Simone ha deciso (2026-11-27): il limite di 3 email promozionali a persona alla settimana è un **consiglio** con avvisi nei riepiloghi, non un limite (cambia il §6.5 del design). Confermati: pausa senza email arretrate; all'accensione su un segmento entrano solo i nuovi.

### 2026-11-27/28 — Sessione 9 (esecuzione tappa 5, automazioni)
- Eseguito il piano della tappa 5, 15 compiti, ognuno con le sue prove e il suo commit, sul ramo `claude/project-thread-5697u5` (PR #2).
- **Cosa c'è:** sequenze, newsletter a uscite approvate e automazioni "quando succede X" (iscrizione, segmento, modulo, etichetta, compleanno, anniversario, data della scheda, punti, premio, livello, primo ordine, ogni ordine, "non compra da un po'", clic su una campagna, "non apre più le email"); 7 modelli pronti; schema a passi (email, attesa, "se… allora…", etichetta, lista, avvisa un collega, fine) con salvataggio esplicito; riepilogo prima di accendere con token firmato; pausa, ripresa e spegnimento con registro delle attività; risultati con persone dietro ogni numero e vendite generate; avvisi ai colleghi con campanella; voce nel menu, ricerca rapida, guida.
- **Regole:** email solo con consenso, fascia 8–21 (modificabile), consiglio delle 3 email a settimana (anche nelle campagne), disiscrizione da un'email di automazione = fuori da tutte le automazioni, cestino = fuori (trigger nel database), unione = un'iscrizione per automazione (la più avanti), oblio = tutto cancellato.
- **Scostamenti dal piano:** le regole d'invio si cambiano con `campaigns.edit` (non `settings.edit`), come la policy del database; "Mandami una prova" dalle email di automazione usa la prova delle campagne (serve `campaigns.edit`); i componenti stanno in `src/components/automations/`. I percorsi e2e "con il tempo spostato" (compleanno che arriva in Mailpit, benvenuto in tre giorni, newsletter all'ora stabilita, disiscrizione a metà) sono coperti dalle prove di integrazione del motore con l'ora finta; in e2e ci sono lo schema, l'accensione dal riepilogo, il ruolo senza "Inviare o accendere", pausa/spegnimento, risultati e accessibilità.
- Da sapere per gli e2e: di notte le email promozionali aspettano le 8; gli e2e che inviano devono girare di giorno o con la fascia 0–24 nelle impostazioni dell'account di prova.
- Prossimo passo: Simone rivede la PR #2 e decide se unirla in `main`.

### 2026-11-28 — Sessione 10 (piano della tappa 6)
- Simone ha chiesto di riprendere: la PR #2 non era ancora unita, quindi resta aperta e il piano della tappa 6 è stato aggiunto allo stesso ramo.
- Scritto il piano [`2026-11-28-tappa-6-report-dashboard.md`](docs/superpowers/plans/2026-11-28-tappa-6-report-dashboard.md): 15 compiti (tabelle e permessi, descrizione strutturata del report, query, fonti email/automazioni/liste, provincia e regione, fatturato annuo delle aziende, grafici con pivot e mappa, creatore, dashboard componibili, dashboard pronte, pagina iniziale personalizzabile, export, velocità, menu e guida, chiusura). Non richiede dominio, SES né CRM online.
- Da controllare con Simone: le 8 scelte di Claude in fondo al piano (grafici fatti in casa, mappa con confini ISTAT, pagina iniziale personale, visibilità dei report per ruoli, niente dati precalcolati, immagine sempre nel tema chiaro, limiti tecnici, chi ha solo "vedere" cambia grafico per sé).
- Prossimo passo: Simone approva il piano (e la PR #2), poi si costruisce la tappa 6.

### 2026-11-28/29 — Sessione 11 (esecuzione tappa 6, report e dashboard)
- Simone ha unito la PR #2 (tappa 5). Il piano della tappa 6 non aveva ancora la sua risposta: costruito seguendo le scelte consigliate, con la scheda di decisione ancora aperta.
- **Cosa c'è:** creatore di report a quattro scelte (cosa analizzare tra persone, aziende, ordini, prodotti, punti, email, automazioni, liste; cosa contare; due divisioni con tempo e fasce; filtri e periodo con confronto) con anteprima immediata; grafici fatti in casa (barre, linee, torta/ciambella, numero, tabella, pivot, mappa per regione) con colori controllati per il daltonismo nei due temi e "Mostra come tabella"; persone dietro ogni numero e segmento da lì; dashboard a 12 colonne con riquadri spostati trascinando o dal menu, periodo unico, "Chi la vede"; 4 dashboard pronte (Vendite, Clienti, Fedeltà, Campagne e automazioni); pagina iniziale personale con "Personalizza" e "Torna com'era"; Excel (report e dashboard) e PNG nel tema chiaro; fatturato annuo delle aziende; voce Report nel menu, ricerca, azioni rapide, guida [`docs/report.md`](docs/report.md).
- **Velocità:** con 25.000 persone e 50.000 ordini ogni report sta sotto 0,4 s (provincia e regione con un join sulla chiave normalizzata `italy_key`).
- **Scostamenti dal piano:** mappa solo per regione (i confini delle province non si scaricavano: le province si vedono a barre); 7 colori più "Altro" invece di 8; ordini contati solo se completati (come la pagina iniziale); "vendite generate da campagne e automazioni" non è nella dashboard pronta (i report non sanno ancora attribuire una vendita a un'email: resta nei risultati di campagne e automazioni); su un periodo corto della dashboard una divisione per mese diventa per settimana o per giorno; nella pagina iniziale personale i report tengono il loro periodo (il selettore Oggi/30 giorni/Anno vale per i riquadri di sempre); la pagina iniziale personale parte con Da fare oggi, vendite per settimana e numeri principali (non con "Da dove arrivano" e "Segmenti", che si aggiungono come report).
- Da sapere: il build di produzione si ferma perché Next.js 16.4.2 ha una vulnerabilità nota (serve l'aggiornamento di Next, compito a parte); `tests/integration/home.test.ts` "oggi alle 00:30" fallisce tra mezzanotte e mezzanotte e mezza ora di Roma (prova che dipende dall'ora, già prima); l'e2e del tema in `shell.spec.ts` sul computer è coperto dal bollino "Insight" del server di sviluppo di Next.
- Prossimo passo: Simone rivede la PR della tappa 6 e le 8 scelte di Claude in fondo al piano.

### 2026-11-29 — Sessione 12 (tappa 6 unita, aggiornamento di Next.js)
- Simone ha approvato il piano e le 8 scelte della tappa 6 e ha unito la PR #3.
- Su richiesta di Simone ("procedi"), Next.js e `eslint-config-next` passano da 16.4.2 a 16.4.6, la versione che chiude le vulnerabilità note di Next (cache di `use cache` e controllo degli SVG nelle immagini). Il build di produzione ora passa.
- I test e2e delle campagne vanno fatti di giorno: le email promozionali aspettano la fascia 8–21; di notte restano in coda.
- `npm audit` segnala altre dipendenze da aggiornare (nodemailer, mjml, hono, sanitize-html…): compito a parte, da proporre a Simone.
- Scritto il piano [`2026-11-29-tappa-7-vendite.md`](docs/superpowers/plans/2026-11-29-tappa-7-vendite.md): 12 compiti (tabelle e permessi con la parte nuova "Trattative e preventivi", percorsi e fasi, kanban, catalogo e conti, preventivi con PDF e numerazione per anno, invio per email con allegato, promemoria e Da fare oggi, avviso del mattino, report e dashboard Trattative, automazioni per le vendite, menu e guida, chiusura). Non richiede dominio, SES né CRM online.
- Prossimo passo: Simone approva il piano e le 8 scelte di Claude in fondo, poi si costruisce.

### 2026-11-29 — Sessione 13 (esecuzione tappa 7, vendite)
- Simone ha approvato il piano e le 8 scelte della tappa 7; tutto è sul ramo della PR #4, insieme all'aggiornamento di Next.js.
- **Cosa c'è:** parte "Trattative e preventivi" accesa da sola per chi vende ad aziende; percorsi e fasi in Impostazioni → Vendite; trattative a colonne (trascinando o da tastiera con "Sposta in…") e in tabella con Excel; motivo della perdita; catalogo con IVA; preventivi con righe, sconti, totali in tempo reale, PDF con logo e dati dell'attività (Impostazioni → Dati dell'attività), numero per anno assegnato quando si dà al cliente, versioni, annullamento, scadenza automatica; invio per email con il PDF allegato (email di servizio, risposta all'attività, 50 al giorno, apertura nella storia); promemoria con "Da fare oggi" in Inizio e email del mattino alle 8; fonti di report Trattative, Preventivi e Righe con misure pronte, dashboard pronta "Trattative" e numero "Trattative aperte" in Inizio; automazioni "Preventivo senza risposta" e "Trattativa ferma" con il passo "Crea un promemoria"; sottovoci del menu, ricerca di trattative e preventivi, azioni rapide, guida [`docs/vendite.md`](docs/vendite.md).
- **Velocità:** con 2.000 trattative aperte e 5.000 preventivi colonne, tabella, elenco dei preventivi, ricerca e report stanno sotto 1 secondo.
- **Scostamenti dal piano:** carattere Helvetica nel PDF invece di Inter; motivi di perdita fissi (5) e non modificabili; niente importazione del catalogo da Excel; l'interruttore dell'email del mattino è nella pagina Promemoria (non c'è ancora una pagina del profilo).
- **Limiti noti:** un'automazione fa entrare solo persone con un'email (anche quelle sulle vendite); il tasso di vittoria è 0 % finché nessuna trattativa è chiusa; "valore aperto per fase" e "motivi di perdita" possono mostrare righe a zero.
- Corretto durante le prove: nel preventivo la riga vuota iniziale ("0,00") impediva di salvare dopo aver aggiunto una voce dal catalogo.
- Da sapere: `tests/integration/reports-speed.test.ts` "sales by month and by region" usa dati casuali e ogni tanto trova 11 mesi invece di 12 (prova instabile, non un errore del codice).
- Prossimo passo: Simone rivede e unisce la PR #4; poi il piano della tappa 8 (abbonamenti e lancio del piano Base).

### 2026-11-29 — Sessione 14 (tappa 7 unita, piano della tappa 8)
- Simone ha unito la PR #4 (tappa 7 e Next.js 16.4.6) e ha detto "procedi".
- Scritto il piano [`2026-11-29-tappa-8-abbonamenti.md`](docs/superpowers/plans/2026-11-29-tappa-8-abbonamenti.md): 14 compiti (piani e stato dell'account, iscrizione con prova di 14 giorni e documenti legali, scelta del piano e pagamento, webhook di Stripe, sola lettura, limiti, disdetta e cancellazione, accesso di assistenza, pannello di Simone, segnalazioni, guida nel prodotto, menu, collegamento vero con Stripe, chiusura). Si costruisce in locale con un pagamento finto; Stripe vero dopo, con un account di prova di Simone.
- Da controllare con Simone: le 8 scelte di Claude in fondo al piano (tra cui aiuto IA spostato alla tappa 9 e account esistenti Pro gratis).
- Simone ha approvato il piano e chiesto anche PayPal e la carta classica: aggiunti PayPal e addebito SEPA tramite Stripe (la carta c'era già).

### 2026-11-29 — Sessione 15 (tappa 8 costruita)
- Costruiti tutti i 14 compiti della tappa 8 sul ramo della PR #5, con il pagamento finto al posto di Stripe.
- **Cosa c'è:** piani Base e Pro con limiti (utenti, contatti, email del mese, automazioni solo nel Pro); prova Pro gratuita con avvisi; pagina Abbonamento con uso, scelta del piano, pagamento (carta, PayPal, SEPA) e portale; webhook di Stripe; **sola lettura** decisa nel database quando la prova finisce o il pagamento si ferma (si vede ed esporta tutto, niente invii); richieste dei siti e moduli messi da parte quando l'account è pieno o in sola lettura, da importare entro 30 giorni; disdetta e cancellazione definitiva dei dati con avvisi; **accesso dell'assistenza** di 24 ore dato dal titolare, con registro; **pannello di Simone** (`/pannello`: account, mesi gratis, limiti su misura, cambio piano, sospensione, nuovo account per un cliente, piani, avvisi); **segnalazioni** dal menu Aiuto con risposta per email; **guida nel prodotto** (`/guida`, 13 pagine, ricerca per domande anche dalla barra Ctrl+K, link "Come funziona?"); azioni rapide e riga della prova in Inizio; istruzioni [`docs/stripe.md`](docs/stripe.md) e controllo `npm run stripe:check`.
- **Velocità:** pannello con 500 account e controllo dei limiti su 25.000 contatti sotto 1 secondo (l'uso degli account si conta in 4 query per tutti).
- **Revisione finale:** online con il pagamento finto (fase A) i webhook finti usano un segreto che cambia a ogni avvio, così nessuno può attivarsi un piano con il segreto scritto nel codice. Il CRM non salva mai dati di carta, PayPal o conto.
- **Limiti noti:** una tabella nuova con `account_id` va aggiunta al registro dell'assistenza (trigger `log_support_write`, migrazione 0075); se un abbonamento Stripe resta non pagato e il titolare ne apre un altro, Stripe può averne due (da controllare nella prova vera).
- Prossimo passo: Simone rivede e unisce la PR #5; quando vuole apre Stripe in prova e si fa la prova completa (Task 13, Step 3).

### 2026-11-30 — Sessione 16 (tappa 9 costruita con l'IA finta)
- Simone ha approvato il piano della tappa 9 e ha scelto di **costruirla subito senza spese**: l'IA vera (chiave di Anthropic, prova del Task 13) solo quando il CRM guadagna.
- **Cosa c'è (ramo della PR #9):** fornitore IA vero e finto con regole comuni (permesso della cosa che cambia, sola lettura, crediti prenotati e restituiti se la richiesta non riesce o il CRM scarta la proposta); crediti IA nei piani e nel pannello di Simone con il costo stimato; pannello **Assistente** e impostazioni (acceso/spento, tono dell'attività); bozze di email; report a parole; **Sistema un elenco** (verso l'anteprima dell'import); **Completa e uniforma** (prima e dopo, annullabile); **biglietto da visita** (persona e azienda, foto non salvata); **doppioni** (il CRM trova i gruppi, l'IA dice quali sono la stessa persona, unione uno alla volta); **gruppi proposti** (solo numeri aggregati, filtri controllati e contati con il ruolo); chat **Chiedi all'aiuto** per tutti i piani, con link alla guida, ricerca nella guida quando l'IA non c'è, e **casi gravi** che aprono la segnalazione già compilata; azioni rapide nella barra di ricerca; registro delle attività; guida `assistente.md`; documenti legali (accordo sul trattamento alla **versione 2**: i titolari lo riaccettano); [`docs/ia.md`](docs/ia.md) e `npm run ai:check`.
- **Prove:** integrazione (crediti, compiti, contatti, gruppi, aiuto), 10 percorsi e2e con l'IA finta, accessibilità delle pagine nuove nei due temi.
- **Differenze dal piano:** la chat risponde tutta in una volta (non in streaming); il biglietto da visita non si collega ancora a un evento.
- Prossimo passo: Simone rivede e unisce la PR #9. L'IA vera quando decide di pagarla (`docs/da-attivare.md`, voce 5).

### 2026-12-06 — Sessione 17 (tappa 10: riordino e collegamenti)
- **Fasi del lead:** 8 fasi per persone e aziende, pagina Contatti → Fasi del lead, passaggi automatici solo in avanti (modulo → Lead, trattativa → Opportunità, primo ordine → Cliente, terzo ordine → Cliente fedele), ognuno spegnibile; partenza e passo "fase" nelle automazioni. Il passaggio da ordini gira una volta per istruzione (import e siti con migliaia di ordini).
- **P.IVA obbligatoria** con Paese e controllo, avviso sui doppioni; vecchie aziende senza P.IVA con avviso e filtro "senza P.IVA".
- **Prodotti** (menu a sé, `/trattative/catalogo` spostato): codice, categoria, foto, archivio, "dove è usato", import/export Excel, più venduti; con Pro costo e **listini** per azienda. Ordini e preventivi scelgono dai prodotti.
- **Attività del team** (`/attivita`): elenco, colonne, fatte; avvisi all'assegnazione e alle 8 del giorno di scadenza; riquadri nelle schede; passo "crea un'attività" nelle automazioni.
- **Segmenti:** punti di partenza pronti (`/segmenti/nuovo`), campi nuovi (giorni dall'ultimo acquisto, prodotto comprato, attività aperte, nuovi, compleanno, ultima campagna), "Aggiungi" nei segmenti fissi.
- **Tutto collegato:** "Collegato a" in segmento, lista, campagna, automazione, persona, azienda (e "dove è usato" nel prodotto); avviso prima di eliminare liste, segmenti, etichette; liste e segmenti usati da automazioni accese non si eliminano. Eventi: invitati da lista o segmento, chi partecipa entra in una lista scelta (solo con consenso).
- **Ricerca Ctrl+K** con prodotti, attività e pagine nuove; guide `prodotti`, `attivita`, `fasi` e aggiornamenti.
- **Differenze dal piano:** "Cliente fedele" solo dal terzo ordine (non dal livello della fedeltà). Un contatto importato con solo il nome dell'azienda crea l'azienda senza P.IVA (con l'avviso).
- Prossimo passo: Simone rivede e unisce la PR della tappa 10; poi il piano della tappa 11.

### 2026-12-06 — Sessione 18 (tappa 11: campagne in 5 passi e automazioni a diagramma)
- Tappa 10 unita da Simone (PR #11). Piano della tappa 11 scritto e approvato con le scelte 1A–7A, 8B.
- **Campagna in 5 passi** (`/campagne/[id]/modifica?passo=1..5`): Cosa (tipo con esempi, nome proposto, evento per gli inviti), A chi (conteggio dal vivo e chi resta fuori), Contenuto (modello o pagina bianca, poi l'editor; salvataggio ogni 30 secondi e a ogni cambio di passo), Quando (subito o data e ora, orario consigliato), Controllo e invio (cosa manca in rosso con il link al passo). `/campagne/nuova` crea la bozza solo con "Avanti"; `/riepilogo` porta al passo 5; filtro per tipo nell'elenco.
- **Automazioni a diagramma**: partenza in alto, frecce con "+", rami Sì/No affiancati; spostare trascinando o con "Sposta"/"Sposta qui"; zoom, "Adatta", foglio trascinabile; sul telefono si modifica con il pannello sotto. Togliendo un "se… allora…" si sceglie il ramo da tenere.
- **Partenze nuove**: "La data di un evento" (giorni prima dell'inizio o dopo la fine, per invitati/iscritti/presenti, una volta per evento) e "A mano" (scheda, righe scelte, tutti i trovati; oltre 1.000 a blocchi con notifica, tabella `automation_manual_jobs`).
- **Differenze dal piano:** nessuna di sostanza. "Adatta" mostra tutta la larghezza e l'altezza solo finché i blocchi restano leggibili (75%).
- Prove: unit 438+, integrazione nuove (passi, partenze, permessi, sola lettura), e2e dei percorsi toccati e accessibilità (28/28) a 0 problemi.
- Prossimo passo: Simone rivede e unisce la PR #12; poi il piano della tappa 12.

### 2026-12-06 — Sessione 19 (tappa 12: report a 360°)
- Tappa 11 unita da Simone (PR #12). Piano della tappa 12 scritto e approvato con le scelte 1A, 2B, 3A, 4A, 5A, 6A, 7A, 8A.
- **Fonti nuove** dei report: eventi, attività del team, fasi delle persone (funzione SQL `stage_moves`, migrazione 0097, con i passaggi prima del 30/11 stimati), moduli (invii dal registro), prodotti (ordini e preventivi accettati), prodotti comprati insieme; email per tipo di campagna, giorno e ora; aziende per nome; persone per giorni nella fase. Nei report: "solo i primi N" (`top`) e "solo questi valori" (`only`).
- **Report pronti** (`/report/pronti`): 12 modelli in 5 gruppi (Vendite, Clienti, Email e liste, Eventi, Team), aperti in anteprima con i dati veri; "Tienila tra le dashboard" li salva. Senza dati dicono cosa fare. **Vedi i numeri** da evento, lista, campagna inviata e modulo apre il modello solo di quella cosa. Nelle Attività "I tuoi numeri".
- Report a parole: le fonti nuove nel catalogo dell'assistente e nelle parole chiave dell'IA finta.
- **Differenze dal piano:** la crescita netta delle liste è mostrata come iscrizioni e disiscrizioni separate; la prova di velocità usa i dati grandi delle tappe precedenti (25.000 persone, 50.000 ordini): tutti i riquadri pronti sotto i 2 secondi.
- Prossimo passo: Simone rivede e unisce la PR della tappa 12; poi il piano della tappa 13 (moduli e landing page).

### 2026-12-06 — Sessione 20 (tappa 13: moduli e landing page)
- **Moduli** (`/contatti/moduli`, ora "Moduli"): fino a 20 campi scelti tra quelli del CRM e i campi personalizzati, obbligatori o no, con testo d'aiuto; link all'informativa privacy obbligatorio; consenso alle email; "Dopo l'invio": lista, etichetta, fase (solo in avanti), automazione a mano, evento, trattativa, attività per un collega, email di ringraziamento (email di servizio, tipo `form`), messaggio o pagina di arrivo. I vecchi moduli spostati da soli (migrazioni 0098–0099), stesso codice da incollare.
- **Anti-spam**: campo nascosto, invio troppo veloce, dominio dell'email che non riceve posta (controllo MX; `FORMS_EMAIL_CHECK=off` dove non c'è DNS), contatore dei bloccati; Turnstile acceso solo con le due chiavi.
- **Landing page** (`/landing`, menu Marketing): editor a sezioni (sfondo, 1–3 colonne, blocchi trascinabili o "Sposta su/giù"), 12 blocchi (anche video senza cookie prima del clic, conto alla rovescia, recensioni), anteprima telefono/computer, bozza salvata ogni 30 secondi, 5 modelli pronti che creano il loro modulo, "Salva come modello". Pubblica/Spegni con l'azione nuova `sites`/`send` (Titolare, Responsabile, Marketing). Pagina pubblica disegnata sul server con lo stile delle email; banner dei cookie; risultati con visite, invii, provenienza (utm e QR), QR in PNG/SVG, "Collegato a"; una pagina pubblicata usata da un'automazione accesa non si elimina.
- Nei **report** la fonte "Landing page" e il riquadro nuovo in "Liste e moduli"; nelle email "Dove porta → Una tua landing page" (solo con l'indirizzo https); Ctrl+K "Nuova landing page"; guide `moduli` e `landing`.
- Database: migrazioni 0098–0102 (tabelle `landing_pages`, `page_templates`, `page_visits`, `accounts.public_slug`, grant ai ruoli del sito e delle email, funzioni `form_spam_blocked` e `claim_public_slug`, limite `landingPages` nei piani).
- Da attivare: chiavi Turnstile, nota su dominio e QR stampati (`docs/da-attivare.md`).
- Prossimo passo: Simone rivede e unisce la PR della tappa 13; poi il piano della tappa 14.

### 2026-12-06 — Sessione 21 (tappa 14: contratti)
- **Contratti** (`/contratti`, menu principale, parte "Contratti" in Impostazioni → Parti del CRM): titolo, tipo, persona e/o azienda, valore con frequenza, firmato/inizio/fine (durata in mesi che calcola la fine), rinnovo tacito con preavviso e durata del rinnovo, avvisi modificabili, responsabile, bozza o attivo, note. Stati: bozza, attivo, in scadenza (30 giorni), da rinnovare, scaduto, disdetto.
- **Scheda**: valori all'anno e per tutta la durata, date, storia, file privati (bucket `contracts`, link firmati di 5 minuti), "Rinnova fino al…", "Disdici" con data e motivo, "Annulla la disdetta", "Elimina".
- **Elenco** con totali (valore all'anno degli attivi, attivi, finiscono entro 90 giorni, rinnovo tacito), filtri (stato, tipo, responsabile, entro 30/60/90 giorni, ricerca), **calendario** mensile con fine e ultimo giorno per la disdetta, **Excel**. Riquadro "Contratti" sulle schede di persone, aziende e trattative; "Crea contratto" sulle trattative vinte (prende cliente, valore e preventivo accettato).
- **Mattino** (dalle 8, worker): avvisi una volta sola (chiave in `contract_events`), attività al responsabile con scadenza oggi, una email "Contratti da guardare" per persona (rispetta l'email del mattino spenta); fine senza rinnovo tacito → scaduto; con rinnovo tacito → "registra il rinnovo".
- **Report**: fonte "Contratti" e dashboard pronta "Contratti". **Automazioni**: partenza "Un contratto sta per finire" (N giorni prima, anche per tipo), la persona esce se il contratto si rinnova o non è più attivo. Ctrl+K "Nuovo contratto" e "Scadenze dei contratti". Guida `contratti`.
- Database: migrazioni 0103–0105 (tabelle `contracts`, `contract_files`, `contract_events`, grant al ruolo delle email, bucket privato, trigger dell'assistenza, limite `contracts` nei piani, parte accesa per chi aveva le trattative, timeline `contract`).
- Prossimo passo: Simone rivede e unisce la PR #15; poi il piano della tappa 15.

### 2026-12-06 — Sessione 22 (tappa 15: analisi SEO)
- Tappa 14 unita da Simone (PR #15). Piano della tappa 15 scritto e approvato con le scelte 1A–8A.
- **Controlli** portati in TypeScript dal sito (`src/features/seo/`): download sicuro (niente reti private, anche dopo un reindirizzamento; solo porte 80/443; tetto di byte e tempo), i 25 controlli della pagina iniziale più reindirizzamenti a catena, e sulle pagine del sito (fino a 50, dalla sitemap e dai link, una alla volta con una pausa, rispettando `robots.txt`): link rotti (interni e i primi 15 esterni), titoli e descrizioni doppi, pagine senza H1 o descrizione, `noindex`, pagine lente, `canonical` verso un altro sito, `robots.txt` che blocca tutto. Google PageSpeed (Core Web Vitals) solo con `PAGESPEED_API_KEY`. Testi fissi scritti da noi in `texts.ts`.
- **Analisi dal worker** (`seo/worker.ts`): una alla volta per attività, chiusa come fallita se resta "in corso" oltre 10 minuti; salvata come ruolo delle email con il confronto; ogni notte dalle 2 si mettono in coda i siti del mese (`automation_runs_state` `seo_monthly`); se scende di 10 punti, compare un problema grave o il sito non risponde: attività e notifica al responsabile.
- **Pagine**: `/seo` (elenco con punteggio, freccia e ultima analisi; nuova analisi), `/seo/[id]` (punteggio, gruppi, problemi in ordine apribili, cose a posto, grafico e storia, "Analizza di nuovo", ogni mese sì/no, "Manda al cliente", "Smetti di seguire"), `/seo/[id]/pdf`. Riquadro "Sito" sulla scheda dell'azienda.
- **PDF** con logo, colore e dati dell'attività; **email** singola con il PDF allegato dal worker (`body.seoScanId`), nella storia dell'azienda.
- **Aziende**: campo "Punteggio SEO del sito" nei filtri e segmenti (`seo.score`) e nella fonte Aziende dei report; fonte nuova **Analisi SEO** e dashboard pronta (14 modelli). Ctrl+K "Analizza un sito". Guida `seo`. Da attivare: chiave PageSpeed.
- Permessi: area `seo` (Titolare e Responsabile tutto, Marketing vedere/analizzare/esportare, Collaboratore e Solo lettura vedere). Database: migrazioni 0106–0107 (tabelle `seo_sites`, `seo_scans`, grant al ruolo delle email, trigger dell'assistenza, limiti `seoSites`/`seoScansMonth`, permessi dei ruoli).
- Prove: unit 526, integrazione SEO 17 (con un sito di prova locale), e2e e accessibilità (4/4) a 0 problemi. La prova di velocità con 25.000 contatti supera il minuto in questo ambiente anche senza le modifiche della tappa (filtro delle persone, non toccato).
- Prossimo passo: Simone rivede e unisce la PR #16; poi il piano della tappa 16.

### 2026-12-06 — Sessione 23 (tappa 16: calendario social, passo 1)
- Tappa 15 unita da Simone (PR #16). Piano della tappa 16 scritto e approvato con le scelte 1A–8A.
- **Post** (`/social`, menu Marketing): titolo, canali (Facebook, Instagram, LinkedIn, TikTok, scheda Google, Altro), testo comune e testo per canale, fino a 10 foto (10 MB) o un video MP4 (100 MB) caricati dal browser nel bucket privato `social-media`, copertina e ritaglio 1:1, 4:5, 16:9, 9:16; link a una landing del CRM o altro con `utm_source`/`utm_content`; giorno e ora, chi lo pubblica, evento, occasione o prodotto collegati ("Usa la foto del prodotto"). Controlli: lunghezza, hashtag, foto mancante, forma, link non cliccabili, email o telefoni che non sono dell'attività. Anteprima disegnata dal CRM.
- **Calendario** mese e settimana con occasioni ("Prepara un post") ed eventi, trascina su un altro giorno con Annulla; elenco con filtri ed Excel. Riquadro "Post" su prodotti ed eventi, post nei "Collegato a" delle landing.
- **All'ora del post** (worker, `remindDuePosts`, una volta sola con `reminded_at`): attività di oggi, notifica ed email a chi pubblica (spegnibile da "Da pubblicare", preferenza `social_email`). Pagina **Da pubblicare** per il telefono: Copia testo e link, Apri l'app, Scarica tutte, Segna pubblicato (con i link) o Salta. Dopo 2 giorni "In ritardo" anche sulla pagina iniziale.
- **Assistente** (compito `social`, IA finta): Scrivimi il post (3 proposte), Adatta agli altri canali, Idee per il mese.
- **Risultati**: numeri scritti a mano, visite dalle landing per post e canale (`social_post_visits`); fonte **Social** nei report e modello pronto "Social" (15 modelli; il gruppo diventa "Email, liste e social").
- **Impostazioni → Social**: cosa serve per la pubblicazione diretta (interfaccia `SocialPublisher` pronta, oggi solo "a mano"); voce in `docs/da-attivare.md`. Ctrl+K, guida `social`.
- Permessi: area `social` (Titolare e Responsabile tutto; Marketing vede, scrive, esporta e programma, elimina solo i suoi; Collaboratore solo bozze; Solo lettura vede; Cassa niente). Limiti: Base 30 post programmati al mese e 1 GB, Pro senza limiti. Database: migrazioni 0108–0111.
- **Differenze dal piano:** il promemoria una volta sola usa `reminded_at` sul post invece di una tabella di eventi; "Da pubblicare" non è uno stato salvato ma un post programmato con l'ora passata; i moduli arrivati dai post non sono contati a parte (si vedono le visite).
- Prove: unit 550, integrazione social 13, e2e social e accessibilità a 0 problemi.
- Prossimo passo: Simone rivede e unisce la PR #17. Le tappe del piano del 30/11 sono finite.

### 2026-12-07 — Tappa 17 "Farsi trovare"
- Simone chiede lo strumento per trovare clienti; scopre che le email a freddo alle aziende non si possono mandare e non vuole telefonare: si passa a "farsi trovare" (scelte in §10).
- **Sito** (Sito-web PR #5): analisi allargata a social e scheda Google, PDF, modulo "bozza gratis", pagine per settore.
- **CRM**: tabelle `market_studies`, `growth_settings`, `referral_codes`, `referrals` (migrazioni 0112–0113, con trigger dell'assistenza); parte `growth` accesa solo dal pannello (anche "Regala un mese"). Pagina `/farsi-trovare`: "Prepara il collegamento" (campi, etichetta, modulo con informativa, automazione "Consigli dopo l'analisi" spenta), studio di mercato (worker, Overpass, campione di 15 siti con analisi veloce, max 20 al giorno), due post a settimana (lunedì dalle 7, in bozza se il piano è pieno), passaparola (codice dalla scheda, collegamento e regalo da dare quando diventa cliente). Report pronto "Da dove arrivano i clienti". Guida `docs/guida/farsi-trovare.md`, voci in `docs/da-attivare.md`.
- **Differenze dal piano:** le richieste del sito arrivano dal modulo pubblico del CRM (non da una API nuova); la privacy del modulo si scrive al primo clic.
- Prove: unit 567, integrazione 938 (fallisce già in `main` `sales-quote-email` a causa della data; la prova di velocità dei filtri resta lenta nel cloud), e2e e accessibilità della pagina a 0 problemi.
- Prossimo passo: Simone rivede e unisce le due PR; poi, con il CRM online, accende la parte dal pannello e mette CRM_URL e CRM_FORM_ID su Netlify.
