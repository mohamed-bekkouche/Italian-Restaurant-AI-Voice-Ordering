# Bella Napoli - AI Voice Ordering Prototype

Prototipo locale (MVP) di un assistente AI telefonico per ristoranti italiani. Il cliente parla tramite il microfono del computer, l'AI risponde attraverso gli altoparlanti, prende l'ordine in italiano e lo salva in PostgreSQL solo dopo conferma esplicita.

**Nota:** simulazione vocale basata su browser. Niente Twilio/Telnyx/SIP/numero di telefono in questa fase.

## Architettura

```
Microfono/Altoparlanti (browser)
        ↓
LiveKit Cloud (WebRTC, piano Build gratuito)
        ↓
LiveKit Agent (Python) + Gemini Live API (speech-to-speech nativo)
        ↓  HTTP tool calls
API ristorante (Node.js + Express + TypeScript + Prisma)
        ↓
PostgreSQL (Docker)
```

- **Voice/AI**: Google Gemini Live API (`gemini-3.8-live`) via LiveKit Agents Python, speech-to-speech nativo (niente pipeline Whisper→LLM→TTS separata).
- **Frontend**: Next.js (TypeScript, Tailwind), LiveKit client SDK (`livekit-client` + `@livekit/components-react`).
- **Backend**: Node.js + Express + TypeScript, Prisma ORM, PostgreSQL.
- **Agente**: LiveKit Agents per Python con il plugin Google.

## Prerequisiti

- Node.js (v18+) e npm
- Python 3.10+ (testato con 3.15)
- Docker + Docker Compose (solo PostgreSQL)
- Un account [LiveKit Cloud](https://cloud.livekit.io) (piano Build gratuito è sufficiente)
- Una [Google API key](https://aistudio.google.com/app/apikey) per Gemini Live

## Struttura del progetto

```
italian-restaurant-voice/
├── .env.example                  # variabili d'ambiente (da copiare)
├── .gitignore
├── docker-compose.yml            # solo PostgreSQL
├── README.md
├── prisma/
│   ├── schema.prisma             # modello dati
│   ├── seed.ts                   # dati di demo (menu Bella Napoli)
│   └── migrations/               # migrazione Prisma
├── backend/                      # API Node.js/Express + Prisma
│   ├── package.json
│   ├── src/
│   │   ├── index.ts
│   │   ├── prisma.ts
│   │   ├── routes/
│   │   │   ├── menu.ts
│   │   │   ├── orders.ts
│   │   │   └── token.ts (token LiveKit)
│   │   └── middleware/
│   └── .env
├── agent/                        # LiveKit Agent Python
│   ├── .env
│   ├── requirements.txt
│   └── src/agent.py
├── frontend/                     # Next.js + TypeScript + Tailwind
│   ├── package.json
│   ├── src/app/...
│   └── src/components/
│       ├── VoiceRoom.tsx
│       ├── OrderPanel.tsx
│       ├── Transcript.tsx
│       ├── ConnectionStatus.tsx
│       └── TestingControls.tsx
└── public/
```

## Configurazione rapida

### 1. Variabili d'ambiente

Copia i file di esempio e compila i valori segreti (mai committarli):

```bash
cp .env.example .env
cp backend/.env.example backend/.env   # se presente
cp agent/.env.example agent/.env       # se presente
cp frontend/.env.local.example frontend/.env.local
```

Nota: in questo repository sono già presenti `.env.example` (root), `backend/.env`, `agent/.env` e `frontend/.env.local` con placeholder. Modificali inserendo le tue credenziali.

Variabili chiave:

| Variabile | Dove | Descrizione |
|-----------|------|-------------|
| `GOOGLE_API_KEY` | agent/.env | Google AI Studio API key |
| `LIVEKIT_URL` | agent/.env + backend/.env | `wss://<progetto>.livekit.cloud` |
| `LIVEKIT_API_KEY` | agent/.env + backend/.env | LiveKit Cloud project API key |
| `LIVEKIT_API_SECRET` | agent/.env + backend/.env | LiveKit Cloud project API secret |
| `DATABASE_URL` | backend/.env | `postgresql://bella:bella_password@localhost:5433/bella_napoli` |

LiveKit Cloud e Google API key si ottengono gratuitamente:
- LiveKit Cloud: https://cloud.livekit.io → Project Settings → Keys (piano Build gratuito)
- Google API key: https://aistudio.google.com/app/apikey

### 2. Database (PostgreSQL via Docker)

```bash
docker compose up -d
```

Il database è esposto su `localhost:5433` (porta mappata per evitare conflitti con eventuali Postgres locali).

### 3. Schema e dati di demo

Dalla cartella `backend`:

```bash
cd backend
npm install
npx prisma generate
npx prisma migrate dev --name init
npx tsx ../prisma/seed.ts
```

Questo crea le tabelle e carica il menu demo "Bella Napoli" (pizze, pasta, bevande, modificatori, taglie).

### 4. Avviare i servizi

Tre terminal separati:

**Backend** (localhost:4000):
```bash
cd backend
npm run dev      # tsx watch su src/index.ts
```

**Agente** (processo Python locale, si collega a LiveKit Cloud):
```bash
cd agent
source .venv/bin/activate   # o crea un venv e installa requirements.txt
pip install -r requirements.txt
python src/agent.py
```

L'agente si registra su LiveKit Cloud e resta in attesa di una conversazione nella stanza `bella-napoli`.

**Frontend** (localhost:3000):
```bash
cd frontend
npm install
npm run dev
```

Apri http://localhost:3000, clicca **Avvia conversazione**, concedi il microfono e parla in italiano (o nella lingua sviluppatore selezionata).

### Modalità sviluppatore in Darja algerina (Darija Developer Mode)

Per testare l'assistente senza conoscere l'italiano, il frontend include un selettore lingua (default: **darja algerina**) e una **simulazione cliente italiano**.

**Selettore lingua:** scegli tra "الدارجة الجزائرية" (Algerian Darija, default), Italiano, English, Français. La lingua selezionata controlla la lingua in cui l'assistente ti risponde e la lingua delle traduzioni mostrate a schermo. I nomi dei prodotti, i prezzi e il menu backend restano sempre in italiano e non vengono mai tradotti o alterati.

**Simulazione cliente italiano:** quando attivata, genera frasi realistiche in italiano (cliente simulato), l'assistente risponde in italiano e a schermo vedi il trascritto originale italiano affiancato alla traduzione nella lingua sviluppatore scelta.

Comandi di esempio in darja che l'assistente comprende ed esegue tramite le tool backend:
- "حبيت بيتزا مارغريتا." → aggiunge una Margherita
- "زيدلي زوج كوكا كولا." → aggiunge due Coca-Cola
- "بدل البيتزا بديافولا." → sostituisce la pizza con una Diavola (ordine esistente, niente duplicati)
- "نحيلي كوكا وحدة." → rimuove una Coca-Cola
- "قداه المجموع?" → legge il totale calcolato dal backend
- "نحبها دليفري." → imposta consegna e applica il costo spedizione
- "هذا هو، نأكد الطلب." → conferma l'ordine (solo dopo consenso esplicito)

L'ordine appare in tempo reale nell'ordine panel e viene salvato in PostgreSQL solo dopo conferma esplicita.

## Script di avvio

| Servizio | Comando | Porta |
|----------|---------|-------|
| PostgreSQL | `docker compose up -d` | 5433 |
| Backend | `cd backend && npm run dev` | 4000 |
| Agente | `cd agent && python src/agent.py` | LiveKit Cloud |
| Frontend | `cd frontend && npm run dev` | 3000 |

## Come funziona la conversazione

1. L'agente risponde in italiano: *"Buonasera! Benvenuti da Bella Napoli. Come posso aiutarla?"*
2. Il cliente ordina (es. *"Vorrei una pizza Margherita"*). L'agente consulta il menu tramite le API backend e aggiunge l'articolo.
3. L'agente chiede quantità, taglia (pizze), modificatori, asporto/consegna, nome, telefono e indirizzo (se consegna).
4. Prima di salvare, l'agente legge il riepilogo completo e chiede: *"Confermi l'ordine?"*
5. Solo dopo *"Sì, confermo"* il backend imposta lo stato a `Confirmed` e persiste l'ordine.

L'ordine appare in tempo reale nell'ordine panel del frontend e nel database.

## Tool backend esposti all'agente

`get_menu()`, `get_product_details(id)`, `check_product_availability(id)`, `create_order_draft()`, `add_item(id, qty, size, modifiers)`, `remove_item(id)`, `update_item_quantity(id, qty)`, `update_item_modifiers(id, modifiers)`, `calculate_order_total()`, `set_order_type(type)`, `set_customer_details(name, phone)`, `set_delivery_address(addr)`, `get_order_summary()`, `confirm_order()`.

Tutti i prezzi, la disponibilità e i totali provengono dal backend; l'agente non li calcola mai da sé.

## Menu demo (dati di esempio)

Pizze: Margherita €8.50, Marinara €7.00, Diavola €10.50, Quattro Formaggi €11.00, Prosciutto e Funghi €10.00.
Pasta: Carbonara €12.00, Arrabbiata €10.00, Lasagna €13.00, Tagliatelle al Ragù €13.50.
Bevande: Coca-Cola €2.50, Acqua Naturale €1.50, Acqua Frizzante €1.50.
Modificatori: Extra mozzarella €1.50, Extra prosciutto €2.00, Piccante €0.50, Base senza glutine €2.00.
Spedizione: €2.50 (configurabile).

## Scenari di test accettazione

A - Ordine base: "Vorrei una pizza Margherita" → aggiunta al menu.
B - Più prodotti: "Anche una Coca-Cola e una lasagna" → totale corretto dal backend.
C - Modifica: "Invece della Margherita vorrei una Diavola" → ordine esistente aggiornato, niente duplicati.
D - Prodotto inesistente: l'AI non lo inventa né lo aggiunge.
E - Consegna: raccoglie nome, telefono, indirizzo e applica il costo consegna.
F - Conferma: lettura riepilogo + "Sì, confermo" → stato `Confirmed` solo dopo consenso.
G - Interruzione: mentre l'AI parla, il cliente cambia un elemento → l'AI cede il turno.

## Note tecniche

- L'agente usa la Gemini Live API nativa (speech-to-speech). Il modello è `gemini-3.8-live` (stabile, consigliato). Cambiabile via `GEMINI_LIVE_MODEL` in `agent/.env`.
- Il frontend si collega alla stanza LiveKit `bella-napoli` e l'agente viene dispatchato automaticamente da LiveKit Cloud.
- I token LiveKit per il browser sono generati dal backend (`GET /api/token`).
- Nessuna chiave segreta è committata: i file `.env` sono in `.gitignore`; si usa `.env.example` come modello.

## Limiti del piano gratuito

- LiveKit Cloud piano Build: gratuito con limiti di utilizzo (trascrizione, minuti di connessione). Adatto al prototipo locale.
- Gemini Live API: soggetti ai termini e limiti della Google AI API key usata.

## Prossimi passi (fuori scope MVP)

Integrazione telefonica reale (Twilio/Telnyx/SIP), numeri di telefono, inoltro chiamate, deployment produzione.
