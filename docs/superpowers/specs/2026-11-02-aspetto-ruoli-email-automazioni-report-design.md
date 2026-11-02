# Nuovo aspetto, ruoli, email, automazioni e report — Documento di design

- **Data:** 2026-11-02
- **Stato:** approvato da Simone il 2026-11-02
- **Aggiorna:** il design principale [`2026-10-17-crm-design.md`](2026-10-17-crm-design.md). Questo documento cambia §5.1 (ruoli), §5.9 (email), §5.12 (report), §8 (aspetto) e §9 (tappe), e porta le automazioni (§10, "fase 2") dentro la prima versione. Dove i due documenti non coincidono, vale questo.
- **Bozza dell'aspetto scelta:** [`2026-11-02-bozza-aspetto-studio.html`](2026-11-02-bozza-aspetto-studio.html) (si apre nel browser; il selettore del tema funziona).
- **Memoria del progetto:** [`PROGETTO.md`](../../../PROGETTO.md).

Legenda: **[scelta di Claude]** = proposta di Claude che Simone ha confermato senza entrare nel dettaglio, o che ha lasciato a Claude. Il resto l'ha chiesto o scelto Simone.

---

## 1. Intento

Le tappe 1 e 2 hanno costruito un CRM che funziona, ma Simone lo trova **troppo statico**: l'aspetto è quello standard dei componenti, senza un'identità, e non aiuta a capire al volo cosa fare. Vuole un CRM **moderno, facile da navigare e da capire**, che si possa vendere guardandolo.

Poi vuole le cose per cui le attività comprano un CRM come HubSpot:
- **email** facili da creare, con un editor semplice;
- **mailing list**;
- **automazioni** che mandano email da sole, nel momento giusto, a molte persone;
- **report e dashboard** con tutti i dati che si vogliono vedere, nel grafico più adatto.

Infine, nelle attività con più persone, ognuno deve poter fare **solo quello che gli spetta**.

Il CRM non è solo per pizzerie: vale per negozi, botteghe, studi, artigiani e piccole imprese. Esempi e modelli pronti devono coprire anche chi vende ad aziende.

## 2. Obiettivi, non-obiettivi, anti-obiettivi

**Obiettivi**
1. Un aspetto nuovo, unico per tutto il CRM, con tema scuro e chiaro a scelta di ogni utente.
2. Trovare qualsiasi cosa o fare qualsiasi azione in pochi secondi, senza girare per i menu.
3. Ruoli pronti e ruoli personalizzati, con permessi per ogni parte del CRM.
4. Creare un'email con un editor a blocchi, senza conoscenze tecniche.
5. Mailing list a cui le persone si iscrivono, create anche dai segmenti.
6. Automazioni: invii programmati, sequenze, newsletter a cadenza fissa, "quando succede X fai Y".
7. Report con il grafico scelto dall'utente, compresa la tabella pivot, e dashboard componibili.

**Non-obiettivi (per ora)**
- Invio delle email dal dominio dell'attività (resta come nel design: dominio del CRM, nome dell'attività come mittente, "rispondi a" all'attività).
- SMS e WhatsApp automatici.
- Automazioni che toccano sistemi esterni (webhook, altri programmi).
- Logo e nome definitivi del CRM: l'aspetto deve permettere di cambiarli dopo senza rifare le schermate.

**Anti-obiettivi** (sarebbe un fallimento anche se funziona)
- Un CRM in cui è difficile trovare le cose, come HubSpot (anti-obiettivo già scritto nel design).
- Un editor o un costruttore di automazioni che richiede un tecnico per essere usato.
- Clienti finali che ricevono troppe email, o email senza il loro consenso.
- Un collaboratore che vede o fa cose che il titolare non gli ha permesso.
- Schermate nuove con lo stile nuovo accanto a schermate vecchie con lo stile vecchio.

## 3. Nuovo aspetto: "Studio"

Scelto da Simone fra tre direzioni (Bancone, Vetrina, Studio). La bozza approvata è [`2026-11-02-bozza-aspetto-studio.html`](2026-11-02-bozza-aspetto-studio.html).

### 3.1 Cosa caratterizza Studio

- **Pagina iniziale come una plancia:**
  - i numeri principali in alto, con il confronto con il periodo prima;
  - i grafici;
  - l'elenco **"Da fare oggi"**, con un'azione per ogni riga (ordini da ritirare, compleanni, campagne da confermare, clienti che non tornano);
  - in alto, il selettore del periodo: oggi, 30 giorni, anno.
- **Tema scuro e chiaro, a scelta di ogni utente:** Scuro, Chiaro o Automatico (segue il computer o il telefono). La scelta è **salvata nel profilo dell'utente**, quindi lo segue su ogni dispositivo. Oggi è salvata solo nel browser.
- **Menu a sinistra con icone e scritte**, raggruppato per argomento (per esempio "Marketing": Email e campagne, Automazioni, Report). Si può restringere a sole icone **[scelta di Claude]**. Mostra solo le parti accese e quelle che il ruolo dell'utente può vedere (§4).
- **Sul telefono**: barra in basso con al massimo 4 voci più "Altro", come oggi. La cassa fedeltà resta pensata per il telefono.
- **Barra in alto "Cerca o scrivi un'azione"** (anche con Ctrl K) **[scelta di Claude]**. Trova persone, aziende, ordini, campagne, liste, automazioni e report. Propone azioni scritte a parole: "nuova campagna", "nuovo cliente", "apri la cassa", "esporta contatti". Estende la ricerca rapida che esiste già.

### 3.2 Colori e caratteri [scelta di Claude]

Lilla e verde menta su blu notte, con il carattere **Onest** per tutto.

| Ruolo | Scuro | Chiaro |
|---|---|---|
| Sfondo | `#17152b` | `#f5f4fa` |
| Superfici (riquadri, menu) | `#211e3b` | `#ffffff` |
| Bordi | `#2f2b52` | `#e4e1f0` |
| Colore principale (azioni, voce attiva) | `#b9a7ff` | `#5b45d6` |
| Positivo, crescita | `#6fe3c1` | `#0b8a69` |
| Testo | `#eeeaf7` | `#1d1a33` |
| Testo secondario | `#9a94bd` | `#625d80` |

Servono anche un rosso per errori e cancellazioni e un giallo per gli avvisi, coerenti con questa tavolozza: li sceglie chi costruisce. Tutti gli abbinamenti testo/sfondo devono essere leggibili (contrasto WCAG AA). I colori sono definiti in un solo posto, così nome, logo e colori del CRM si potranno cambiare dopo.

### 3.3 Tutto il CRM, non solo la pagina iniziale

Lo stile nuovo vale per ogni schermata che esiste già:
- accesso e registrazione, prima configurazione;
- elenchi, schede di persone e aziende, filtri e segmenti;
- import ed export, cestino, impostazioni;
- ordini, fedeltà e cassa, moduli e siti collegati.

Le regole d'uso del design restano: in ogni elenco "Nuovo", "Importa" ed "Esporta" sono sempre visibili; le schede hanno dati, cronologia e collegamenti; ogni pagina funziona a 375 px di larghezza; si usa con la tastiera e il focus è sempre visibile.

## 4. Ruoli e permessi (sostituisce §5.1 "Ruoli")

### 4.1 Ruoli pronti

Ogni attività parte con questi ruoli, modificabili tranne il Titolare:

| Ruolo | Cosa può fare |
|---|---|
| **Titolare** | Tutto, compresi abbonamento, utenti, ruoli, cancellazioni definitive e diritto all'oblio. Non si modifica. In ogni attività c'è sempre almeno un titolare. |
| **Responsabile** | Come il titolare, ma senza abbonamento e senza gestire utenti e ruoli. |
| **Cassa / banco** | Cassa fedeltà, ordini, ricerca e creazione di clienti. Non vede report ed export, non manda campagne, non modifica le regole della fedeltà. |
| **Marketing** | Email, mailing list, campagne, automazioni, segmenti e report. Non tocca ordini e punti. |
| **Solo lettura** | Vede tutto ciò che il titolare gli lascia vedere, non cambia niente (per esempio il commercialista). |
| **Collaboratore** **[scelta di Claude]** | Quello che fa oggi il ruolo "collaboratore": lavora su contatti, fedeltà, ordini e campagne, senza export, cancellazioni di massa e impostazioni. Serve a non cambiare niente a chi è già collaboratore. |

### 4.2 Ruoli personalizzati

Il titolare può creare un ruolo nuovo, o partire da uno pronto e modificarlo. Per ogni **parte del CRM** spunta cosa quel ruolo può fare:

- **Parti:**
  - contatti e aziende;
  - segmenti;
  - ordini;
  - fedeltà, divisa in cassa e regole/premi;
  - email e campagne;
  - mailing list;
  - automazioni;
  - report e dashboard;
  - siti collegati e moduli;
  - impostazioni.
- **Azioni:** vedere, creare e modificare, cancellare, esportare, e per email, campagne e automazioni anche **inviare o accendere** **[scelta di Claude]**. Chi può creare una campagna ma non inviarla prepara la bozza, e la manda chi ha il permesso di inviare; lo stesso vale per accendere un'automazione e approvare un'uscita della newsletter. Nei ruoli pronti, Marketing, Responsabile e Titolare possono inviare; Collaboratore può inviare come oggi.
- **Azioni sensibili, che restano solo al titolare:** abbonamento, utenti e ruoli, cancellazione definitiva (oblio).

Invitando una persona, il titolare sceglie il ruolo. Il ruolo di una persona si cambia in qualsiasi momento, e il cambio vale dalla richiesta successiva.

### 4.3 Regole

- I permessi si controllano **sul server** per ogni azione, mai solo nascondendo i pulsanti. Le parti a cui un ruolo non ha accesso spariscono anche dal menu e dalla ricerca.
- **Nascosto vuol dire nascosto ovunque**, non solo la pagina (lo chiede l'anti-obiettivo "un collaboratore che vede cose che il titolare non gli ha permesso"). Se un ruolo non vede gli ordini o la fedeltà, non li vede nemmeno:
  - nei riquadri e nella cronologia della scheda di un contatto;
  - nei filtri e nei segmenti (spesa, livello, punti);
  - nelle vendite generate da una campagna;
  - nella ricerca, negli export, nei report e nei riquadri delle dashboard, anche come numeri aggregati.

  Una dashboard condivisa mostra a ogni utente solo i report che il suo ruolo può vedere.
- Il database continua a proteggere ciò che protegge oggi. Le tabelle delle impostazioni sono scrivibili solo dal titolare: la migrazione 0026 della tappa 2 lo fa per chiavi dei siti, premi, regole della fedeltà e moduli. Il "Responsabile" deve poter scrivere quelle tabelle: come allargare quella protezione a un ruolo che ha il permesso "impostazioni" lo decide chi costruisce, purché un utente senza quel permesso resti bloccato anche dal database.
- Ogni cambio di ruolo o di permessi finisce nel registro delle attività (§5.17 del design).
- Il numero di utenti resta limitato dal piano (§5.15).
- **Migrazione [scelta di Claude]:** chi oggi è titolare diventa Titolare, chi è collaboratore diventa Collaboratore. Nessuno perde o guadagna permessi.

## 5. Email e mailing list (aggiorna §5.9)

Tutto ciò che §5.9 del design dice resta valido:
- riepilogo obbligatorio prima dell'invio;
- invio solo a chi ha il consenso;
- tracciamento, con più peso ai clic che alle aperture;
- vendite generate;
- disiscrizione con un clic;
- protezione della reputazione;
- invio con Amazon SES.

In più:

### 5.1 Editor facilitato

- **A blocchi trascinabili:** titolo, testo, immagine, pulsante, due colonne, separatore, spazio, social, logo e piè di pagina dell'attività. Ogni blocco si modifica cliccandoci sopra, con poche opzioni chiare (testo, colore, allineamento, collegamento).
- **Modelli pronti** per attività diverse (negozio, ristorazione, studio, azienda che vende ad aziende) e per occasioni (benvenuto, promozione, newsletter, evento, auguri, premio sbloccato). L'attività può salvare i suoi.
- **Stile dell'attività**: logo, colori e piè di pagina (indirizzo, contatti) impostati una volta e applicati a ogni email.
- **Campi automatici**: nome, punti, livello, premio disponibile, nome dell'attività. Se un campo manca a una persona c'è un testo di riserva (per esempio "Ciao" invece di "Ciao Mario").
- **Anteprima** su computer e telefono, e **invio di prova** a sé stessi.
- L'email deve arrivare bene nei programmi di posta più diffusi (Gmail, Outlook, Apple Mail), anche sul telefono.

### 5.2 Mailing list

- Una **mailing list** è un elenco a cui le persone sono **iscritte**, per esempio "Newsletter" o "Offerte". È diversa dal **segmento**, che è un gruppo calcolato dai filtri.
- Una persona entra in una lista:
  - **a mano**, dalla scheda o con un'azione di massa;
  - **da un import**;
  - **dal modulo del sito** (il modulo indica a quale lista iscrive);
  - **da un segmento**, in due modi:
    - **fotografia**: entrano le persone che sono nel segmento in quel momento, e la lista poi non cambia da sola;
    - **collegata al segmento**: chi entra nel segmento dopo entra anche nella lista. Chi esce dal segmento resta nella lista **[scelta di Claude]**, perché uscire da un filtro non vuol dire non volere più le email.
- **Consenso:** entra in una lista solo chi ha il consenso alle email promozionali. Chi non ce l'ha viene saltato, e il CRM dice quanti.
- **Due livelli di consenso [scelta di Claude]:**
  - il **consenso generale** alle email promozionali, quello che esiste già, vale per ogni invio promozionale;
  - l'**iscrizione a una lista** vale in più per gli invii a quella lista.

  Un invio a un segmento, o un'automazione che non parte da una lista, controlla solo il consenso generale. Un invio a una lista controlla entrambi.
- **Conferma dell'iscrizione dal modulo (doppio consenso) [scelta di Claude]:** chi si iscrive a una lista dal modulo del sito riceve un'email "conferma l'iscrizione". Fino al clic l'iscrizione resta "da confermare" e non riceve invii promozionali. Questa email di servizio è l'unica che parte a chi non ha ancora dato il consenso. È la pratica consigliata in Italia e protegge la reputazione degli invii. Le iscrizioni a mano e da import non la mandano, perché il consenso lo ha raccolto l'attività.
- **Disiscrizione per lista:** il link in fondo a ogni email porta a una pagina dove la persona sceglie da quali liste uscire, oppure "nessuna email promozionale", che toglie il consenso generale. La pagina è la stessa anche per chi ha ricevuto un invio a un segmento: mostra le liste a cui è iscritto e la scelta "nessuna email promozionale". Chi si è disiscritto da una lista **non viene rimesso dentro**: né dal segmento collegato, né da un import, né da un modulo. L'unica eccezione è una sua nuova iscrizione esplicita dal modulo, che si registra come consenso nuovo.
- Ogni lista mostra:
  - gli iscritti;
  - quanti si sono iscritti e disiscritti nel periodo;
  - da dove sono arrivati.

### 5.3 Campagne

Il **pubblico** di una campagna sono una o più liste e/o uno o più segmenti, meno le esclusioni. Ogni persona riceve la campagna una sola volta, anche se è in più liste.

## 6. Automazioni (dalla "fase 2" alla prima versione)

### 6.1 Tre tipi

1. **Invii programmati e sequenze.**
   - Una campagna parte da sola in un giorno e a un'ora decisi.
   - Una **sequenza** è una serie di email con i loro tempi, per esempio benvenuto subito, consigli dopo 3 giorni, offerta dopo 10. Ogni persona entra nella sequenza quando entra nel pubblico (una lista, un segmento, un modulo) e la percorre dal primo passo.
2. **Newsletter a cadenza fissa**, per esempio il primo lunedì del mese alle 10:00, a una o più liste.
   - Il contenuto cambia ogni volta. Qualche giorno prima (3 di default) il CRM avvisa chi gestisce le campagne e prepara una bozza partendo dall'ultima uscita **[scelta di Claude]**.
   - L'uscita parte all'ora stabilita **solo se è stata approvata**. Se non lo è, salta e il CRM lo dice.
3. **"Quando succede X, fai Y".**

### 6.2 Cosa può far partire un'automazione

- **Persone e liste:**
  - entra in una lista o in un segmento;
  - compila un modulo del sito;
  - riceve un'etichetta.
- **Date:**
  - compleanno;
  - anniversario di iscrizione alla fedeltà o del primo acquisto;
  - una data scelta (per esempio un campo personalizzato "scadenza abbonamento").
- **Fedeltà:**
  - raggiunge una soglia di punti;
  - sblocca un premio, cioè ha abbastanza punti per riscattarlo;
  - sale di livello.
- **Ordini:**
  - primo ordine;
  - ordine completato;
  - non compra da N giorni.
- **Email:** ha cliccato una campagna, oppure non ha aperto né cliccato nelle ultime N email.
- **Per le piccole imprese** (si accendono con la tappa Vendite, §8): preventivo senza risposta da N giorni, trattativa ferma in una fase da N giorni.

### 6.3 Passi

Un'automazione è uno **schema a passi in fila**, come in HubSpot ma più semplice. I passi possibili:
- **manda un'email**, scelta tra le email dell'automazione create con l'editor;
- **aspetta**, per N giorni o fino a un giorno o un'ora;
- **se… allora…**, con le stesse condizioni dei filtri dei segmenti; per esempio "se ha cliccato l'email prima" oppure "se è nel livello VIP";
- **aggiungi o togli un'etichetta**;
- **iscrivi o togli da una lista**;
- **avvisa un collega**, con una notifica nel CRM e un'email al collega, per esempio "chiama Mario, è un cliente VIP che non torna da 90 giorni";
- **fine**.

Lo schema si vede in verticale, un passo sotto l'altro, con i rami del "se… allora…" affiancati. Funziona anche sul telefono, almeno per consultarlo e metterlo in pausa.

### 6.4 Modelli pronti

Ci sono modelli da modificare per i casi frequenti:
- benvenuto (sequenza di 3 email);
- auguri di compleanno con il regalo;
- premio sbloccato;
- salita di livello;
- "ci manchi" dopo 60 giorni;
- ringraziamento dopo il primo ordine;
- per le aziende, promemoria per un preventivo senza risposta.

### 6.5 Regole

- **Consenso:** le email promozionali partono solo a chi ha il consenso e non si è disiscritto. Le email di servizio non promozionali, come il premio sbloccato, seguono la stessa regola **[scelta di Claude]**: nel dubbio si tratta tutto come promozionale.
- **Mai due volte lo stesso passo alla stessa persona** per la stessa entrata nell'automazione, anche se il server si riavvia (stessa regola delle campagne, §6.3 del design).
- **Una persona può rientrare** in un'automazione solo se l'automazione lo permette, per esempio una volta l'anno per il compleanno.
- **Tetto di email promozionali per persona:** al massimo 3 alla settimana da tutte le campagne e automazioni dell'attività, modificabile nelle impostazioni **[scelta di Claude]**. Un'email che supera il tetto si rimanda al primo giorno libero, o si salta se è legata a una data che è passata.
- **Fasce orarie:** le email partono solo tra le 8:00 e le 21:00 (ora di Roma), modificabili **[scelta di Claude]**.
- **Accesa, in pausa, spenta:**
  - in pausa non parte niente, e chi è dentro aspetta;
  - modificare un'automazione accesa vale per i passi che le persone non hanno ancora fatto;
  - prima di accenderla il CRM mostra un riepilogo: quante persone entrerebbero oggi, quante sono escluse e perché.
- **Risultati** di ogni automazione:
  - persone entrate, in corso e arrivate alla fine;
  - per ogni email: inviate, clic, disiscrizioni;
  - vendite generate (stessa regola delle campagne).
- Le automazioni contano nei limiti di email del piano. Il piano in cui sono comprese lo decide Simone alla tappa degli abbonamenti (il design le metteva nel Pro).

## 7. Report e dashboard (aggiorna §5.12)

### 7.1 Creatore di report

Si sceglie:
- **Cosa analizzare:** persone, aziende, ordini, righe degli ordini, punti fedeltà, campagne e invii, automazioni, mailing list; poi trattative e preventivi con la tappa Vendite.
- **Cosa misurare:** quanti, somma, media, minimo, massimo; per esempio numero di clienti, totale venduto, spesa media.
- **Come dividere i risultati**, su uno o due livelli:
  - qualsiasi campo, compresi i campi personalizzati, le etichette e l'origine;
  - **posizione geografica**: città, provincia, regione (la regione si ricava dalla provincia);
  - **fasce di valore**, che decide l'utente (per esempio fino a 10.000 €, 10–50.000 €, oltre 50.000 €);
  - **tempo**: giorno, settimana, mese, trimestre, anno.
- **Filtri:** gli stessi dei segmenti, oppure un segmento o una lista.
- **Periodo.**

**Fatturato e speso [scelta di Claude]:**
- Per le aziende si aggiunge un campo standard **"Fatturato annuo"** nella scheda, e un report "clienti per fascia di fatturato" usa quello.
- Per i clienti privati il valore è lo **speso** calcolato dagli ordini (come nei filtri della tappa 2).

### 7.2 Grafici

Il tipo di grafico si sceglie e si cambia con un clic, senza rifare il report:
- barre verticali e orizzontali, anche impilate;
- linee;
- torta o ciambella;
- numero singolo, con il confronto con il periodo prima;
- tabella;
- **tabella pivot**: una divisione nelle righe, l'altra nelle colonne, con i totali. Per esempio clienti per fascia di fatturato × regione;
- **mappa dell'Italia** colorata per regione o per provincia **[scelta di Claude]**.

Il CRM propone il grafico più adatto ai dati scelti (per esempio linee per il tempo, mappa per la posizione), ma l'utente decide. I grafici rispettano tema chiaro e scuro e sono leggibili anche da chi distingue male i colori.

### 7.3 Dashboard

- Più report su una pagina, **spostabili e ridimensionabili**.
- Un **filtro di periodo** per tutta la dashboard, che vale per i report che usano il tempo.
- **Dashboard pronte** da cui partire: Vendite, Clienti, Fedeltà, Campagne e automazioni; poi Trattative con la tappa Vendite.
- La **pagina iniziale** di Studio è una dashboard: si può personalizzare, e c'è sempre "Da fare oggi".
- **Visibilità:** ogni dashboard si mostra ai ruoli che sceglie chi l'ha creata, purché quei ruoli abbiano il permesso di vedere i report (§4).
- **Export:** ogni report in Excel, ogni grafico come immagine (come nel design).
- **Velocità:** un report su 25.000 contatti e 50.000 ordini si apre in meno di 2 secondi **[scelta di Claude]**.

## 8. Nuovo ordine delle tappe (sostituisce §9 dalla tappa 3)

Simone ha approvato quest'ordine: ogni parte si appoggia sulla precedente.

| Tappa | Contenuto |
|---|---|
| 1, 2 | Completate: fondamenta, contatti, siti, ordini e fedeltà. |
| **3. Nuovo aspetto e ruoli** | Studio su tutte le schermate, tema salvato nel profilo, menu nuovo, barra "Cerca o scrivi un'azione", pagina iniziale a plancia (con i numeri che esistono già), ruoli pronti e personalizzati. |
| **4. Email, liste, campagne ed eventi** | Editor, modelli, stile dell'attività, mailing list, campagne, riepilogo, disiscrizione per lista, tracciamento, vendite generate, email singole. Eventi e calendario delle occasioni come nel design (§5.10), protezioni anti-spam. **Finisce con l'invio vero** (§8.1): email consegnate davvero nelle caselle di prova, aspetto controllato in Gmail, Outlook e Apple Mail, anche sul telefono. |
| **5. Automazioni** | Invii programmati, sequenze, newsletter a cadenza fissa, automazioni "quando succede X", modelli pronti, regole del §6.5, risultati. |
| **6. Report e dashboard** | Creatore di report, grafici compresa pivot e mappa, dashboard componibili e pronte, pagina iniziale personalizzabile, export. |
| **7. Vendite** | Come la vecchia tappa 4 (trattative, catalogo, preventivi, promemoria), più i suoi report, la dashboard Trattative e i suoi punti di partenza per le automazioni. |
| **8. Abbonamenti e lancio del piano Base** | Come la vecchia tappa 6. |
| **9. Assistente IA e lancio del piano Pro** | Come la vecchia tappa 7. Le automazioni ci sono già, quindi il Pro si può vendere completo. |

### 8.1 Invio vero delle email (deciso da Simone: si prepara con la tappa 4)

La tappa 4 non finisce con una casella finta: le email devono arrivare davvero.

**Cose che deve fare Simone, perché servono account intestati a lui.** Il piano della tappa 4 le mette all'inizio, con istruzioni passo passo, perché alcune richiedono giorni di attesa:
1. **Scegliere il nome del CRM e comprare un dominio** (pochi euro l'anno). Da quel dominio partono le email di tutte le attività, con il nome dell'attività come mittente (§5.9 del design). *Consiglio di Claude:* un sottodominio solo per gli invii (per esempio `invii.<dominio>`), così la reputazione delle email non tocca il sito del CRM.
2. **Creare l'account Amazon Web Services** e attivare **Amazon SES in una regione UE** (Milano o Francoforte). Poi chiedere ad Amazon di uscire dalla "sandbox", cioè di poter scrivere a chiunque: la risposta arriva di solito in 1–3 giorni lavorativi. Costo: circa 0,10 $ ogni 1.000 email.
3. **Impostare il dominio**: i record DNS che Amazon indica (SPF, DKIM, DMARC). Gmail e Yahoo li richiedono a chi manda molte email.
4. **Mettere il CRM online in fase A** (`docs/messa-online.md`): i link di clic e disiscrizione, e le notifiche di Amazon su rimbalzi e segnalazioni di spam, devono raggiungere un indirizzo pubblico.

**Cosa costruisce la tappa 4:**
- invio tramite Amazon SES dal processo in background;
- ricezione delle notifiche di consegna, rimbalzo e spam;
- in locale e nei test, una **casella finta** che raccoglie le email senza mandarle, con un interruttore per passare all'invio vero.

**Prova finale:** una campagna di prova mandata a caselle di Simone (Gmail, Outlook, iCloud) arriva in "Posta in arrivo" e non nello spam, si vede bene su computer e telefono, e clic e disiscrizione funzionano.

Finché non c'è la fase B (`docs/messa-online.md`), sul CRM online si usano **solo dati di prova**. Le email vere si mandano solo a indirizzi di Simone o di persone che hanno accettato di fare da prova.

## 9. Vincoli

Restano tutti i vincoli del design (§6.3) e delle tappe 1 e 2:
- ogni tabella con dati di un'attività ha `account_id` e regole del database (RLS);
- le richieste degli utenti passano dai permessi dell'utente;
- test automatici per la logica e per i percorsi critici;
- italiano ovunque, euro, ora di Roma;
- elenchi e filtri sotto 1 secondo con 25.000 contatti;
- operazioni di massa annullabili.

In più:
- **Invii e automazioni nel processo in background** (coda su PostgreSQL, come da design): un riavvio non perde né raddoppia invii o passi.
- **Test della separazione** anche sulle tabelle nuove (liste, email, automazioni, report, ruoli).
- **Test sui permessi**: per ogni ruolo pronto, un test che prova almeno un'azione permessa e una vietata, sia dall'interfaccia sia direttamente sul server.

## 10. Lasciato a chi costruisce

- Come si salvano lo schema delle automazioni, la definizione dei report e la disposizione delle dashboard (purché i report usino la stessa descrizione strutturata dei filtri, così l'IA della tappa 9 potrà crearli, §5.13 del design).
- Quale libreria per i grafici, per il trascinamento dei blocchi e della dashboard, e per generare HTML di email compatibile con i programmi di posta.
- Come rappresentare i permessi nel database e nel codice, nei limiti del §4.3.
- I colori di errore e avviso, le icone, le animazioni (poche, e rispettando chi le disattiva).
- I testi esatti delle schermate, nello stile già usato: frasi semplici, verbi chiari, niente gergo tecnico.

## 11. Scelte di Claude da controllare

1. Il ruolo **Collaboratore** resta come ruolo pronto, per non cambiare niente a chi lo ha già.
2. La **barra "Cerca o scrivi un'azione"** e il menu restringibile a sole icone.
3. **Colori e carattere** di Studio (tabella §3.2).
4. Chi **esce** da un segmento **resta** nella lista collegata.
5. La **newsletter a cadenza fissa** parte solo se approvata; la bozza parte dall'ultima uscita.
6. Anche le email "premio sbloccato" seguono il **consenso** alle email promozionali.
7. **Tetto** di 3 email promozionali a persona alla settimana e **fascia oraria** 8–21, modificabili.
8. Campo **"Fatturato annuo"** per le aziende; per i privati il valore è lo **speso**.
9. **Mappa dell'Italia** tra i grafici; un report si apre in meno di **2 secondi**.
10. Un permesso a parte per **inviare o accendere** campagne e automazioni (§4.2).
11. **Consenso generale più iscrizione alla lista**: gli invii a un segmento controllano solo il consenso generale (§5.2).
12. **Doppio consenso** per chi si iscrive a una lista dal modulo del sito (§5.2).
13. Un **sottodominio dedicato agli invii** e Amazon SES in una regione UE (§8.1).
