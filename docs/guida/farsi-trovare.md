# Farsi trovare

Guida per chi usa il CRM. Questa parte lavora da sola per portarti nuovi clienti senza telefonare e senza scrivere a chi non te l'ha chiesto. Fa quattro cose:

1. prende le richieste di chi fa l'**analisi gratuita** sul tuo sito e gli manda le email giuste;
2. fa lo **studio di mercato**: quante attività di un settore ci sono in una zona e quante non hanno un sito;
3. prepara **due post a settimana** nel calendario social;
4. segue il **passaparola** e ti dice quando c'è un regalo da dare.

La trovi nel menu **Marketing → Farsi trovare** (anche da Ctrl+K). La accende l'assistenza dal pannello; la usa chi può cambiare le impostazioni (di solito il **Titolare**).

Il CRM non raccoglie elenchi di aziende e non manda email a chi non le ha chieste: in Italia le email promozionali senza consenso sono vietate anche verso le aziende. Le persone arrivano da te.

## 1. Il collegamento con l'analisi del sito

Premi **Prepara il collegamento**. Il CRM crea, una volta sola:

- i campi della scheda contatto **Punteggio sito**, **Punteggio social e Google**, **Problemi principali**, **Codice passaparola**, **Da dove arriva**;
- l'etichetta **Richiesta bozza**;
- il modulo **Bozza gratis dall'analisi**: chi lo manda riceve subito un'email di grazie e a te arriva l'attività **Prepara la bozza** con scadenza dopo due giorni (e una trattativa, se usi le vendite);
- l'automazione **Consigli dopo l'analisi**, spenta: quattro email, una a settimana, solo a chi ha detto sì alle email promozionali. Leggile, cambiale se vuoi e accendila.

Poi copia i due valori **CRM_URL** e **CRM_FORM_ID** nelle variabili del sito su Netlify (*Site configuration → Environment variables*) e rifai il deploy. Da quel momento le richieste del sito entrano nel CRM da sole. Il pulsante si può premere di nuovo: non crea copie.

Le email (grazie e consigli) partono solo quando il CRM è online con il dominio collegato. Fino ad allora le richieste ti arrivano comunque per email da Netlify.

## 2. Lo studio di mercato

Scegli il **settore**, la **zona** (comune, provincia o regione) e il suo nome, poi **Conta**. Dopo un paio di minuti vedi:

- quante attività ci sono;
- quante hanno un sito, quante solo una pagina social, quante niente;
- su un campione di massimo 15 siti: il punteggio medio, quanti non hanno il lucchetto (https) e quanti non si leggono bene dal telefono.

Il CRM salva solo i numeri, mai i nomi o gli indirizzi delle attività. I dati vengono da OpenStreetMap: le attività non segnate lì non sono contate, quindi i numeri sono una stima per difetto. Se esce zero, controlla il nome della zona (per una provincia scrivi il nome del capoluogo, per esempio "Chieti").

Usa i numeri per scegliere su quali settori e città fare le pagine del sito e per i post. Al massimo 20 studi al giorno.

## 3. Due post a settimana

Accendi **Prepara due post a settimana**, scegli i canali, i giorni, l'ora e il link (di solito la pagina dell'analisi gratuita del tuo sito). Ogni lunedì mattina il CRM mette nel calendario social due post programmati, a turno:

- un **dato** dai tuoi studi di mercato ("Su 84 ristoranti a Vasto, 31 non hanno un sito");
- un **consiglio** pratico;
- un **invito** a fare l'analisi gratuita.

Il CRM non pubblica da solo: all'ora del post ti arriva il promemoria con il testo da copiare, come per gli altri post. Puoi cambiare o eliminare i post come vuoi. Se il piano non ha più post questo mese, restano in bozza. Per accendere serve il permesso di pubblicare sui social.

## 4. Il passaparola

Dalla scheda di un cliente premi **Crea il codice** nel riquadro **Passaparola**. Dai al cliente il link del sito con il codice, per esempio `https://tuosito.it/?ref=MARIO-7K3P`: il sito lo ricorda per 90 giorni e lo manda insieme alla richiesta.

Quando la persona arrivata con il codice diventa **Cliente**, il CRM ti crea l'attività **Regala un mese di CRM e della suite a …** e ti avvisa. In **Farsi trovare → Passaparola** premi:

- **Regala il mese**: aggiunge un mese gratis all'account del CRM di quella persona (c'è solo nel CRM di chi vende il CRM, se l'email è la stessa del titolare di quell'account);
- **Segna come dato**: se il regalo l'hai dato in un altro modo.

Il CRM non regala mai niente da solo.

## Da dove arrivano i clienti

In **Report → Report pronti** c'è **Da dove arrivano i clienti**: persone e clienti per canale (analisi del sito, social, passaparola, pubblicità), ogni mese, e quanti diventano clienti.
