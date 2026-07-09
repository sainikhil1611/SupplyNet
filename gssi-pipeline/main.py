"""
GSSI Early Warning System - Full Pipeline

Usage:
    python main.py --fetch     # Fetch all data (run once)
    python main.py --build     # Build GSSI + features + models
    python main.py --all       # Everything end-to-end
    python main.py --dashboard # Launch Streamlit dashboard
    python main.py --export    # Export JSON for web frontend
"""
import argparse
import json
import os
import sys

# Add project root to path
sys.path.insert(0, os.path.dirname(__file__))


def ensure_dirs():
    for d in ["data/raw", "data/processed", "outputs"]:
        os.makedirs(os.path.join(os.path.dirname(__file__), d), exist_ok=True)


def run_fetch():
    print("\n" + "=" * 60)
    print("PHASE 1: DATA ACQUISITION")
    print("=" * 60)
    from src.data.fetchers import fetch_all_data

    raw_data = fetch_all_data()
    return raw_data


def run_build(raw_data=None):
    import pandas as pd

    if raw_data is None:
        print("Loading cached raw data...")
        raw_data = pd.read_csv(
            os.path.join(os.path.dirname(__file__), "data/raw/all_data_raw.csv"),
            index_col=0,
            parse_dates=True,
        )

    # Build GSSI
    print("\n" + "=" * 60)
    print("PHASE 2: GSSI CONSTRUCTION")
    print("=" * 60)
    from src.features.index_construction import construct_gssi

    gssi = construct_gssi(raw_data)

    # Engineer features
    print("\n" + "=" * 60)
    print("PHASE 3: FEATURE ENGINEERING")
    print("=" * 60)
    from src.features.engineering import engineer_features

    features = engineer_features(raw_data, gssi)

    # VAR model
    print("\n" + "=" * 60)
    print("PHASE 4: VAR / SVAR MODEL")
    print("=" * 60)
    from src.models.var_model import GSSIVarModel

    var = GSSIVarModel(features)
    var_results = var.run_full_analysis()

    # ML forecasting
    print("\n" + "=" * 60)
    print("PHASE 5: ML FORECASTING")
    print("=" * 60)
    from src.models.ml_models import GSSIForecaster

    forecaster = GSSIForecaster(features)
    ml_results = forecaster.train_all()

    predictions = forecaster.predict(features)
    print(f"\n  Latest forecasts: {predictions}")

    # Persist ML predictions for web export (same run as training)
    pred_path = os.path.join(os.path.dirname(__file__), "outputs", "ml_predictions.json")
    os.makedirs(os.path.dirname(pred_path), exist_ok=True)
    with open(pred_path, "w") as f:
        json.dump(
            {
                "predictions": predictions,
                "last_date": gssi.index[-1].strftime("%Y-%m-%d"),
            },
            f,
            indent=2,
        )
    print(f"  Saved ML predictions to {pred_path}")

    # Sector risk
    print("\n" + "=" * 60)
    print("PHASE 6: SECTOR RISK ANALYSIS")
    print("=" * 60)
    from src.models.sector_risk import SectorRiskEngine

    risk_engine = SectorRiskEngine(features)
    sensitivities = risk_engine.compute_sector_sensitivities()
    regime_returns = risk_engine.regime_conditional_returns()

    current_gssi = float(gssi["gssi"].iloc[-1])
    signals = risk_engine.generate_signals(current_gssi, predictions)

    print("\n" + "=" * 60)
    print("PIPELINE COMPLETE")
    print("=" * 60)
    print(f"  GSSI latest value: {current_gssi:+.3f}")
    print(f"  Current regime:    {signals['current_regime']}")
    print(f"  Advice:            {signals['advice']}")
    print(f"\n  Outputs saved to: data/processed/ and outputs/")

    return {
        "gssi": gssi,
        "features": features,
        "predictions": predictions,
        "signals": signals,
        "sensitivities": sensitivities,
    }


def _regime_from_gssi_value(gssi: float) -> str:
    if gssi > 3.0:
        return "critical"
    if gssi > 2.0:
        return "severe"
    if gssi > 1.0:
        return "elevated"
    return "normal"


def expand_ml_predictions_to_monthly(last_date_str: str, p1: float, p3: float, p6: float):
    """Expand XGBoost 1/3/6-month horizons into six monthly points for the chart."""
    import pandas as pd

    last = pd.Timestamp(last_date_str)
    p1, p3, p6 = float(p1), float(p3), float(p6)
    vals = [
        p1,
        p1 + (p3 - p1) * 0.5,
        p3,
        p3 + (p6 - p3) * (1.0 / 3.0),
        p3 + (p6 - p3) * (2.0 / 3.0),
        p6,
    ]
    out = []
    for i in range(6):
        d = last + pd.DateOffset(months=i + 1)
        g = round(vals[i], 4)
        out.append(
            {
                "date": d.strftime("%Y-%m-%d"),
                "gssi": g,
                "regime": _regime_from_gssi_value(g),
            }
        )
    return out


def run_export():
    """Export all processed data as JSON for the web frontend."""
    import pandas as pd

    base = os.path.dirname(__file__)
    processed = os.path.join(base, "data", "processed")
    output = os.path.join(base, "outputs")

    gssi_path = os.path.join(processed, "gssi.csv")
    features_path = os.path.join(processed, "features.csv")

    if not os.path.exists(gssi_path):
        print("No processed data found. Run --build first.")
        return

    gssi = pd.read_csv(gssi_path, index_col=0, parse_dates=True)
    features = pd.read_csv(features_path, index_col=0, parse_dates=True)

    # GSSI time series
    gssi_data = []
    for date, row in gssi.iterrows():
        gssi_data.append(
            {
                "date": date.strftime("%Y-%m-%d"),
                "gssi": round(float(row["gssi"]), 4),
                "regime": row["regime"],
            }
        )

    # Latest metrics
    latest = gssi.iloc[-1]
    prev = gssi.iloc[-2] if len(gssi) > 1 else gssi.iloc[-1]
    six_ago = gssi.iloc[-7] if len(gssi) > 6 else gssi.iloc[0]

    metrics = {
        "current_gssi": round(float(latest["gssi"]), 3),
        "previous_gssi": round(float(prev["gssi"]), 3),
        "delta": round(float(latest["gssi"] - prev["gssi"]), 3),
        "regime": latest["regime"],
        "six_month_change": round(float(latest["gssi"] - six_ago["gssi"]), 3),
        "twelve_month_vol": round(float(gssi["gssi"].rolling(12).std().iloc[-1]), 3),
    }

    # Sector sensitivities (static from research)
    sectors = [
        {"sector": "Materials", "sensitivity": 0.85},
        {"sector": "Consumer Staples", "sensitivity": 0.72},
        {"sector": "Industrials", "sensitivity": 0.68},
        {"sector": "Real Estate", "sensitivity": 0.55},
        {"sector": "Energy", "sensitivity": 0.45},
        {"sector": "Healthcare", "sensitivity": 0.30},
        {"sector": "Financials", "sensitivity": 0.25},
        {"sector": "Utilities", "sensitivity": 0.20},
        {"sector": "Technology", "sensitivity": -0.15},
        {"sector": "Telecom", "sensitivity": -0.25},
    ]

    # Inflation pipeline impact estimates
    gssi_level = abs(float(latest["gssi"]))
    inflation_impact = [
        {"stage": "PPI Crude Materials", "impact": round(gssi_level * 10.0, 2)},
        {"stage": "PPI Intermediate", "impact": round(gssi_level * 3.5, 2)},
        {"stage": "PPI Finished Goods", "impact": round(gssi_level * 2.5, 2)},
        {"stage": "PCE Goods", "impact": round(gssi_level * 1.5, 2)},
        {"stage": "PCE Headline", "impact": round(gssi_level * 0.5, 2)},
    ]

    # ML forecast (from outputs/ml_predictions.json after `python main.py --build`)
    gssi_forecast = []
    forecast_meta = {
        "source": "none",
        "model": None,
        "note": "Run `python main.py --build` then `python main.py --export` to embed XGBoost forecasts.",
    }
    ml_path = os.path.join(output, "ml_predictions.json")
    if os.path.exists(ml_path):
        with open(ml_path, "r") as f:
            ml_blob = json.load(f)
        preds = ml_blob.get("predictions") or {}
        last_d = ml_blob.get("last_date") or gssi_data[-1]["date"]
        p1 = preds.get("1m_ahead")
        p3 = preds.get("3m_ahead")
        p6 = preds.get("6m_ahead")
        if p1 is not None and p3 is not None and p6 is not None:
            gssi_forecast = expand_ml_predictions_to_monthly(last_d, p1, p3, p6)
            forecast_meta = {
                "source": "pipeline_ml",
                "model": "xgboost_multi_horizon",
                "horizons_months": [1, 3, 6],
                "interpolation": "linear_between_ml_horizons",
            }

    export = {
        "gssi_timeseries": gssi_data,
        "metrics": metrics,
        "sectors": sectors,
        "inflation_impact": inflation_impact,
        "gssi_forecast": gssi_forecast,
        "forecast_meta": forecast_meta,
        "updated_at": pd.Timestamp.now().strftime("%Y-%m-%dT%H:%M:%SZ"),
    }

    export_path = os.path.join(output, "gssi_export.json")
    with open(export_path, "w") as f:
        json.dump(export, f, indent=2)

    print(f"Exported to {export_path}")

    # Also copy to the directory the Backend reads from. In containers this is a
    # shared volume (set GSSI_EXPORT_DIR to the mount path); on the host it defaults
    # to the sibling Backend/data/ directory.
    backend_data = os.environ.get("GSSI_EXPORT_DIR") or os.path.join(
        os.path.dirname(__file__), "..", "Backend", "data"
    )
    os.makedirs(backend_data, exist_ok=True)
    backend_export = os.path.join(backend_data, "gssi_export.json")
    with open(backend_export, "w") as f:
        json.dump(export, f, indent=2)
    print(f"Copied to {backend_export}")

    return export


def run_dashboard():
    import subprocess

    subprocess.run(
        [
            sys.executable,
            "-m",
            "streamlit",
            "run",
            os.path.join(os.path.dirname(__file__), "dashboard", "app.py"),
            "--server.headless",
            "true",
        ]
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="GSSI Pipeline")
    parser.add_argument("--fetch", action="store_true", help="Fetch all data")
    parser.add_argument("--build", action="store_true", help="Build GSSI + models")
    parser.add_argument("--all", action="store_true", help="Full pipeline")
    parser.add_argument("--export", action="store_true", help="Export JSON for frontend")
    parser.add_argument("--dashboard", action="store_true", help="Launch Streamlit")
    args = parser.parse_args()

    ensure_dirs()

    if args.all or args.fetch:
        raw = run_fetch()
    else:
        raw = None

    if args.all or args.build:
        run_build(raw)

    if args.all or args.export:
        run_export()

    if args.dashboard:
        run_dashboard()

    if not any([args.fetch, args.build, args.all, args.dashboard, args.export]):
        print("Usage: python main.py --all")
        print("       python main.py --fetch")
        print("       python main.py --build")
        print("       python main.py --export")
        print("       python main.py --dashboard")
