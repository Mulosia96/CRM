# Nuove richieste di Simone (2026-11-30): piano a tappe

> **Stato:** approvato da Simone il 2026-11-30, con le scelte segnate sotto. Il nome del CRM si sceglie più avanti.
>
> Simone ha mandato 16 punti il 2026-11-30, dopo la tappa 9. Questo documento li ordina in tappe, dice cosa c'è già nel CRM e cosa manca, e raccoglie le scelte da confermare. Come sempre, ogni tappa avrà il suo piano dettagliato, scritto quando si comincia.

## In breve

| Tappa | Cosa | Punti | Grandezza |
|---|---|---|---|
| **10. Riordino e collegamenti** | impostazioni al loro posto, P.IVA obbligatoria, segmenti più semplici, fasi del lead, sezione Prodotti, sezione Attività del team, collegamenti tra le parti | 1, 2, 7, 8, 12, 13, 14 | media |
| **11. Campagne e automazioni facili** | campagna in 5 passi chiari; automazioni con un diagramma a blocchi trascinabili | 10, 11 | grande |
| **12. Report a 360°** | report pronti e a parole per tutte le parti (aziende, ordini, fedeltà, email, liste, eventi, attività, contratti) | 9 | media |
| **13. Moduli e landing page** | costruttore a trascinamento da pagina bianca, modelli, pubblicazione con un link, collegati a liste e automazioni | 5 | grande |
| **14. Contratti** | contratti con file, date, scadenze, rinnovi e avvisi | 6 | piccola |
| **15. Analisi SEO** | analisi dei siti (tuoi e dei clienti) con problemi e consigli | 3 | media |
| **16. Social** | calendario dei post e pubblicazione su Facebook e Instagram, poi altri social | 4 | molto grande, con costi e permessi esterni |

**Ordine proposto:** prima quello che rende il CRM più semplice e coerente (10 e 11), perché oggi è la cosa che un cliente nota subito. Poi i report (12), che usano tutte le parti nuove. Poi moduli e landing (13) e contratti (14). SEO (15) e social (16) per ultimi: dipendono da servizi esterni, e i social richiedono il dominio, il CRM online e l'approvazione di Meta.

---

## Tappa 10 — Riordino e collegamenti

### Punto 14: Impostazioni solo per le cose generali
Oggi in **Impostazioni** ci sono anche cose di una parte sola. Proposta:

| Oggi in Impostazioni | Va in |
|---|---|
| Stile delle email | **Email e campagne → Stile** |
| Occasioni (calendario delle date commerciali) | **Eventi → Occasioni** |
| Regole della fedeltà | **Fedeltà → Regole** |
| Vendite (pipeline, fasi, numerazione dei preventivi) | **Trattative → Impostazioni** |
| Moduli per il sito | **Moduli e landing** (tappa 13; fino ad allora sotto **Contatti → Moduli**) |

Restano in Impostazioni: dati dell'attività, utenti, ruoli, parti del CRM, campi personalizzati, etichette, siti collegati, assistente IA, abbonamento, registro delle attività, esporta tutto. I vecchi indirizzi portano a quelli nuovi, e la ricerca Ctrl+K trova tutto come prima.

### Punto 8: P.IVA obbligatoria per le aziende
La P.IVA diventa obbligatoria quando si crea o modifica un'azienda, con il controllo che sia valida (11 cifre italiane, con la cifra di controllo). Per le aziende **estere** si sceglie il Paese e vale la partita IVA di quel Paese. Le aziende già presenti senza P.IVA restano, con un avviso "manca la P.IVA" e un filtro per trovarle. Nell'import, una riga di azienda senza P.IVA va negli errori da correggere.

### Punto 13: Segmenti
- Nei segmenti **fissi** si aggiungono persone o aziende **già presenti**, cercandole per nome, email, telefono o P.IVA (con la scelta multipla). Il pulsante "Nuovo contatto" dentro un segmento sparisce: dal segmento non si crea niente.
- **Segmenti dai dati**: una pagina "Crea un segmento" con punti di partenza pronti, costruiti sui dati veri dell'account (per esempio "non comprano da 90 giorni", "hanno speso più di X", "iscritti alla tessera senza acquisti", "hanno aperto l'ultima campagna", "aziende di una provincia", "lead SQL senza trattativa"). Si sceglie, si vede quante persone ci sono, si cambiano i numeri e si salva. I gruppi proposti dall'assistente (tappa 9) restano come aiuto in più.

### Punto 7: Fasi del lead
Un campo **Fase** su persone e aziende, con le fasi standard: **Iscritto**, **Lead**, **MQL** (interessato secondo il marketing), **SQL** (pronto per la vendita), **Opportunità**, **Cliente**, **Cliente fedele**, **Altro**. Proposta:
- la fase si vede nella scheda, negli elenchi, nei filtri, nei segmenti e nei report;
- si cambia a mano, e **da sola solo in avanti** con regole semplici, accese dall'inizio (scelta 3B; si spengono in Contatti → Fasi): primo ordine → Cliente; trattativa aperta → Opportunità; iscrizione da un modulo → Lead;
- ogni cambio di fase va nella cronologia, così si vede quando è passato da Lead a Cliente.
Il nome delle fasi resta in inglese dove è d'uso (MQL, SQL), con una spiegazione accanto.

### Punto 1: Sezione Prodotti
Oggi c'è il **Catalogo** dentro Trattative (prodotti e servizi con prezzo, IVA e unità, usati nei preventivi). Diventa una sezione **Prodotti** del menu, per tutti i piani:
- nome, codice, categoria, descrizione, foto, prezzo di vendita, IVA, unità, attivo o no; costo d'acquisto (per il margine) e prezzi diversi per listino (per esempio privati e aziende) solo nel Pro (scelta 4B);
- usati nei preventivi (come oggi) e anche negli **ordini**, così i report dicono quali prodotti vendono di più;
- import ed export da Excel.

### Punto 2: Attività del team
Oggi ci sono i **promemoria** (nella parte Vendite), già assegnabili a una persona. Restano come sono (scelta 5B); in più c'è una sezione nuova **Attività** per tutti:
- titolo, descrizione, assegnata a, scadenza, priorità, stato (da fare, in corso, fatta), collegata a una persona, azienda, trattativa, contratto o campagna;
- vista a elenco e a colonne (da fare / in corso / fatta), "le mie attività" in Inizio, avviso a chi la riceve e alla scadenza;
- le automazioni possono creare un'attività ("quando un lead diventa SQL, crea un'attività per Mario: chiamarlo entro 2 giorni").

### Punto 12: Tutto collegato
Un elenco di collegamenti che oggi mancano, da fare in questa tappa e nella 11:
- **Liste ↔ automazioni**: "quando qualcuno entra in questa lista" come partenza; "aggiungi o togli da una lista" come passo.
- **Liste ↔ eventi**: invitati di un evento da una lista o da un segmento; chi partecipa entra in una lista.
- **Moduli → liste, fasi, automazioni, attività** (tappa 13).
- **Ordini e prodotti → fasi e segmenti** (primo ordine = Cliente; "ha comprato il prodotto X").
- Ogni scheda (persona, azienda, lista, evento, campagna, automazione) ha una sezione **"Collegato a"** con link alle altre cose, e dove una cosa si usa altrove il CRM lo dice prima di cancellarla.

---

## Tappa 11 — Campagne e automazioni facili

### Punto 10: Nuova campagna
Una creazione **in 5 passi**, sempre visibili in alto, con avanti e indietro, e la bozza salvata a ogni passo:
1. **Cosa**: nome e tipo (promozione, newsletter, invito a un evento, auguri), con un esempio per ognuno.
2. **A chi**: liste e segmenti con il numero di persone che riceveranno davvero (con il consenso) e chi viene escluso e perché.
3. **Contenuto**: modello o pagina bianca, l'editor a blocchi di oggi, oggetto e anteprima su telefono e computer; "Fatti aiutare" per la bozza.
4. **Quando**: subito o data e ora, con il consiglio sull'orario.
5. **Controllo e invio**: un riepilogo in parole semplici con tutto quello che manca segnato in rosso, la prova a te stesso, poi Invia.
Le pagine di oggi (modifica, destinatari, riepilogo) diventano questi passi. Le campagne già fatte non cambiano.

### Punto 11: Automazioni a diagramma
Un editor a **diagramma**, come quello di HubSpot:
- in alto la **partenza** (entra in una lista, compila un modulo, primo ordine, compleanno, cambia fase, data di un evento, a mano…), poi i blocchi uno sotto l'altro con le frecce;
- blocchi da trascinare o da aggiungere con il "+" tra due blocchi: **email**, **attesa**, **se… allora** (due rami), **aggiungi/togli da lista**, **cambia fase**, **aggiungi etichetta**, **crea attività**, **avvisa un collega**, **fine**;
- ogni blocco si apre a destra con le sue impostazioni; i blocchi con un errore sono segnati;
- su telefono il diagramma si legge dall'alto in basso e si modifica con il "+".
Le automazioni di oggi si aprono nel nuovo editor senza perdere niente (stessi passi, mostrati a diagramma). Il motore che le fa girare resta lo stesso, con i blocchi nuovi in più.

---

## Tappa 12 — Report a 360°

Oggi i report hanno già le fonti persone, aziende, ordini, righe d'ordine, fedeltà, email, automazioni, liste, trattative e preventivi, e 5 dashboard pronte. Mancano:
- **dashboard pronte** per aziende, prodotti, email (consegnate, aperte, clic, disiscrizioni, per campagna e nel tempo), liste (crescita, iscrizioni e uscite), eventi, fasi del lead (quanti passano da una fase all'altra e in quanto tempo), attività del team, contratti;
- **fonti nuove**: eventi, attività, contratti, fasi, moduli e landing (visite e invii);
- una pagina **"Report pronti"** con tutti i modelli divisi per parte, che si aprono già riempiti con i dati dell'account;
- il **report a parole** (tappa 9) funziona su tutte le fonti.

---

## Tappa 13 — Moduli e landing page

- Un **costruttore a trascinamento** che parte da una **pagina bianca**: sezioni e blocchi (titolo, testo, immagine, pulsante, video, colonne, modulo, conto alla rovescia, recensioni, spazio, piè di pagina) da trascinare, con lo stile dell'attività (logo, colori, caratteri). Anteprima su telefono e computer.
- **Modulo** come blocco o da solo: campi del CRM e personalizzati, consensi obbligatori dove servono, doppia conferma per le email promozionali, anti-spam.
- **Modelli**: alcuni pronti (raccolta contatti, iscrizione newsletter, iscrizione a un evento, richiesta di preventivo, promozione) e "salva come modello" per i propri.
- **Pubblicazione** con un link (`<dominio>/p/<nome>`) da mettere in una campagna, sui social o in un QR code; oppure il modulo da incorporare nel proprio sito, come i moduli di oggi.
- **Cosa succede dopo l'invio**: entra in una lista, prende una fase e un'etichetta, parte un'automazione, si crea un'attività, si manda un'email di ringraziamento.
- **Risultati**: visite, invii, percentuale.
I moduli per il sito di oggi diventano moduli di questa sezione. Serve il **dominio** per i link pubblici veri.

---

## Tappa 14 — Contratti

- Contratto con: cliente (persona o azienda), titolo, tipo, valore (una volta, al mese, all'anno), data di firma, inizio, fine, durata, **rinnovo tacito** e preavviso di disdetta, responsabile, stato (bozza, attivo, in scadenza, scaduto, disdetto, rinnovato), note e **file allegati** (PDF firmato).
- **Avvisi** al responsabile prima della scadenza e prima del termine per la disdetta (per esempio 60 e 30 giorni), con un'attività creata da sola.
- Elenco con filtri "in scadenza nei prossimi 90 giorni", calendario delle scadenze, valore totale dei contratti attivi.
- Collegati a trattative (una trattativa vinta può diventare un contratto) e a preventivi.
- I file stanno nello spazio di Supabase, separati per attività e visibili solo a chi ha il permesso **Contratti**.

---

## Tappa 15 — Analisi SEO

- Si inserisce un sito (il proprio o di un cliente) e il CRM lo analizza: titolo e descrizione delle pagine, titoli H1, immagini senza testo alternativo, link rotti, velocità e Core Web Vitals (con Google PageSpeed, gratis con una chiave), versione per telefono, HTTPS, `sitemap.xml` e `robots.txt`, dati strutturati, pagine duplicate.
- Un **punteggio** e un elenco di **problemi in ordine di importanza**, ognuno con una spiegazione semplice e come si risolve.
- Analisi ripetuta ogni mese con il confronto (migliorato o peggiorato) e un report in PDF da mandare al cliente.
- Collegata all'azienda: il sito di un'azienda si analizza dalla sua scheda (utile anche per trovare clienti per i siti di Simone).
Si parte dall'analisi già fatta per il sito di Simone (`analisi.html` e la funzione `/api/analizza`).
Il posizionamento sulle parole chiave (in che posizione si è su Google) richiede servizi a pagamento: rimandato.

---

## Tappa 16 — Social

È la parte più difficile, per motivi esterni al CRM:
- **Meta** (Facebook e Instagram) chiede un'app verificata, la verifica dell'attività di Simone, l'informativa privacy pubblica sul dominio e una revisione dei permessi (di solito alcune settimane). Instagram pubblica solo per account Business o Creator collegati a una pagina Facebook.
- **LinkedIn** dà il permesso di pubblicare per le pagine aziendali solo dopo una richiesta di accesso ai prodotti per sviluppatori.
- **TikTok** e **YouTube** hanno revisioni separate.

Proposta in due passi:
1. **Calendario dei post** dentro il CRM: si scrivono i post (testo, foto, video), si programmano e si vedono in un calendario; l'assistente aiuta a scriverli. Il giorno giusto il CRM manda un promemoria con il testo pronto da copiare. Funziona subito, senza permessi.
2. **Pubblicazione diretta** su Facebook e Instagram, poi LinkedIn, quando il CRM è online con il dominio e l'app Meta è approvata. Con le statistiche dei post (persone raggiunte, interazioni).
La gestione dei messaggi e dei commenti dal CRM è rimandata.

---

## Scelte confermate (Simone, 2026-11-30)

1. **Ordine delle tappe** come in tabella (10 → 16). *(1A)*
2. **P.IVA obbligatoria per le aziende italiane ed estere** (con il Paese); le aziende già salvate senza P.IVA restano, con un avviso. *(2A)*
3. **Fasi del lead**: le 8 fasi proposte, con i **passaggi automatici già accesi** (si possono spegnere uno per uno). *(3B)*
4. **Prodotti per tutti i piani**, ma **costo d'acquisto e listini solo nel Pro**. *(4B)*
5. **Attività e promemoria restano separati**: le attività sono una sezione nuova, i promemoria delle trattative restano come oggi. *(5B)*
6. **Social in due passi**: prima il calendario, poi la pubblicazione diretta quando ci sono dominio e approvazione di Meta. *(6A)*
7. **SEO senza posizionamento sulle parole chiave** (niente servizi a pagamento). *(7A)*
8. **Piani: si decide parte per parte quando Simone fissa i prezzi.** Fino ad allora le parti nuove sono in tutti i piani, tranne costo d'acquisto e listini (scelta 4). *(8C)*

---

## Punto 15: nomi per il CRM

Corti, facili da dire in italiano e in inglese. **Da controllare prima di sceglierne uno**: dominio `.it` e `.com` libero, nessun marchio uguale registrato (UIBM ed EUIPO) e nessun software con lo stesso nome.

| Nome | Perché |
|---|---|
| **Klyent** | "cliente" in chiave digitale, si capisce subito cosa fa |
| **Fidelio** | fedeltà, uno dei punti forti del CRM; suona italiano |
| **Bottega** (o **Bottega Cloud**) | il negozio italiano, caldo e vicino ai clienti target |
| **Nodo** | tutto collegato (punto 12); corto, adatto a un logo |
| **Orbita** | i clienti che girano intorno all'attività; moderno |
| **Relio** | da "relazione"; corto e internazionale |
| **Vicino** | il CRM delle attività di quartiere; molto italiano |
| **Klara** | chiaro e semplice (l'anti-HubSpot); nome di persona, facile da ricordare |
| **Tessera** | legato alla fedeltà; immediato per i negozi |
| **Ancora** | i clienti che tornano ("ancora") e l'àncora che li tiene; doppio senso |

I miei preferiti: **Nodo**, **Klyent** e **Fidelio**.

---

## Punto 16: altri suggerimenti

1. **Prima vendere, poi allargare.** Con 8–10 ore a settimana queste 7 tappe sono molti mesi di lavoro. Consiglio di fare la tappa 10 e la 11 (rendono il CRM chiaro, cosa che un cliente nota subito), poi metterlo online e mostrarlo ai primi 3 clienti, e decidere il resto in base a cosa chiedono.
2. **Prenotazioni e appuntamenti**: un calendario con link per prenotare (utile a parrucchieri, centri estetici, studi), collegato a contatti e promemoria. Molto richiesto dalle piccole attività.
3. **Richiesta di recensioni Google** dopo un ordine o un appuntamento, con un'email o un QR code: porta clienti nuovi e costa poco.
4. **WhatsApp Business** per avvisi e conferme (a pagamento per messaggio, da valutare più avanti).
5. **App sul telefono** (installabile dal browser, senza store) per la cassa fedeltà e le attività in giro.
6. **Punteggio dei lead**: punti per aperture, clic, visite alle landing e ordini, che fanno passare da sola la fase (con il punto 7).
7. **Import da HubSpot, Excel di altri CRM e Google Contatti** in un clic, per chi cambia CRM.
8. **Primi passi guidati** per un cliente nuovo: una lista "importa i contatti, crea la prima lista, manda la prima campagna" con il progresso.
