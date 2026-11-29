# Report e dashboard

Guida per chi usa il CRM. È anche la base delle risposte dell'aiuto IA (tappa 9).

## Cosa sono

- Un **report** risponde a una domanda sui tuoi dati: "quanto ho venduto ogni mese?", "da dove arrivano i clienti?". Ha un nome, un grafico e si salva.
- Una **dashboard** mette insieme più report in una pagina, con un periodo unico per tutti ("Ultimi 30 giorni", "Quest'anno").
- La **pagina iniziale** può diventare la tua dashboard personale con "Personalizza".

Trovi tutto nel menu **Report**. Lo vede solo chi ha il permesso "Report e dashboard: Vedere".

## Creare un report in quattro scelte

Da **Report → Nuovo report**:

1. **Cosa analizzare**: persone, aziende, ordini, prodotti venduti, punti fedeltà, email e campagne, automazioni, mailing list, trattative, preventivi e righe dei preventivi. Vedi solo le parti accese e che il tuo ruolo può vedere.
2. **Cosa contare**: quanti sono, la somma, la media, il minimo o il massimo di un numero, oppure una misura pronta ("Spesa media per cliente", "Tasso di apertura").
3. **Dividi per**: fino a due divisioni. Per una data scegli ogni giorno, settimana, mese, trimestre o anno. Per un numero (speso, fatturato) scrivi le fasce, per esempio `50; 200; 500`.
4. **Filtri e periodo**: solo un segmento, una mailing list o le condizioni che vuoi; il periodo e il confronto con il periodo prima.

L'anteprima si aggiorna mentre scegli. Il grafico suggerito cambia con le divisioni: linee per il tempo, mappa per le regioni, tabella pivot con due divisioni. Puoi sempre scegliere un altro grafico o "Mostra come tabella".

**Clicca una barra, una fetta o una riga** per vedere le persone dietro quel numero, e crea un segmento con loro.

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

## Dashboard

- **Nuova dashboard**, poi **Aggiungi un riquadro**: scegli un report salvato o creane uno nuovo che finisce lì.
- Ogni riquadro si sposta trascinandolo dalla maniglia, oppure dal menu "…" del riquadro ("Sposta prima", "Più largo", "Più alto"…). La disposizione si salva da sola.
- Il **periodo** in alto vale per i riquadri che dipendono dal tempo; gli altri lo dicono ("Non dipende dal periodo"). Su un periodo corto una divisione per mese diventa per settimana o per giorno.
- **Chi la vede**: scegli i ruoli. Il titolare e chi l'ha creata la vedono sempre. Anche i report dei riquadri diventano visibili a quei ruoli.
- **Dashboard pronte**: Vendite, Clienti, Fedeltà, Campagne e automazioni, Trattative. Un clic e hai la dashboard con i suoi report; poi la cambi come vuoi. Compaiono solo i riquadri delle parti accese.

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
