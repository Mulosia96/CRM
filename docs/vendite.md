# Trattative, preventivi e promemoria

Guida per chi usa il CRM. È anche la base delle risposte dell'aiuto IA (tappa 9).

## Cosa sono

- Una **trattativa** è una vendita da seguire passo passo: "Sito nuovo per Rossi Srl, 4.000 €". Passa da una fase all'altra (Primo contatto, Preventivo inviato, Vinta…) finché è vinta o persa.
- Un **preventivo** è l'offerta con le righe, i prezzi e l'IVA, in PDF. Si manda per email o si consegna a mano.
- I **prodotti** (menu **Prodotti**) tengono quello che vendi, con prezzo e IVA, per scrivere un preventivo in pochi clic.
- Un **promemoria** è una cosa da fare in un giorno: richiamare, mandare un preventivo, ripassare.

La parte "Trattative e preventivi" si accende in **Impostazioni → Parti del CRM**. È accesa da sola per chi vende ad aziende o a tutti, spenta per chi vende solo a persone. Nel menu compaiono **Trattative** (con Preventivi), **Prodotti** e **Promemoria**.

## Trattative

- **Nuova trattativa**: titolo, valore, persona o azienda, chi la segue e la data in cui pensi di chiuderla.
- La pagina **Trattative** le mostra a colonne, una per fase: trascina una scheda per spostarla, oppure usa "Sposta in…" dal menu della scheda (anche da tastiera). Sopra ogni colonna c'è quante sono e quanto valgono.
- Con **Tabella** le vedi in righe, con filtri per chi le segue, data di chiusura e testo; da lì **Scarica in Excel** (serve il permesso "Esportare").
- Quando una trattativa è **persa**, il CRM chiede il motivo: Prezzo troppo alto, Ha scelto un concorrente, Non risponde più, Rimandato a più avanti, Non era quello che cercava.
- Ogni passo finisce nella storia della trattativa e in quella della persona o dell'azienda.

### Percorsi e fasi

In **Trattative → Percorsi di vendita** cambi le fasi (nome, ordine, probabilità di chiudere) e puoi creare altri percorsi, per esempio uno per i clienti nuovi e uno per i rinnovi. Al massimo 10 percorsi e 12 fasi per percorso. Una fase con trattative dentro si toglie solo dopo averle spostate.

## Prodotti

Da **Prodotti**: nome, codice, categoria, unità (ore, pezzi…), prezzo senza IVA e aliquota (22, 10, 5, 4 % oppure esente). Un prodotto già usato in un preventivo non si elimina: si archivia e resta nei preventivi già fatti. Con il piano Pro, i **listini** danno prezzi diversi a un'azienda. Tutto nella guida Prodotti.

## Preventivi

1. **Nuovo preventivo** da una trattativa, da una persona, da un'azienda o da **Trattative → Preventivi**.
2. Aggiungi le righe con **Aggiungi un prodotto** o scrivendole a mano. Per ogni riga: quantità, prezzo, sconto e IVA. In fondo puoi mettere uno sconto su tutto. I totali si aggiornano mentre scrivi.
3. Scrivi titolo, note e condizioni. La validità parte da quella scelta nei **Dati dell'attività** (30 giorni se non la cambi).
4. **Anteprima PDF** mostra il preventivo come lo vedrà il cliente.
5. **Invia al cliente** lo manda per email con il PDF allegato, oppure **Consegnato a mano** se l'hai dato di persona.

Nel PDF ci sono il logo e il colore scelti in **Email e campagne → Stile delle email** e i dati di **Impostazioni → Dati dell'attività** (ragione sociale, partita IVA, indirizzo, IBAN). Compilali prima del primo preventivo.

### Numero e versioni

- Il numero arriva quando il preventivo viene dato al cliente (per esempio `2027-004`), non prima: così i numeri non hanno buchi. Ricomincia ogni anno.
- Un preventivo dato non si cambia più. Per correggerlo usa **Nuova versione**: stesso numero con `v2`, e la versione di prima diventa "Sostituito".
- **Annulla il preventivo** lo toglie di mezzo, ma il numero resta. Una bozza invece si elimina.

### Le risposte del cliente

- **Il cliente ha accettato** o **Il cliente ha rifiutato**. Se la trattativa è ancora aperta, il CRM propone di segnarla come vinta.
- Il giorno dopo la data di validità, un preventivo senza risposta diventa **Scaduto**. Si può ancora segnare come accettato.
- Se il cliente apre l'email, nella storia compare "Ha aperto il preventivo".

### L'email del preventivo

- Parte dall'indirizzo del CRM e chi risponde scrive all'email dell'attività.
- È un'email di servizio: arriva anche a chi non ha dato il consenso alle email promozionali, perché il preventivo l'ha chiesto lui. Non arriva mai a chi è bloccato o il cui indirizzo non funziona.
- Al massimo 50 preventivi per email al giorno per attività.

## Promemoria

- Si creano dalla pagina **Promemoria** o dalla scheda di una persona, un'azienda o una trattativa: cosa fare, giorno, ora (se serve) e a chi.
- **Fatto** lo chiude, **Domani** lo sposta al giorno dopo.
- I promemoria di oggi e quelli in ritardo sono in **Inizio**, nel riquadro "Da fare oggi".
- Un promemoria lo vedono chi l'ha creato, chi deve farlo e chi può vedere la cosa collegata.

### L'avviso del mattino

Alle 8 il CRM manda a ognuno un'email con i promemoria del giorno. Nei giorni senza promemoria non arriva niente. Si spegne dalla pagina **Promemoria**, con "Email del mattino".

## Automazioni per le vendite

Con le trattative accese, le automazioni hanno due partenze e un passo in più:

- **Preventivo senza risposta**: parte quando un preventivo è stato inviato da N giorni e il cliente non ha ancora risposto. Se nel frattempo risponde, la persona esce.
- **Trattativa ferma**: parte quando una trattativa è nella stessa fase da N giorni. Se si sposta, esce.
- **Crea un promemoria**: per chi segue la trattativa, per il titolare o per un collega, tra 0 e 90 giorni.

Il modello pronto "Promemoria per un preventivo senza risposta" dopo 7 giorni manda un'email gentile al cliente e crea un promemoria per chi segue la trattativa.

## Report

- In **Report → Nuovo report** ci sono **Trattative**, **Preventivi** e **Righe dei preventivi**, con misure pronte: valore aperto, valore pesato (valore per probabilità della fase), valore vinto, tasso di vittoria, tempo medio per chiudere, percentuale di preventivi accettati.
- La dashboard pronta **Trattative** mette insieme i numeri principali, il valore per fase, le vinte per mese e i motivi di perdita.
- In **Inizio** c'è il numero "Trattative aperte".

## Chi può fare cosa

Nei **Ruoli e permessi** la riga è "Trattative e preventivi":

- **Vedere**: apre trattative e preventivi.
- **Creare e modificare**: crea e sposta trattative, prepara i preventivi, segna le risposte del cliente. I prodotti hanno un permesso a parte, **Prodotti**.
- **Cancellare**: elimina trattative e bozze di preventivo.
- **Esportare**: scarica le trattative in Excel.
- **Inviare o accendere**: dà il preventivo al cliente, per email o a mano. Chi ha solo "Creare e modificare" prepara la bozza e un collega la manda.

Percorsi e fasi si cambiano con il permesso "Impostazioni: Creare e modificare".

## Cosa ancora non c'è

- L'accettazione online del preventivo, con un link e la firma.
- Le fatture.
- L'ordine creato da solo quando una trattativa è vinta.

## Limiti

- 10 percorsi, 12 fasi per percorso, 200 righe per preventivo, 200 trattative per colonna sullo schermo (le altre nella tabella).
- 50 preventivi per email al giorno.
