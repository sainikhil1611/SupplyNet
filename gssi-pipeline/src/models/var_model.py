import pandas as pd
import numpy as np
from statsmodels.tsa.api import VAR
from statsmodels.tsa.stattools import adfuller, grangercausalitytests
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from src.config import OUTPUT_DIR


class GSSIVarModel:
    """
    VAR model: [GSSI, Inflation, Industrial Production, Stock Return]
    With exogenous: [MPU, Oil price change]
    """

    def __init__(self, features: pd.DataFrame):
        self.features = features
        self.model = None
        self.results = None

    def prepare_var_data(self) -> pd.DataFrame:
        endo_cols = {}

        if "gssi" in self.features.columns:
            endo_cols["gssi"] = self.features["gssi"]

        if "cpi_yoy" in self.features.columns:
            endo_cols["inflation"] = self.features["cpi_yoy"]
        elif "pce_yoy" in self.features.columns:
            endo_cols["inflation"] = self.features["pce_yoy"]

        if "sp500_return" in self.features.columns:
            endo_cols["stock_return"] = self.features["sp500_return"]

        self.endo = pd.DataFrame(endo_cols).dropna()

        exo_cols = {}
        if "mpu" in self.features.columns:
            exo_cols["mpu"] = self.features["mpu"]
        if "oil_3m_chg" in self.features.columns:
            exo_cols["oil_chg"] = self.features["oil_3m_chg"]

        if exo_cols:
            self.exog = pd.DataFrame(exo_cols).reindex(self.endo.index).ffill().dropna()
            common_idx = self.endo.index.intersection(self.exog.index)
            self.endo = self.endo.loc[common_idx]
            self.exog = self.exog.loc[common_idx]
        else:
            self.exog = None

        return self.endo

    def test_stationarity(self):
        print("=" * 60)
        print("STATIONARITY TESTS (Augmented Dickey-Fuller)")
        print("=" * 60)
        for col in self.endo.columns:
            result = adfuller(self.endo[col].dropna(), autolag="AIC")
            status = "Stationary" if result[1] < 0.05 else "Non-stationary"
            print(f"  {col:20s}  p={result[1]:.4f}  {status}")
        print()

    def test_granger_causality(self, max_lag=6):
        print("=" * 60)
        print(f"GRANGER CAUSALITY TESTS (max lag = {max_lag})")
        print("=" * 60)
        targets = [c for c in self.endo.columns if c != "gssi"]
        for target in targets:
            test_data = self.endo[["gssi", target]].dropna()
            try:
                result = grangercausalitytests(
                    test_data[[target, "gssi"]], max_lag, verbose=False
                )
                min_p = min(
                    result[lag][0]["ssr_ftest"][1] for lag in range(1, max_lag + 1)
                )
                best_lag = min(
                    range(1, max_lag + 1),
                    key=lambda l: result[l][0]["ssr_ftest"][1],
                )
                status = "Causal" if min_p < 0.05 else "Not significant"
                print(f"  GSSI -> {target:20s}  p={min_p:.4f} (lag {best_lag})  {status}")
            except Exception as e:
                print(f"  GSSI -> {target:20s}  Error: {e}")
        print()

    def fit(self, max_lag=12):
        print("=" * 60)
        print("FITTING VAR MODEL")
        print("=" * 60)

        model = VAR(self.endo, exog=self.exog)
        lag_order = model.select_order(maxlags=max_lag)
        print(f"  Lag selection (AIC):  {lag_order.aic}")
        print(f"  Lag selection (BIC):  {lag_order.bic}")

        optimal_lag = lag_order.aic
        if optimal_lag == 0:
            optimal_lag = 1
        print(f"  Using lag = {optimal_lag}")

        self.results = model.fit(optimal_lag)
        for eq_name in self.endo.columns:
            print(f"    {eq_name}: included in system")

        return self.results

    def impulse_response(self, periods=24, shock_var="gssi"):
        irf = self.results.irf(periods=periods)

        fig, axes = plt.subplots(1, len(self.endo.columns), figsize=(4 * len(self.endo.columns), 4))
        if len(self.endo.columns) == 1:
            axes = [axes]
        fig.suptitle("Impulse Response: 1s GSSI Shock", fontsize=14)

        shock_idx = list(self.endo.columns).index(shock_var)

        for i, (ax, resp_var) in enumerate(zip(axes, self.endo.columns)):
            response = irf.irfs[:, i, shock_idx]
            ax.plot(range(periods + 1), response, "b-", linewidth=2)
            ax.axhline(y=0, color="k", linewidth=0.5, linestyle="--")
            ax.set_title(f"Response of {resp_var}")
            ax.set_xlabel("Months")

        plt.tight_layout()
        plt.savefig(f"{OUTPUT_DIR}/irf_gssi_shock.png", dpi=150, bbox_inches="tight")
        plt.close()
        print(f"IRF plot saved to {OUTPUT_DIR}/irf_gssi_shock.png")

        return irf

    def historical_decomposition(self):
        fevd = self.results.fevd(24)

        print("=" * 60)
        print("FORECAST ERROR VARIANCE DECOMPOSITION (24 months)")
        print("=" * 60)

        if "inflation" in self.endo.columns:
            inf_idx = list(self.endo.columns).index("inflation")
            print(f"\n  Variance of INFLATION explained by:")
            for j, var_name in enumerate(self.endo.columns):
                pct = fevd.decomp[inf_idx, -1, j] * 100
                print(f"    {var_name:20s}: {pct:.1f}%")

        return fevd

    def run_full_analysis(self):
        self.prepare_var_data()
        self.test_stationarity()
        self.test_granger_causality()
        self.fit()
        irf = self.impulse_response()
        fevd = self.historical_decomposition()
        return {"irf": irf, "fevd": fevd, "var_results": self.results}
