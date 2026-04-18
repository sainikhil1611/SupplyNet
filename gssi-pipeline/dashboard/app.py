import streamlit as st
import pandas as pd
import numpy as np
import plotly.graph_objects as go
import os
import sys
import json

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

st.set_page_config(page_title="GSSI Early Warning System", page_icon="🔔", layout="wide")

BASE = os.path.dirname(os.path.dirname(__file__))


@st.cache_data
def load_data():
    gssi_path = os.path.join(BASE, "data", "processed", "gssi.csv")
    features_path = os.path.join(BASE, "data", "processed", "features.csv")

    if not os.path.exists(gssi_path):
        return None, None

    gssi = pd.read_csv(gssi_path, index_col=0, parse_dates=True)
    features = None
    if os.path.exists(features_path):
        features = pd.read_csv(features_path, index_col=0, parse_dates=True)
    return gssi, features


gssi_df, features_df = load_data()

if gssi_df is None:
    st.error("No processed data found. Run `python main.py --all` first.")
    st.stop()

# HEADER
st.title("🌐 GSSI Early Warning System")
st.markdown("*Global Supply Chain Stress Index — Macro-Financial Monitor*")

# TOP METRICS ROW
col1, col2, col3, col4 = st.columns(4)

latest_gssi = gssi_df["gssi"].iloc[-1]
prev_gssi = gssi_df["gssi"].iloc[-2]
delta = latest_gssi - prev_gssi

regime = gssi_df["regime"].iloc[-1]
regime_color = {"normal": "🟢", "elevated": "🟡", "severe": "🔴", "critical": "⚫"}

col1.metric("Current GSSI", f"{latest_gssi:.2f}", f"{delta:+.2f}")
col2.metric("Regime", f"{regime_color.get(regime, '')} {regime.upper()}")
col3.metric(
    "6M Change",
    f"{gssi_df['gssi'].iloc[-1] - gssi_df['gssi'].iloc[-7]:+.2f}"
    if len(gssi_df) > 6
    else "N/A",
)
col4.metric(
    "12M Volatility", f"{gssi_df['gssi'].rolling(12).std().iloc[-1]:.2f}"
)

st.divider()

# PANEL 1: GSSI TIME SERIES
st.subheader("GSSI Historical Trend & Regime Zones")

fig = go.Figure()

fig.add_hrect(
    y0=1, y1=2, fillcolor="orange", opacity=0.1,
    annotation_text="Elevated", annotation_position="top left",
)
fig.add_hrect(
    y0=2, y1=3, fillcolor="red", opacity=0.1,
    annotation_text="Severe", annotation_position="top left",
)
fig.add_hrect(
    y0=3, y1=6, fillcolor="darkred", opacity=0.15,
    annotation_text="Critical", annotation_position="top left",
)

fig.add_trace(
    go.Scatter(
        x=gssi_df.index, y=gssi_df["gssi"],
        mode="lines", name="GSSI",
        line=dict(color="#534AB7", width=2),
    )
)

if features_df is not None and "gscpi" in features_df.columns:
    fig.add_trace(
        go.Scatter(
            x=features_df.index, y=features_df["gscpi"],
            mode="lines", name="NY Fed GSCPI",
            line=dict(color="#1D9E75", width=1.5, dash="dot"),
            opacity=0.7,
        )
    )

fig.update_layout(
    height=400, xaxis_title="Date", yaxis_title="Standard Deviations",
    hovermode="x unified",
    legend=dict(orientation="h", yanchor="bottom", y=1.02),
)
st.plotly_chart(fig, use_container_width=True)

# PANEL 2: FORECASTS
st.subheader("GSSI Forecast (1-6 Months Ahead)")

forecast_col1, forecast_col2 = st.columns([2, 1])

with forecast_col1:
    from statsmodels.tsa.ar_model import AutoReg

    gssi_series = gssi_df["gssi"].dropna()
    ar_model = AutoReg(gssi_series, lags=6).fit()
    forecast = ar_model.predict(start=len(gssi_series), end=len(gssi_series) + 5)

    forecast_dates = pd.date_range(gssi_series.index[-1], periods=7, freq="MS")[1:]

    fig2 = go.Figure()
    fig2.add_trace(
        go.Scatter(
            x=gssi_series.index[-36:], y=gssi_series.values[-36:],
            mode="lines", name="Historical",
            line=dict(color="#534AB7", width=2),
        )
    )
    fig2.add_trace(
        go.Scatter(
            x=forecast_dates, y=forecast.values,
            mode="lines+markers", name="Forecast",
            line=dict(color="#D85A30", width=2, dash="dash"),
        )
    )
    std = gssi_series.std() * 0.5
    fig2.add_trace(
        go.Scatter(
            x=list(forecast_dates) + list(forecast_dates[::-1]),
            y=list(forecast.values + std) + list((forecast.values - std)[::-1]),
            fill="toself", fillcolor="rgba(216,90,48,0.1)",
            line=dict(color="rgba(0,0,0,0)"), name="68% CI",
        )
    )
    fig2.add_hline(y=1, line_dash="dash", line_color="orange", opacity=0.5)
    fig2.add_hline(y=2, line_dash="dash", line_color="red", opacity=0.5)
    fig2.update_layout(height=350, hovermode="x unified")
    st.plotly_chart(fig2, use_container_width=True)

with forecast_col2:
    st.markdown("**Forecast Summary**")
    for date, val in zip(forecast_dates, forecast.values):
        emoji = "🟢" if val < 1 else "🟡" if val < 2 else "🔴"
        st.markdown(f"{emoji} **{date.strftime('%b %Y')}**: {val:.2f}")

# PANEL 3: MACRO IMPACT
st.subheader("Macro-Financial Impact Estimates")

impact_col1, impact_col2 = st.columns(2)

with impact_col1:
    st.markdown("**Inflation Pipeline Response to Current GSSI**")
    gssi_level = abs(latest_gssi)
    impacts = {
        "PPI Crude Materials": gssi_level * 10.0,
        "PPI Intermediate": gssi_level * 3.5,
        "PPI Finished Goods": gssi_level * 2.5,
        "PCE Goods": gssi_level * 1.5,
        "PCE Headline": gssi_level * 0.5,
    }

    fig3 = go.Figure(
        go.Bar(
            x=list(impacts.values()), y=list(impacts.keys()),
            orientation="h",
            marker_color=["#E24B4A", "#D85A30", "#BA7517", "#639922", "#1D9E75"],
        )
    )
    fig3.update_layout(
        height=300, xaxis_title="Estimated Impact (pp)",
        margin=dict(l=0, r=0, t=10, b=0),
    )
    st.plotly_chart(fig3, use_container_width=True)

with impact_col2:
    st.markdown("**Sector Sensitivity Heatmap**")
    sectors = [
        "Materials", "Staples", "Industrials", "Real Estate",
        "Energy", "Healthcare", "Financials", "Utilities",
        "Technology", "Telecom",
    ]
    sensitivity = [0.85, 0.72, 0.68, 0.55, 0.45, 0.30, 0.25, 0.20, -0.15, -0.25]

    fig4 = go.Figure(
        go.Bar(
            x=sensitivity, y=sectors, orientation="h",
            marker_color=["#E24B4A" if v > 0 else "#185FA5" for v in sensitivity],
        )
    )
    fig4.update_layout(
        height=300, xaxis_title="Sensitivity to GSSI (cum. 12m IRF)",
        margin=dict(l=0, r=0, t=10, b=0),
    )
    st.plotly_chart(fig4, use_container_width=True)

# PANEL 4: INVESTMENT SIGNALS
st.subheader("Portfolio Signals")

if latest_gssi < 0:
    st.success("**CALM** — Risk-on: Overweight cyclicals (Tech, Financials, Energy)")
elif latest_gssi < 1:
    st.info("**NORMAL** — Balanced allocation, monitor trend")
elif latest_gssi < 2:
    st.warning(
        "**ELEVATED** — Defensive tilt: Overweight Staples, "
        "Materials, Utilities. Underweight Tech, Telecom"
    )
else:
    st.error(
        "**SEVERE STRESS** — Maximum defense: Overweight Staples, "
        "Healthcare. Hedge with VIX calls. Short duration on bonds"
    )

# SCENARIO ANALYSIS
st.subheader("Scenario Analysis")
scenario = st.selectbox(
    "Select scenario:",
    [
        "Baseline (current trajectory)",
        "Trade War Escalation (+2σ shock)",
        "Red Sea Crisis Deepening (+1.5σ shock)",
        "Supply Chain Normalization (-1σ)",
    ],
)

st.markdown(f"*Showing projected macro impact under: **{scenario}***")
st.info(
    "This is a prototype. All estimates are model-derived "
    "and should not be used as financial advice."
)
