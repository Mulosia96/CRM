# Tappa 12 — Report a 360°: piano di sviluppo

> **Stato (2026-12-06):** proposta generale approvata da Simone il 2026-11-30 ([nuove richieste](2026-11-30-nuove-richieste.md) §Tappa 12). Questo è il piano dettagliato. Scelte confermate da Simone il 2026-12-06: 1A, 2B, 3A, 4A, 5A, 6A, 7A, 8A.

**Goal:** ogni parte del CRM ha i suoi numeri già pronti. Chi apre "Report pronti" trova un modello per ogni domanda tipica (come vanno le email? quanti lead diventano clienti e in quanto tempo? chi del team è in ritardo?) già riempito con i propri dati, senza costruire niente.

**Cosa c'è già oggi** (e non si rifà da capo):
- 11 fonti: persone, aziende, ordini, righe d'ordine, fedeltà, email, automazioni, liste, trattative, preventivi, righe dei preventivi (`src/features/reports/catalog.ts`);
- il costruttore di report e le dashboard, con 5 dashboard pronte (trattative, vendite, clienti, fedeltà, campagne) create con un clic (`templates.ts`);
- `runReport` con periodi, divisioni, provincia e regione, esportazione CSV/Excel e grafici PNG;
- il report a parole (tappa 9) con l'IA finta, che conosce le fonti del catalogo;
- i dati che servono per le fonti nuove sono già salvati: eventi e persone dell'evento (`events`, `event_people`), attività (`tasks`), cambi di fase nel registro (`timeline_events` di tipo `stage`, con da→a, dal 2026-11-30), invii dei moduli nel registro (tipo `form`), tipo di campagna (`campaigns.kind`, tappa 11).

**Architecture:** stesse fondamenta delle tappe 1–11. Le fonti nuove sono voci del catalogo (misure, divisioni, filtri) compilate da `compile.ts` dentro `withUserDb`, quindi con RLS e permessi della parte. Nessuna tabella nuova per i numeri: si leggono le tabelle e il registro che ci sono. Le dashboard pronte restano modelli in `templates.ts`, raggruppati per parte.

## Global Constraints

Valgono tutti quelli delle tappe 1–11. In più:

- **Ognuno vede solo quello che può vedere.** Una fonte si usa solo con il permesso di lettura della sua parte (eventi, attività, contatti, siti…); un modello che usa una fonte non permessa non si mostra. Un modulo spento (eventi, campagne, vendite) nasconde i suoi modelli.
- **Niente dati nuovi da raccogliere per avere i numeri.** Dove la storia manca (fasi prima del 2026-11-30) il report lo dice in una riga, non inventa.
- **Le dashboard già create non cambiano.** Le 5 di oggi restano come sono; i modelli nuovi si aggiungono.
- **Velocità:** ogni report pronto si apre in meno di 2 secondi con 100.000 contatti e 1 milione di email (prova con dati finti grandi, come nella tappa 6).

## Task

### Task 1: Fonti nuove

- **Eventi** (`events`): per evento, tipo, data; misure invitati, iscritti, presenti, % di presenza (presenti su iscritti), persone nuove arrivate da un evento.
- **Attività** (`tasks`): per persona del team, stato, priorità, scadenza; misure da fare, fatte, in ritardo, fatte in tempo (%), giorni medi per chiuderle.
- **Fasi** (dal registro `stage`): passaggi da una fase all'altra per mese; misure quanti passano (da→a), tempo tipico tra due fasi (scelta 3), % che arriva a cliente.
- **Moduli** (dal registro `form`): invii per modulo e per mese, persone nuove contro persone già nel CRM. Le visite arrivano con la tappa 13 (scelta 5).
- **Campagne**: la fonte email si divide anche per tipo di campagna (promo, newsletter, evento, auguri, altro) e per campagna singola, con consegnate, aperte, clic, disiscrizioni e lamentele in % sulle consegnate.
- **Prodotti**: venduti, incasso e numero di clienti per prodotto (scelta 7), dalle righe d'ordine e dei preventivi che già esistono.

Ogni fonte nuova ha la sua riga nel catalogo testuale dell'assistente (`catalog-text.ts`).

### Task 2: Dashboard pronte nuove

Sette modelli, ognuno con 4–8 riquadri:

1. **Aziende:** quante per fase, provincia e settore, nuove per mese, le prime 10 per fatturato.
2. **Prodotti:** i più venduti, incasso per mese, prodotti comprati insieme (i 10 abbinamenti più frequenti), clienti per prodotto.
3. **Email:** consegnate, aperte, clic, disiscrizioni per mese e per campagna; confronto per tipo di campagna; il giorno e l'ora con più clic.
4. **Liste:** iscritti per lista, iscrizioni e uscite per mese, crescita netta, da dove arrivano (modulo, import, a mano, evento).
5. **Eventi:** invitati → iscritti → presenti per evento, % di presenza nel tempo, persone nuove portate dagli eventi.
6. **Fasi del lead:** quante persone per fase oggi, il percorso tra le fasi (quanti passano da lead a cliente), tempo tipico tra una fase e l'altra, chi è fermo da più di 30 giorni.
7. **Attività del team:** da fare e in ritardo per persona, fatte per settimana, % in tempo (scelta 4).

Contratti (tappa 14) e landing (tappa 13): vedi scelta 6.

### Task 3: La pagina "Report pronti"

- `/report/pronti`: tutti i modelli (i 5 di oggi più i 7 nuovi) divisi per parte (Vendite, Clienti, Email e liste, Eventi, Team), con una frase su cosa rispondono.
- Un clic apre il modello già riempito con i dati dell'account (scelta 1). Da lì: "Tienila" la salva tra le dashboard, ogni riquadro si apre nel costruttore per cambiarlo.
- Se un modello non ha ancora dati, lo dice con cosa serve ("Fai la prima campagna per vedere questi numeri") invece di grafici vuoti.
- Link dalla pagina Report e dalla ricerca Ctrl+K ("report pronti", "statistiche", "numeri").

### Task 4: Il report a parole su tutte le fonti

- L'assistente conosce le fonti nuove: "quante persone sono passate da lead a cliente quest'anno", "attività in ritardo per persona", "presenti all'ultimo evento".
- L'IA finta (quella di oggi, nessuna spesa) riconosce le parole chiave delle fonti nuove e propone il report giusto (scelta 8).
- Come oggi: la risposta è una proposta di report che il CRM controlla; si salva solo con un clic.

### Task 5: Report dalle pagine

- Nelle pagine di un evento, di una lista, di una campagna e di un modulo: un link "Vedi i numeri" che apre la dashboard pronta già filtrata su quella cosa.

### Task 6: Prove e chiusura

- Integrazione: ogni fonte nuova con permessi, separazione tra account e moduli spenti; fasi con storia parziale; prova di velocità con dati grandi.
- Unit: misure e divisioni nuove del catalogo; i modelli passano `validateSpec`; parole chiave dell'IA finta.
- e2e: "Report pronti" → un modello → "Tienila"; un report a parole su una fonte nuova.
- `a11y` a 0 problemi con la pagina nuova, nei due temi.
- Guida `docs/report.md` aggiornata (Report pronti, fonti nuove).
- Aggiornare `PROGETTO.md`, `STATO.md`, `CLAUDE.md`; aprire la PR.

## Scelte (confermate il 2026-12-06)

1. **Aprire un modello.** A: si apre in anteprima con i dati veri e si salva solo con "Tienila" (niente dashboard doppie create per errore). B: come oggi, un clic crea subito la dashboard.
2. **Storia delle fasi (2B).** Il registro dei cambi di fase c'è dal 2026-11-30. Per il passato si stima: entrata come lead alla data di creazione, cliente al primo ordine (o trattativa vinta), fedele quando entra nella fedeltà. I passaggi stimati sono segnati come tali nel report, con una riga che lo spiega.
3. **Tempo tra le fasi.** A: il tempo tipico (la metà delle persone ci mette meno, la metà di più: non lo falsano i casi rari). B: la media semplice.
4. **Attività del team.** A: i numeri di tutti li vede chi vede i report; gli altri vedono solo i propri. B: i numeri dei colleghi solo il titolare. C: tutti vedono tutto.
5. **Moduli.** A: per ora solo gli invii; visite e % arrivano con i moduli nuovi della tappa 13. B: contare già le visite dei moduli nel sito (serve aggiornare il codice del modulo sui siti).
6. **Contratti e landing.** A: i loro report si aggiungono nelle tappe 13 e 14, senza mostrare niente prima. B: in "Report pronti" compaiono già come "in arrivo".
7. **Prodotti.** A: venduto = ordini e preventivi accettati. B: solo gli ordini.
8. **Report a parole.** A: le fonti nuove funzionano subito con l'IA finta (parole chiave, nessuna spesa) e con quella vera quando la accenderai. B: solo con l'IA vera, quando la accenderai.

## Rimandato

- Report di contratti: tappa 14. Visite e conversione di landing e moduli: tappa 13.
- Report programmati via email ("mandami la dashboard ogni lunedì"): non richiesti in questa tappa.
