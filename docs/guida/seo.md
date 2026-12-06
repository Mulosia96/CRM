# Analisi SEO

Guida per chi usa il CRM. Qui analizzi un sito, il tuo o quello di un cliente: il CRM dà un punteggio da 0 a 100 e ti mostra i problemi in ordine di importanza, spiegati in parole semplici, con come si risolvono. I siti che segui si rianalizzano da soli ogni mese e il PDF si manda al cliente.

La trovi nel menu **Marketing → Analisi SEO** e sulla scheda di ogni azienda, nel riquadro **Sito**. La vedono il titolare, il responsabile e il marketing (che può anche analizzare e scaricare il PDF); il collaboratore la vede soltanto. Si cambia da **Impostazioni → Utenti e ruoli**, area "Analisi SEO".

## Analizzare un sito

Da **Analisi SEO** scrivi l'indirizzo (basta `www.esempio.it`) e premi **Analizza il sito**. Dalla scheda di un'azienda l'indirizzo è già scritto se l'azienda ha il campo sito: il sito resta collegato all'azienda.

L'analisi la fa il CRM con calma, una pagina alla volta: di solito ci vogliono uno o due minuti e la pagina si aggiorna da sola quando ha finito. Puoi chiuderla e tornare dopo.

Cosa guarda:

- la **pagina iniziale**, con 25 controlli in cinque gruppi: sicurezza, da telefono, Google, velocità, contatti e regole (telefono o WhatsApp con un tocco, modulo o email, informativa privacy, partita IVA);
- fino a **50 pagine** del sito, trovate dalla sitemap e dai link: link rotti, titoli e descrizioni uguali tra pagine diverse, pagine senza titolo principale (H1) o senza descrizione, pagine nascoste a Google per sbaglio, pagine lente, `canonical` che punta a un altro sito, `robots.txt` che blocca tutto, troppi reindirizzamenti;
- i **link verso altri siti** (i primi 15), per vedere se portano a pagine che non esistono più.

Il CRM rispetta il `robots.txt` del sito: le pagine che il sito chiede di non guardare non le apre. Non salva il testo delle pagine né le email o i telefoni che trova: solo i risultati dei controlli e gli indirizzi delle pagine.

## Leggere il risultato

- **Il punteggio** da 0 a 100: da 90 è ottimo, da 75 buono, da 50 da migliorare, sotto 50 da sistemare. Accanto c'è la freccia rispetto all'analisi prima.
- **I cinque gruppi**, ognuno col suo punteggio.
- **Da sistemare, in ordine di importanza**: prima i problemi gravi (sito senza HTTPS, nascosto a Google, non adatto al telefono), poi quelli che tolgono più punti. Apri un problema per leggere perché conta, come si risolve e su quali pagine succede.
- **Cose a posto**: chiuse in fondo, per non distrarre.
- **Il punteggio nel tempo**: il grafico e l'elenco delle analisi passate. Clicca una data per rivedere quell'analisi.

## Ogni mese, con il confronto

I siti seguiti si rianalizzano da soli **ogni mese**, di notte. Ogni analisi si confronta con quella prima: cosa è stato risolto, cosa è nuovo, cosa è peggiorato.

Se il punteggio **scende di 10 punti o più**, se compare un **problema grave** o se il sito **non risponde più**, il responsabile del sito (chi l'ha aggiunto) riceve una **notifica** e un'**attività** da fare oggi.

Per un sito che non vuoi più controllare ogni mese spegni **Analizza di nuovo ogni mese** sulla sua pagina. **Smetti di seguire** lo toglie dall'elenco con tutte le sue analisi.

## Il PDF per il cliente

**Scarica il PDF** sulla pagina del sito: copertina con il sito e la data, punteggio, i cinque gruppi, i problemi con la spiegazione semplice e come si risolvono, il confronto con l'analisi prima. Ha il logo, il colore e i dati della tua attività presi da **Impostazioni → Email** e dai dati dell'attività, come i preventivi.

**Manda al cliente** apre un'email già scritta con il PDF allegato, verso l'indirizzo dell'azienda collegata (lo puoi cambiare). È un'email singola, come quella di un preventivo, e resta nella storia dell'azienda. Servono i permessi per esportare l'analisi.

## Trovare clienti a cui rifare il sito

Il punteggio dell'ultima analisi si vede:

- sulla **scheda dell'azienda**, nel riquadro Sito;
- nei **filtri** delle aziende e nei **segmenti**: campo **Punteggio SEO del sito**, per esempio "minore di 50";
- nei **report**: fonte **Aziende** (campo Punteggio SEO del sito) e fonte **Analisi SEO** (punteggio medio, per gruppo, problemi più comuni, siti peggiorati), con il modello pronto **Analisi SEO** in **Report → Pronti**.

## Velocità misurata da Google

Quando il CRM ha la chiave gratuita di Google PageSpeed, ogni analisi aggiunge il controllo **Velocità misurata da Google** (da telefono) con i Core Web Vitals: quanto ci mette a comparire il contenuto principale (LCP), quanto si sposta la pagina mentre carica (CLS) e quanto risponde ai tocchi (INP), dai dati veri dei visitatori quando Google li ha. Senza la chiave la velocità si misura solo dal nostro server.

## Limiti del piano

- **Base**: fino a 5 siti seguiti e 30 analisi al mese fatte a mano.
- **Pro**: fino a 50 siti seguiti e 500 analisi al mese.

Le analisi automatiche di ogni mese non contano nel limite. Un'analisi non riuscita (sito che non risponde) non conta.

## Domande frequenti

**L'analisi dice che il sito non risponde, ma io lo apro.** Il sito può bloccare i programmi che lo visitano, oppure era lento in quel momento: riprova più tardi con **Analizza di nuovo**.

**Si possono analizzare le pagine Facebook o Instagram?** No: sono pagine social, non siti.

**Il sito è grande, più di 50 pagine.** Il CRM ne guarda 50 e lo scrive: i problemi delle pagine viste valgono come esempio per le altre.
