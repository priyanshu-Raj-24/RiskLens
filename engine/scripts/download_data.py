from pathlib import Path
import pandas as pd
import yfinance as yf

DATA = Path(__file__).resolve().parent.parent / "data"
symbols = sorted(set(pd.read_csv(DATA / "universe.csv")["symbol"])
                 | set(pd.read_csv(DATA / "etf_holdings.csv")["symbol"]))

def closes(start, end):
    return yf.download(symbols, start=start, end=end, auto_adjust=True)["Close"]

monthly = closes("2021-11-01", "2026-12-01").resample("ME").last()
crash = closes("2020-01-01", "2020-04-01")
monthly.to_csv(DATA / "monthly_prices.csv")
crash.to_csv(DATA / "march_2020.csv")

print("Under 37 months:\n", monthly.count()[lambda s: s < 37])
print("No March 2020 data:", [s for s in symbols if pd.isna(crash[s].iloc[0])])