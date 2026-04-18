# SupplyNet — Global Supply Chain Stress Index (GSSI) Early Warning System

An end-to-end system that measures and forecasts global supply chain stress, predicts its macro-financial impact, and visualizes it through an interactive dashboard. Built for the **GSSI Case Challenge**: detecting rising supply chain stress before it becomes a macro-financial crisis.

---

## Table of Contents

- [Problem Statement](#problem-statement)
- [Architecture Overview](#architecture-overview)
- [GSSI Pipeline (Python)](#gssi-pipeline-python)
- [Backend (Node.js / Express)](#backend-nodejs--express)
- [Frontend (Next.js)](#frontend-nextjs)
- [ML Models](#ml-models)
- [Data Sources](#data-sources)
- [Quick Start](#quick-start)
- [Project Structure](#project-structure)
- [Key Technical Decisions](#key-technical-decisions)

---

## Problem Statement

Global supply chain disruptions spread into inflation, market volatility, and economic instability. Financial institutions and policymakers need better tools to detect rising stress **before** it becomes a full macro-financial shock.

This project builds a **Global Supply Chain Stress Index (GSSI)** using economic, trade, energy, and market indicators, then applies forecasting models to predict future stress levels and evaluates how elevated stress affects inflation, asset prices, and sector risk.

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        GSSI Pipeline (Python)                   │
│  Data Fetchers → Index Construction → Feature Engineering       │
│       → VAR Model → XGBoost Forecasting → Sector Risk          │
│                         ↓ (JSON export)                         │
├─────────────────────────────────────────────────────────────────┤
│                      Backend (Node.js/Express)                  │
│  Serves GSSI data, crisis briefings, events, predictions        │
│  Integrations: Google Gemini                                    │
│                         ↓ (REST API)                            │
├─────────────────────────────────────────────────────────────────┤
│                       Frontend (Next.js 16)                     │
│  Dashboard • GSSI Monitor • Gas Stations                          │
│  Recharts • Leaflet Maps • Real-time data • ChatBot             │
└─────────────────────────────────────────────────────────────────┘
```

---

## GSSI Pipeline (Python)

Location: `gssi-pipeline/`

The core analytical engine. Constructs the GSSI index and runs all forecasting models in a 6-phase pipeline:

### Phase 1 — Data Acquisition (`src/data/fetchers.py`)

Fetches 5 data categories from external sources:

| Source | Series | Fallback |
|--------|--------|----------|
| **NY Fed GSCPI** | Official Global Supply Chain Pressure Index (xlsx) | Synthetic with crisis spikes |
| **FRED** | CPI, PCE, PPI, Industrial Production, Unemployment, Yield Spread, Treasury 2Y, Consumer Sentiment | Synthetic seeded random walks |
| **FRED** | Airfreight CPI, Import Price Index | Synthetic |
| **Yahoo Finance** | S&P 500, VIX, WTI Oil, 10 Sector ETFs (XLB, XLP, XLE, XLF, XLV, XLI, XLRE, XLK, XLC, XLU) | Skipped |
| **PolicyUncertainty.com** | Baker-Bloom-Davis Monetary Policy Uncertainty Index | FRED USEPUINDXM or synthetic |

All fetchers have synthetic data fallbacks so the pipeline runs end-to-end without API keys.

### Phase 2 — GSSI Construction (`src/features/index_construction.py`)

Follows the **NY Fed GSCPI methodology**:

1. **Select supply-side indicators** — airfreight CPI, import prices, PPI (all + intermediate), GSCPI
2. **Orthogonalize against demand** — regress each supply indicator on industrial production growth and unemployment gap (with 0-6 month lags) to isolate pure supply shocks
3. **Standardize** — zero mean, unit variance
4. **PCA** — extract first principal component as the GSSI
5. **Sign correction** — ensure positive GSSI = more stress (validated against GSCPI correlation)
6. **Regime classification** — Normal (<1σ), Elevated (1-2σ), Severe (2-3σ), Critical (>3σ)

### Phase 3 — Feature Engineering (`src/features/engineering.py`)

Builds a ~50-column feature matrix across 7 categories:

- **GSSI dynamics**: level, 3/6/12m momentum, volatility, acceleration, threshold flags
- **Inflation pipeline**: YoY, MoM annualized, 3m MoM for CPI/PCE/PPI; PPI-CPI spread
- **Financial conditions**: yield spread, VIX, S&P 500 returns and volatility
- **Oil & policy**: WTI YoY and 3m change, MPU level and 3m average
- **Interaction terms**: GSSI × MPU, GSSI × oil change, GSSI × VIX
- **Lagged cross-correlations**: GSSI at 3/6/12m lags for inflation prediction
- **Sector returns**: log returns for all 10 sector ETFs

### Phase 4 — VAR / SVAR Model (`src/models/var_model.py`)

Vector Autoregression on endogenous variables [GSSI, Inflation, Stock Returns] with exogenous controls [MPU, Oil]:

- Automatic lag selection via AIC
- Granger causality tests (GSSI → Inflation, GSSI → Stock Returns)
- Impulse Response Functions — traces a 1σ GSSI shock through the system over 24 months
- Forecast Error Variance Decomposition

### Phase 5 — ML Forecasting (`src/models/ml_models.py`)

**XGBoost** with TimeSeriesSplit cross-validation (5 folds) for multi-horizon forecasting:

- **1-month ahead**: short-term stress prediction
- **3-month ahead**: medium-term outlook
- **6-month ahead**: strategic planning horizon

Reports RMSE and MAE for each horizon. Feature importance analysis identifies key predictors.

### Phase 6 — Sector Risk Analysis (`src/models/sector_risk.py`)

Estimates sector-level sensitivity to GSSI shocks using sectoral VAR:

- Computes β-sensitivity of each sector's returns to GSSI innovations
- Regime-conditional return analysis (how sectors perform during Normal vs. Elevated vs. Severe stress)
- Generates actionable portfolio signals: overweight/underweight recommendations by regime

### Running the Pipeline

```bash
cd gssi-pipeline
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# Full pipeline (fetch + build + export)
python main.py --all

# Individual phases
python main.py --fetch      # Data acquisition only
python main.py --build      # Build GSSI + models (uses cached data)
python main.py --export     # Export JSON for frontend
python main.py --dashboard  # Launch Streamlit dashboard
```

**Environment variables** (optional):
```
FRED_API_KEY=your_fred_api_key   # For real economic data (free at https://fred.stlouisfed.org/docs/api/api_key.html)
```

---

## Backend (Node.js / Express)

Location: `Backend/`

REST API server that serves pipeline outputs and handles real-time features.

### API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/gssi/data` | GET | Full GSSI dataset (timeseries, metrics, sectors, inflation impact) |
| `/api/gssi/metrics` | GET | Current GSSI value, regime, delta, volatility |
| `/api/gssi/timeseries?months=N` | GET | GSSI time series (last N months) |
| `/api/gssi/forecast` | GET | 6-month GSSI forecast (AR(6) model) |
| `/api/gssi/sectors` | GET | Sector sensitivity data |
| `/api/gssi/signals` | GET | Portfolio signals: regime, advice, over/underweight |
| `/api/events` | GET | Latest geopolitical events (mock data) |
| `/api/crisis/briefing` | GET | AI-generated crisis briefing (Gemini) |
| `/api/shipping/status` | GET | Tanker tracking metrics (mock data) |
| `/api/charts/risk-oil` | GET | Risk vs. oil price trend data (mock data) |
| `/api/map/data?region=X` | GET | Map markers for geopolitical events (mock data) |
| `/api/chat` | POST | ChatBot powered by Gemini 2.5 Flash |

### GSSI Data Flow

The backend loads `gssi_export.json` (produced by the pipeline's `--export` step). If no pipeline data exists, it generates realistic fallback data with known stress events (COVID, supply chain crisis, Ukraine) baked in.

### External Integrations

- **Google Gemini** — powers ChatBot and AI crisis briefing analysis

---

## Frontend (Next.js)

Location: `Frontend/`

Built with **Next.js 16**, **React 19**, **Recharts**, **Leaflet**, and **Tailwind CSS 4**.

### Pages

| Route | Description |
|-------|-------------|
| `/` | **StraitWatch Dashboard** — Global risk map, crisis briefing, event feed, risk-oil chart, shipping status, ChatBot |
| `/gssi-dashboard` | **GSSI Early Warning System** — Time series chart, forecast, sector sensitivity, inflation impact pipeline, regime signals |
| `/gas-stations` | **Gas Stations Map** — Nearby gas stations with real-time prices (Leaflet) |

### Key Components

| Component | What it does |
|-----------|-------------|
| `GSSITimeSeries` | Interactive GSSI chart with regime color bands (green/yellow/orange/red) |
| `GSSIForecast` | 6-month ahead forecast visualization |
| `GSSISectorSensitivity` | Bar chart of sector β-sensitivities to GSSI shocks |
| `GSSIInflationImpact` | Inflation pipeline waterfall: PPI Crude → PPI Intermediate → PPI Finished → PCE Goods → PCE Headline |
| `GSSISignalsPanel` | Current regime, GSSI value, portfolio advice, over/underweight signals |
| `GlobalRiskMap` | Leaflet map with geopolitical event markers |
| `RiskOilPriceChart` | Dual-axis chart: geopolitical risk vs. WTI crude oil price |
| `CrisisBriefing` | AI-generated event summary with risk score and predicted oil impact |
| `EventFeed` | Real-time event feed with severity tags |
| `ShippingStatus` | Maritime metrics: tankers in region, avg speed, reroutes |
| `ChatBot` | StraitWatch AI assistant (Gemini-powered) |

---

## ML Models

Location: `MLmodel/`

Additional standalone ML models for oil price prediction:

- `EventsToOil.py` — Maps geopolitical events to oil price movements using gradient boosted classification
- `predict_events.py` — Event prediction pipeline
- `mock_dataset.py` — Synthetic event dataset generation
- `generate_realistic_predictions.py` — Produces `oil_price_predictions.csv` for the frontend
- `oil_move_model.pkl` — Pre-trained model artifact

### Jupyter Notebooks

- `crude_oil_news_analysis.ipynb` — NLP analysis of crude oil news headlines (sentiment, topic modeling)
- `oil_volatility_model.ipynb` — GARCH-family volatility modeling for oil prices

---

## Data Sources

| Dataset | Source | Frequency | Purpose |
|---------|--------|-----------|---------|
| GSCPI | NY Federal Reserve | Monthly | Official supply chain pressure baseline |
| CPI, PCE, PPI | FRED (BLS) | Monthly | Inflation pipeline tracking |
| Industrial Production | FRED | Monthly | Demand proxy for orthogonalization |
| Unemployment Rate | FRED | Monthly | Demand proxy |
| Yield Spread (10Y-2Y) | FRED | Daily→Monthly | Financial conditions |
| Consumer Sentiment | FRED (UMich) | Monthly | Demand conditions |
| S&P 500, Sector ETFs | Yahoo Finance | Monthly | Market and sector returns |
| VIX | Yahoo Finance (CBOE) | Monthly | Market volatility |
| WTI Crude Oil | Yahoo Finance | Monthly | Energy prices |
| Monetary Policy Uncertainty | PolicyUncertainty.com | Monthly | Policy risk |
| Geopolitical Events | Mock data | Real-time | Event-driven risk |

---

## Quick Start

### Prerequisites

- **Python 3.12** (for the GSSI pipeline)
- **Node.js 18+** (for Backend and Frontend)

### 1. Run the GSSI Pipeline

```bash
cd gssi-pipeline
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python main.py --all
```

This fetches data, builds the GSSI index, trains models, and exports results.

### 2. Start the Backend

```bash
cd Backend
npm install
cp .env.example .env    # Add your API keys (all optional)
npm run dev             # Runs on http://localhost:8001
```

### 3. Start the Frontend

```bash
cd Frontend
npm install
npm run dev             # Runs on http://localhost:3000
```

### Environment Variables

**Backend `.env`:**
```
PORT=8001
GEMINI_API_KEY=              # For ChatBot and crisis briefings
```

**GSSI Pipeline `.env`:**
```
FRED_API_KEY=                # For real FRED data (free key)
```

All API keys are optional — the system generates synthetic/fallback data when keys are missing.

---

## Project Structure

```
SupplyNet/
├── gssi-pipeline/                # Python analytical engine
│   ├── main.py                   # CLI entry point (--fetch, --build, --all, --export, --dashboard)
│   ├── requirements.txt
│   ├── dashboard/
│   │   └── app.py                # Streamlit dashboard
│   ├── src/
│   │   ├── config.py             # FRED key, paths, thresholds
│   │   ├── data/
│   │   │   └── fetchers.py       # 5 data source fetchers with fallbacks
│   │   ├── features/
│   │   │   ├── index_construction.py  # PCA-based GSSI construction
│   │   │   └── engineering.py         # 50-feature matrix builder
│   │   └── models/
│   │       ├── var_model.py      # VAR/SVAR + Granger + IRF
│   │       ├── ml_models.py      # XGBoost multi-horizon forecaster
│   │       └── sector_risk.py    # Sector sensitivity + regime analysis
│   ├── data/
│   │   ├── raw/                  # Fetched CSV files
│   │   └── processed/            # GSSI index + feature matrix
│   └── outputs/
│       └── gssi_export.json      # JSON export for web frontend
│
├── Backend/                      # Node.js REST API
│   ├── src/
│   │   └── index.js              # Express server + all endpoints
│   └── data/
│       └── gssi_export.json      # Copied from pipeline
│
├── Frontend/                     # Next.js 16 dashboard
│   ├── src/
│   │   ├── app/
│   │   │   ├── page.tsx          # Main dashboard (StraitWatch)
│   │   │   ├── gssi-dashboard/   # GSSI Early Warning System
│   │   │   └── gas-stations/     # Gas station finder
│   │   ├── components/           # React components
│   │   └── lib/
│   │       ├── api.ts            # Backend API client
│   │       └── api-types.ts      # TypeScript interfaces
│   └── public/
│       └── oil_price_predictions.csv
│
├── MLmodel/                      # Standalone ML models
│   ├── EventsToOil.py            # Event → oil price impact model
│   ├── predict_events.py
│   ├── mock_dataset.py
│   ├── generate_realistic_predictions.py
│   └── oil_move_model.pkl
│
├── crude_oil_news_analysis.ipynb # NLP analysis notebook
├── oil_volatility_model.ipynb    # GARCH volatility notebook
└── gssi_implementation_guide.jsx # Implementation specification
```

---

## Key Technical Decisions

1. **Orthogonalization before PCA** — Following NY Fed GSCPI methodology, we regress supply indicators against demand proxies (IP growth, unemployment gap with lags) before extracting the principal component. This isolates genuine supply-side stress from demand-driven price changes.

2. **Synthetic fallbacks everywhere** — Every data fetcher generates deterministic synthetic data (seeded RNG) when APIs are unavailable. The pipeline always runs end-to-end, making it reproducible and demo-friendly.

3. **Multi-horizon forecasting** — XGBoost models at 1/3/6 month horizons with TimeSeriesSplit CV prevent look-ahead bias. Feature importance analysis identifies which indicators matter most at each horizon.

4. **Regime-conditional analysis** — Portfolio recommendations change based on GSSI regime (Normal → risk-on cyclicals; Severe → defensive staples/healthcare + VIX hedges).

5. **Inflation pipeline tracking** — The waterfall from PPI Crude Materials → PPI Intermediate → PPI Finished → PCE Goods → PCE Headline quantifies how supply chain stress transmits into consumer prices.

6. **Immutable state patterns in Next.js** — Module-level arrays use spread/slice instead of push/shift to avoid SSR frozen object errors.

7. **Pipeline → JSON → API pattern** — The Python pipeline exports a single `gssi_export.json` that the Node backend serves. This decouples the analytical engine from the web layer — the pipeline can run on a schedule (cron) independently of the web server.
