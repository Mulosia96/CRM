# Report e dashboard

Guida per chi usa il CRM. È anche la base delle risposte dell'aiuto IA (tappa 9).

## Cosa sono

- Un **report** risponde a una domanda sui tuoi dati: "quanto ho venduto ogni mese?", "da dove arrivano i clienti?". Ha un nome, un grafico e si salva.
- Una **dashboard** mette insieme più report in una pagina, con un periodo unico per tutti ("Ultimi 30 giorni", "Quest'anno").
- La **pagina iniziale** può diventare la tua dashboard personale con "Personalizza".
- I **Report pronti** sono dashboard già fatte per ogni parte del CRM, che si aprono già riempite con i tuoi dati.

Trovi tutto nel menu **Report**. Lo vede solo chi ha il permesso "Report e dashboard: Vedere".

## Creare un report in quattro scelte

Da **Report → Nuovo report**:

1. **Cosa analizzare**: persone, aziende, ordini, prodotti venduti, punti fedeltà, email e campagne, automazioni, mailing list, trattative, preventivi e righe dei preventivi, eventi, attività del team, fasi delle persone, moduli, prodotti (ordini e preventivi accettati insieme) e prodotti comprati insieme. Vedi solo le parti accese e che il tuo ruolo può vedere.
2. **Cosa contare**: quanti sono, la somma, la media, il minimo o il massimo di un numero, oppure una misura pronta ("Spesa media per cliente", "Tasso di apertura").
3. **Dividi per**: fino a due divisioni. Per una data scegli ogni giorno, settimana, mese, trimestre o anno. Per un numero (speso, fatturato) scrivi le fasce, per esempio `50; 200; 500`. Con una sola divisione puoi tenere **solo i primi 5, 10 o 20**, dal più grande ("i 10 prodotti più venduti").
4. **Filtri e periodo**: solo un segmento, una mailing list o le condizioni che vuoi; il periodo e il confronto con il periodo prima.

L'anteprima si aggiorna mentre scegli. Il grafico suggerito cambia con le divisioni: linee per il tempo, mappa per le regioni, tabella pivot con due divisioni. Puoi sempre scegliere un altro grafico o "Mostra come tabella".

**Clicca una barra, una fetta o una riga** per vedere le persone dietro quel numero, e crea un segmento con loro.

**Chiedilo a parole**: con l'assistente acceso scrivi la domanda ("quali sono i prodotti più venduti?", "quante persone passano da lead a cliente?", "attività in ritardo per persona") e il CRM prepara il report, che controlli e salvi tu.

## Esempi

### "Quanto ho venduto per mese?"

- Cosa analizzare: **Ordini**
- Cosa contare: **Somma di Totale**
- Dividi per: **Data dell'ordine, ogni mese**
- Periodo: **Ultimi 12 mesi**

Il grafico a linee mostra l'andamento; il numero in alto confronta con i 12 mesi prima. Contano solo gli ordini completati, come nella pagina iniziale.

### "Da quali province vengono i miei clienti?"

- Cosa analizzare: **Persone**
- Cosa contare: **Quanti sono**
- Dividi per: **Provincia** (o **Regione** per vederli sulla mappa d'Italia)

La provincia si legge dall'indirizzo, anche scritta a mano ("MI", "Milano", "Forlì-Cesena"). Chi non ha un indirizzo finisce in "Non indicato".

### "Clienti per fascia di fatturato e regione"

- Cosa analizzare: **Aziende**
- Cosa contare: **Quante sono**
- Dividi per: **Fatturato annuo**, fasce `100000; 1000000; 10000000`, poi per **Regione**
- Grafico: **Tabella pivot**

Righe per fascia, colonne per regione, con i totali. Il fatturato annuo si scrive nella scheda dell'azienda o si importa da Excel (colonna "Fatturato").

### "Quanto vale quello che ho in trattativa?"

Analizza **Trattative**, conta **Valore aperto** (o **Valore pesato**, che pesa ogni trattativa con la probabilità della sua fase), dividi per **Fase**. Con **Tasso di vittoria** e **Tempo medio per chiudere** vedi come vanno le vendite chiuse; finché non ne hai chiusa nessuna la percentuale resta 0 %. Altro sulle trattative in `docs/vendite.md`.

## Report pronti

Da **Report → Report pronti** (o "Report pronti" nella ricerca Ctrl+K) trovi le dashboard già fatte, divise per parte:

- **Vendite**: Vendite, Prodotti (i più venduti, l'incasso, quelli comprati insieme), Trattative.
- **Clienti**: Clienti, Aziende, Fasi del lead, Fedeltà.
- **Email, liste e social**: Email (consegnate, aperte, clic, disiscrizioni, per campagna e per tipo di campagna, il giorno e l'ora dei clic), Liste e moduli, Campagne e automazioni, Social.
- **Eventi**: invitati, iscritti e presenti, la presenza nel tempo, le persone nuove portate dagli eventi.
- **Team**: le attività da fare e in ritardo per persona, quante si chiudono e se in tempo.

Ogni report pronto si apre **già riempito con i tuoi dati**, senza salvare niente. Se ti serve spesso, **Tienila tra le dashboard** (serve il permesso di creare report): da lì la cambi come vuoi. Se non ci sono ancora dati, la pagina dice cosa fare per averli. Compaiono solo i riquadri delle parti accese e che il tuo ruolo vede.

I moduli per ora contano gli invii e le persone nuove che portano; le visite e la percentuale arriveranno con i moduli nuovi.

**Vedi i numeri** nella pagina di un evento, di una lista, di una campagna inviata o di un modulo apre il report pronto solo di quella cosa.

### Le fasi del lead

"Fasi del lead" mostra quante persone passano da una fase all'altra e il **tempo tipico** prima di ogni passaggio: metà delle persone ci mette meno, metà di più, così pochi casi lunghissimi non falsano il numero. La storia delle fasi c'è dal 30 novembre 2026. Per prima il CRM **stima** i passaggi come ha deciso le fasi quel giorno: Lead quando la persona è entrata nel CRM, Opportunità alla prima trattativa, Cliente al primo ordine, Cliente fedele al terzo. I passaggi stimati si riconoscono con la divisione "Stimato".

### Le attività del team

Chi vede i report vede i numeri di tutto il team. Nella pagina **Attività** ognuno trova "I tuoi numeri": le sue attività da fare, in ritardo e fatte negli ultimi 7 giorni.

## Dashboard

- **Nuova dashboard**, poi **Aggiungi un riquadro**: scegli un report salvato o creane uno nuovo che finisce lì.
- Ogni riquadro si sposta trascinandolo dalla maniglia, oppure dal menu "…" del riquadro ("Sposta prima", "Più largo", "Più alto"…). La disposizione si salva da sola.
- Il **periodo** in alto vale per i riquadri che dipendono dal tempo; gli altri lo dicono ("Non dipende dal periodo"). Su un periodo corto una divisione per mese diventa per settimana o per giorno.
- **Chi la vede**: scegli i ruoli. Il titolare e chi l'ha creata la vedono sempre. Anche i report dei riquadri diventano visibili a quei ruoli.
- **Dashboard pronte**: sono i Report pronti (vedi sopra). Si aprono in anteprima; con "Tienila tra le dashboard" diventano tue.

## La pagina iniziale personale

Con **Personalizza** la pagina iniziale diventa tua: parte con "Da fare oggi", le vendite per settimana e i numeri principali, e puoi aggiungere i tuoi report. Cambiarla non la cambia ai colleghi. "Da fare oggi" resta sempre il primo riquadro. **Torna com'era** ripristina quella di sempre.

## Scaricare

Con il permesso "Esportare":

- **Scarica in Excel** dal report: tutte le righe (fino a 100.000), euro e percentuali già formattati; la pivot con i totali.
- **Scarica in Excel** dalla dashboard: un foglio per riquadro.
- **Scarica come immagine**: il grafico in PNG con titolo, periodo e legenda, sempre nel tema chiaro, pronto per documenti e presentazioni.

Ogni export finisce nel registro delle attività.

## Chi vede cosa

- **Vedere**: apre i report e le dashboard condivisi con il suo ruolo; può cambiare grafico e periodo per sé, senza salvare.
- **Creare e modificare**: salva report e dashboard e decide chi li vede.
- **Cancellare**: elimina report e dashboard.
- **Esportare**: Excel e immagini.

Un report mostra solo i dati delle parti che il tuo ruolo vede: se un report usa gli ordini e il tuo ruolo non li vede, al suo posto leggi "Non hai accesso a questi dati".

## Limiti

- 2 divisioni per report; torte con 7 fette più "Altro"; pivot con 50 colonne sullo schermo (tutte in Excel); sullo schermo i primi 1.000 gruppi.
- 24 riquadri per dashboard, 50 dashboard per attività.
- Ogni report legge i dati del momento, sempre aggiornati. Un report che supera 10 secondi si ferma e chiede di restringere periodo o filtri.

La mappa d'Italia usa i confini di @svg-maps/italy (licenza CC BY 4.0, vedi `docs/attribuzioni.md`).
