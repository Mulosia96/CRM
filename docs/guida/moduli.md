# Moduli

Un modulo raccoglie i dati di chi ti scrive: lo incolli nel tuo sito oppure lo metti in una [landing page](/guida/landing). Chi lo compila entra tra i contatti con le regole di sempre: consensi registrati, doppia conferma per le liste, niente doppioni.

Li trovi in **Contatti › Moduli** (o con Ctrl+K, "Moduli").

## I campi

Con **Aggiungi campo** scegli cosa chiedere, fino a 20 campi:

- i campi del CRM: nome, cognome (o "nome e cognome" insieme), email, telefono, azienda, città, provincia, data di nascita, messaggio;
- i tuoi **campi personalizzati** delle persone (Impostazioni › Campi personalizzati): una scelta tra più risposte diventa un menu, un sì/no una casella.

Per ogni campo scrivi l'etichetta, dici se è obbligatorio e, se serve, un testo d'aiuto. Serve almeno l'email o il telefono.

Se la persona è già nel CRM (stessa email o stesso telefono) si aggiorna: si riempiono solo i dati che mancavano, quello che hai scritto tu non cambia. Altrimenti si crea con origine "Modulo". Azienda e campi personalizzati già pieni restano come sono; le risposte del modulo si leggono comunque nella cronologia della persona.

## Consensi e privacy

- Il **link alla tua informativa privacy** è obbligatorio: si vede sotto ogni modulo.
- Se scrivi il **testo del consenso alle email promozionali** compare una casella, **mai già spuntata**. Puoi renderla obbligatoria (per esempio per l'iscrizione alla newsletter).
- Con una **lista** il consenso vale solo dopo il clic nell'email di conferma (doppia conferma).

## Cosa succede dopo l'invio

Tutto facoltativo:

- **Iscrivi alla lista** (con doppia conferma) e **aggiungi un'etichetta**;
- **Porta alla fase**: solo in avanti; un cliente che chiede un preventivo resta cliente;
- **Metti in automazione**: le automazioni che partono a mano. Quelle con partenza "Ha compilato un modulo" partono da sole, senza sceglierle qui;
- **Iscrivi all'evento**: la persona diventa "Iscritto" a un evento del CRM;
- **Crea una trattativa** (se le vendite sono accese), per le richieste di preventivo;
- **Crea un'attività per un collega**, per esempio "Richiamare {{nome}}" entro un giorno: il collega riceve un avviso;
- **Email di ringraziamento**: la scrivi con l'editor delle email. Parte solo a chi ha appena compilato, anche senza consenso alle promozioni, quindi non deve contenere offerte;
- il **messaggio dopo l'invio**, oppure un'altra pagina dove portare la persona.

## Anti-spam

Ogni invio passa questi controlli: un campo nascosto che solo i programmi riempiono, un tempo minimo di compilazione (2 secondi), un limite di invii per indirizzo e per modulo, e l'email deve avere un dominio che riceve posta. Gli invii fermati non creano persone; sotto il modulo vedi quanti sono stati.

Quando il CRM avrà il suo dominio si potrà accendere anche Cloudflare Turnstile, un controllo in più gratuito.

## Il codice da incollare

Sotto ogni modulo c'è il codice da incollare nel tuo sito. I moduli creati prima di questa versione continuano a funzionare con lo stesso codice: non devi cambiare niente nel sito.
