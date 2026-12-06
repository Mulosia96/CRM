# Tappa 11 — Campagne e automazioni facili: piano di sviluppo

> **Stato (2026-12-06):** proposta generale approvata da Simone il 2026-11-30 ([nuove richieste](2026-11-30-nuove-richieste.md) §Tappa 11, punti 10 e 11). Questo è il piano dettagliato. Scelte confermate da Simone il 2026-12-06: 1A, 2A, 3A, 4A, 5A, 6A, 7A, 8B.

**Goal:** chi non ha mai fatto una campagna o un'automazione ci riesce da solo, senza perdersi.

1. **Nuova campagna in 5 passi** (punto 10): Cosa, A chi, Contenuto, Quando, Controllo e invio.
2. **Automazioni a diagramma** (punto 11): un editor a blocchi con frecce e rami, come quello di HubSpot.

**Cosa c'è già oggi** (e non si rifà da capo):
- campagne: galleria dei modelli (`/campagne/nuova`), editor a blocchi con pubblico e prova a sé stessi (`/campagne/[id]/modifica`), riepilogo con esclusi, consigli e invio con token firmato (`/campagne/[id]/riepilogo`);
- automazioni: 19 partenze e 10 tipi di passo, un flusso verticale con il "+" tra i passi e il pannello del passo selezionato, errori per passo, persone in attesa su ogni passo. Il motore (`engine.ts`) non cambia, salvo le partenze nuove.

**Architecture:** stesse fondamenta delle tappe 1–10 (Next.js 16, Drizzle, Supabase con RLS, servizi `*For(ctx)`, permessi in tre posti, `checkLimit` e `account_writable`). Il diagramma si disegna con HTML e CSS (niente libreria nuova); il trascinamento usa `@dnd-kit/core`, già nel progetto.

## Global Constraints

Valgono tutti quelli delle tappe 1–10. In più:

- **Niente si perde.** Le campagne già fatte, in bozza o inviate, si aprono nei nuovi passi. Le automazioni di oggi si aprono nel diagramma con gli stessi passi, senza migrazione dei dati.
- **Vecchi indirizzi.** `/campagne/[id]/riepilogo` porta al passo 5; `/campagne/[id]/modifica` al passo giusto.
- **L'invio non cambia.** Parte solo dal passo 5 con il token firmato, solo a chi ha il consenso, nella fascia 8–21, con le stesse regole del riepilogo di oggi.
- **Tastiera e telefono.** Tutto quello che si fa trascinando si fa anche con i pulsanti; `a11y` resta a 0 problemi.

## Task

### Task 1: Il tipo di campagna

- Colonna `campaigns.kind`: `promo`, `newsletter`, `event`, `greetings`, `other` (le campagne di oggi diventano `other`, quelle legate a un evento `event`).
- Ogni tipo ha una frase d'esempio, i modelli suggeriti per primi e un nome proposto ("Promozione di dicembre").
- Il tipo si usa nei report (tappa 12) e nei filtri della pagina Campagne.

### Task 2: I 5 passi

Una sola pagina `/campagne/[id]/modifica?passo=1..5`, con la barra dei passi sempre in alto (su telefono: "Passo 2 di 5" e il nome). Avanti e Indietro salvano la bozza; ogni passo dice se è completo (✓) o cosa manca.

1. **Cosa**: nome e tipo, con un esempio per ognuno. Per "Invito a un evento" si sceglie l'evento.
2. **A chi**: liste e segmenti (e da escludere), con il numero di chi la riceverà davvero, aggiornato mentre scegli, e chi resta fuori e perché (senza consenso, disiscritti, bloccati, oltre il consiglio settimanale).
3. **Contenuto**: modello o pagina bianca (la galleria di oggi), poi l'editor a blocchi, oggetto e anteprima del testo; anteprima su telefono e computer; prova a te stesso; "Fatti aiutare" (assistente, solo se acceso).
4. **Quando**: subito o data e ora, con il consiglio sull'orario (scelta 3).
5. **Controllo e invio**: il riepilogo di oggi in parole semplici; tutto quello che manca in rosso con il link al passo; poi Invia o Programma.

`/campagne/nuova` crea subito la bozza e apre il passo 1 (il link da un evento la crea già con tipo ed evento).

### Task 3: Automazioni a diagramma

- **Disegno:** la partenza in alto, poi i blocchi uno sotto l'altro uniti da frecce; un "se… allora…" apre due colonne affiancate (Sì / No) che si richiudono sotto. Su ogni blocco: icona, frase in parole semplici, persone in attesa, segno rosso se ha un errore.
- **Aggiungere:** il "+" su ogni freccia apre l'elenco dei blocchi (email, attesa, se… allora, lista, fase, etichetta, attività, promemoria, avvisa un collega, fine).
- **Spostare:** si trascina un blocco su un'altra freccia, anche dentro o fuori da un ramo. Con la tastiera: "Sposta" sul blocco, poi si sceglie la freccia.
- **Impostazioni:** un clic su un blocco apre il pannello a destra (su telefono sotto il diagramma, a tutta pagina).
- **Vista:** su computer zoom +/− e "Adatta"; il diagramma si sposta trascinando lo sfondo. Su telefono si legge dall'alto in basso.
- Eliminare un "se… allora…" con blocchi dentro chiede quale ramo tenere.
- Le regole di oggi restano: profondità massima dei rami, numero massimo di passi, avviso prima di salvare se qualcuno aspetta su un passo tolto.

### Task 4: Partenze nuove

- **Data di un evento:** X giorni prima o dopo un evento del CRM, per gli invitati, gli iscritti o i presenti (scelta 7).
- **A mano:** "Metti in automazione" dalla scheda della persona e dalla selezione nell'elenco dei contatti (anche "tutti quelli del filtro"), solo per chi può accendere le automazioni. Entra solo chi rispetta le regole di sempre (email, consenso per le email promozionali, rientro).

### Task 5: Menu, ricerca, guida

- Ricerca Ctrl+K: "Nuova campagna" apre il passo 1.
- Guide aggiornate: `docs/guida/email.md` (i 5 passi), `docs/automazioni.md` (il diagramma, le partenze nuove).

### Task 6: Prove e chiusura

- Integrazione: tipo di campagna, passi completi o no, partenze nuove (evento, a mano) con permessi, separazione tra account e sola lettura.
- Unit: disposizione del diagramma (rami, spostamenti, eliminazione di un ramo), consiglio sull'orario.
- e2e: una campagna dal passo 1 all'invio; un'automazione costruita col "+", un blocco spostato col trascinamento e con la tastiera; una vecchia automazione aperta nel diagramma senza differenze.
- `a11y` a 0 problemi con i passi e il diagramma, nei due temi.
- Aggiornare `PROGETTO.md`, `STATO.md`, `CLAUDE.md`; aprire la PR.

## Scelte (confermate il 2026-12-06)

1. **Newsletter:** il tipo "Newsletter" in una campagna è un'uscita sola. Quella che esce da sola ogni settimana resta nelle automazioni, con un link dal passo 1.
2. **Bozza:** si salva con Avanti/Indietro e, nel contenuto, da sola ogni 30 secondi (oggi si salva solo a mano).
3. **Orario consigliato:** il giorno e l'ora in cui i tuoi clienti hanno cliccato di più negli ultimi 6 mesi (se ci sono almeno 200 clic); altrimenti martedì–giovedì alle 10. Sempre dentro la fascia 8–21.
4. **Indirizzo:** una pagina sola con `?passo=`, invece di cinque pagine; i vecchi indirizzi portano al passo giusto.
5. **Diagramma senza libreria:** disegnato con HTML e CSS, i blocchi si mettono in fila da soli (non si posizionano liberamente sul foglio). Più leggero e accessibile; come HubSpot.
6. **Ramo eliminato:** eliminando un "se… allora…" si sceglie quale ramo tenere (oggi si perdono tutti e due).
7. **Partenza da un evento:** solo per le persone dell'evento (invitati, iscritti o presenti, a scelta), non per tutti i contatti.
8. **A mano (8B):** nessun limite di persone per volta. Oltre 1.000 persone l'ingresso si fa a blocchi in sottofondo, con un avviso quando ha finito.

## Rimandato

- Test A/B dell'oggetto, invio a orario per fuso: non richiesti.
- Report di campagne e automazioni: tappa 12.
