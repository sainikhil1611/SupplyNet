# GSSI Pipeline Architecture Documentation

## Overview

The Global Supply Chain Stress Index (GSSI) Early Warning System is a comprehensive analytical framework that measures, forecasts, and interprets global supply chain stress and its macro-financial implications.

**Pipeline Entry Point:** `gssi-pipeline/main.py`  
**Output:** `outputs/gssi_export.json` → Frontend Dashboard

---

## Pipeline Flow (6 Phases)

```
┌─────────────────────────────────────────────────────────────────┐
│  PHASE 1: DATA ACQUISITION  (src/data/fetchers.py)             │
├─────────────────────────────────────────────────────────────────┤
│  Data Sources → Raw CSV Files                                     │
├─────────────────────────────────────────────────────────────────┤
│  • GSCPI (NY Fed Global Supply Chain Pressure Index) - WORKING   │
│    - Fetched live from: newyorkfed.org                            │
│    - Fallback: Synthetic crisis-simulated data                    │
│                                                                   │
│  • Shipping Costs (FRED API) - PARTIALLY WORKING                 │
│    - Airfreight CPI, Import Price Index                          │
│    - Requires: FRED_API_KEY in .env                              │
│    - Fallback: Synthetic data if no API key                      │
│                                                                   │
│  • Macro Indicators (FRED API) - PARTIALLY WORKING               │
│    - CPI, PCE, PPI, Industrial Production, Unemployment           │
│    - Yield spreads, Treasury rates, Consumer sentiment           │
│    - Fallback: Synthetic data                                    │
│                                                                   │
│  • Market Data (yfinance) - WORKING                              │
│    - S&P 500, VIX, WTI Oil                                       │
│    - Sector ETFs: XLB, XLP, XLE, XLF, XLV, XLI, XLRE, XLK, XLC, XLU │
│    - Calculates log returns                                      │
│                                                                   │
│  • Policy Uncertainty (MPU) - WORKING                              │
│    - Baker-Bloom-Davis Monetary Policy Uncertainty                │
│    - Fallback to EPU from FRED or synthetic                      │
│                                                                   │
│  OUTPUT: data/raw/all_data_raw.csv (merged dataset)                │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│  PHASE 2: GSSI CONSTRUCTION  (src/features/index_construction.py) │
├─────────────────────────────────────────────────────────────────┤
│  Implements NY Fed GSCPI Methodology - WORKING                 │
├─────────────────────────────────────────────────────────────────┤
│  1. Supply-side indicators:                                       │
│     - Airfreight CPI % change                                     │
│     - Import Price Index % change                                 │
│     - PPI (all goods, intermediate) % change                      │
│     - Original GSCPI value                                        │
│                                                                   │
│  2. Orthogonalization against demand proxies:                     │
│     - Industrial Production growth (removes demand effect)        │
│     - Unemployment gap (deviation from 10yr trend)                │
│                                                                   │
│  3. Standardization + PCA (1st principal component)               │
│                                                                   │
│  4. Regime Classification:                                        │
│     - normal: GSSI ≤ 1.0                                         │
│     - elevated: 1.0 < GSSI ≤ 2.0                                 │
│     - severe: 2.0 < GSSI ≤ 3.0                                   │
│     - critical: GSSI > 3.0                                       │
│                                                                   │
│  OUTPUT: data/processed/gssi.csv                                  │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│  PHASE 3: FEATURE ENGINEERING  (src/features/engineering.py)     │
├─────────────────────────────────────────────────────────────────┤
│  49+ Features Generated - WORKING                                │
├─────────────────────────────────────────────────────────────────┤
│  • GSSI Dynamics (9 features):                                    │
│    level, 3m/6m/12m change, 6m/12m volatility,                   │
│    >1SD/>2SD flags, acceleration                                  │
│                                                                   │
│  • Inflation Pipeline (15 features):                              │
│    CPI/PCE/PPI YoY, MoM annualized, 3m momentum                   │
│    PPI-CPI spread (pipeline pressure indicator)                  │
│                                                                   │
│  • Financial Conditions (4 features):                             │
│    Yield spread, 3m change, VIX, VIX>25 flag                      │
│                                                                   │
│  • Oil & Policy (4 features):                                     │
│    Oil YoY, 3m change, MPU, MPU 3m avg                          │
│                                                                   │
│  • Interaction Terms (3 features):                                │
│    GSSI×MPU, GSSI×Oil, GSSI×VIX                                  │
│                                                                   │
│  • Lagged Cross-Correlations (3 features):                        │
│    GSSI lagged 3, 6, 12 months                                   │
│                                                                   │
│  • Sector Returns (10 features):                                  │
│    Monthly returns for all 10 sector ETFs                          │
│                                                                   │
│  OUTPUT: data/processed/features.csv                              │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│  PHASE 4: VAR/SVAR MODEL  (src/models/var_model.py)              │
├─────────────────────────────────────────────────────────────────┤
│  Vector Autoregression - WORKING                                 │
├─────────────────────────────────────────────────────────────────┤
│  Endogenous variables: GSSI, Inflation, Stock Returns             │
│  Exogenous: MPU, Oil price change                                 │
│                                                                   │
│  Capabilities:                                                    │
│  • Stationarity tests (ADF)                                       │
│  • Granger causality tests (GSSI → other variables)             │
│  • IRF (Impulse Response Functions)                               │
│  • 12-month ahead forecasts                                       │
│                                                                   │
│  OUTPUT: VAR analysis + charts to outputs/                        │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│  PHASE 5: ML FORECASTING  (src/models/ml_models.py)              │
├─────────────────────────────────────────────────────────────────┤
│  XGBoost + LSTM Ensemble - WORKING                               │
├─────────────────────────────────────────────────────────────────┤
│  Targets: GSSI at 1m, 3m, 6m ahead                               │
│                                                                   │
│  XGBoost: 200 trees, max_depth=4, time-series CV                │
│  LSTM: 2-layer, 64 hidden units, 12-month sequences             │
│  (LSTM skipped if PyTorch not installed)                        │
│                                                                   │
│  Feature importance analysis included                             │
│                                                                   │
│  OUTPUT: Trained models + predictions                             │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│  PHASE 6: SECTOR RISK  (src/models/sector_risk.py)               │
├─────────────────────────────────────────────────────────────────┤
│  Li et al. (2025) Methodology - WORKING                          │
├─────────────────────────────────────────────────────────────────┤
│  • Sector VAR IRFs: 12-month impulse response to GSSI shock       │
│  • Cumulative sensitivity score per sector                        │
│  • Regime-conditional returns (normal/elevated/severe)          │
│                                                                   │
│  Ranking (most to least sensitive):                               │
│  Materials > Consumer Staples > Industrials > Real Estate > Energy │
│  > Healthcare > Financials > Utilities > Technology > Telecom     │
│                                                                   │
│  Portfolio signals generated based on current GSSI level          │
│                                                                   │
│  OUTPUT: Sector risk table + portfolio recommendations            │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│  EXPORT PHASE:  (main.py --export)                               │
├─────────────────────────────────────────────────────────────────┤
│  JSON Export for Frontend - WORKING                            │
├─────────────────────────────────────────────────────────────────┤
│  • gssi_timeseries: Full history with regime labels               │
│  • metrics: Current value, delta, regime, 6m change, 12m vol     │
│  • sectors: Static sensitivity list (HARDCODED - see below)       │
│  • inflation_impact: Pipeline stage estimates (HARDCODED)        │
│                                                                   │
│  OUTPUT: outputs/gssi_export.json → Backend/data/               │
└─────────────────────────────────────────────────────────────────┘
```

---

## Hardcoded vs. Working Components

### HARDCODED Components

| Component | Location | Issue | Impact |
|-----------|----------|-------|--------|
| **Sector Sensitivities** | `main.py:157-168` | Static list (Materials: 0.85, etc.) | **Medium** - Should be calculated from actual VAR IRF results |
| **Inflation Impact** | `main.py:172-178` | `impact = gssi_level * 10.0` arbitrary multipliers | **Low** - Estimates only, no empirical basis |
| **Region Data** | `regionData.ts` (Frontend) | Risk multipliers for chokepoints hardcoded | **Medium** - Based on research, not calculated from data |
| **Event Templates** | `regionData.ts` | Region-specific event text hardcoded | **Low** - UI enhancement, not core GSSI |
| **Portfolio Advice** | `sector_risk.py:132-147` | Text advice based on regime thresholds | **Low** - Presentation layer |
| **FRED API Key** | `.env` | Must be manually set | **High** - Without it, all macro data is synthetic |

### WORKING Components

| Component | Status | Evidence |
|-----------|--------|----------|
| Data fetching pipeline | ✅ LIVE | GSCPI from NY Fed, yfinance for markets |
| GSSI construction | ✅ WORKING | PCA on orthogonalized supply indicators |
| Feature engineering | ✅ WORKING | 49 features generated from raw data |
| VAR model | ✅ WORKING | ADF tests, Granger causality, IRFs |
| XGBoost forecaster | ✅ WORKING | Time-series CV, multi-horizon predictions |
| LSTM model | ⚠️ OPTIONAL | Works if PyTorch installed, skipped otherwise |
| Sector VAR IRFs | ✅ WORKING | Dynamic calculation per sector |
| JSON export | ✅ WORKING | Frontend receives live data |
| Frontend GSSI Dashboard | ✅ WORKING | Displays time series, sector sensitivities |

---

## 12-Hour Implementation Plan

Based on the GSSI Early Warning System case requirements:

### Required Deliverables

1. **Prototype analytical tool** (forecasting model) ✅ **DONE**
2. **Dashboard visualization** ✅ **DONE**
3. **Short presentation** explaining methodology ❌ **NEEDED**
4. **Sample analysis** showing stress impact on inflation/volatility ⚠️ **PARTIAL**
5. **Portfolio recommendations** ✅ **DONE**
6. **Improvement suggestions** ❌ **NEEDED**

### Hour-by-Hour Plan

**Hour 1-2: Fix Data Pipeline**
- Verify FRED_API_KEY is working
- Run full pipeline: `python main.py --all`
- Confirm real data is flowing (not synthetic)

**Hour 3-4: Replace Hardcoded Sector Sensitivities**
- Modify `run_export()` to pull from actual VAR results
- Export calculated IRF cumulative sensitivities instead of static list

**Hour 5-6: Sample Analysis Report**
- Create analysis report showing:
  - How GSSI predicted 2008, COVID, 2021 supply chain crisis
  - Inflation transmission lag analysis (PPI → CPI)
  - Sector performance during elevated vs normal regimes

**Hour 7-8: Frontend Integration**
- Connect GSSI dashboard to live backend data
- Add real-time GSSI value to main dashboard
- Show current regime + recommendation

**Hour 9-10: Documentation**
- Create methodology document explaining:
  - Data sources
  - Index construction (PCA, orthogonalization)
  - VAR model specification
  - ML forecasting approach
  - Sector sensitivity calculation

**Hour 11-12: Improvement Roadmap**
- Document "Next Steps" for real-world deployment:
  - Real-time data feeds (Bloomberg, Refinitiv)
  - Sentiment analysis integration (news, Twitter)
  - Nowcasting with daily data (currently monthly)
  - Regional disaggregation

---

## Current Status Summary

| Aspect | Status |
|--------|--------|
| Core GSSI Pipeline | ✅ Functional |
| Data Quality | ⚠️ Needs FRED API key for real macro data |
| Forecasting Models | ✅ XGBoost working, LSTM optional |
| Sector Analysis | ✅ Dynamic VAR IRFs working |
| Frontend Display | ✅ GSSI Dashboard page exists |
| Presentation Materials | ❌ Not started |
| Documentation | ⚠️ Partial (code comments only) |

---

## Usage Commands

```bash
# Fetch all data sources
python main.py --fetch

# Build GSSI, features, and models
python main.py --build

# Full pipeline end-to-end
python main.py --all

# Export JSON for frontend
python main.py --export

# Launch Streamlit dashboard
python main.py --dashboard
```

---

## Data Sources Reference

| Source | Provider | Frequency | Fallback |
|--------|----------|-----------|----------|
| GSCPI | NY Fed | Monthly | Synthetic with crisis spikes |
| Shipping Costs | FRED | Monthly | Random walk synthetic |
| Macro Indicators | FRED | Monthly | Random walk synthetic |
| Market Data | Yahoo Finance | Monthly (end-of-month) | N/A |
| Policy Uncertainty | policyuncertainty.com | Monthly | FRED EPU or synthetic |
| Sector ETFs | Yahoo Finance | Monthly | N/A |

---

## Model Specifications

### VAR Model
- **Endogenous:** GSSI, Inflation (CPI YoY), Stock Returns (S&P 500)
- **Exogenous:** Monetary Policy Uncertainty, Oil Price Change
- **Lags:** Selected via AIC (typically 2-6)
- **Tests:** ADF stationarity, Granger causality, IRF analysis

### XGBoost Forecaster
- **Horizons:** 1, 3, 6 months ahead
- **Features:** 49 engineered features
- **CV:** 5-fold time-series split
- **Hyperparameters:** 200 trees, max_depth=4, lr=0.05

### LSTM (Optional)
- **Architecture:** 2-layer, 64 hidden units
- **Sequence Length:** 12 months
- **Dropout:** 0.2
- **Epochs:** 100

---

## Key Metrics Explained

- **GSSI > 1.0:** Elevated stress regime - supply chain disruptions likely
- **GSSI > 2.0:** Severe stress - significant inflationary pressure expected
- **PPI-CPI Spread:** Pipeline inflation pressure (positive = more pressure coming)
- **Sector Sensitivity:** Cumulative 12-month return response to GSSI shock
- **Granger Causality:** Tests if GSSI predicts other macro variables

---

## Known Limitations

1. **Monthly frequency only** - No real-time/daily updates
2. **US-centric data** - Limited global supply chain granularity
3. **Synthetic fallback** - Without FRED API key, macro data is simulated
4. **Static sector weights** - Export uses hardcoded sensitivities
5. **No sentiment data** - News/social media not incorporated

---

## File Structure

```
gssi-pipeline/
├── main.py                    # Pipeline orchestrator
├── src/
│   ├── config.py             # Configuration (API keys, paths)
│   ├── data/
│   │   └── fetchers.py       # Data acquisition
│   ├── features/
│   │   ├── index_construction.py  # GSSI construction
│   │   └── engineering.py    # Feature engineering
│   └── models/
│       ├── var_model.py      # VAR/SVAR implementation
│       ├── ml_models.py      # XGBoost + LSTM
│       └── sector_risk.py    # Sector sensitivity analysis
├── data/
│   ├── raw/                  # Downloaded data
│   └── processed/            # GSSI + features
├── outputs/                  # Charts + JSON export
└── dashboard/
    └── app.py                # Streamlit dashboard
```
