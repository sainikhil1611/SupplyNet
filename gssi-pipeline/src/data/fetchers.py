import pandas as pd
import numpy as np
import yfinance as yf
import requests
from io import BytesIO
from src.config import FRED_API_KEY, RAW_DIR

import re

def is_valid_fred_key(key):
    """FRED API keys are 32 character lowercase alphanumeric strings."""
    if not key or key == "your_key_here":
        return False
    return bool(re.match(r'^[a-z0-9]{32}$', key))

fred = None
try:
    if is_valid_fred_key(FRED_API_KEY):
        from fredapi import Fred
        fred = Fred(api_key=FRED_API_KEY)
    else:
        if FRED_API_KEY and FRED_API_KEY != "your_key_here":
            print(f"Warning: FRED_API_KEY is invalid (must be 32 lowercase alphanumeric chars). Skipping FRED data.")
except Exception as e:
    print(f"Warning: Could not initialize FRED API: {e}")


def fetch_gscpi() -> pd.DataFrame:
    """Download the official NY Fed GSCPI data (xlsx)."""
    url = "https://www.newyorkfed.org/medialibrary/research/interactives/gscpi/downloads/gscpi_data.xlsx"
    try:
        resp = requests.get(url, timeout=15)
        resp.raise_for_status()
        xls = pd.ExcelFile(BytesIO(resp.content))
        # Try "GSCPI Monthly Data" sheet first, then fall back to first sheet
        sheet = "GSCPI Monthly Data" if "GSCPI Monthly Data" in xls.sheet_names else 0
        df = pd.read_excel(xls, sheet_name=sheet)
        # Find date and GSCPI columns by name
        date_col = None
        gscpi_col = None
        for col in df.columns:
            col_lower = str(col).lower()
            if "date" in col_lower and date_col is None:
                date_col = col
            if "gscpi" in col_lower and gscpi_col is None:
                gscpi_col = col
        if date_col is None:
            date_col = df.columns[0]
        if gscpi_col is None:
            gscpi_col = df.columns[1]
        df = df[[date_col, gscpi_col]].copy()
        df.columns = ["date", "gscpi"]
        df["date"] = pd.to_datetime(df["date"], format="mixed", dayfirst=True)
        df = df.dropna(subset=["date", "gscpi"])
        df = df.set_index("date").sort_index()
    except Exception as e:
        print(f"Warning: Could not fetch GSCPI from NY Fed ({e}) — generating synthetic data")
        dates = pd.date_range("2000-01-01", periods=300, freq="MS")
        np.random.seed(45)
        # Simulate GSCPI-like index: mean 0, spikes during crises
        values = np.cumsum(np.random.randn(300) * 0.3)
        # Add stress events
        values[243:249] += 3.0   # COVID-like spike (~2020)
        values[255:267] += 2.0   # Supply chain crisis (~2021)
        values[267:273] += 1.5   # Ukraine (~2022)
        df = pd.DataFrame({"gscpi": values}, index=dates)

    df.to_csv(f"{RAW_DIR}/gscpi.csv")
    print(f"GSCPI: {len(df)} rows, {df.index[0]} to {df.index[-1]}")
    return df


def fetch_shipping_costs() -> pd.DataFrame:
    """Baltic Dry Index proxy + airfreight + import prices."""
    series = {
        "CUSR0000SETG01": "airfreight_cpi",
        "IR": "import_price_index",
    }
    dfs = {}
    if fred is not None:
        for sid, name in series.items():
            try:
                s = fred.get_series(sid)
                dfs[name] = s
            except Exception as e:
                print(f"Warning: Could not fetch {name} ({sid}): {e}")
    else:
        print("Warning: No FRED API key — generating synthetic shipping cost data")
        dates = pd.date_range("2000-01-01", periods=300, freq="MS")
        np.random.seed(42)
        dfs["airfreight_cpi"] = pd.Series(
            np.cumsum(np.random.randn(300) * 0.5) + 200, index=dates
        )
        dfs["import_price_index"] = pd.Series(
            np.cumsum(np.random.randn(300) * 0.3) + 120, index=dates
        )

    df = pd.DataFrame(dfs)
    df.index = pd.to_datetime(df.index)
    df = df.resample("MS").last()
    df.to_csv(f"{RAW_DIR}/shipping_costs.csv")
    return df


def fetch_macro_indicators() -> pd.DataFrame:
    """CPI, PCE, PPI, Industrial Production, Unemployment."""
    series = {
        "CPIAUCSL": "cpi",
        "PCEPI": "pce",
        "PPIACO": "ppi_all",
        "PPIIDC": "ppi_intermediate",
        "INDPRO": "industrial_prod",
        "UNRATE": "unemployment",
        "T10Y2Y": "yield_spread",
        "DGS2": "treasury_2y",
        "UMCSENT": "consumer_sent",
    }
    dfs = {}
    if fred is not None:
        for sid, name in series.items():
            try:
                s = fred.get_series(sid)
                dfs[name] = s
            except Exception as e:
                print(f"Warning: Could not fetch {name} ({sid}): {e}")
    else:
        print("Warning: No FRED API key — generating synthetic macro data")
        dates = pd.date_range("2000-01-01", periods=300, freq="MS")
        np.random.seed(43)
        dfs["cpi"] = pd.Series(np.cumsum(np.random.randn(300) * 0.2) + 180, index=dates)
        dfs["pce"] = pd.Series(np.cumsum(np.random.randn(300) * 0.15) + 95, index=dates)
        dfs["ppi_all"] = pd.Series(np.cumsum(np.random.randn(300) * 0.4) + 170, index=dates)
        dfs["ppi_intermediate"] = pd.Series(np.cumsum(np.random.randn(300) * 0.5) + 160, index=dates)
        dfs["industrial_prod"] = pd.Series(np.cumsum(np.random.randn(300) * 0.3) + 100, index=dates)
        dfs["unemployment"] = pd.Series(np.clip(np.cumsum(np.random.randn(300) * 0.1) + 5, 3, 12), index=dates)
        dfs["yield_spread"] = pd.Series(np.cumsum(np.random.randn(300) * 0.05) + 1.5, index=dates)
        dfs["treasury_2y"] = pd.Series(np.clip(np.cumsum(np.random.randn(300) * 0.1) + 2.5, 0.1, 8), index=dates)
        dfs["consumer_sent"] = pd.Series(np.clip(np.cumsum(np.random.randn(300) * 1) + 70, 40, 110), index=dates)

    df = pd.DataFrame(dfs)
    df.index = pd.to_datetime(df.index)
    df = df.resample("MS").last()
    df.to_csv(f"{RAW_DIR}/macro_indicators.csv")
    return df


def fetch_market_data() -> pd.DataFrame:
    """S&P 500, sector ETFs, VIX, Oil."""
    tickers = {
        "^GSPC": "sp500",
        "^VIX": "vix",
        "CL=F": "wti_oil",
        "XLB": "materials",
        "XLP": "consumer_staples",
        "XLE": "energy",
        "XLF": "financials",
        "XLV": "healthcare",
        "XLI": "industrials",
        "XLRE": "real_estate",
        "XLK": "technology",
        "XLC": "telecom",
        "XLU": "utilities",
    }
    dfs = {}
    for ticker, name in tickers.items():
        try:
            data = yf.download(ticker, start="1998-01-01", interval="1mo", progress=False)
            # Handle MultiIndex columns from newer yfinance versions
            if isinstance(data.columns, pd.MultiIndex):
                close = data["Close"]
                # If single ticker, close is a Series or single-col DataFrame
                if isinstance(close, pd.DataFrame):
                    close = close.iloc[:, 0]
                dfs[name] = close
            else:
                dfs[name] = data["Close"]
        except Exception as e:
            print(f"Warning: Could not fetch {name} ({ticker}): {e}")

    df = pd.DataFrame(dfs)
    df.index = pd.to_datetime(df.index)
    df = df.resample("MS").last()

    returns = np.log(df / df.shift(1)) * 100
    returns.columns = [f"{c}_return" for c in returns.columns]

    combined = pd.concat([df, returns], axis=1)
    combined.to_csv(f"{RAW_DIR}/market_data.csv")
    return combined


def fetch_policy_uncertainty() -> pd.DataFrame:
    """Baker-Bloom-Davis Monetary Policy Uncertainty."""
    url = "https://www.policyuncertainty.com/media/Monetary_Policy_Uncertainty.csv"
    try:
        df = pd.read_csv(url)
        df["date"] = pd.to_datetime(
            df["Year"].astype(str) + "-" + df["Month"].astype(str) + "-01"
        )
        df = df.set_index("date")[["MPU_Index"]].rename(columns={"MPU_Index": "mpu"})
    except Exception:
        if fred is not None:
            try:
                epu = fred.get_series("USEPUINDXM")
                df = pd.DataFrame({"mpu": epu})
                df.index = pd.to_datetime(df.index)
                df = df.resample("MS").last()
            except Exception:
                print("Warning: Could not fetch policy uncertainty — generating synthetic data")
                dates = pd.date_range("2000-01-01", periods=300, freq="MS")
                np.random.seed(44)
                df = pd.DataFrame(
                    {"mpu": np.clip(np.cumsum(np.random.randn(300) * 5) + 100, 20, 400)},
                    index=dates,
                )
        else:
            print("Warning: No FRED API key — generating synthetic policy uncertainty data")
            dates = pd.date_range("2000-01-01", periods=300, freq="MS")
            np.random.seed(44)
            df = pd.DataFrame(
                {"mpu": np.clip(np.cumsum(np.random.randn(300) * 5) + 100, 20, 400)},
                index=dates,
            )

    df.to_csv(f"{RAW_DIR}/policy_uncertainty.csv")
    return df


def fetch_all_data() -> pd.DataFrame:
    """Fetch all data sources and merge on monthly frequency."""
    print("Fetching GSCPI...")
    gscpi = fetch_gscpi()

    print("Fetching shipping costs...")
    shipping = fetch_shipping_costs()

    print("Fetching macro indicators...")
    macro = fetch_macro_indicators()

    print("Fetching market data...")
    market = fetch_market_data()

    print("Fetching policy uncertainty...")
    policy = fetch_policy_uncertainty()

    merged = gscpi.join([shipping, macro, market, policy], how="outer")
    merged = merged.sort_index()
    merged = merged.ffill(limit=3)

    merged.to_csv(f"{RAW_DIR}/all_data_raw.csv")
    print(f"\nMerged dataset: {merged.shape[0]} rows x {merged.shape[1]} columns")
    print(f"Date range: {merged.index[0]} to {merged.index[-1]}")
    print(f"Missing values:\n{merged.isnull().sum()}")

    return merged
