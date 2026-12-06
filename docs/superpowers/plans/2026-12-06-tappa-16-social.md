# Tappa 16 — Social: piano di sviluppo

> **Stato (2026-12-06):** proposta generale approvata da Simone il 2026-11-30 ([nuove richieste](2026-11-30-nuove-richieste.md) §Tappa 16, scelta 6A: social in due passi). Questo è il piano dettagliato del **passo 1** (calendario dei post, funziona subito senza permessi) e della preparazione del **passo 2** (pubblicazione diretta, quando ci sono dominio e approvazione di Meta). Scelte confermate da Simone il 2026-12-06: 1A, 2A, 3A, 4A, 5A, 6A, 7A, 8A.

**Goal:** dal CRM si preparano i post per i social (testo, foto o video, quali canali), si programmano e si vedono in un calendario insieme a eventi e occasioni. Il giorno e l'ora giusti il CRM avvisa chi deve pubblicarli, con il testo pronto da copiare e le foto da scaricare; chi pubblica segna "Pubblicato" con il link. L'assistente aiuta a scrivere i testi. Tutto è pronto per collegare dopo Facebook, Instagram e LinkedIn senza rifare niente.

**Cosa c'è già oggi** (e si riusa):
- eventi e **occasioni** (Black Friday, San Valentino, ricorrenze dell'attività) con il calendario in `/eventi`;
- **assistente IA** (`runAiTask`, crediti, IA finta) con le bozze di email (`ai/tasks/email.ts`);
- immagini nello storage (`email-images`, `product-images`) e i limiti per bucket; attività del team, notifiche, email del mattino; il worker con i lavori a orario;
- landing page con i link tracciati (`utm`) e la fonte "Landing page" dei report; prodotti con le foto; Ctrl+K, guida, permessi in tre posti.

**Architecture:** stesse fondamenta delle tappe 1–15. Tabelle nuove `social_posts` (testo per canale, data e ora, stato, responsabile, collegamenti a evento, occasione, prodotto, landing page, link e note di pubblicazione) e `social_post_media` (foto e video nel bucket privato `social-media`, percorsi `<account>/...`). Il canale è un elenco fisso (`facebook`, `instagram`, `linkedin`, `tiktok`, `google`, `altro`) con le regole di ognuno in un file puro (`src/features/social/channels.ts`: lunghezza del testo, numero di foto, formati, rapporto delle immagini). Il worker manda il promemoria all'ora del post. Area di permesso nuova `social` (vedere, modificare, eliminare, esportare, **inviare** = segnare pubblicato e, nel passo 2, pubblicare davvero). Il passo 2 avrà una tabella `social_accounts` (token cifrati) e un `publisher` per canale: in questa tappa si prepara solo l'interfaccia, senza chiamare Meta.

## Global Constraints

Valgono tutti quelli delle tappe 1–15. In più:

- **Niente pubblicazione automatica in questa tappa.** Il CRM non si collega a nessun social: prepara, ricorda e registra. Nessun permesso o chiave da chiedere a Meta, LinkedIn o TikTok adesso.
- **I file restano privati.** Foto e video nel bucket privato, letti solo con link firmati brevi; nessun file pubblico finché non serve per pubblicare davvero (passo 2).
- **L'IA propone, la persona sceglie.** Le bozze dell'assistente passano da `runAiTask` con i crediti e l'IA finta; all'IA si manda solo il tema del post, il tono e il nome dell'attività, mai dati di clienti.
- **Niente dati personali nei post per errore.** Un avviso se il testo contiene un'email o un numero di telefono che non sono quelli dell'attività.

## Task

### Task 1: I post

- Tabelle, permessi (area `social` in `permissions.ts`, policy RLS, pagine), limiti del piano, trigger dell'assistenza, bucket `social-media` (anche in `BUCKETS` di `billing/deletion.ts`).
- **Nuovo post**: titolo interno, canali (uno o più), testo comune con la possibilità di cambiarlo per un canale, fino a 10 foto o 1 video (JPEG, PNG, WebP fino a 10 MB; MP4 fino a 100 MB), link (anche una landing page del CRM, con `utm_source=<canale>` aggiunto da solo), data e ora, responsabile, collegamento facoltativo a un evento, un'occasione o un prodotto (la foto del prodotto si aggiunge con un clic).
- **Controlli per canale** mentre si scrive (puri, provati): testo troppo lungo per X caratteri, troppi hashtag, Instagram senza foto, rapporto della foto fuori misura (con "ritaglia" 1:1, 4:5, 16:9 nel browser), link non cliccabili su Instagram (suggerisce "link in bio").
- **Anteprima** di come appare in ogni canale (scheda tipo Facebook, Instagram, LinkedIn), disegnata da noi, senza loghi ufficiali.
- Stati: bozza, programmato, da pubblicare (è arrivata l'ora), pubblicato (con link e data), saltato.

### Task 2: Il calendario

- Sezione **Social** nel menu Marketing: calendario mensile e settimanale con i post (colore per stato, icona per canale), più eventi e occasioni dello stesso mese per avere le idee a portata.
- Trascinare un post su un altro giorno lo sposta (con "Annulla"); vista elenco con filtri (canale, stato, responsabile, periodo) ed Excel.
- **Idee dalle occasioni**: accanto a un'occasione in arrivo, "Prepara un post" apre un post nuovo già collegato e con la data qualche giorno prima.
- Sulla scheda di un evento e di un prodotto: riquadro "Post" con quelli collegati.

### Task 3: Il promemoria e "Pubblicato"

- All'ora del post il worker (una volta per post, chiave in `social_post_events`) crea un'attività per il responsabile e una notifica; chi lo vuole riceve anche un'email con il testo e le foto.
- Pagina **Da pubblicare** pensata per il telefono: per ogni canale il testo con "Copia", le foto con "Scarica tutte", il link aperto all'app o al sito del canale; poi "Segna pubblicato" (con il link del post, facoltativo) o "Salta".
- Post da pubblicare non segnati entro 2 giorni: nel riquadro della pagina iniziale "Post rimasti indietro".

### Task 4: L'assistente

- "Scrivimi il post": tema, tono (quello dell'attività), canali, lunghezza; 3 proposte da scegliere e modificare, con hashtag suggeriti. Con l'IA finta funziona come le altre bozze.
- "Adatta agli altri canali": dal testo di un canale le versioni per gli altri (più corto per X, più professionale per LinkedIn).
- "Idee per il mese": 4–8 idee di post dalle occasioni e dagli eventi del mese, da trasformare in bozze con un clic.

### Task 5: Risultati senza collegamento

- Su un post pubblicato si possono scrivere a mano persone raggiunte, mi piace, commenti, condivisioni (facoltativo).
- Le visite alle landing page arrivate da un post (`utm_source` del canale e `utm_content=<post>`) si vedono sul post da sole.
- Fonte **Social** nei report (post per canale, per stato, puntualità, visite e moduli arrivati dai post, numeri scritti a mano) e un modello pronto "Social".

### Task 6: Pronti per il passo 2

- Pagina **Impostazioni → Social** con i canali da collegare in futuro, spenti, con una riga per ognuno su cosa serve (app Meta verificata, dominio, informativa privacy pubblica, pagina Facebook e account Instagram Business; LinkedIn Community Management API; TikTok Content Posting API).
- Nel codice l'interfaccia `SocialPublisher` (pubblica, legge le statistiche) con solo l'implementazione "a mano" di oggi: il passo 2 aggiunge Meta senza cambiare post, calendario e promemoria.
- La lista di cosa serve va in `docs/da-attivare.md` (nuova voce "Social: pubblicazione diretta"), con la stima dei tempi di approvazione.

### Task 7: Permessi, piani, guida

- Area `social`: Titolare e Responsabile tutto; Marketing tutto tranne eliminare i post degli altri; Collaboratore vedere e scrivere bozze; gli altri niente.
- Limiti del piano (scelta 7); Ctrl+K "Nuovo post" e "Calendario social"; guida `docs/guida/social.md` (in `sections.ts` e `next.config.ts`).
- Collegamenti (tappa 10): un post che usa una landing page o un prodotto compare nel loro "Collegato a"; avviso prima di eliminare.

### Task 8: Prove e chiusura

- Unit: regole dei canali (lunghezze, foto, rapporti), stati, date nel fuso di Roma, link con `utm`, controllo dei dati personali nel testo.
- Integrazione: file privati (link firmati, separazione tra attività, eliminazione), promemoria una volta sola anche se il worker riparte, permessi e RLS, sola lettura, limiti del piano, assistente con l'IA finta e i crediti, visite dai post nei report.
- e2e: post con foto dal telefono e dal computer, calendario con trascinamento, "Da pubblicare" con copia e "Segna pubblicato", post da un'occasione.
- `a11y` a 0 problemi nei due temi. Aggiornare `PROGETTO.md`, `STATO.md`, `CLAUDE.md`; aprire la PR.

## Scelte (confermate il 2026-12-06: 1A, 2A, 3A, 4A, 5A, 6A, 7A, 8A)

1. **Dove sta nel CRM.** A) sezione "Social" nel menu Marketing, con calendario e "Da pubblicare". B) dentro "Eventi", come terza vista accanto a eventi e occasioni.
2. **Canali.** A) Facebook, Instagram, LinkedIn, TikTok, Google (scheda dell'attività) e "altro", ognuno con le sue regole. B) solo Facebook, Instagram e LinkedIn per ora.
3. **Foto e video.** A) fino a 10 foto (10 MB l'una) o 1 video fino a 100 MB, con ritaglio nel browser. B) solo foto, niente video per ora (meno spazio occupato).
4. **Il promemoria.** A) all'ora del post: attività e notifica al responsabile, più email se la vuole. B) solo nell'email del mattino, con tutti i post del giorno.
5. **Assistente.** A) scrivere il post, adattarlo agli altri canali e le idee per il mese (con l'IA finta finché non c'è la chiave). B) solo scrivere il post.
6. **Risultati.** A) numeri scritti a mano facoltativi più le visite alle landing arrivate dai post. B) solo le visite alle landing, niente numeri a mano.
7. **Piani.** A) per tutti i piani; nel Base fino a 30 post programmati al mese e 1 GB di file, nel Pro senza limite di post e 10 GB. B) tutto in tutti i piani senza limiti per ora (scelta 8C del 30/11). C) solo nel Pro.
8. **Il passo 2 (pubblicazione diretta).** A) in questa tappa solo la preparazione (interfaccia e pagina dei canali spenti); la pubblicazione vera si pianifica quando il CRM è online con il dominio. B) cominciare già adesso la richiesta dell'app a Meta (serve il dominio e la verifica dell'attività di Simone).

Consiglio: **1A, 2A, 3A, 4A, 5A, 6A, 7B, 8A**. Per la 7 consiglio B: i prezzi non sono ancora fissati e i limiti si possono aggiungere dopo come per le altre parti.

**Scelte di Simone:** 1A, 2A, 3A, 4A, 5A, 6A, **7A** (Base 30 post programmati al mese e 1 GB di file, Pro senza limiti), 8A.
