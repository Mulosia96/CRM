# CRM per piccole attività — Documento di design

- **Data:** 2026-10-17
- **Stato:** approvato da Simone il 2026-10-17
- **Memoria del progetto e storia delle decisioni:** [`PROGETTO.md`](../../../PROGETTO.md)
- **Nome del prodotto:** da decidere. In questo documento lo chiamiamo semplicemente "il CRM".

Legenda: le scelte segnate **[scelta di Claude]** le ha fatte Claude, perché Simone gli ha affidato le decisioni tecniche e alcune di prodotto. Simone può cambiarle. Tutto il resto è stato deciso da Simone durante la fase di domande.

---

## 1. Intento

Simone realizza siti web per attività locali. Vuole vendere, insieme ai siti o da solo, un **CRM in abbonamento** per **attività commerciali, botteghe e piccole aziende**. Il modello è HubSpot, che Simone usa per lavoro: gli piacciono la gestione di persone e aziende collegate, i report con grafici, i segmenti, la struttura di email e campagne con il monitoraggio dei risultati.

Il CRM deve essere **più semplice da usare di HubSpot** e costare molto meno. Deve integrarsi in automatico con i siti che Simone vende, e avere un **assistente IA** che fa risparmiare tempo al titolare.

**Successo a un anno:** il CRM vende bene e ha buone recensioni. Quindi contano più facilità d'uso e affidabilità che il numero di funzioni.

## 2. Per chi

- **Chi lo compra e lo usa:** il titolare dell'attività e i suoi collaboratori. Primo caso concreto: la pizzeria Scrok (sito demo già pronto in `C:\Users\Simone\Documents\Sito web Sckrok`).
- **Chi sta dentro il CRM come contatto:** i clienti dell'attività. Possono essere **persone** (chi compra in bottega o in pizzeria) e **aziende** (i clienti di una piccola azienda), collegate tra loro.
- **Due modi di lavorare, con la stessa importanza:**
  - **fedeltà e marketing**, per chi vende a tante persone
  - **trattative e preventivi**, per chi vende ad aziende o fa lavori su commessa
- **Un solo prodotto per tutti i settori.** Ogni attività lo adatta a sé con campi personalizzati, etichette e fasi delle trattative. Le parti principali si **accendono o spengono** dalle impostazioni **[scelta di Claude]**.
- Le persone che usano il CRM non sono tecniche. Lo usano spesso dal **telefono**, anche al banco.

## 3. Obiettivi, non-obiettivi, anti-obiettivi

**Obiettivi.** Il titolare può:
1. salvare i dati dei clienti, persone e aziende, con classificazioni di vario tipo
2. filtrare i clienti e dividerli in segmenti
3. importare ed esportare i dati
4. monitorare la fedeltà dei clienti
5. gestire trattative e preventivi
6. mandare email di marketing e promozionali, creare campagne ed eventi, e vederne i risultati
7. creare report con grafici
8. farsi aiutare da un'IA a scrivere email, sistemare dati in massa, creare report e dividere i clienti in gruppi

**Non-obiettivi della prima versione** (alcuni arriveranno dopo, vedi §10):
- app da scaricare dagli store
- invio di messaggi WhatsApp o SMS in massa
- lingue diverse dall'italiano
- fatturazione elettronica (SDI) per le attività clienti
- sincronizzazione in entrata con le caselle Gmail o Outlook dei clienti
- helpdesk o ticket per i clienti finali delle attività
- telefonate dal CRM, gestione social, costruzione di siti

**Anti-obiettivi** (il progetto fallisce se succedono, anche se tutto "funziona"):
- **Non si trova quello che si cerca.** È il difetto di HubSpot che Simone nota di più.
- **[scelta di Claude]** Dati di un'attività visibili a un'altra attività.
- **[scelta di Claude]** Dati persi, oppure email partite per errore senza possibilità di accorgersene prima.
- **[scelta di Claude]** Un cliente che costa a Simone più di quanto paga (email e IA senza limiti).

## 4. Principi di prodotto

1. **Tutto a portata di mano.** Le azioni più usate (nuovo contatto, filtra, esporta, importa, nuova email) sono **sempre visibili** nella pagina dove servono. Ogni azione comune si raggiunge in **al massimo 2 clic** da quella pagina.
2. **Una barra di ricerca unica** (anche con `Ctrl+K`) trova sia i dati ("Rossi srl", un numero di telefono) sia le azioni ("esporta clienti", "nuovo preventivo").
3. **L'IA propone, il titolare conferma.** Nessuna email parte e nessuna modifica di massa viene salvata senza anteprima e un clic di conferma.
4. **Tutto quello che è di massa si può annullare.** Import, modifiche multiple, modifiche dell'IA ed eliminazioni multiple si annullano con un clic per 30 giorni **[scelta di Claude]**.
5. **Si vede solo quello che si usa.** Le parti spente nelle impostazioni spariscono da menu e ricerca.
6. **Prima il telefono.** Ogni schermata funziona bene a 375 px di larghezza. Le schermate del banco (cassa fedeltà, nuovo contatto, foto del biglietto da visita) sono pensate per il telefono.
7. **Logica come HubSpot, aspetto nostro.** Si prende da HubSpot come sono organizzati dati, segmenti e campagne, ma l'interfaccia ha un'identità propria e non ne copia l'aspetto.

## 5. Funzioni

### 5.1 Attività, utenti, ruoli, parti attivabili

- Ogni attività cliente è un **account** separato. Un utente può appartenere a più account (per esempio Simone in prova).
- Accesso con email e password, oppure con un link via email. Recupero password.
- **Ruoli [scelta di Claude]:**
  - **Titolare:** può fare tutto, anche abbonamento, utenti, esportazioni ed eliminazioni di massa.
  - **Collaboratore:** lavora su contatti, fedeltà, trattative e campagne. Non può gestire l'abbonamento, gli utenti, le esportazioni o le eliminazioni di massa.
- **Parti attivabili:** Fedeltà, Ordini, Trattative e preventivi, Email e campagne, Eventi. Contatti, aziende, segmenti e report sono sempre attivi.
- **Prima configurazione guidata [scelta di Claude]:** alla prima apertura il CRM chiede in tre domande che tipo di attività è, se vende a persone, ad aziende o a entrambi, e se vuole la fedeltà. Poi accende le parti giuste. Si cambia tutto dopo, dalle impostazioni.

### 5.2 Contatti (persone) e aziende

- **Persona:** nome, cognome, email, telefono, data di nascita, indirizzo, note, etichette, campi personalizzati, consensi privacy (§5.17), origine (sito, import, a mano, fiera...).
- **Azienda:** ragione sociale, partita IVA, codice fiscale, indirizzo, sito, telefono, email, settore, etichette, campi personalizzati.
- Una persona può essere collegata a **più aziende**, con un ruolo ("titolare", "acquisti"...). Una è l'azienda principale.
- **Campi personalizzati** per persone, aziende e trattative: testo, numero, data, scelta da elenco, sì/no.
- **Etichette** libere con colore.
- **Scheda del contatto:** dati a sinistra, **cronologia** al centro, collegamenti a destra (aziende, trattative, punti fedeltà, eventi). La cronologia contiene note, email inviate, aperture e clic, ordini, movimenti di punti, cambi di fase delle trattative, preventivi, partecipazioni agli eventi, moduli compilati dal sito.
- **Doppioni:** al salvataggio e all'import il CRM avvisa se esiste già un contatto con la stessa email o lo stesso telefono, e permette di **unire** due contatti.
- Pulsante **"Scrivi su WhatsApp"** sul contatto: apre WhatsApp con il numero, senza integrazioni.

### 5.3 Ricerca e azioni

- Barra in alto sempre visibile, e `Ctrl+K` da tastiera.
- Cerca in persone, aziende, trattative, preventivi, campagne ed eventi, per nome, email, telefono e partita IVA.
- Mostra anche le **azioni** che corrispondono al testo scritto, per esempio "esporta" → "Esporta contatti", "Esporta segmento...".
- Sul telefono la ricerca è un'icona fissa nella barra in basso.

### 5.4 Filtri e segmenti

- Ogni elenco (persone, aziende, trattative) ha **filtri** combinabili: su qualsiasi campo, anche personalizzato, e su comportamenti ("ha ordinato negli ultimi 30 giorni", "ha cliccato la campagna X", "livello fedeltà = VIP", "ha partecipato all'evento Y").
- Un filtro si salva come **segmento**:
  - **dinamico:** si aggiorna da solo quando i dati cambiano
  - **fisso:** un elenco scelto a mano, come le liste statiche di HubSpot
- Ogni segmento mostra quante persone contiene e si usa direttamente per campagne, esportazioni e report.

### 5.5 Import ed export

- **Import** da CSV ed Excel: il CRM propone l'**abbinamento delle colonne**, mostra un'**anteprima** con errori e doppioni, chiede cosa fare dei doppioni (salta, aggiorna, crea comunque) e salva l'import come operazione annullabile.
- **Export** in CSV ed Excel di qualsiasi elenco, filtro o segmento, con le colonne visibili. Il pulsante "Esporta" è **sempre in vista** sopra ogni elenco. Solo il Titolare può esportare.
- **Export completo dell'account** (tutti i dati in un archivio) dalle impostazioni. Serve anche come garanzia per il cliente: i dati sono suoi e può portarli via.

### 5.6 Fedeltà

Si riprende e si generalizza quello che esiste già in Scrok (tessera "Morsi" e regalo di compleanno). Tutte le regole si configurano dalle impostazioni, senza codice.

- **Punti:** X punti per ogni euro speso, con arrotondamento configurabile.
- **Regole bonus:** punti extra al primo acquisto, punti moltiplicati in un giorno della settimana (in Scrok sono doppi il mercoledì), punti extra durante un evento.
- **Premi:** catalogo di premi con il costo in punti (in Scrok: bibita 15, ciambella 20, focaccia 45, Margherita 60). Riscattare un premio scala i punti.
- **Regalo di compleanno:** un premio gratis una volta all'anno nel mese del compleanno, solo dopo N giorni dalla registrazione della data (in Scrok 30 giorni dal vivo).
- **Registro dei punti:** ogni movimento (guadagno, riscatto, correzione manuale, scadenza) è una riga con data, motivo e autore. Il saldo è la somma dei movimenti. Non si sovrascrive mai un saldo.
- **Livello di fedeltà [scelta di Claude]:** ogni persona ha un livello calcolato da quanto spesso compra e quanto spende negli ultimi 12 mesi, per esempio Nuovo, Occasionale, Abituale, Fedele, VIP. Le soglie sono modificabili. È la risposta a "monitorare il grado di fedeltà".
- **Cassa fedeltà (schermata da telefono):** il collaboratore cerca il cliente per telefono o nome, inserisce l'importo speso, i punti si aggiungono. Da qui si riscattano anche i premi. Se il cliente non esiste, lo crea in pochi secondi, con il consenso privacy.
- **Dal sito:** gli ordini che arrivano dai siti collegati (§5.8) aggiungono i punti in automatico.
- Il saldo punti del cliente finale lo mostra il **sito** dell'attività, chiedendolo al CRM con la chiave del sito. Riconoscere il cliente sul sito è compito del sito.

### 5.7 Ordini e acquisti

- Un **ordine** ha data, importo, canale (banco, sito, telefono...), righe opzionali (prodotto, quantità, prezzo) e note. È collegato a una persona o a un'azienda.
- Arriva dal sito in automatico, dalla cassa fedeltà, oppure si inserisce a mano.
- Gli ordini alimentano fedeltà, livelli, segmenti ("ha speso più di 100 € quest'anno") e report ("quanto ho venduto").
- Il CRM **non è** un registratore di cassa e non emette scontrini o fatture.

### 5.8 Collegamento con i siti

- Ogni account ha una o più **chiavi per i siti**, generate e revocabili dalle impostazioni.
- **Collegamento diretto** (per i siti fatti da Simone, come Scrok), con cui il sito può:
  - creare o aggiornare una persona, riconosciuta per email o telefono
  - registrare un ordine, che aggiunge i punti
  - leggere il saldo punti e i premi disponibili di una persona
  - registrare l'iscrizione alla fedeltà, con i consensi
- **Modulo da incollare** in qualsiasi sito: il CRM genera un piccolo codice da inserire nella pagina. Il modulo crea il contatto, con il consenso privacy, e lo collega a una campagna o a un evento se richiesto.
- Ogni dato che arriva dal sito appare nella cronologia del contatto con l'origine "sito".
- **Adattare Scrok:** fa parte del lavoro. Le regole della tessera Morsi e del compleanno passano dal sito al CRM. Oggi sono duplicate in `server.js` e in `site/api.js`. Il sito, quando è collegato, chiede punti e premi al CRM.

### 5.9 Email e campagne

- **Editor delle email a blocchi:** testo, immagine, pulsante, separatore, logo e piè di pagina dell'attività. Modelli pronti da cui partire. Anteprima su PC e telefono. Invio di prova a sé stessi.
- **Campi automatici** nel testo: nome, punti, livello, premio disponibile...
- **Campagna:** una o più email, un pubblico (uno o più segmenti, meno eventuali esclusioni), invio subito o programmato.
- **Prima di ogni invio** il CRM mostra un **riepilogo obbligatorio**: a quante persone parte, quante sono escluse per mancanza di consenso o perché si sono disiscritte, l'anteprima, l'orario. L'invio parte solo dopo la conferma.
- **Email singola** dalla scheda di un contatto, per esempio per mandare un preventivo o rispondere. Viene registrata nella cronologia.
- **Mittente [scelta di Claude]:** nella prima versione le email partono da un dominio del CRM, con il **nome dell'attività** come mittente e **"rispondi a" impostato sulla email dell'attività**. Le risposte arrivano quindi nella casella del titolare. L'invio dal dominio dell'attività è previsto più avanti.
- **Monitoraggio:** inviate, consegnate, rimbalzate, aperte, cliccate, disiscritte, segnalate come spam. Per ogni campagna c'è un report con questi numeri e l'elenco delle persone per ciascun numero, e da quell'elenco si può creare un segmento. I report danno **più peso ai clic che alle aperture**, perché le aperture sono gonfiate da sistemi come Apple Mail.
- **Vendite generate:** se una persona che ha cliccato compra entro N giorni (7 di default), l'ordine si attribuisce alla campagna.
- **Disiscrizione:** ogni email promozionale contiene il link di disiscrizione e l'intestazione tecnica che Gmail e Yahoo richiedono per la disiscrizione con un clic. Chi si disiscrive non riceve più email promozionali da quell'attività.
- **Protezione della reputazione [scelta di Claude]:** le email di tutte le attività partono dallo stesso sistema. Se un'attività manda spam, rischiano tutte. Per questo:
  - si mandano email promozionali solo a chi ha dato il consenso
  - i rimbalzi definitivi bloccano l'indirizzo
  - gli account nuovi hanno un tetto di invio che cresce col tempo
  - se le segnalazioni di spam superano una soglia, l'invio dell'account si sospende e Simone riceve un avviso

### 5.10 Eventi

- Un **evento** ha nome, date di inizio e fine, tipo (**promozione**, come anniversario o Black Friday, oppure **evento dal vivo**, come una fiera), luogo e note.
- All'evento si collegano **campagne** (annuncio, promemoria, ultimo giorno) e **persone** con uno stato: invitato, iscritto, presente.
- **In fiera:** dal telefono si aggiunge una persona in pochi secondi, oppure si **fotografa un biglietto da visita** e l'IA crea persona e azienda (piano Pro). I contatti restano collegati alla fiera.
- **Report dell'evento:** persone raggiunte, iscritti, presenti, clic, ordini e trattative nati dall'evento.
- **Calendario delle occasioni:** il CRM conosce le date commerciali italiane principali (San Valentino, Festa della mamma, Black Friday, Natale...) e le ricorrenze dell'attività, come l'anniversario. Avvisa con N giorni di anticipo (21 di default). Nel piano Pro l'IA propone una bozza di campagna.

### 5.11 Vendite: trattative, catalogo, preventivi, promemoria

- **Trattative a colonne** (kanban) con fasi modificabili. Fasi iniziali: Nuovo contatto → Preventivo inviato → In trattativa → Vinta / Persa. Si possono avere più "percorsi" di vendita.
- Una trattativa ha titolo, valore, data prevista di chiusura, responsabile, persona e/o azienda collegate, motivo se persa.
- Si sposta trascinandola. Ogni spostamento resta nella cronologia.
- **Catalogo** di prodotti e servizi: nome, descrizione, prezzo, aliquota IVA (22%, 10%, 5%, 4%, esente), unità di misura.
- **Preventivo:** righe dal catalogo o libere, quantità, sconti, IVA, totali, validità, note e condizioni. Numerazione automatica per anno. **PDF** con logo e dati dell'attività. Si invia per email dal CRM. Stati: bozza, inviato, accettato, rifiutato, scaduto. Se è accettato, la trattativa collegata può passare a "Vinta".
- **Promemoria:** cose da fare con una data ("richiamare Rossi giovedì"), collegate a persone, aziende o trattative. C'è un elenco "Da fare oggi" e un avviso per email al mattino **[scelta di Claude]**: senza promemoria le trattative si dimenticano.

### 5.12 Report e dashboard

- **Pannello iniziale** con i numeri principali delle parti accese: nuovi clienti, vendite del mese, clienti per livello di fedeltà, trattative aperte e loro valore, risultati dell'ultima campagna, prossime occasioni, promemoria di oggi.
- **Creatore di report:** si sceglie cosa analizzare (persone, aziende, ordini, trattative, campagne, punti), cosa misurare (conteggio, somma, media), come raggruppare (per mese, etichetta, origine, livello, fase...) e i filtri. Grafici a barre, linee, torta, tabella.
- I report si **salvano** e si mettono su una o più **dashboard**.
- Ogni report si esporta in Excel. Il grafico si scarica come immagine.
- Nel piano Pro un report si può anche **chiedere a parole all'IA** (§5.13).

### 5.13 Assistente IA (piano Pro)

Un pannello laterale sempre disponibile, più pulsanti "Fatti aiutare" nei punti giusti.

1. **Scrivere email:** bozze di email promozionali, solleciti per i preventivi, risposte. Usano il tono dell'attività, che il titolare descrive una volta nelle impostazioni. La bozza finisce nell'editor e il titolare la modifica.
2. **Sistemare dati in massa:** incollare un elenco disordinato (copiato da WhatsApp, Excel, un foglio scritto...) e ottenere contatti ordinati. Completare campi mancanti ricavabili dai dati presenti, uniformare telefoni e indirizzi, trovare doppioni. Leggere la foto di un biglietto da visita.
3. **Report a parole:** "quanto ho venduto a ottobre ai clienti nuovi?" → il CRM crea il report, che si può salvare.
4. **Dividere i clienti in gruppi in automatico:** l'IA propone segmenti utili ("a rischio di non tornare", "spendono molto ma vengono poco") con il numero di persone e una spiegazione. Il titolare sceglie quali salvare.

**Regole fisse:**
- Ogni modifica proposta appare come **anteprima** (prima e dopo) e diventa un'operazione annullabile.
- L'IA **non manda mai** email da sola e **non elimina** dati.
- L'IA vede solo i dati dell'account in cui sta lavorando.
- **[scelta di Claude]** Per i report e i segmenti l'IA **non scrive istruzioni libere per il database**. Produce una descrizione strutturata del report o del filtro, la stessa del creatore di report (§5.12), che il CRM controlla ed esegue con i permessi dell'utente. Così l'IA non può leggere dati di altri account né rompere niente.
- Ogni uso consuma **crediti IA** del piano. Quando finiscono, il CRM lo dice chiaramente e mostra come averne altri.

### 5.14 Assistenza ai clienti del CRM

- **Aiuto IA, per tutti i piani:** una chat "Aiuto" risponde alle domande sull'uso del CRM basandosi su una **guida del CRM** scritta da noi. Non inventa funzioni che non esistono e non modifica dati, account o pagamenti.
- **Casi gravi:** dati spariti o sbagliati, impossibile entrare, email partite per errore, problemi di pagamento, dubbi sulla privacy, oppure il cliente scrive che vuole una persona. In questi casi l'IA non prova a risolvere. Apre una **segnalazione** con i dettagli e la conversazione, avvisa Simone per email e dice al cliente che risponderà una persona.
- **Tempi di risposta [scelta di Claude]:** entro un giorno lavorativo per i casi gravi. È scritto nelle condizioni del servizio.
- La guida del CRM si scrive insieme alle funzioni e si aggiorna a ogni tappa.

### 5.15 Abbonamenti e limiti

- **Prova gratuita di 14 giorni** del piano Pro, senza carta **[scelta di Claude]**. Poi si sceglie il piano.
- **Piani (decisi):** Base ~19 €/mese, Pro ~39 €/mese, annuale con 2 mesi gratis. Attivazione una tantum 50–150 €, che Simone fattura a parte. Prezzi di lancio per i primi clienti. Mesi gratis per chi compra un sito.
- **Limiti iniziali [scelta di Claude]**, modificabili da Simone senza toccare il codice:

| | Base | Pro |
|---|---|---|
| Utenti | 3 | 10 |
| Contatti | 5.000 | 25.000 |
| Email promozionali al mese | 2.000 | 10.000 |
| Crediti IA al mese | — (solo Aiuto) | pari a circa 3 € di costo reale |
| Automazioni (fase 2) | — | sì |

- Pagamento con carta e gestione dell'abbonamento (cambio piano, disdetta, ricevute) tramite il servizio di pagamento.
- **Mancato pagamento:** avvisi, poi l'account passa in **sola lettura**. I dati non si cancellano. L'export resta sempre possibile.
- **Disdetta:** i dati restano disponibili per l'export per 30 giorni, poi si cancellano definitivamente. Il cliente è avvisato prima.
- **Codici sconto** e **mesi gratis** assegnabili da Simone (per i clienti dei siti e per i prezzi di lancio).
- **Come nasce un account [scelta di Claude]:** in due modi.
  - **Iscrizione libera** dal sito del CRM, con la prova gratuita.
  - **Account creato da Simone** dal suo pannello per un cliente seguito di persona, con i dati già importati (l'attivazione a pagamento). Il titolare riceve un invito via email.
- **Prezzi IVA esclusa [scelta di Claude]:** i clienti sono attività con partita IVA.

### 5.15b Convenzioni [scelta di Claude]

- Valuta: solo **euro**. Fuso orario: **Europa/Roma**. Formati di date, numeri e telefoni italiani (i telefoni si salvano in formato internazionale, `+39...`).

### 5.16 Pannello di Simone

Una sezione visibile solo a Simone:
- elenco degli account con piano, stato del pagamento, utilizzo (contatti, email, crediti IA) e data di creazione
- segnalazioni dell'assistenza da gestire
- avvisi: invii sospesi per spam, pagamenti falliti, account vicini ai limiti
- assegnare mesi gratis, sconti e limiti personalizzati, sospendere un account
- **[scelta di Claude]** Simone **non vede** i dati dei clienti di un'attività, a meno che il titolare non gli dia un **accesso di assistenza** temporaneo (24 ore) dalle impostazioni. Ogni accesso resta registrato.

### 5.17 Privacy e GDPR

Simone è **responsabile del trattamento** per conto di ogni attività, che resta **titolare** dei dati dei propri clienti. Questo ha conseguenze sul prodotto:

- **Consensi** per ogni persona e per ogni scopo (email promozionali, profilazione per la fedeltà...), con data, origine e testo dell'informativa accettata. Senza consenso alle email promozionali una persona non entra negli invii promozionali, e il CRM lo dice nel riepilogo prima dell'invio.
- **Diritto all'oblio:** "Elimina definitivamente questa persona" cancella subito tutti i suoi dati personali, senza passare dal cestino. Resta solo un registro anonimo che l'eliminazione è avvenuta.
- **Diritto di accesso:** "Esporta i dati di questa persona" genera un file con tutto quello che il CRM sa di lei.
- **Cestino** per le eliminazioni normali: 30 giorni, poi cancellazione definitiva.
- **Registro delle attività** sulle operazioni sensibili: export, eliminazioni di massa, accessi di assistenza, modifiche dell'IA, cambi di permessi.
- **Dati in Europa:** database, file e server stanno in data center europei.
- **Fornitori esterni:** quelli che trattano dati personali (database, email, IA, pagamenti) sono elencati nel contratto con le attività. Si invia all'IA solo il minimo indispensabile per il compito.

## 6. Architettura tecnica [scelta di Claude]

### 6.1 In parole semplici

- Il CRM è **un sito web con login** che funziona su PC, tablet e telefono. Si può aggiungere alla schermata Home del telefono come un'app.
- Tutti i clienti usano **la stessa applicazione**, ma ogni attività vede solo i propri dati. Questa separazione la garantisce **il database stesso**, non solo il programma: anche un errore nel codice non può mostrare i dati di un'altra attività.
- I dati stanno in un **database professionale in Europa**, con **backup automatici ogni giorno** e una copia settimanale in un posto separato.
- Le parti delicate le fanno **servizi specializzati**: invio delle email, pagamenti, IA. Ognuno è collegato tramite uno "strato" intermedio, così si può cambiare fornitore senza riscrivere il CRM.

### 6.2 Scelte

| Cosa | Scelta | Perché |
|---|---|---|
| Linguaggio | **TypeScript** ovunque | Un solo linguaggio per interfaccia e server. È la naturale evoluzione del JavaScript che Simone usa già, e il controllo dei tipi riduce gli errori |
| Applicazione | **Next.js** (React) | Interfaccia e server nello stesso progetto, molto diffuso e ben documentato |
| Interfaccia | **Tailwind CSS + shadcn/ui** | Componenti accessibili (tabelle, finestre, menu) personalizzabili con un'identità propria |
| Database | **PostgreSQL gestito, regione UE** (Supabase, Francoforte) | Database solido, con separazione per account fatta da regole del database (Row Level Security), backup, login utenti e archivio file nello stesso servizio |
| Login | Autenticazione del database gestito | Email e password, link via email, recupero password già pronti e sicuri |
| File (PDF, immagini, foto biglietti) | Archivio file del database gestito, regione UE | |
| Server dell'applicazione | **Render, regione Francoforte** | Piano gratuito nella fase A e piano economico (~7 $/mese) nella fase B. Supporta anche i processi in background |
| Lavori in background | **Coda di lavori su PostgreSQL** (es. pg-boss) con un processo separato | Gli invii delle campagne, i promemoria del mattino, i compleanni e i calcoli dei livelli non devono perdersi se il server si riavvia |
| Invio email | **Amazon SES, regione UE**, con il nostro tracciamento di aperture e clic | Costa circa 0,10 $ ogni 1.000 email, molto meno dei servizi di newsletter. Con migliaia di email al mese per account è l'unico modo per stare nei prezzi decisi. Tracciamento nostro = indipendente dal fornitore |
| IA | **Claude (Anthropic)** tramite API: un modello economico per compiti semplici (riconoscere dati, dividere in gruppi) e uno più capace per scrivere | Qualità della scrittura in italiano, legge anche le immagini (biglietti da visita), costo a consumo |
| Pagamenti | **Stripe Billing** | Abbonamenti, prove gratuite, sconti, pagina cliente per gestire l'abbonamento, tutto già pronto |
| PDF dei preventivi | Generati sul server | |
| Errori e disponibilità | Servizio di monitoraggio errori (es. Sentry, piano gratuito) e controllo che il sito risponda | Simone deve sapere di un problema prima del cliente |
| Codice | Repository **git privato** (es. GitHub) | Storia delle modifiche, backup del codice, possibilità di tornare indietro |

**Aggiornamento della stima dei costi:** usare Amazon SES invece di un servizio di newsletter abbassa la voce "invio email" della fase B da ~8–30 € a **~1–5 €/mese**. Il totale della fase B scende a circa **35–60 €/mese**.

### 6.3 Requisiti tecnici che chi costruisce deve rispettare

- **Separazione tra account nel database:** ogni tabella con dati di un'attività ha l'identificativo dell'account, e le regole del database impediscono di leggere o scrivere righe di altri account. Ci sono **test automatici** che provano ad accedere ai dati di un altro account e devono fallire.
- **Operazioni di massa annullabili:** import, modifiche multiple, modifiche dell'IA ed eliminazioni multiple si registrano come operazioni con i valori precedenti, così si possono annullare per 30 giorni.
- **Lavori in background affidabili:** un invio di campagna interrotto riprende senza mandare due volte la stessa email alla stessa persona.
- **Limiti dei piani** controllati sul server, mai solo nell'interfaccia.
- **Consumo IA misurato** per account e per richiesta, con un tetto che blocca le richieste quando si supera.
- **Backup:** giornalieri dal database gestito, più un export settimanale in un archivio separato in UE. Prima del primo cliente reale si prova **una volta il ripristino** da backup.
- **Test:** test automatici sulla logica (punti fedeltà, livelli, filtri dei segmenti, totali e IVA dei preventivi, esclusione di chi non ha il consenso) e test che simulano l'utente sui percorsi critici (login, import, invio campagna, cassa fedeltà, preventivo).
- **Prestazioni:** gli elenchi e i filtri devono restare veloci (meno di 1 secondo) con 25.000 contatti per account.
- **Sicurezza:** password e chiavi dei siti mai salvate in chiaro. Le chiavi dei siti si possono revocare. Limiti alle richieste ripetute sul login e sul collegamento con i siti.

## 7. Modello dei dati (panoramica)

- **Account** (attività), **Utente**, **Appartenenza** (utente + account + ruolo)
- **Persona**, **Azienda**, **Collegamento persona–azienda** (con ruolo e principale)
- **Definizione di campo personalizzato** (per account e per tipo di oggetto), **Etichetta**
- **Attività di cronologia** (tipo, data, oggetto collegato, dettagli)
- **Consenso** (persona, scopo, stato, data, origine, testo dell'informativa)
- **Segmento** (dinamico con definizione del filtro, oppure fisso con elenco)
- **Ordine**, **Riga d'ordine**
- **Programma fedeltà** (regole dell'account), **Movimento punti**, **Premio**, **Riscatto**, **Livello** (soglie)
- **Percorso di vendita**, **Fase**, **Trattativa**
- **Prodotto/servizio**, **Preventivo**, **Riga di preventivo**
- **Promemoria**
- **Modello email**, **Campagna**, **Email della campagna**, **Invio** (una riga per persona e per email, con lo stato), **Evento di tracciamento** (consegna, apertura, clic, rimbalzo, spam, disiscrizione)
- **Evento**, **Partecipazione** (persona + evento + stato), **Occasione** del calendario
- **Report salvato** (definizione strutturata), **Dashboard**
- **Chiave del sito**, **Modulo**
- **Operazione di massa** (con i valori per l'annullamento), **Registro delle attività**
- **Abbonamento**, **Utilizzo** (email, crediti IA per mese)
- **Conversazione di aiuto**, **Segnalazione di assistenza**, **Accesso di assistenza**

## 8. Esperienza d'uso (schermate principali)

- **Menu laterale** su PC, **barra in basso** sul telefono: Inizio, Contatti, Aziende, Trattative, Campagne, Eventi, Fedeltà, Report. Le voci delle parti spente non compaiono.
- **Ogni elenco** ha la stessa struttura: in alto il titolo, la ricerca nell'elenco, i filtri e i pulsanti sempre visibili **Nuovo**, **Importa** ed **Esporta**. Sotto, la tabella con le colonne scelte dall'utente. Selezionando più righe compare la barra delle azioni di massa.
- **Scheda di un oggetto:** dati, cronologia, collegamenti, come descritto in §5.2.
- **Cassa fedeltà**, **nuovo contatto rapido** e **foto del biglietto da visita** hanno schermate pensate per il telefono, con pulsanti grandi.
- **Aspetto:** pulito e luminoso, con un'identità propria (nome, colori e logo da definire), tema chiaro e scuro.

## 9. Tappe di sviluppo [scelta di Claude]

Ogni tappa produce una versione che funziona davvero e si può mostrare. L'ordine mette prima le cose che servono a tutti, poi quelle che fanno vendere.

| Tappa | Contenuto | Cosa si può mostrare alla fine |
|---|---|---|
| **1. Fondamenta e contatti** | Account, login, utenti e ruoli, prima configurazione, persone e aziende, campi personalizzati, etichette, cronologia con note, ricerca unica, filtri e segmenti, import ed export, consensi e strumenti GDPR, cestino e annullamento, backup e test di separazione | Una rubrica clienti completa, con filtri e segmenti, già migliore di un Excel |
| **2. Siti e fedeltà** | Ordini, programma fedeltà configurabile, livelli, compleanni, cassa fedeltà da telefono, chiavi dei siti, collegamento diretto, modulo da incollare. **Scrok collegato al CRM** | Il sito di Scrok che manda clienti, ordini e punti al CRM: la demo da portare alla pizzeria |
| **3. Email, campagne ed eventi** | Editor, modelli, campagne, riepilogo prima dell'invio, disiscrizione, tracciamento, vendite generate, email singole, eventi, calendario delle occasioni, protezioni anti-spam | Una campagna per il "compleanno della pizzeria" mandata a un segmento, con i risultati |
| **4. Vendite** | Trattative a colonne, percorsi e fasi, catalogo, preventivi con PDF e invio, promemoria e avviso del mattino | Il CRM per un artigiano o una piccola azienda |
| **5. Report e dashboard** | Pannello iniziale completo, creatore di report, dashboard salvate, export dei report | I grafici "stile HubSpot" |
| **6. Abbonamenti e lancio del piano Base** | Prova gratuita, Stripe, piani e limiti, sola lettura per mancato pagamento, disdetta, pannello di Simone, aiuto IA e segnalazioni, guida del CRM, pagine legali nel prodotto | **Si può vendere il piano Base** |
| **7. Assistente IA e lancio del piano Pro** | Scrittura email, sistemazione dati in massa, biglietti da visita, report a parole, segmenti automatici, crediti IA | **Si può vendere il piano Pro** (le automazioni arrivano in fase 2) |

**Nota:** il piano Pro approvato include le automazioni, che qui sono in fase 2. Finché non ci sono, il Pro si vende a prezzo di lancio, oppure si spostano le automazioni prima del lancio del Pro. Lo decide Simone al momento della tappa 7.

## 10. Dopo la prima versione (fase 2 e oltre)

- **Automazioni** ("se succede X fai Y": non ordina da 30 giorni → email con sconto; preventivo senza risposta da 5 giorni → promemoria)
- **WhatsApp** per messaggi in massa con l'API ufficiale di Meta, e SMS
- **Invio dal dominio dell'attività** (es. `promo@pizzeriascrok.it`)
- **Accettazione online dei preventivi** con un link
- **Pagina punti per il cliente finale**, senza bisogno di un sito fatto da Simone
- Collegamento con Google Calendar e Outlook, sincronizzazione delle email in entrata
- App negli store, altre lingue
- Collegamento con un servizio di fatturazione elettronica per le attività clienti
- Altre funzioni IA

## 11. Cose che non sono codice, ma servono prima di vendere

Sono compiti di Simone. Claude può aiutare a prepararli, ma alcuni richiedono un professionista.
- **Partita IVA** e modo di fatturare gli abbonamenti, con fatturazione elettronica italiana per i clienti italiani (vedi §7 di `Portfolio/PIANO.md`).
- **Documenti legali** verificati da un professionista: condizioni del servizio, informativa privacy del CRM, **contratto di nomina a responsabile del trattamento** da far accettare a ogni attività, elenco dei fornitori esterni.
- **Nome del prodotto** e **dominio**, anche per il dominio da cui partono le email.
- **Account presso i fornitori** (database, server, email, IA, pagamenti) intestati a Simone. Per Amazon SES serve una richiesta di uscita dalla modalità di prova, che Amazon approva a mano.

## 12. Lasciato a chi costruisce

- Struttura del codice, librerie minori, struttura esatta delle tabelle
- Editor delle email (quale libreria, quanti blocchi oltre a quelli elencati)
- Libreria dei grafici e del PDF
- Formato del file di export completo dell'account
- Testi esatti dell'interfaccia e della guida (in italiano semplice, senza gergo)
- Come mostrare l'anteprima delle modifiche di massa (tabella prima/dopo o altro), purché sia chiara

## 13. Scelte fatte da Claude da controllare

Le principali, in ordine di impatto:
1. **Tappe e ordine di sviluppo** (§9), con la vendita del Base dopo la tappa 6 e del Pro dopo la tappa 7
2. **Architettura e fornitori** (§6): Next.js, PostgreSQL gestito in UE, Render, Amazon SES, Claude, Stripe
3. **Limiti dei piani** (§5.15) e **prova gratuita di 14 giorni**
4. **Due ruoli**, Titolare e Collaboratore (§5.1)
5. **Livelli di fedeltà** calcolati su frequenza e spesa (§5.6)
6. **Email dal dominio del CRM** con risposte al titolare, nella prima versione (§5.9)
7. **Simone non vede i dati dei clienti** senza un accesso di assistenza concesso (§5.16)
8. **Promemoria** inclusi nella prima versione (§5.11)
9. **Annullamento delle operazioni di massa** per 30 giorni e cestino di 30 giorni (§4, §5.17)
