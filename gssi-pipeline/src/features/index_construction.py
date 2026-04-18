import pandas as pd
import numpy as np
from sklearn.preprocessing import StandardScaler
from sklearn.decomposition import PCA
from numpy.linalg import lstsq
from src.config import PROCESSED_DIR


def construct_gssi(raw_data: pd.DataFrame) -> pd.DataFrame:
    """
    Construct the GSSI using the NY Fed methodology:
    1. Select supply-side indicators
    2. Orthogonalize against demand proxies
    3. Standardize
    4. Extract first principal component
    """
    df = raw_data.copy()

    # STEP 1: Define supply-side indicator columns
    supply_cols = []

    for col in ["airfreight_cpi", "import_price_index"]:
        if col in df.columns:
            df[f"{col}_chg"] = df[col].pct_change() * 100
            supply_cols.append(f"{col}_chg")

    for col in ["ppi_all", "ppi_intermediate"]:
        if col in df.columns:
            df[f"{col}_chg"] = df[col].pct_change() * 100
            supply_cols.append(f"{col}_chg")

    if "gscpi" in df.columns:
        supply_cols.append("gscpi")

    # STEP 2: Define demand proxies to orthogonalize against
    demand_cols = []
    if "industrial_prod" in df.columns:
        df["ip_growth"] = df["industrial_prod"].pct_change() * 100
        demand_cols.append("ip_growth")
    if "unemployment" in df.columns:
        df["unemp_gap"] = df["unemployment"] - df["unemployment"].rolling(
            window=120, min_periods=60, center=True
        ).mean()
        demand_cols.append("unemp_gap")

    # STEP 3: Orthogonalize supply indicators against demand
    df_clean = df.dropna(subset=supply_cols + demand_cols)

    residuals = {}
    for col in supply_cols:
        y = df_clean[col].values

        if len(demand_cols) > 0:
            X_parts = []
            for d in demand_cols:
                for lag in range(0, 7):
                    lagged = df_clean[d].shift(lag)
                    X_parts.append(lagged.values)

            X = np.column_stack(X_parts)
            valid = ~np.isnan(X).any(axis=1) & ~np.isnan(y)
            if valid.sum() < 30:
                residuals[col] = y
                continue

            X_v = np.column_stack([np.ones(valid.sum()), X[valid]])
            beta = lstsq(X_v, y[valid], rcond=None)[0]
            predicted = X_v @ beta

            resid = np.full_like(y, np.nan)
            resid[valid] = y[valid] - predicted
            residuals[col] = resid
        else:
            residuals[col] = y

    resid_df = pd.DataFrame(residuals, index=df_clean.index)

    # STEP 4: Standardize
    scaler = StandardScaler()
    resid_clean = resid_df.dropna()
    scaled = scaler.fit_transform(resid_clean)

    # STEP 5: PCA - extract first principal component
    pca = PCA(n_components=1)
    gssi_values = pca.fit_transform(scaled).flatten()

    gssi_values = (gssi_values - gssi_values.mean()) / gssi_values.std()

    # Ensure positive = more stress
    if "gscpi" in resid_clean.columns:
        gscpi_col_idx = list(resid_clean.columns).index("gscpi")
        if pca.components_[0, gscpi_col_idx] < 0:
            gssi_values = -gssi_values

    gssi = pd.Series(gssi_values, index=resid_clean.index, name="gssi")

    # STEP 6: Add regime classification
    result = pd.DataFrame({"gssi": gssi})
    result["regime"] = "normal"
    result.loc[result["gssi"] > 1.0, "regime"] = "elevated"
    result.loc[result["gssi"] > 2.0, "regime"] = "severe"
    result.loc[result["gssi"] > 3.0, "regime"] = "critical"

    explained = pca.explained_variance_ratio_[0]
    print(f"GSSI constructed: {len(result)} observations")
    print(f"PC1 explains {explained:.1%} of variance")
    print(f"Component loadings:")
    for col, loading in zip(resid_clean.columns, pca.components_[0]):
        print(f"  {col:30s} {loading:+.3f}")
    print(f"\nRegime distribution:")
    print(result["regime"].value_counts())

    if "gscpi" in raw_data.columns:
        common = result["gssi"].dropna().index.intersection(
            raw_data["gscpi"].dropna().index
        )
        corr = result.loc[common, "gssi"].corr(raw_data.loc[common, "gscpi"])
        print(f"\nCorrelation with NY Fed GSCPI: {corr:.3f}")

    result.to_csv(f"{PROCESSED_DIR}/gssi.csv")
    return result
