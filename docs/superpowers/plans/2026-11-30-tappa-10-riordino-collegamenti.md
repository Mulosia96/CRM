# Tappa 10 — Riordino e collegamenti: piano di sviluppo

> **Stato (2026-11-30):** proposta generale e scelte approvate da Simone il 2026-11-30 ([nuove richieste](2026-11-30-nuove-richieste.md), scelte 1A 2A 3B 4B 5B 6A 7A 8C). Questo è il piano dettagliato, scritto all'inizio della tappa.

**Goal:** il CRM diventa più ordinato e coerente, e le sue parti si parlano. Sette punti delle richieste di Simone:

1. **Impostazioni solo generali** (punto 14): le impostazioni di una parte sola vanno dentro quella parte.
2. **P.IVA obbligatoria per le aziende** (punto 8), italiane ed estere, con controllo.
3. **Fasi del lead** (punto 7): Iscritto, Lead, MQL, SQL, Opportunità, Cliente, Cliente fedele, Altro, con passaggi automatici già accesi.
4. **Prodotti** (punto 1): il Catalogo diventa una sezione del menu, usata da preventivi e ordini; costo e listini solo nel Pro.
5. **Attività del team** (punto 2): una sezione nuova, separata dai promemoria delle trattative.
6. **Segmenti più semplici** (punto 13): aggiungere chi c'è già cercando per nome, niente "Nuovo" dentro un segmento, segmenti pronti costruiti sui dati.
7. **Tutto collegato** (punto 12): "Collegato a" su ogni scheda, avviso prima di cancellare una cosa usata altrove, prodotti e fasi nei filtri, nuove partenze e passi delle automazioni.

**Architecture:** stesse fondamenta delle tappe 1–9:
- Next.js 16, Drizzle, Supabase con RLS;
- servizi `*For(ctx)` dietro server action sottili;
- permessi con `requirePermission` nei servizi, `permissionPolicies` nel database, `guard` nelle pagine;
- limiti con `checkLimit` e sola lettura con `account_writable`.

Ogni tabella nuova ha `account_id`, RLS ed è aggiunta al trigger `log_support_write`.

**Spec:** [nuove richieste](2026-11-30-nuove-richieste.md) §Tappa 10; design del 2026-11-02 §3 (menu), §4 (ruoli).

## Global Constraints

Valgono tutti quelli delle tappe 1–9. In più:

- **Niente si perde.** I vecchi indirizzi delle impostazioni portano ai nuovi. Le aziende senza P.IVA restano. Il Catalogo diventa Prodotti con le stesse righe. I promemoria non cambiano.
- **Permessi nuovi in tre posti.** Le aree `products` e `tasks` vanno in `permissions.ts` (con i ruoli pronti), nelle policy RLS e nelle pagine.
  - Ruoli già salvati: chi aveva `sales` riceve gli stessi permessi su `products`; tutti i ruoli ricevono `tasks` view ed edit, tranne `sola_lettura`, che riceve solo view.
- **Fasi solo in avanti da sole.** Una regola automatica non riporta mai indietro una fase; a mano si può mettere qualsiasi fase. Ogni cambio va nella cronologia.
- **Piani (scelta 8C):** tutto in tutti i piani, tranne costo d'acquisto e listini. Questi seguono un nuovo interruttore del piano, `productPricing` (Base no, Pro sì, prova sì), che Simone può cambiare dal pannello.

## Task

### Task 1: Impostazioni al loro posto

| Da | A |
|---|---|
| `/impostazioni/email` | `/campagne/stile` |
| `/impostazioni/occasioni` | `/eventi/occasioni` |
| `/impostazioni/fedelta` | `/fedelta/regole` |
| `/impostazioni/vendite` | `/trattative/impostazioni` |
| `/impostazioni/moduli` | `/contatti/moduli` |

- Le pagine si spostano con le stesse guardie.
- Il vecchio indirizzo fa `redirect` al nuovo.
- Ogni parte ha un link "Impostazioni" o "Stile" nella sua intestazione.
- In Impostazioni restano le voci generali.
- Si aggiornano anche:
  - la ricerca Ctrl+K (registro delle azioni);
  - i link nella guida e nelle email di sistema;
  - i test e2e.

### Task 2: P.IVA obbligatoria

- **Colonna:** `companies.vat_country` (codice ISO a 2 lettere, predefinito `IT`).
- **Controllo** in `src/lib/vat.ts`:
  - Italia: 11 cifre con la cifra di controllo;
  - Paesi UE: formato del Paese (prefisso e lunghezza);
  - altri Paesi: da 2 a 20 caratteri tra lettere e cifre.
- **Creazione e modifica** (`companyInput`): la P.IVA è obbligatoria e valida.
  - Se un'altra azienda ha la stessa P.IVA, il CRM lo dice e porta a quella.
- **Aziende vecchie senza P.IVA:**
  - avviso "Manca la P.IVA" nella scheda;
  - un'etichetta nell'elenco;
  - un filtro pronto, "senza P.IVA".
- **Import:** una riga di azienda senza P.IVA, o con una P.IVA non valida, va negli errori da correggere.
- **Biglietto da visita (IA):** senza P.IVA il CRM chiede di scriverla nell'anteprima, oppure collega solo la persona.

### Task 3: Fasi del lead

- **Colonne** `stage` su `contacts` e `companies`:
  - valori `subscriber`, `lead`, `mql`, `sql`, `opportunity`, `customer`, `loyal`, `other`;
  - più `stage_changed_at`.
- **Valore iniziale dei contatti già salvati:**
  - `customer` per chi ha un ordine completato;
  - `opportunity` per chi ha una trattativa aperta;
  - `lead` per tutti gli altri.
- **Regole automatiche**, nel jsonb `accounts.stage_rules`, accese dall'inizio (scelta 3B), solo in avanti:
  - iscrizione a una lista o modulo → Iscritto o Lead;
  - trattativa aperta → Opportunità;
  - primo ordine completato → Cliente;
  - livello fedeltà raggiunto → Cliente fedele.
- **Dove girano le regole:** con funzioni e trigger nel database, così valgono per ogni strada: pagina, sito collegato, import, automazioni.
- **Cronologia:** ogni cambio è un evento di tipo `stage`, con da, a e il motivo.
- **Dove si vede la fase:**
  - scheda, colonne dell'elenco e filtri;
  - segmenti (campo `stage`) e report (fonti persone e aziende);
  - modifica in massa.
- **Pagina `/contatti/fasi`:** spiega ogni fase, con quante persone ci sono, e ha gli interruttori delle regole.
- **Automazioni:**
  - partenza "cambia fase" (verso una fase scelta);
  - passo "cambia fase".

### Task 4: Prodotti

- **Tabella:** `catalog_items` resta, mostrata come **Prodotti**.
- **Campi nuovi:**
  - `code`, `category`, `image_path`;
  - `cost_cents` (Pro);
  - `active`, che prende il posto di "archiviato".
- **Listini (Pro):**
  - tabella `price_lists` (nome);
  - tabella `product_prices` (prodotto, listino, prezzo).
  - Un'azienda può avere il suo listino. Nei preventivi vale il prezzo del suo listino.
- **Area di permesso `products`** (view, edit, delete, export).
  - Le policy leggono con `products.view` o `sales.view`, così chi fa preventivi vede i prodotti.
- **Menu e pagine:**
  - voce **Prodotti** nel gruppo principale, per tutti i piani, se le parti ordini o trattative sono accese;
  - `/prodotti` (elenco, filtri per categoria e attivo, ricerca), `/prodotti/nuovo`, `/prodotti/[id]`;
  - `/trattative/catalogo` porta a `/prodotti`.
- **Foto:** nello spazio `product-images` di Supabase, separato per account (come le immagini delle email).
- **Ordini:** `order_lines.product_id`, facoltativo. Nel modulo dell'ordine si sceglie un prodotto, oppure si scrive una riga libera.
- **Import ed export:**
  - export in Excel e CSV;
  - import da Excel o CSV con nome, codice, categoria, prezzo, IVA e unità, con anteprima ed errori.
- **Margine (Pro):** margine nella scheda e "prodotti più venduti" nella scheda del prodotto.

### Task 5: Attività del team

- **Tabella `tasks`:**
  - titolo, descrizione, assegnata a, scadenza (giorno e ora facoltativa);
  - priorità (bassa, normale, alta);
  - stato (`todo`, `doing`, `done`);
  - collegata a persona, azienda, trattativa o campagna;
  - automazione d'origine e date.
- **Area di permesso `tasks`** (view, edit, delete).
  - Chi può solo vedere vede tutto, e cambia lo stato solo delle attività assegnate a sé.
- **Pagina `/attivita`:**
  - vista a elenco, con filtri "mie", "di tutti", "scadute", "di oggi" e "della settimana";
  - vista a colonne (da fare, in corso, fatta), con il trascinamento e i pulsanti per spostare da tastiera.
- **In altre pagine:**
  - "Le mie attività" in Inizio;
  - un pannello Attività nelle schede di persona, azienda e trattativa.
- **Avvisi** (centro notifiche):
  - a chi la riceve, quando gli viene assegnata;
  - il giorno della scadenza, alle 8 ora di Roma (dal worker giornaliero).
- **Automazioni:** passo "crea attività" (titolo, fra quanti giorni, per chi).
- **Promemoria:** restano come sono (scelta 5B).

### Task 6: Segmenti più semplici

- **Pagina di un segmento fisso:**
  - elenco dei membri, con "Togli";
  - **Aggiungi**: ricerca di persone o aziende già presenti per nome, email, telefono o P.IVA, con scelta multipla.
  - Dal segmento non si crea niente.
- **Elenco aperto da un segmento** (`?segmento=`): niente "Nuovo" e "Importa".
- **Pagina `/segmenti/nuovo`** con i **punti di partenza pronti**. Ognuno ha i numeri modificabili, il conteggio dal vivo e il salvataggio come segmento dinamico:
  - non comprano da N giorni;
  - hanno speso più di N €;
  - iscritti alla fedeltà senza acquisti;
  - hanno aperto l'ultima campagna;
  - aziende di una provincia;
  - nella fase X;
  - SQL senza trattativa;
  - hanno comprato il prodotto X;
  - compleanno questo mese;
  - nuovi negli ultimi 30 giorni.
- **Proposte:** sono mostrate solo quelle che hanno almeno una persona. I gruppi proposti dall'assistente restano.
- **Segmento fisso:** si crea dalla stessa pagina (nome e tipo).

### Task 7: Tutto collegato

- **Campi nuovi dei filtri e dei segmenti:**
  - persona: "ha comprato il prodotto", "fase", "ha attività aperte";
  - azienda: "fase", "senza P.IVA".
- **Pannello "Collegato a"** nelle schede di persona, azienda, lista, evento, campagna, automazione, segmento e prodotto. Mostra le altre cose che la usano o che usa, con i link. Per esempio:
  - un segmento → le campagne e le automazioni che lo usano;
  - un prodotto → i preventivi e gli ordini.
- **Prima di cancellare** una lista, un segmento, un'etichetta o un prodotto usati altrove, il CRM dice dove sono usati.
  - Per segmenti e liste usati da automazioni accese, la cancellazione si ferma.
- **Liste ed eventi:**
  - gli invitati di un evento si scelgono da una lista o da un segmento;
  - chi partecipa entra in una lista scelta.

### Task 8: Menu, ricerca, permessi e guida

- **Menu:** Prodotti e Attività nel gruppo principale.
- **Ricerca Ctrl+K:** prodotti, attività e le pagine nuove.
- **Ruoli:** l'editor dei ruoli mostra le aree nuove.
- **Guida per gli utenti:**
  - `docs/guida/prodotti.md`, `docs/guida/attivita.md`, `docs/guida/fasi.md`;
  - aggiornate segmenti, aziende e impostazioni.

### Task 9: Prove e chiusura

- **Prove automatiche:**
  - integrazione per ogni servizio nuovo: permessi, RLS, separazione tra account, sola lettura;
  - regole delle fasi solo in avanti;
  - P.IVA, e import con P.IVA mancante;
  - e2e dei percorsi nuovi e degli indirizzi spostati;
  - `a11y` a 0 problemi;
  - velocità con 25.000 contatti (filtro per fase e per prodotto comprato).
- **Chiusura:**
  - aggiornare `PROGETTO.md`, `STATO.md` e `CLAUDE.md`;
  - aprire la PR.

## Scelte di Claude da controllare

1. Il nome tecnico della tabella resta `catalog_items` (meno rischi); nelle pagine si chiama Prodotti.
2. Fase iniziale di una persona nuova: Lead se creata a mano, dal sito o dall'import; Iscritto se entra solo da una lista o da un modulo di iscrizione.
3. "Cliente fedele" da solo al terzo ordine completato (il livello della fedeltà non sposta la fase: le tessere hanno regole diverse per ogni attività).
4. Chi ha solo il permesso di vedere le attività può comunque segnare come fatta un'attività assegnata a sé.
5. Le regole delle fasi girano nel database (trigger), così valgono anche per i siti collegati e le automazioni.

## Rimandato

- Diagramma delle automazioni e campagna in 5 passi: tappa 11.
- Report e dashboard di prodotti, fasi e attività: tappa 12.
- Moduli e landing: tappa 13. Fino ad allora i moduli stanno in Contatti → Moduli.
