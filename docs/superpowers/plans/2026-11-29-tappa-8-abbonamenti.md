# Tappa 8 — Abbonamenti e lancio del piano Base: piano di sviluppo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** il CRM si può vendere. Un'attività si iscrive da sola, prova il CRM per 14 giorni, sceglie un piano e paga con la carta; oppure Simone le crea l'account e la invita. Ogni piano ha i suoi limiti, e chi non paga passa in sola lettura senza perdere niente. Simone ha un suo pannello per seguire gli account, regalare mesi e rispondere alle segnalazioni. È la tappa 6 del design principale (§9), che il design del 2026-11-02 (§8) ha spostato all'ottavo posto:

1. **Piani e limiti** (§5.15): Base e Pro, mensile o annuale, limiti che Simone cambia senza toccare il codice.
2. **Prova gratuita di 14 giorni** del piano Pro, senza carta.
3. **Pagamento con Stripe Billing**: scelta del piano, cambio, disdetta, ricevute, codici sconto.
4. **Sola lettura** per mancato pagamento, e **disdetta** con 30 giorni per scaricare i dati.
5. **Pannello di Simone** (§5.16): account, utilizzo, avvisi, mesi gratis, sconti, sospensione, accesso di assistenza.
6. **Segnalazioni** all'assistenza (§5.14) e **guida del CRM** dentro il prodotto.
7. **Pagine legali nel prodotto**: condizioni, privacy, accordo sul trattamento dei dati accettati all'iscrizione.

La tappa **non richiede il dominio né il CRM online**. Si sviluppa e si prova in locale con un **pagamento finto** che si comporta come Stripe. Il collegamento vero con Stripe si accende con un account Stripe di Simone in modalità di prova, che si apre gratis e senza partita IVA. Per incassare davvero servono la partita IVA e il CRM online: sono già nella lista di `docs/da-attivare.md`.

**Architecture:** stesse fondamenta delle tappe 1–7:
- Next.js 16, Drizzle, Supabase con RLS;
- servizi `*For(ctx)` dietro server action sottili;
- permessi con `requirePermission` nei servizi, `permissionPolicies` nel database, `guard` nelle pagine.

**Pagamenti** [scelta di Claude]: un'interfaccia `BillingProvider` con due versioni.
- `stripe`: Stripe Checkout per il primo pagamento, il Portale clienti di Stripe per carta, cambio piano, disdetta e ricevute, e i webhook di Stripe per sapere cosa è successo.
- `fake`: per lo sviluppo e gli e2e. Una pagina locale "Paga (prova)" fa le veci di Checkout e manda al CRM gli stessi eventi, firmati come quelli di Stripe.

**Modi di pagamento** (deciso da Simone il 2026-11-29): **carta di credito o di debito** (Visa, Mastercard, American Express), **PayPal** e **addebito sul conto (SEPA)**. Stripe li offre tutti e tre anche per gli abbonamenti: si accendono dal pannello di Stripe e Checkout mostra quelli accesi, senza un secondo fornitore e senza codice diverso per ognuno. Con l'addebito SEPA il pagamento si conferma dopo qualche giorno: fino ad allora l'abbonamento è attivo e la pagina lo dice ("Pagamento in verifica").

Il CRM non salva mai i dati della carta né quelli di PayPal o del conto. La verità sull'abbonamento è la tabella `subscriptions`, aggiornata solo dai webhook (idempotenti, con l'id dell'evento salvato). La pagina di ritorno da Checkout mostra "Pagamento in corso…" finché il webhook non arriva.

**Tech Stack:** come le tappe 1–7. Nuovo: il pacchetto `stripe` (SDK ufficiale). I webhook si provano in locale con firme generate dall'SDK (`generateTestHeaderString`), senza rete.

**Spec:**
- design principale [`2026-10-17-crm-design.md`](../specs/2026-10-17-crm-design.md): §5.1 (titolare e abbonamento), §5.14 (assistenza), §5.15 (abbonamenti e limiti), §5.16 (pannello di Simone), §5.17 (privacy), §6.2 (Stripe Billing), §11 (cose che non sono codice);
- design del 2026-11-02 [`2026-11-02-aspetto-ruoli-email-automazioni-report-design.md`](../specs/2026-11-02-aspetto-ruoli-email-automazioni-report-design.md): §4 (azioni solo del titolare), §6 (le automazioni contano nei limiti di email), §8;
- decisioni di Simone in `PROGETTO.md` §7: Base ~19 €/mese con persone, aziende, gruppi, fedeltà, trattative, preventivi e report; Pro ~39 €/mese con automazioni, assistente IA, più email e più utenti; annuale con 2 mesi gratis (190 € e 390 €); prezzi IVA esclusa.

Decisioni delle tappe precedenti: registri delle [tappe 1–4](2026-10-17-roadmap.md) e i piani delle tappe [5](2026-11-27-tappa-5-automazioni.md), [6](2026-11-28-tappa-6-report-dashboard.md) e [7](2026-11-29-tappa-7-vendite.md). Bozze legali in `docs/legale/`.

## Global Constraints

Valgono tutti i Global Constraints delle tappe 1–7: colori solo come token; `PageHeader`, `Panel` ed `EmptyState`; permessi in servizi, RLS e pagine; accessibilità a 0 problemi; italiano, euro, ora di Roma. In più:

- **Solo il titolare** vede e cambia l'abbonamento (`requireOwner`), come già per utenti e ruoli. Gli altri vedono al massimo "Il piano lo gestisce il titolare".
- **Piani nel database, non nel codice**: tabella `plans` con nome, prezzi e limiti. Simone li cambia dal suo pannello. Un account può avere limiti personalizzati che valgono sopra quelli del piano.
- **Limiti iniziali** (design §5.15, già approvati):

  | | Base | Pro |
  |---|---|---|
  | Utenti | 3 | 10 |
  | Contatti (persone e aziende) | 5.000 | 25.000 |
  | Email promozionali al mese | 2.000 | 10.000 |
  | Automazioni | no | sì |
  | Crediti IA | — | arrivano con la tappa 9 |

  Base comprende fedeltà, ordini, campagne, eventi, trattative, preventivi e report; Pro aggiunge le automazioni (e l'IA nella tappa 9).
- **Un limite non cancella mai niente.** Quando si supera un limite, si blocca solo quello che lo farebbe crescere: invitare un utente, aggiungere un contatto (anche dal sito o da un import), mettere in coda una campagna. Il CRM dice chiaramente perché e come passare al Pro. I dati che arrivano dai siti oltre il limite si mettono da parte e si importano quando c'è posto [scelta di Claude].
- **Sola lettura nel database**, non solo nelle pagine: la funzione `permitted_account_ids` (usata da tutte le policy RLS) concede solo `view` ed `export` a un account in sola lettura o sospeso. Il worker non manda campagne né fa avanzare automazioni per quegli account. Le email di servizio (preventivi, inviti, conferme) restano bloccate anche loro.
- **I dati del titolare restano suoi**: l'export completo dell'account funziona sempre, anche in sola lettura, anche dopo la disdetta fino alla cancellazione.
- **Il pannello di Simone non mostra i dati dei clienti** delle attività: solo nome dell'attività, titolare, piano, stato, numeri di utilizzo e date. Per vedere i dati serve un **accesso di assistenza** che il titolare concede per 24 ore. Ogni accesso finisce nel registro delle attività dell'account.
- **Chi è Simone**: una tabella `platform_admins` (id utente), riempita a mano con una migrazione o da riga di comando, mai da una pagina. Un admin non diventa membro degli account.
- **Webhook**: firma controllata sempre, evento salvato una sola volta (`billing_events` con l'id di Stripe), ordine degli eventi non dato per scontato (vale il più recente per data di Stripe).
- **Tempo**: le prove finiscono a fine giornata di Roma del 14° giorno; i 30 giorni dopo la disdetta contano dal giorno di Roma in cui finisce l'abbonamento.
- **Testi**: "abbonamento", "piano", "prova gratuita", "sola lettura", "disdetta", "ricevuta", "segnalazione". Mai "subscription", "billing", "trial", "ticket".

## Review Focus

1. **Soldi e stato giusti.** Ogni evento di Stripe (pagato, pagamento fallito, cambio piano, disdetta, rimborso) porta l'account nello stato giusto, anche se arriva due volte o in ordine sbagliato. → test di integrazione nel Task 4.
2. **Sola lettura vera.** Un account in sola lettura non scrive niente né dal server né dal database né dai siti collegati, non manda email, ma esporta tutto. → test nei Task 5 e 6.
3. **Limiti.** Nessun limite si aggira: import, siti collegati, unione dei contatti, inviti, automazioni copiate, campagne programmate prima del cambio di piano. → test nel Task 6.
4. **Separazione.** Simone vede gli account ma non i dati dei clienti senza accesso di assistenza; l'accesso scade da solo dopo 24 ore e lascia traccia. Un titolare non vede l'abbonamento di un altro account. → test nei Task 8 e 9.
5. **Disdetta.** I dati restano 30 giorni, il titolare è avvisato prima della cancellazione, poi la cancellazione è completa (anche i file e le chiavi dei siti) e lascia solo un registro anonimo. → test nel Task 7.
6. **Niente dati della carta, di PayPal o del conto nel CRM** e nessuna chiave di Stripe nel browser o nei log. → revisione nel Task 14.

---

### Task 1: Piani, abbonamenti e stato dell'account

- [ ] **Step 1:** tabelle e migrazione:
  - `plans` (`key` 'base' | 'pro', nome, prezzo mensile e annuale in centesimi, `limits` jsonb, id dei prezzi Stripe, attivo);
  - `subscriptions` (una per account: piano, periodo mensile o annuale, stato `trialing` | `active` | `past_due` | `read_only` | `cancelled` | `suspended`, fine della prova, fine del periodo, `cancel_at`, id cliente e abbonamento Stripe, `free_until`, limiti personalizzati);
  - `billing_events` (id evento Stripe unico, tipo, data, account, contenuto ridotto senza dati personali).
  RLS: il titolare legge l'abbonamento del suo account; nessun utente scrive (solo il sistema).
- [ ] **Step 2:** `accountStatus(accountId)`: lo stato in parole ("Prova gratuita: mancano 9 giorni", "Pagamento non riuscito", "Sola lettura"…) e i limiti effettivi (piano + personalizzati). Lo legge `getAppContext`, così ogni pagina sa se l'account è scrivibile.
- [ ] **Step 3:** funzione SQL `account_writable(account)`, e `permitted_account_ids` aggiornata: per un account non scrivibile restituisce solo `view` ed `export`. Test di integrazione: un ruolo Titolare di un account in sola lettura non inserisce né modifica in nessuna tabella con `permissionPolicies`.
- [ ] **Step 4:** gli account già esistenti (tra cui quello di Scrok) partono con il piano Pro e `free_until` lontano, così niente cambia per loro.
- [ ] **Step 5:** commit `feat(abbonamenti): piani e stato dell'account`.

### Task 2: Iscrizione con prova gratuita e documenti legali

- [ ] **Step 1:** "Registrati" chiede, oltre a email e password, il nome dell'attività e la spunta "Accetto le condizioni del servizio e l'accordo sul trattamento dei dati" (con i link). Si salvano versione del documento, data e utente in `legal_acceptances`.
- [ ] **Step 2:** al termine del benvenuto l'account parte in **prova del piano Pro per 14 giorni**, senza carta.
- [ ] **Step 3:** pagine pubbliche `/condizioni`, `/privacy`, `/accordo-dati` e `/fornitori` dai file di `docs/legale/` (Markdown letto al build), con i segnaposto ancora evidenti finché Simone non li riempie. Link nel piè di pagina dell'accesso e nelle impostazioni.
- [ ] **Step 4:** quando cambia la versione di un documento, il titolare al primo accesso lo riaccetta (un avviso con il riassunto delle modifiche).
- [ ] **Step 5:** test (iscrizione senza spunta rifiutata, accettazione registrata, prova di 14 giorni a fine giornata di Roma) e commit `feat(abbonamenti): iscrizione con prova e documenti legali`.

### Task 3: Scegliere un piano e pagare

- [ ] **Step 1:** `BillingProvider` con `startCheckout(account, plan, period, promoCode?)`, `openPortal(account)` e `parseWebhook(body, signature)`. Versioni `stripe` e `fake`, scelte con `BILLING_PROVIDER` (`fake` in locale e nei test).
- [ ] **Step 2:** pagina **Impostazioni → Abbonamento** (solo titolare):
  - piano attuale, stato, prossimo rinnovo, utilizzo con barre (utenti, contatti, email del mese);
  - confronto Base e Pro, mensile o annuale, prezzi IVA esclusa;
  - "Scegli Base" / "Scegli Pro" → Checkout; "Gestisci pagamento e ricevute" → Portale.
- [ ] **Step 3:** campo "Codice sconto" passato a Checkout (codici creati da Simone in Stripe o nel pannello, Task 9).
- [ ] **Step 4:** pagina di ritorno "Pagamento in corso…" che si aggiorna da sola e diventa "Grazie, il piano Pro è attivo" quando arriva il webhook.
- [ ] **Step 5:** provider `fake`: la pagina locale "Paga (prova)" con i tre modi (carta, PayPal, addebito SEPA) e i pulsanti "Paga", "Rifiuta il pagamento" e, per SEPA, "Conferma dopo qualche giorno", che manda al CRM gli eventi firmati.
- [ ] **Step 6:** test e commit `feat(abbonamenti): scelta del piano e pagamento`.

### Task 4: Webhook di Stripe

- [ ] **Step 1:** route `POST /api/billing/webhook`: firma controllata, evento salvato una volta in `billing_events`, poi `applyBillingEvent` in una transazione.
- [ ] **Step 2:** eventi gestiti: checkout completato, abbonamento creato, aggiornato o cancellato, fattura pagata, pagamento fallito. Ognuno aggiorna `subscriptions` solo se è più recente dell'ultimo applicato.
- [ ] **Step 3:** registro delle attività dell'account ("Piano Pro attivato", "Pagamento non riuscito", "Disdetta richiesta") e email al titolare per pagamento non riuscito e disdetta.
- [ ] **Step 4:** test di integrazione con eventi firmati dall'SDK: doppio invio, ordine invertito, firma sbagliata, account sconosciuto, cambio da Base a Pro e ritorno, annuale.
- [ ] **Step 5:** commit `feat(abbonamenti): webhook di Stripe`.

### Task 5: Fine della prova, pagamenti falliti e sola lettura

- [ ] **Step 1:** lavoro quotidiano (come `daily` e `sales_morning`, chiave `billing_daily`):
  - avviso al titolare 3 giorni e 1 giorno prima della fine della prova;
  - a fine prova senza piano: sola lettura;
  - pagamento fallito: Stripe riprova per alcuni giorni (stato `past_due`, il CRM funziona e mostra un avviso); se Stripe chiude l'abbonamento per mancato pagamento, sola lettura.
- [ ] **Step 2:** fascia in cima a ogni pagina, solo per il titolare con il pulsante, per gli altri con il testo: "Il CRM è in sola lettura: puoi vedere ed esportare tutto. Per tornare a lavorare scegli un piano". I pulsanti che scrivono non si mostrano (come per i permessi mancanti).
- [ ] **Step 3:** le richieste dei siti collegati verso un account in sola lettura rispondono con un errore chiaro (`account_read_only`) e i dati in arrivo si mettono da parte (Task 6, Step 4).
- [ ] **Step 4:** il worker salta campagne, uscite della newsletter e passi delle automazioni degli account non scrivibili; riprendono senza arretrati quando l'account torna attivo, come per la pausa delle automazioni.
- [ ] **Step 5:** test (anche: l'export completo funziona in sola lettura) e commit `feat(abbonamenti): sola lettura`.

### Task 6: Limiti del piano

- [ ] **Step 1:** `checkLimit(tx, accountId, 'users' | 'contacts' | 'emails_month')` con conteggi veloci; i contatti contano persone e aziende non nel cestino.
- [ ] **Step 2:** controlli in tutti i punti dove si cresce: invito di un utente, nuovo contatto o azienda, import (prima di iniziare: "Puoi importare ancora 312 contatti"), siti collegati, moduli pubblici, campagne e uscite della newsletter (il riepilogo dice "Questo mese puoi mandare ancora 1.400 email").
- [ ] **Step 3:** automazioni solo con il Pro: sul Base le automazioni accese si mettono in pausa al cambio di piano (non si cancellano) e l'editor mostra "Le automazioni sono nel piano Pro".
- [ ] **Step 4:** dati dei siti oltre il limite o in sola lettura: tabella `held_site_requests` con il contenuto ricevuto, visibile al titolare in Impostazioni → Siti collegati, "Importa ora" quando c'è posto, cancellati dopo 30 giorni.
- [ ] **Step 5:** avvisi al titolare all'80% e al 100% di ogni limite (notifica nel CRM, una volta per mese).
- [ ] **Step 6:** test (anche: unione dei contatti non conta due volte; campagna programmata prima del passaggio a Base rispetta il limite al momento dell'invio) e commit `feat(abbonamenti): limiti dei piani`.

### Task 7: Disdetta e cancellazione dei dati

- [ ] **Step 1:** la disdetta si fa dal Portale di Stripe e vale a fine periodo; fino ad allora tutto funziona. Il CRM mostra "Abbonamento disdetto: resta attivo fino al 12 marzo".
- [ ] **Step 2:** a fine periodo: sola lettura per 30 giorni, con la fascia "I dati si cancellano il 12 aprile. Scarica tutto adesso".
- [ ] **Step 3:** avvisi per email al titolare 7 giorni e 1 giorno prima della cancellazione.
- [ ] **Step 4:** cancellazione definitiva: tutte le righe dell'account (con `on delete cascade` già presenti), i file caricati, le chiavi dei siti, le code di email; resta in `deleted_accounts` solo id, data e piano, senza nome né email.
- [ ] **Step 5:** "Riattiva" in ogni momento prima della cancellazione: si sceglie un piano e si riparte da dove si era.
- [ ] **Step 6:** test (anche: dopo la cancellazione nessuna riga con quell'`account_id` in nessuna tabella) e commit `feat(abbonamenti): disdetta e cancellazione`.

### Task 8: Accesso di assistenza

- [ ] **Step 1:** in Impostazioni → Utenti il titolare può "Dare accesso all'assistenza per 24 ore"; vede quando scade e può toglierlo prima.
- [ ] **Step 2:** durante l'accesso Simone entra nell'account con un ruolo "Assistenza" (vede tutto, non esporta e non cancella), con una fascia ben visibile per lui e una per gli utenti dell'account ("L'assistenza può vedere i dati fino alle 15:30").
- [ ] **Step 3:** ogni ingresso e ogni scrittura dell'assistenza finiscono nel registro delle attività dell'account.
- [ ] **Step 4:** test (scade da solo, il titolare lo toglie, senza accesso Simone non legge niente) e commit `feat(abbonamenti): accesso di assistenza`.

### Task 9: Pannello di Simone

- [ ] **Step 1:** area `/pannello`, visibile solo agli utenti in `platform_admins`, con un suo menu.
- [ ] **Step 2:** **Account**: elenco con attività, titolare, piano, stato, contatti, email del mese, data di creazione e ultimo accesso; filtri per stato e per "vicino ai limiti"; scheda di un account con i suoi eventi di pagamento.
- [ ] **Step 3:** azioni sulla scheda: mesi gratis (`free_until`), limiti personalizzati, cambio di piano senza pagamento (per i clienti seguiti di persona), sospensione con motivo e riattivazione. Ogni azione va nel registro.
- [ ] **Step 4:** **Nuovo account per un cliente**: nome dell'attività, email del titolare, piano e mesi gratis; il titolare riceve l'invito (stessa email degli inviti della tappa 3). Simone può importare i dati prima di mandare l'invito solo con l'accesso di assistenza che l'account nuovo gli dà già per 7 giorni [scelta di Claude].
- [ ] **Step 5:** **Piani**: prezzi e limiti dei piani modificabili (i prezzi mostrati, non quelli di Stripe, che si cambiano in Stripe: il pannello lo dice).
- [ ] **Step 6:** **Avvisi**: pagamenti falliti, invii sospesi per spam (dalla tappa 4), account vicini ai limiti, segnalazioni aperte.
- [ ] **Step 7:** test (un utente normale riceve 404 su `/pannello` e nelle server action) e commit `feat(abbonamenti): pannello di Simone`.

### Task 10: Segnalazioni all'assistenza

- [ ] **Step 1:** pulsante **Aiuto** nella barra in alto: apre la guida (Task 11) e "Scrivi all'assistenza".
- [ ] **Step 2:** modulo della segnalazione: cosa è successo, gravità ("Non riesco a lavorare", "Qualcosa non va", "Una domanda"), pagina da cui si scrive, consenso a includere i dettagli tecnici (browser, ultimo errore). Tabella `support_tickets` con risposte.
- [ ] **Step 3:** Simone riceve un'email per ogni segnalazione e risponde dal pannello; chi ha scritto riceve la risposta per email e la vede in "Le mie segnalazioni".
- [ ] **Step 4:** test e commit `feat(assistenza): segnalazioni`.

### Task 11: Guida del CRM nel prodotto

- [ ] **Step 1:** pagina `/guida` con le guide già scritte (`docs/report.md`, `docs/vendite.md`, `docs/automazioni.md`) e quelle che mancano: primi passi, contatti e aziende, segmenti, import ed export, fedeltà, email e campagne, eventi, utenti e ruoli, abbonamento, privacy.
- [ ] **Step 2:** ricerca nella guida, collegata alla barra "Cerca o scrivi un'azione" ("come esporto" porta alla sezione giusta).
- [ ] **Step 3:** link "Come funziona?" nelle pagine principali verso la sezione giusta.
- [ ] **Step 4:** la guida è scritta in modo che l'aiuto IA della tappa 9 la usi così com'è.
- [ ] **Step 5:** commit `docs(guida): guida del CRM nel prodotto`.

### Task 12: Menu, ricerca e permessi

- [ ] **Step 1:** voce Abbonamento in Impostazioni (solo titolare), azioni rapide "Abbonamento", "Scrivi all'assistenza", "Guida".
- [ ] **Step 2:** pagina iniziale: una riga discreta per il titolare durante la prova ("Prova gratuita: mancano 9 giorni · Scegli un piano").
- [ ] **Step 3:** testi dei ruoli: "Abbonamento e utenti: solo il titolare".
- [ ] **Step 4:** commit `feat(abbonamenti): menu, ricerca e testi`.

### Task 13: Collegamento vero con Stripe (quando Simone ha l'account di prova)

- [ ] **Step 1:** `docs/stripe.md`: come aprire l'account Stripe in modalità di prova, creare i due prodotti con i quattro prezzi, accendere carta, PayPal e addebito SEPA tra i modi di pagamento, attivare il Portale clienti, creare la chiave del webhook e mettere le chiavi nelle variabili d'ambiente.
- [ ] **Step 2:** script `npm run stripe:check` che controlla chiavi, prezzi e webhook e dice cosa manca.
- [ ] **Step 3:** prova con i modi di prova di Stripe (carta, PayPal, SEPA): iscrizione, Pro mensile, cambio a Base annuale, pagamento rifiutato, disdetta. Si fa con Simone dopo che il CRM è online in prova (serve un indirizzo pubblico per i webhook) oppure con la Stripe CLI in locale.
- [ ] **Step 4:** aggiorna `docs/da-attivare.md`.

### Task 14: Velocità, accessibilità, percorsi completi e chiusura

- [ ] **Step 1:** il pannello di Simone con 500 account e il controllo dei limiti su un account con 25.000 contatti sotto 1 secondo.
- [ ] **Step 2:** e2e, sul computer e sul telefono, con il pagamento finto:
  1. un'attività si iscrive, accetta le condizioni, è in prova Pro, sceglie Base mensile e paga (una volta con la carta, una con PayPal, una con l'addebito SEPA che si conferma dopo);
  2. la prova finisce senza piano: sola lettura, l'export funziona, i pulsanti per scrivere non ci sono;
  3. sul Base un import oltre i 5.000 contatti si ferma prima di iniziare e lo dice;
  4. Simone crea un account per un cliente, regala 3 mesi, il titolare accetta l'invito;
  5. il titolare dà l'accesso di assistenza, Simone entra, l'accesso scade;
  6. una segnalazione arriva a Simone e la risposta torna a chi l'ha scritta.
- [ ] **Step 3:** `npx playwright test a11y` a 0 problemi sulle pagine nuove, nei due temi.
- [ ] **Step 4:** tutte le suite: unitarie, integrazione, e2e, typecheck, lint, build.
- [ ] **Step 5:** revisione finale con il Review Focus (in particolare chiavi e dati della carta); correzioni con test.
- [ ] **Step 6:** aggiorna i documenti di progetto e la scheda per la Regia. Commit `docs: tappa 8 completata`.

---

## Scelte di Claude da controllare

1. **Aiuto IA nella tappa 9**, non qui. La tappa 8 porta la guida nel prodotto e le segnalazioni a Simone; la chat che risponde usando la guida arriva con il resto dell'IA, che ha bisogno della chiave di Anthropic. Il design la metteva nella tappa del piano Base.
2. **Pagamento finto per sviluppare e provare**, con lo stesso comportamento di Stripe. Così la tappa si costruisce tutta senza account Stripe; quello vero si collega dopo (Task 13).
3. **Sola lettura decisa nel database**: un account che non paga non scrive da nessuna parte (pagine, siti collegati, worker), non solo nelle schermate.
4. **Dati dei siti messi da parte** quando l'account è al limite o in sola lettura, invece di perderli: il titolare li importa quando c'è posto, entro 30 giorni.
5. **Automazioni in pausa, non cancellate**, quando si passa dal Pro al Base. Tornano accendibili con il Pro.
6. **Account già esistenti** (compreso Scrok) restano Pro gratis finché Simone non decide diversamente dal pannello.
7. **Un account creato da Simone** dà a Simone l'accesso di assistenza per i primi 7 giorni, per importare i dati del cliente prima dell'invito. Il titolare lo vede e lo può togliere.
8. **Ricevute di Stripe**, non fatture elettroniche: le fatture per i clienti italiani si aggiungono quando c'è la partita IVA, con un servizio esterno o con le fatture di Stripe.

## Rimandato ad altre tappe

- **Aiuto IA** che risponde alle domande con la guida, e **crediti IA** del Pro: tappa 9.
- **Fatturazione elettronica** degli abbonamenti (SDI): quando c'è la partita IVA.
- **IVA calcolata da Stripe** (Stripe Tax) e partita IVA del cliente a Checkout: si accendono insieme alla fatturazione.
- **Prezzi di lancio**: si fanno con i codici sconto (Task 3 e 9), senza un piano a parte.
