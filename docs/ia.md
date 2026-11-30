# Collegare l'assistente IA

Guida per Simone. Da fare **solo quando decidi di attivare l'IA a pagamento** (scelta del 2026-11-30: per ora resta l'IA finta, senza spese).

Finché non c'è la chiave:
- **in locale** il CRM usa l'**IA finta**: tutte le funzioni si provano gratis, con risposte di esempio;
- **online** l'assistente non si vede, e la chat **Chiedi all'aiuto** mostra solo la ricerca nella guida. Il resto del CRM funziona normalmente.

## 1. Aprire l'account

1. Vai sulla Console di Anthropic (console.anthropic.com) e crea un account con l'email dell'attività.
2. Crea un'**organizzazione** con i dati dell'attività e inserisci il metodo di pagamento.
3. Leggi le condizioni commerciali: annota per quanti giorni Anthropic conserva le richieste e la garanzia per il trasferimento negli USA. Servono per riempire i segnaposto `[GIORNI]` in `docs/legale/` (accordo art. 28, informativa, sub-responsabili).

## 2. Mettere un tetto di spesa

Nella Console, in **Limits**, imposta un **tetto di spesa mensile** (per cominciare basso, per esempio 20 dollari). Se si raggiunge, l'assistente risponde con un messaggio di servizio non disponibile, nessuno spende di più e la chat di aiuto torna alla ricerca nella guida.

Una stima, da verificare con la prova: con il modello di partenza una bozza di email, un report a parole o una domanda alla chat costano circa 2-4 centesimi di dollaro, un elenco di 50 righe qualche centesimo. Con `AI_HELP_MODEL=claude-haiku-5-5` una domanda alla chat costa meno di un centesimo. Il pannello `/pannello` mostra il **costo stimato del mese** per ogni account e in totale.

## 3. Creare la chiave

1. Nella Console, **API Keys → Create Key**, nome "CRM".
2. Copiala subito (si vede una volta sola). **Non mandarla in chat e non metterla nel codice.**
3. In locale: aggiungi a `.env.local` la riga `ANTHROPIC_API_KEY=` seguita dalla chiave.
4. Online: su Render, **Environment** del servizio web **e** del worker, aggiungi `ANTHROPIC_API_KEY`.

Facoltativo:
- `AI_MODEL`: il modello di tutti i compiti (di partenza `claude-opus-5-5`, il più capace);
- `AI_HELP_MODEL`: un modello più economico solo per la chat di aiuto, per esempio `claude-haiku-5-5`.

## 4. Controllare

```
npm run ai:check
```

Dice se la chiave c'è, se è valida e se il modello risponde, con una richiesta minima (qualche token). Non stampa mai la chiave.

## 5. Prova completa (Task 13 della tappa 9)

Sul CRM online, con un account Pro o in prova:
- una bozza di campagna e un sollecito di un preventivo;
- un elenco incollato (Sistema un elenco) e "Completa e uniforma" su qualche contatto;
- la foto di un biglietto da visita;
- tre report a parole;
- i gruppi proposti e la ricerca dei doppioni;
- cinque domande alla chat di aiuto e un caso grave.

Dopo la prova guarda in `/pannello` il costo vero di ogni compito e, se serve, correggi i crediti dei piani (pannello → Piani) o i pesi in `src/features/ai/credits.ts`.

## 6. Prima di aprire agli altri

- Riempire i segnaposto `[GIORNI]` dei documenti legali con il dato vero di Anthropic.
- La versione 2 dell'accordo sul trattamento dei dati è già pronta: i titolari la accettano di nuovo al primo accesso.
- Avvisare i clienti già iscritti almeno 30 giorni prima del nuovo sub-responsabile (punto 5 dell'accordo).

## Spegnere

Per togliere l'IA a tutti basta cancellare `ANTHROPIC_API_KEY` (o mettere `AI_PROVIDER=fake` solo in locale). Un titolare può spegnerla per la sua attività da **Impostazioni → Assistente IA**.
