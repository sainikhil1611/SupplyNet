# SupplyNet — Global Supply Chain Stress Index (GSSI) Early Warning System

SupplyNet measures and forecasts global supply chain stress, projects its
macro-financial impact, and visualizes it through an interactive dashboard.
Four independent components, no shared build system:

- **`gssi-pipeline/`** — Python analytical engine. Fetches economic/market
  data, constructs the GSSI index (NY Fed GSCPI methodology), engineers ~50
  features, fits a VAR model and an XGBoost forecaster, scores sector risk,
  and exports `gssi_export.json` for the web layer. See
  [ARCHITECTURE.md](ARCHITECTURE.md) for the full 6-phase pipeline breakdown.
- **`Backend/`** — Node.js 22 / Express 4 (ESM) REST API. Serves the pipeline
  export, crisis briefings, and a Gemini-powered chatbot; proxies sentiment
  scoring to ML_Pred.
- **`Frontend/`** — Next.js 16 / React 19 / TypeScript dashboard (Recharts,
  Leaflet, Tailwind 4).
- **`ML_Pred/`** — standalone Flask microservice that scores domain-specific
  sentiment (finance/tech/business/politics/law) with a multi-adapter RoBERTa
  model. Formerly named `LexiSnap`; some internal identifiers (env var
  prefixes, log lines) still say `LEXISNAP_*`/"LexiSnap" — cosmetic only, not
  a functional issue.

```
┌─────────────────────────────────────────────────────────────────┐
│                    gssi-pipeline (Python, batch)                 │
│  fetch → GSSI construction → features → VAR → XGBoost → sectors  │
│                    ↓ writes gssi_export.json                     │
│              (shared volume in containers, or                    │
│               ../Backend/data/ on bare-metal host)                │
├─────────────────────────────────────────────────────────────────┤
│                  Backend (Node.js / Express, :8001)               │
│  Serves GSSI data, crisis briefings (Gemini), chat, sentiment     │
│  proxy  ──HTTP──▶  ML_Pred (Flask, :8765)                         │
├─────────────────────────────────────────────────────────────────┤
│                  Frontend (Next.js 16, :3000)                     │
│  Dashboard • GSSI Monitor • Gas Stations                          │
└─────────────────────────────────────────────────────────────────┘
```

`gssi-pipeline` is a **batch job**, not a long-running service: it runs on
demand (or on a schedule), writes `gssi_export.json`, and exits. The Backend
reads that file on every request — no restart needed after a fresh pipeline
run. Without a pipeline run, the Backend serves built-in fallback data with
known stress events (COVID, 2021 supply chain crisis, Ukraine) baked in, so
the dashboard is never empty.

---

## Quick start (devcontainer — recommended)

1. Prereqs: [Docker](https://docs.docker.com/get-docker/), [VS Code](https://code.visualstudio.com/) + the "Dev Containers" extension.
2. Open this folder in VS Code → "Reopen in Container" when prompted. This
   starts `frontend`, `backend`, and `ml-pred` via `docker-compose.yml` and
   attaches to the `backend` service; `postCreateCommand` runs `npm ci` for
   both Backend and Frontend automatically.
3. Copy env files and fill in real values (all optional — see the
   [Environment variables](#environment-variables) table):
   ```bash
   cp Backend/.env.example Backend/.env
   cp Frontend/.env.example Frontend/.env
   cp ML_Pred/.env.example ML_Pred/.env
   cp gssi-pipeline/.env.example gssi-pipeline/.env
   ```
   `docker-compose.yml` loads `Backend/.env`, `ML_Pred/.env`, and
   `gssi-pipeline/.env` into their respective containers at runtime via
   `env_file:` (each is `required: false`, so `docker compose up` still
   works with none of them present). So `NEWS_API_KEY`, `GEMINI_API_KEY`,
   `CORS_ORIGIN`, and `FRED_API_KEY` reach their containers automatically —
   no root `.env` or shell export needed.

   **Exception: `Frontend/.env`.** `NEXT_PUBLIC_*` vars are inlined into the
   client bundle at **build** time by Next.js, so `env_file` (which only
   injects runtime container env) can't deliver them — copying
   `Frontend/.env` alone has no effect on the compose-built image. To
   override `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_OPENWEATHER_API_KEY`, set
   them as compose build args instead: put them in a root `.env` (gitignored,
   next to `docker-compose.yml`) or export them in your shell, then rebuild:
   ```bash
   echo "NEXT_PUBLIC_OPENWEATHER_API_KEY=..." >> .env   # repo-root .env
   docker compose build frontend && docker compose up -d frontend
   ```
4. From a terminal attached to the container (or `docker compose exec backend bash`):
   ```bash
   cd Backend && npm run dev     # http://localhost:8301 (forwarded)
   ```
   In a second terminal: `cd Frontend && npm run dev` → http://localhost:3300.
   `ml-pred` is already running as its own compose service (http://localhost:8765).

The devcontainer forwards container ports 3000 (frontend), 8001 (backend),
8765 (ml-pred) directly out of the containers via VS Code's own port
forwarding. docker-compose separately *publishes* those same container
ports to the host as 3300, 8301, 8765 — shifted off the more common
3000/8000/8001 so this project can run alongside others on a shared Docker
daemon without port clashes.

### Running the pipeline in the devcontainer

The pipeline is excluded from the default `docker compose up` (it's a batch
job, not a service — see `profiles: ["batch"]` in `docker-compose.yml`). Run
it on demand from a host terminal (outside the VS Code integrated terminal,
which is attached to `backend`):
```bash
docker compose run --rm gssi-pipeline
```
This writes `gssi_export.json` to the `gssi-shared-data` named volume, which
`backend` mounts read-only at `/shared/gssi` (`GSSI_EXPORT_DIR`). The next
Backend request picks it up immediately.

---

## Manual setup (no devcontainer / no Docker)

**GSSI pipeline** (from repo root):
```bash
cd gssi-pipeline
python -m venv .venv && source .venv/bin/activate   # requires Python 3.12 — see .python-version
pip install -r requirements.txt
# On macOS, XGBoost needs OpenMP: brew install libomp
python main.py --all      # fetch + build + export (or --export alone to reuse the committed CSVs)
```

**Backend** (from `Backend/`):
```bash
npm install
cp .env.example .env      # fill in real values, all optional
npm run dev                # http://127.0.0.1:8001 (node --watch)
```

**Frontend** (from `Frontend/`):
```bash
npm install
cp .env.example .env
npm run dev                 # http://127.0.0.1:3000
```

**ML_Pred sentiment service** (from `ML_Pred/`):
```bash
./run_server.sh            # creates .venv, installs requirements.txt, runs sentiment_server.py
# or manually:
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
python sentiment_server.py  # http://127.0.0.1:8765
```
Without a trained `domain_sentiment_model.pt`, the server still starts:
`/health` returns `200` with `"ok": false, "model_loaded": false`, and
`/score` returns a clean `503 model_not_found` — see
[Training / providing the sentiment model](#training--providing-the-sentiment-model).

---

## Environment variables

All variables are optional across all four components — nothing crashes on
startup when a key is unset; each integration degrades to fallback/synthetic
data or a clean error response instead.

**In `docker compose`**: `Backend/.env`, `ML_Pred/.env`, and
`gssi-pipeline/.env` are loaded into their containers at runtime via
`env_file:` in `docker-compose.yml` (each `required: false`, so `up` works
fine with none of them present). `Frontend/.env` is the one exception — see
the build-time note under `Frontend/.env` below.

### `Backend/.env`

| Variable | Purpose | Behavior when unset |
|---|---|---|
| `PORT` | Express listen port | Defaults to `8001` |
| `NEWS_API_KEY` | NewsAPI.org key for live headlines | `/api/events`, `/api/map/data`, `/api/sentiment/trending-news` return empty/error-flagged responses |
| `GEMINI_API_KEY` | Google Gemini API key | `/api/chat` and crisis-briefing enrichment fall back to local heuristic replies (no LLM) |
| `LEXISNAP_SENTIMENT_URL` | Base URL of the ML_Pred service | Defaults to `http://127.0.0.1:8765`; docker-compose sets it to `http://ml-pred:8765` |
| `GSSI_EXPORT_DIR` | Directory containing `gssi_export.json` | Falls back to `./data/gssi_export.json`, then `../gssi-pipeline/outputs/gssi_export.json`, then built-in synthetic fallback data |
| `CORS_ORIGIN` | Comma-separated allow-list of origins | Reflects any request `Origin` (fine for local dev; no cookies/credentials are ever sent) |

### `Frontend/.env` (`NEXT_PUBLIC_*` — inlined at **build** time, not read at runtime)

| Variable | Purpose | Behavior when unset |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Backend base URL | Frontend API calls silently no-op (no crash, no data) |
| `NEXT_PUBLIC_OPENWEATHER_API_KEY` | Weather overlay on the maritime map | Overlay is simply not offered |

**In `docker compose`**, these are **not** read from `Frontend/.env` — Next.js
bakes `NEXT_PUBLIC_*` values into the client JS at build time, and by the
time a container is running that build already happened, so `env_file:`
(runtime-only) can't reach them. `docker-compose.yml` instead passes them as
build `args:` on the `frontend` service, resolved from a **repo-root**
`.env` or the invoking shell — never from `Frontend/.env`. To change them:
put `NEXT_PUBLIC_...=...` in a root `.env` (gitignored) or `export` it, then
`docker compose build frontend`. Manual/bare-metal `npm run dev` and
`npm run build` *do* read `Frontend/.env` normally (standard Next.js
behavior, unaffected by compose).

### `ML_Pred/.env`

| Variable | Purpose | Behavior when unset |
|---|---|---|
| `LEXISNAP_SENTIMENT_HOST` | Flask bind host | Defaults to `127.0.0.1`; docker-compose sets `0.0.0.0` so the Backend container can reach it by service name |
| `LEXISNAP_SENTIMENT_PORT` | Flask bind port | Defaults to `8765` |
| `SENTIMENT_MODEL_PATH` (or legacy `LEXISNAP_MODEL_PATH`) | Path to trained `.pt` weights | Falls back to `ML_Pred/domain_sentiment_model.pt`; if that file also doesn't exist, `/health` reports `model_loaded: false` and `/score` returns `503 model_not_found` — documented, graceful degraded state, not a crash |

### `gssi-pipeline/.env`

| Variable | Purpose | Behavior when unset |
|---|---|---|
| `FRED_API_KEY` | Federal Reserve Economic Data API key | Falls back to synthetic random-walk data for shipping-cost and macro series — no crash |
| `GSSI_EXPORT_DIR` | Where to copy `gssi_export.json` after `--export` | Defaults to the sibling `../Backend/data/` directory; docker-compose points this at the shared volume also mounted into `backend` |

**Note on the FRED key**: this repo's `gssi-pipeline/.env` contains a real,
gitignored (never committed) `FRED_API_KEY`. Because it sat in a local `.env`
file in a shared project folder, it is flagged here for **rotation as a
precaution**, independent of whether it was ever exposed.

---

## API reference (Backend, `:8001`)

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/gssi/data` | Full GSSI dataset (timeseries, metrics, sectors, inflation impact, forecast) |
| GET | `/api/gssi/metrics` | Current GSSI value, regime, delta, volatility |
| GET | `/api/gssi/timeseries?months=N` | GSSI time series (last N months) |
| GET | `/api/gssi/forecast` | 6-month GSSI forecast |
| GET | `/api/gssi/sectors` | Sector sensitivity data |
| GET | `/api/gssi/signals` | Portfolio signals: regime, advice, over/underweight |
| GET | `/api/events` | Geopolitical events (NewsAPI if configured, else mock) |
| GET | `/api/crisis/briefing` | AI-generated crisis briefing (Gemini if configured, else heuristic fallback) |
| GET | `/api/shipping/status` | Tanker tracking metrics (mock data) |
| GET | `/api/charts/risk-oil` | Risk vs. oil price trend data |
| GET | `/api/map/data?region=X` | Map markers for geopolitical events |
| GET | `/api/sentiment/trending-news` | Trending headlines scored via ML_Pred |
| POST | `/api/chat` | ChatBot (Gemini if configured, else local fallback) |

No dedicated `/health` route exists on the Backend; `GET /api/gssi/metrics`
is a reliable liveness smoke test (always returns `200` — either from a real
pipeline export or the built-in fallback data).

### ML_Pred (`:8765`)

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | `{"ok", "model_path", "model_loaded", "hint"}` — always `200`, `ok` reflects whether the weights file exists |
| POST | `/score` | `{"items":[{"text","domain"}]}` → per-item scores + aggregate. Returns `503 model_not_found` if no trained weights are available — **this is expected, documented behavior in this repo, since no trained model ships with it.** |

---

## Training / providing the sentiment model

`ML_Pred/domain_sentiment_model.pt` is **not shipped in this repository**
(gitignored — large binary ML weights). `ML_Pred/domain_updated.py` defines
`DomainSentimentPipeline`, a multi-domain (finance/tech/business/politics/law)
adapter-based sentiment classifier on top of `roberta-base`, trainable with:

```bash
cd ML_Pred
python domain_updated.py
```

**This is not currently reproducible out of the box in this repo**: the
`__main__` block's own comment says "Seed JSONL files are not in Git. Run
once: `python seed_training_data.py`" — but `seed_training_data.py` does not
exist anywhere in this repository, and none of the `data/*.jsonl` files it
would produce (`finance_phrasebank.jsonl`, `tech_news.jsonl`, etc.) are
present either. Training from scratch therefore requires first writing that
seeding step and sourcing labeled data per domain — out of scope for this
containerization pass.

**To provide a model without retraining**, get a `domain_sentiment_model.pt`
file trained elsewhere (compatible with the `Config`/`MultiDomainModel`
classes in `domain_updated.py`) and either:
- drop it at `ML_Pred/domain_sentiment_model.pt`, or
- set `SENTIMENT_MODEL_PATH` (bare metal) / bind-mount it and set
  `SENTIMENT_MODEL_PATH` in `docker-compose.yml`'s commented-out `ml-pred`
  block (`volumes: - /path/to/domain_sentiment_model.pt:/models/domain_sentiment_model.pt:ro`).

Inference always runs on CPU regardless of what device the checkpoint was
trained on (`sentiment_server.py` forces `.to("cpu")` on load) — this is also
why the Docker image installs the CPU-only PyTorch wheel (see
[GPU note](#gpu-out-of-scope) below).

### GPU (out of scope)

`ML_Pred/Dockerfile` installs `torch` from the PyTorch **CPU** wheel index
(`https://download.pytorch.org/whl/cpu`) before installing
`requirements.txt`, so `pip` finds the constraint already satisfied and never
pulls the default CUDA/cuDNN-bundled wheel (multiple GB, unusable without a
GPU passthrough anyway). Training a new model on a GPU is unaffected — do
that outside this container, on a machine with CUDA — but the served
inference container is CPU-only by design and not benchmarked here.

---

## Testing

No automated test suite exists in any of the four components (no
`*.test.*`/`test_*.py` files, no test script in either `package.json`).
Verification in this pass was manual/behavioral:

- All four Docker images build successfully.
- `docker compose up frontend backend ml-pred` — all three services start
  and respond: Frontend `GET /` → `200`; Backend `GET /api/gssi/metrics` →
  `200` (fallback data); ML_Pred `GET /health` → `200` (`ok: false`,
  no model shipped) and `POST /score` → `503 model_not_found` (documented,
  not a bug).
- `docker compose run --rm gssi-pipeline` (batch job) writes
  `gssi_export.json` to the shared volume; the Backend's next
  `/api/gssi/metrics` response changes to reflect the freshly computed
  values — confirms the pipeline → shared volume → Backend read path works
  end-to-end.
- `npx @devcontainers/cli up` + `exec` — devcontainer builds, `postCreateCommand`
  installs Backend and Frontend dependencies, and an exec'd shell can reach
  `ml-pred` by its compose service name.
- **Not verified** (no real API keys available in this pass): actual Gemini
  chat/briefing output, live NewsAPI headlines, live FRED macro data, and
  OpenWeatherMap overlay data. Their absence-of-key fallback paths were
  exercised and confirmed clean (no crashes, sensible fallback responses).

---

## Deployment

Each component is an independent image; `docker-compose.yml` at the repo
root wires them together for local/staging use with container name prefix
`supplynet-` and host ports shifted to `3300`/`8301`/`8765` to avoid clashing
with other projects on a shared Docker daemon:

```bash
docker compose build
docker compose up -d frontend backend ml-pred   # gssi-pipeline is batch-only
docker compose run --rm gssi-pipeline           # run the pipeline on demand
```

To build/run components independently for production:

```bash
# Frontend (from Frontend/) — multi-stage build, Next.js "standalone" output
docker build -t supplynet-frontend --build-arg NEXT_PUBLIC_API_URL=https://your-backend.example.com .
docker run -p 3000:3000 supplynet-frontend

# Backend (from Backend/)
docker build -t supplynet-backend .
docker run --env-file .env -p 8001:8001 supplynet-backend

# ML_Pred (from ML_Pred/)
docker build -t supplynet-ml-pred .
docker run --env-file .env -p 8765:8765 supplynet-ml-pred

# gssi-pipeline (from gssi-pipeline/) — run to completion, not a server
docker build -t supplynet-gssi-pipeline .
docker run --env-file .env -v gssi-data:/app/outputs supplynet-gssi-pipeline
```

When deploying, set `CORS_ORIGIN` on the Backend to the Frontend's real
origin, and point `NEXT_PUBLIC_API_URL` at the Backend's real origin — both
must be set at Frontend **build** time, not just at runtime.

This container set runs on any host (Fly.io, Render, a VPS with Docker) —
see [DEPLOYMENT.md](../DEPLOYMENT.md) in the Projects root for the general
walkthrough.

---

## Project structure

```
SupplyNet/
├── gssi-pipeline/            # Python analytical engine (batch job)
│   ├── main.py                # CLI: --fetch / --build / --export / --all / --dashboard
│   ├── src/{data,features,models}/
│   ├── data/{raw,processed}/  # committed sample CSVs
│   ├── outputs/                # gssi_export.json (gitignored), charts, ml_predictions.json
│   └── Dockerfile
├── Backend/                   # Node.js / Express REST API
│   ├── src/index.js
│   ├── data/                  # local gssi_export.json cache (gitignored)
│   └── Dockerfile
├── Frontend/                  # Next.js 16 dashboard
│   ├── src/{app,components,lib}/
│   └── Dockerfile
├── ML_Pred/                   # Flask sentiment microservice
│   ├── domain_updated.py      # DomainSentimentPipeline, Config, training entry point
│   ├── sentiment_server.py    # Flask app: /health, /score
│   └── Dockerfile
├── .devcontainer/devcontainer.json
├── docker-compose.yml
├── ARCHITECTURE.md            # deep dive on the gssi-pipeline's 6 phases
└── AI_USAGE_REPORT.md
```

---

## Known limitations

- **No test suite** in any of the four components.
- **`ML_Pred` model not shipped and not currently retrainable from this repo
  alone** — `seed_training_data.py`, referenced by `domain_updated.py`'s own
  entry point, does not exist in the repository, nor do the training JSONL
  files it would generate. `/score` returns a documented `503` without an
  externally supplied model.
- **Hardcoded sector sensitivities and inflation-impact multipliers** in
  `gssi-pipeline/main.py`'s export step (static research-based values, not
  computed from the live VAR/IRF results) — see
  [ARCHITECTURE.md](ARCHITECTURE.md#hardcoded-vs-working-components) for the
  full list.
- **CORS defaults to reflecting any Origin** when `CORS_ORIGIN` is unset —
  acceptable because no route sets cookies or reads credentials, but should
  be scoped explicitly before any public deployment.
- **Gemini/NewsAPI/FRED-dependent behavior is unverified in this pass** — this
  containerization/fix pass confirmed each integration's graceful,
  no-crash fallback path with no API keys present; it did not exercise real
  Gemini chat responses, live NewsAPI headlines, or live FRED macro data,
  all of which require real keys and quota.
- **`LEXISNAP_*` naming survives in a few places** (env var names in
  ML_Pred, backend proxy variable name, log line "LexiSnap sentiment
  server") after the `LexiSnap → ML_Pred` directory rename — cosmetic only,
  does not affect behavior.
- Backend's `CORS_ORIGIN`/`NEWS_API_KEY`/`GEMINI_API_KEY` and gssi-pipeline's
  `FRED_API_KEY` are all optional; a real `FRED_API_KEY` already present in
  this repo's local `gssi-pipeline/.env` (gitignored, never committed) is
  flagged for rotation as a precaution.
