# Sub-responsabili di [NOME CRM]

Aggiornato al [DATA]. Allegato all'[accordo art. 28](accordo-responsabile-art28.md).

Prima di pubblicarlo, controlla che ogni riga corrisponda a un account aperto davvero, con la regione indicata. Togli le righe dei servizi che non usi ancora (per esempio l'IA prima della tappa 9).

| Fornitore | Cosa fa | Dove sono i dati | Garanzia per trasferimenti fuori UE |
| --- | --- | --- | --- |
| Supabase Inc. | Database, login, copie di sicurezza | UE, Francoforte (Germania) | Clausole contrattuali tipo per l'eventuale assistenza dagli USA |
| Render Services Inc. | Server che fa funzionare il CRM | UE, Francoforte (Germania) | Clausole contrattuali tipo / Data Privacy Framework |
| Amazon Web Services EMEA SARL (Amazon SES) | Invio delle email e notifiche di rimbalzi e segnalazioni | UE, Francoforte (Germania), regione `eu-central-1` | Data Privacy Framework e clausole contrattuali tipo |
| Stripe Payments Europe Ltd. | Pagamento degli abbonamenti (solo dati di fatturazione del Cliente, non dei suoi clienti) | UE / Irlanda | Data Privacy Framework e clausole contrattuali tipo |
| Anthropic, PBC (quando attivo) | Assistente IA del piano Pro e chat "Chiedi all'aiuto" per tutti. Per ogni compito riceve solo il necessario: bozze di email (la richiesta, il tono dell'attività e, per un sollecito o una risposta, solo il nome della persona e i dati del preventivo); elenchi incollati; nome, telefono e indirizzo dei contatti da uniformare; foto dei biglietti da visita (non salvate); dati di contatto dei possibili doppioni; per report e gruppi solo il catalogo dei campi e numeri aggregati, senza nomi; per la chat la domanda, la pagina e il ruolo. Non usa i dati delle API per addestrare i modelli; li conserva per [GIORNI] giorni secondo le sue condizioni commerciali | USA | Data Privacy Framework e clausole contrattuali tipo (da verificare sul contratto commerciale di Anthropic) |
| [Servizio di fatturazione elettronica] | Fatture del Fornitore al Cliente (solo dati del Cliente) | Italia | — |

Quando cambi qualcosa in questo elenco:
1. aggiorna la data in alto;
2. avvisa tutti i clienti per email almeno 30 giorni prima (punto 5 dell'accordo);
3. conserva la versione precedente nella cronologia di Git.
