import pandas as pd
import numpy as np
from src.config import PROCESSED_DIR


def engineer_features(
    raw_data: pd.DataFrame,
    gssi: pd.DataFrame,
) -> pd.DataFrame:
    """
    Build the full feature matrix for forecasting.

    Feature categories:
    1. GSSI dynamics (level, momentum, volatility, regime)
    2. Inflation pipeline (PPI -> CPI/PCE transmission)
    3. Financial conditions (yields, spreads, VIX)
    4. Cross-interactions (GSSI x MPU, GSSI x oil)
    """
    df = raw_data.join(gssi[["gssi", "regime"]], how="inner")
    features = pd.DataFrame(index=df.index)

    # 1. GSSI DYNAMICS
    features["gssi"] = df["gssi"]
    features["gssi_3m_chg"] = df["gssi"] - df["gssi"].shift(3)
    features["gssi_6m_chg"] = df["gssi"] - df["gssi"].shift(6)
    features["gssi_12m_chg"] = df["gssi"] - df["gssi"].shift(12)
    features["gssi_vol_6m"] = df["gssi"].rolling(6).std()
    features["gssi_vol_12m"] = df["gssi"].rolling(12).std()
    features["gssi_above_1sd"] = (df["gssi"] > 1.0).astype(int)
    features["gssi_above_2sd"] = (df["gssi"] > 2.0).astype(int)
    features["gssi_accel"] = features["gssi_3m_chg"] - features["gssi_3m_chg"].shift(3)

    # 2. INFLATION PIPELINE
    for col in ["cpi", "pce", "ppi_all", "ppi_intermediate"]:
        if col in df.columns:
            features[f"{col}_yoy"] = df[col].pct_change(12) * 100
            features[f"{col}_mom_ann"] = df[col].pct_change() * 1200
            features[f"{col}_3m_mom"] = df[col].pct_change(3) * 400

    if "ppi_all" in df.columns and "cpi" in df.columns:
        ppi_yoy = df["ppi_all"].pct_change(12) * 100
        cpi_yoy = df["cpi"].pct_change(12) * 100
        features["ppi_cpi_spread"] = ppi_yoy - cpi_yoy

    # 3. FINANCIAL CONDITIONS
    if "yield_spread" in df.columns:
        features["yield_spread"] = df["yield_spread"]
        features["yield_spread_3m_chg"] = df["yield_spread"].diff(3)

    if "vix" in df.columns:
        features["vix"] = df["vix"]
        features["vix_above_25"] = (df["vix"] > 25).astype(int)

    if "sp500_return" in df.columns:
        features["sp500_return"] = df["sp500_return"]
        features["sp500_vol_6m"] = df["sp500_return"].rolling(6).std()

    # 4. OIL & POLICY
    if "wti_oil" in df.columns:
        features["oil_yoy"] = df["wti_oil"].pct_change(12) * 100
        features["oil_3m_chg"] = df["wti_oil"].pct_change(3) * 100

    if "mpu" in df.columns:
        features["mpu"] = df["mpu"]
        features["mpu_3m_avg"] = df["mpu"].rolling(3).mean()

    # 5. INTERACTION TERMS
    if "mpu" in df.columns:
        features["gssi_x_mpu"] = features["gssi"] * df["mpu"] / df["mpu"].std()

    if "wti_oil" in df.columns:
        oil_chg = df["wti_oil"].pct_change() * 100
        features["gssi_x_oil"] = features["gssi"] * oil_chg

    if "vix" in features.columns:
        features["gssi_x_vix"] = features["gssi"] * features["vix"]

    # 6. LAGGED CROSS-CORRELATIONS
    if "cpi_yoy" in features.columns:
        for lag in [3, 6, 12]:
            features[f"gssi_lag{lag}"] = df["gssi"].shift(lag)

    # 7. SECTOR RETURNS
    sector_cols = [c for c in df.columns if c.endswith("_return") and c != "sp500_return"]
    for col in sector_cols:
        features[col] = df[col]

    features = features.dropna(thresh=int(len(features.columns) * 0.5))
    features.to_csv(f"{PROCESSED_DIR}/features.csv")

    print(f"Feature matrix: {features.shape[0]} rows x {features.shape[1]} columns")
    print(f"Date range: {features.index[0]} to {features.index[-1]}")

    return features
