# Tappa 14 — Contratti: piano di sviluppo

> **Stato (2026-12-06):** proposta generale approvata da Simone il 2026-11-30 ([nuove richieste](2026-11-30-nuove-richieste.md) §Tappa 14). Questo è il piano dettagliato. Scelte confermate da Simone il 2026-12-06: 1A, 2B, 3A, 4B, 5A, 6A, 7A, 8C.

**Goal:** chi vende servizi che durano (manutenzioni, abbonamenti, assistenza, affitti, consulenze) tiene nel CRM i contratti dei clienti: quanto valgono, quando scadono, se si rinnovano da soli e quando va mandata la disdetta. Il CRM avvisa per tempo il responsabile, così nessun contratto scade o si rinnova senza che qualcuno l'abbia deciso. Il PDF firmato sta insieme al contratto.

**Cosa c'è già oggi** (e non si rifà da capo):
- persone e aziende, trattative (con "vinta" e la data) e preventivi in PDF (tappa 7, modulo "Trattative e preventivi");
- le attività del team e i promemoria (tappa 10), le notifiche nel CRM, l'email del mattino alle 8 (`src/features/sales/morning.ts`);
- il lavoro quotidiano del worker (`runDaily`), i limiti dei piani (`checkLimit`), la sola lettura;
- lo spazio file di Supabase, già usato per le immagini delle email e dei prodotti (pubbliche);
- "Collegato a" (tappa 10), i report con le fonti e i modelli pronti (tappa 12), la ricerca Ctrl+K.

**Architecture:** stesse fondamenta delle tappe 1–13. Tabelle nuove `contracts` (cliente, valore, date, rinnovo, preavviso, responsabile, stato), `contract_files` (allegati) e `contract_events` (storia: creato, rinnovato, disdetto, avvisi mandati). I file stanno in un **bucket privato** di Supabase, con il percorso che comincia dall'account e link firmati che durano pochi minuti, dati solo a chi ha il permesso. Lo stato "in scadenza / scaduto / rinnovato" e gli avvisi li calcola il lavoro del mattino del worker, una volta al giorno all'ora italiana. Permessi: gli stessi delle trattative, area `sales` (scelta 2B).

## Global Constraints

Valgono tutti quelli delle tappe 1–13. In più:

- **I file sono privati.** Mai un link pubblico a un contratto: solo link firmati e brevi, dopo il controllo del permesso; un'altra attività non li vede nemmeno conoscendo il percorso.
- **Le date sono italiane.** Scadenze, preavvisi e avvisi si contano in giorni di calendario all'ora di Roma; un contratto che finisce il 31 finisce alla fine del 31.
- **Niente si rinnova senza traccia.** Ogni rinnovo, disdetta o cambio di stato resta nella storia del contratto e nella cronologia del cliente.
- **Gli avvisi arrivano una volta sola**, anche se il worker riparte, e non arrivano per i contratti disdetti o in bozza.

## Task

### Task 1: Il contratto

- Campi: cliente (persona o azienda), titolo, tipo (scelto da un elenco che l'attività può allargare: manutenzione, assistenza, abbonamento, affitto, consulenza, altro), valore e ogni quanto (una volta, al mese, all'anno), data di firma, inizio, fine o durata in mesi, rinnovo tacito sì/no e di quanto si rinnova, preavviso di disdetta in giorni, responsabile, note.
- Stato: bozza, attivo, in scadenza, scaduto, disdetto, rinnovato. "In scadenza" e "scaduto" li mette il CRM da solo; "disdetto" e "rinnovato" anche a mano.
- Il valore annuo e il valore totale si calcolano da soli (per esempio 50 € al mese per 24 mesi = 600 € l'anno, 1.200 € in tutto).
- Scheda del contratto con la storia, gli allegati, "Collegato a" (cliente, trattativa, preventivo).

### Task 2: Allegati

- Si caricano il PDF firmato e altri documenti (scelta 6), trascinandoli o scegliendoli; si scaricano e si eliminano.
- Bucket privato `contracts`, percorso `<account>/<contratto>/<file>`; link firmati di 5 minuti.
- Eliminando un contratto si eliminano i suoi file; il backup e l'eliminazione dell'account li comprendono.

### Task 3: Scadenze, rinnovi e avvisi

- Ogni mattina il CRM guarda i contratti attivi:
  - prima della fine (scelta 5) avvisa il responsabile;
  - prima del termine per la disdetta avvisa il responsabile, perché dopo quella data il contratto si rinnova da solo;
  - a ogni avviso crea un'attività per il responsabile, con la scadenza giusta e il link al contratto.
- Il giorno dopo la fine diventa "scaduto"; con il rinnovo tacito e senza disdetta il CRM non rinnova da solo (scelta 4B): l'avviso dice "si rinnova da solo se non lo disdici" e il rinnovo si registra con un clic.
- "Disdici" registra la data e il motivo; "Rinnova" sposta le date di un periodo e tiene la storia.
- L'email del mattino delle 8 aggiunge "Contratti da guardare" a chi ne ha.

### Task 4: Elenco, filtri e calendario

- `/contratti` (menu Vendite): elenco con stato, cliente, valore annuo, fine, responsabile; filtri "in scadenza nei prossimi 30/60/90 giorni", per stato, tipo, responsabile.
- In alto: valore annuo dei contratti attivi, quanti scadono nei prossimi 90 giorni, quanti si rinnovano da soli.
- Calendario delle scadenze e dei termini di disdetta, mese per mese, con la tastiera.
- Esportazione in CSV per chi ha il permesso.

### Task 5: Da trattativa e preventivo

- Su una trattativa vinta, "Crea contratto" (scelta 7) con cliente, valore e preventivo già compilati.
- Nella scheda della persona e dell'azienda, la sezione "Contratti".

### Task 6: Report, automazioni e collegamenti

- Fonte "Contratti" nei report (valore annuo, per tipo, per responsabile, scadenze per mese, rinnovati e disdetti) e un modello pronto "Contratti".
- Partenza di automazione "Un contratto sta per scadere" (giorni prima, tipo), per mandare per esempio un'email al cliente.
- "Collegato a", avviso prima di eliminare un cliente con contratti attivi, ricerca Ctrl+K ("Nuovo contratto", i contratti per titolo e cliente).

### Task 7: Permessi, piani, menu, guida

- Permessi delle trattative (area `sales`, scelta 2B): chi vede le trattative vede i contratti, chi le modifica modifica anche i contratti.
- Modulo "Contratti" nelle impostazioni (acceso di base per chi vende alle aziende, come le trattative); limiti dei piani come la scelta 8.
- Guida `docs/guida/contratti.md`.

### Task 8: Prove e chiusura

- Integrazione: date e preavvisi all'ora di Roma (fine mese, anni bisestili), rinnovo tacito, avvisi una volta sola anche con il worker riavviato, file privati e separati tra account, permessi, sola lettura, limiti del piano.
- Unit: calcolo di valore annuo e totale, prossima scadenza, termine di disdetta.
- e2e: un contratto dalla trattativa vinta, con il PDF caricato, che arriva in scadenza e si rinnova; calendario con la tastiera.
- `a11y` a 0 problemi su elenco, scheda e calendario, nei due temi.
- Aggiornare `PROGETTO.md`, `STATO.md`, `CLAUDE.md`; aprire la PR.

## Scelte (confermate il 2026-12-06: 1A, 2B, 3A, 4B, 5A, 6A, 7A, 8C)

1. **Dove stanno.** A: un modulo "Contratti" a sé nel menu Vendite, acceso di base per chi vende alle aziende e spegnibile. B: dentro il modulo "Trattative e preventivi".
2. **Permessi.** A: una parte nuova "Contratti" nei ruoli (si può dare a chi non vede le trattative, per esempio all'amministrazione). B: gli stessi permessi delle trattative.
3. **Valore.** A: un importo con la frequenza (una volta, al mese, all'anno). B: righe di prodotti come nei preventivi.
4. **Rinnovo tacito.** A: alla fine, se nessuno l'ha disdetto, il CRM lo rinnova da solo e lo scrive nella storia. B: il CRM avvisa soltanto e il rinnovo si fa con un clic.
5. **Avvisi.** A: 60 e 30 giorni prima della fine e 15 giorni prima del termine per la disdetta, modificabili per ogni contratto, con un'attività e l'email del mattino. B: solo un'attività, 30 giorni prima.
6. **Allegati.** A: PDF e immagini, fino a 10 MB l'uno e 10 file per contratto. B: un solo PDF per contratto.
7. **Da trattativa.** A: su una trattativa vinta compare "Crea contratto", già compilato. B: il contratto si crea da solo quando la trattativa è vinta.
8. **Piani.** A: contratti in tutti i piani, senza limiti. B: solo nel Pro. C: nel Base fino a 10 contratti attivi, nel Pro senza limite.

Consiglio di Claude era: 1A, 2A, 3A, 4A, 5A, 6A, 7A, 8C. Simone ha scelto 2B e 4B.

## Rimandato

- Firma elettronica dentro il CRM (servizi a pagamento come quelli qualificati eIDAS): non richiesta.
- Fatture ricorrenti generate dai contratti: con la fatturazione elettronica, rimandata.
- Modelli di contratto da riempire e stampare: se servirà, dopo.
