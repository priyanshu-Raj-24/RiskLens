import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI
from google import genai
from pydantic import BaseModel

from emergency_cash import set_aside
from explain import explain
from health_score import health_score, monthly, crash
from optimizer import rebalance
from portfolio import parse_portfolio
from risk_profile import risk_profile

load_dotenv()
app = FastAPI()
client = genai.Client()

class Answers(BaseModel):
    answers: list[int]

class Upload(BaseModel):
    csv: str

class HealthInput(BaseModel):
    holdings: list[dict]
    profile: dict
    cash: float

def run(data, fn):
    try:
        kept, note = set_aside(data.holdings, data.cash)
        result = fn(kept, data.profile, 0)
    except ValueError as e:
        return {"error": str(e)}
    missing = [h["symbol"] for h in kept
               if h["symbol"] in crash and pd.isna(crash[h["symbol"]].iloc[0])]
    if missing:
        note += f" No March 2020 data for {', '.join(missing)}; others are reweighted."
    result.update(note=note.strip(), as_of=str(monthly.index[-1])[:10])
    return result

@app.get("/test")
def test():
    reply = client.models.generate_content(
        model="gemini-3.5-flash-lite", contents="Reply with OK")
    return {"engine": "connected", "gemini": reply.text}

@app.post("/profile")
def profile(data: Answers):
    return risk_profile(data.answers)

@app.post("/upload")
def upload(data: Upload):
    return parse_portfolio(data.csv)

@app.post("/health")
def health(data: HealthInput):
    return run(data, health_score)

@app.post("/fix")
def fix(data: HealthInput):
    return run(data, rebalance)

@app.post("/explain")
def explain_route(data: HealthInput):
    result = run(data, rebalance)
    return result if "error" in result else explain(client, result, data.profile)