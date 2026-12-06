# Contratti

Guida per chi usa il CRM. Qui tieni i contratti con i clienti (manutenzioni, assistenze, abbonamenti, affitti): il CRM ti avvisa prima che finiscano e prima dell'ultimo giorno per mandare la disdetta.

La parte **Contratti** si accende da **Impostazioni → Parti del CRM**. È accesa da sola per chi vende ad aziende. La vede chi vede le trattative, con gli stessi permessi (vedere, modificare, eliminare, esportare).

## Scrivere un contratto

Da **Contratti → Nuovo contratto**, dalla scheda di una persona o di un'azienda (**Nuovo contratto** nel riquadro Contratti), oppure da una trattativa vinta con **Crea contratto**: in quel caso titolo, cliente, valore e preventivo accettato sono già scritti.

- **Titolo** e **tipo** (Manutenzione, Assistenza, Abbonamento… oppure un tipo tuo).
- **Cliente**: una persona, un'azienda o tutte e due. Serve per un contratto attivo; una bozza può aspettare.
- **Valore** (IVA esclusa) e **ogni quanto**: al mese, all'anno o una volta sola. Il CRM calcola quanto vale all'anno e per tutta la durata.
- **Date**: firmato il, inizia il, durata in mesi (la fine si calcola da sola) oppure la data di fine. Senza fine il contratto non scade.
- **Responsabile**: chi riceve gli avvisi.

Un contratto in **bozza** non è ancora firmato: non manda avvisi e non conta nel limite del piano.

## Rinnovo tacito e disdetta

Se il contratto **si rinnova da solo** quando nessuno lo disdice, spunta **rinnovo tacito** e scrivi:

- il **preavviso** per la disdetta (per esempio 60 giorni prima della fine): il CRM mostra l'**ultimo giorno per la disdetta**;
- quanto dura **ogni rinnovo** (vuoto = come il contratto).

Il CRM **non rinnova mai da solo**. Quando un contratto col rinnovo tacito arriva alla fine, diventa **Da rinnovare** e ti chiede di registrare il rinnovo: sulla scheda premi **Rinnova fino al…** e le date passano al periodo dopo. Lo stesso pulsante serve per rinnovare un contratto scaduto.

**Disdici** segna la disdetta con la data e il motivo: il contratto non manda più avvisi. **Annulla la disdetta** lo riporta attivo.

## Gli avvisi

Ogni mattina, dalle 8, il CRM guarda i contratti attivi e, quando serve:

- **prima della fine** (di solito 60 e 30 giorni prima, li cambi nel contratto);
- **prima dell'ultimo giorno per la disdetta** (di solito 15 giorni prima);
- **alla fine**: un contratto senza rinnovo tacito diventa **Scaduto**; uno col rinnovo tacito chiede di registrare il rinnovo.

Ogni avviso arriva una volta sola: diventa un'**attività** per il responsabile, con scadenza quel giorno, e una riga nell'email **Contratti da guardare** (una sola email al giorno per persona). L'email non arriva a chi ha spento l'email del mattino.

## Elenco, calendario e file

- **Contratti** mostra i totali (valore all'anno dei contratti attivi, quanti finiscono entro 90 giorni, quanti hanno il rinnovo tacito) e l'elenco con i filtri per stato, tipo, responsabile e scadenza. **Excel** scarica l'elenco con gli stessi filtri.
- **Calendario** mostra mese per mese le date di fine e gli ultimi giorni per la disdetta.
- Sulla scheda del contratto puoi aggiungere fino a **10 file** (PDF o immagini, fino a 10 MB l'uno), per esempio il contratto firmato. I file sono privati: si aprono con un link che dura pochi minuti.

## Report e automazioni

- In **Report** c'è la fonte **Contratti** e il modello pronto **Contratti** (valore all'anno per tipo, contratti per mese di fine, motivi delle disdette).
- Un'automazione può partire da **Un contratto sta per finire** (N giorni prima della fine, anche solo per un tipo): per esempio un'email al cliente per proporre il rinnovo.

## Limiti del piano

Il piano **Base** tiene fino a **10 contratti attivi**; il **Pro** non ha limiti. Bozze, scaduti e disdetti non contano.
