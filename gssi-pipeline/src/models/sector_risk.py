import pandas as pd
import numpy as np
from statsmodels.tsa.api import VAR
from src.config import PROCESSED_DIR


class SectorRiskEngine:
    """
    Estimates sector-level sensitivity to GSSI shocks.
    Based on Li et al. (2025) sectoral VAR methodology.
    """

    SECTORS = [
        "materials",
        "consumer_staples",
        "energy",
        "financials",
        "healthcare",
        "industrials",
        "real_estate",
        "technology",
        "telecom",
        "utilities",
    ]

    def __init__(self, features: pd.DataFrame):
        self.features = features
        self.sensitivities = {}

    def compute_sector_sensitivities(self):
        print("=" * 60)
        print("SECTOR SENSITIVITY ANALYSIS")
        print("=" * 60)

        results = []

        for sector in self.SECTORS:
            return_col = f"{sector}_return"
            if return_col not in self.features.columns:
                continue

            df = self.features[["gssi", return_col]].dropna()
            if len(df) < 60:
                continue

            try:
                model = VAR(df)
                fitted = model.fit(2)
                irf = fitted.irf(12)

                gssi_idx = 0
                sector_idx = 1
                cum_response = float(irf.irfs[:, sector_idx, gssi_idx].sum())
                peak_response = float(irf.irfs[:, sector_idx, gssi_idx].max())
                trough_response = float(irf.irfs[:, sector_idx, gssi_idx].min())

                results.append(
                    {
                        "sector": sector,
                        "cumulative_12m": round(cum_response, 3),
                        "peak_positive": round(peak_response, 3),
                        "peak_negative": round(trough_response, 3),
                        "sensitivity": round(abs(cum_response), 3),
                    }
                )

                self.sensitivities[sector] = {
                    "irf": irf.irfs[:, sector_idx, gssi_idx].tolist(),
                    "cum": cum_response,
                }

            except Exception as e:
                print(f"  {sector}: Error - {e}")

        self.results_df = pd.DataFrame(results).sort_values(
            "sensitivity", ascending=False
        )

        print(f"\n{'Sector':<22} {'Cum 12m':>10} {'Peak +':>10} {'Peak -':>10}")
        print("-" * 55)
        for _, row in self.results_df.iterrows():
            print(
                f"  {row['sector']:<20} {row['cumulative_12m']:>+10.3f} "
                f"{row['peak_positive']:>+10.3f} {row['peak_negative']:>+10.3f}"
            )

        return self.results_df

    def regime_conditional_returns(self):
        print("\n" + "=" * 60)
        print("REGIME-CONDITIONAL SECTOR RETURNS (monthly avg)")
        print("=" * 60)

        df = self.features.copy()
        df["regime"] = "normal"
        df.loc[df["gssi"] > 1.0, "regime"] = "elevated"
        df.loc[df["gssi"] > 2.0, "regime"] = "severe"

        return_cols = [
            f"{s}_return" for s in self.SECTORS if f"{s}_return" in df.columns
        ]

        regime_returns = df.groupby("regime")[return_cols].mean()

        print(f"\n{'Sector':<22}", end="")
        for regime in ["normal", "elevated", "severe"]:
            if regime in regime_returns.index:
                print(f" {regime:>12}", end="")
        print()
        print("-" * 60)

        for col in return_cols:
            sector = col.replace("_return", "")
            print(f"  {sector:<20}", end="")
            for regime in ["normal", "elevated", "severe"]:
                if regime in regime_returns.index:
                    val = regime_returns.loc[regime, col]
                    print(f" {val:>+12.3f}", end="")
            print()

        return regime_returns

    def generate_signals(self, current_gssi: float, forecast_gssi: dict):
        print("\n" + "=" * 60)
        print("PORTFOLIO SIGNALS")
        print("=" * 60)

        signals = {}

        if current_gssi < 0:
            regime = "CALM"
            advice = "Risk-on: overweight cyclicals (Tech, Financials)"
        elif current_gssi < 1.0:
            regime = "NORMAL"
            advice = "Balanced: neutral sector weights"
        elif current_gssi < 2.0:
            regime = "ELEVATED"
            advice = (
                "Defensive tilt: overweight Staples, Materials, "
                "Utilities. Underweight Tech, Telecom"
            )
        else:
            regime = "SEVERE STRESS"
            advice = (
                "Maximum defense: overweight Staples, Healthcare. "
                "Underweight all cyclicals. Consider VIX hedges"
            )

        signals["current_regime"] = regime
        signals["current_gssi"] = round(float(current_gssi), 3)
        signals["advice"] = advice

        if hasattr(self, "results_df") and len(self.results_df) > 0:
            signals["overweight"] = list(
                self.results_df[self.results_df["cumulative_12m"] > 0]["sector"].values[
                    :3
                ]
            )
            signals["underweight"] = list(
                self.results_df[self.results_df["cumulative_12m"] < 0]["sector"].values[
                    :3
                ]
            )

        for key, val in forecast_gssi.items():
            direction = "Rising stress" if val > current_gssi else "Easing"
            signals[f"forecast_{key}"] = f"{val:.3f} ({direction})"

        print(f"  Current GSSI:  {current_gssi:+.3f}")
        print(f"  Regime:        {regime}")
        print(f"  Advice:        {advice}")
        if "overweight" in signals:
            print(f"  Overweight:    {', '.join(signals['overweight'])}")
            print(f"  Underweight:   {', '.join(signals['underweight'])}")

        return signals
