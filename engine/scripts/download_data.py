from pathlib import Path
import pandas as pd
import yfinance as yf

DATA = Path(__file__).resolve().parent.parent / "data"
symbols = pd.read_csv(DATA / "universe.csv")["symbol"].tolist()

def closes(start, end):
    df = yf.download(symbols, start=start, end=end, auto_adjust=True)
    return df["Close"]

monthly = closes("2021-11-01", "2026-12-01").resample("ME").last()
crash = closes("2020-01-01", "2020-04-01")

monthly.to_csv(DATA / "monthly_prices.csv")
crash.to_csv(DATA / "march_2020.csv")

print("Missing months:\n", monthly.isna().sum()[lambda s: s > 0])
print("Missing 2020 days:\n", crash.isna().sum()[lambda s: s > 0])