from dotenv import load_dotenv
from fastapi import FastAPI
from google import genai
from pydantic import BaseModel

from portfolio import parse_portfolio
from risk_profile import risk_profile
from explain import explain

from optimizer import rebalance

load_dotenv()
app = FastAPI()
client = genai.Client()



class Answers(BaseModel):
    answers: list[int]


class Upload(BaseModel):
    csv: str

from health_score import health_score

class HealthInput(BaseModel):
    holdings: list[dict]
    profile: dict
    cash: float

@app.post("/health")
def health(data: HealthInput):
    try:
        return health_score(data.holdings, data.profile, data.cash)
    except ValueError as e:
        return {"error": str(e)}
    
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

@app.post("/fix")
def fix(data: HealthInput):
    try:
        return rebalance(data.holdings, data.profile, data.cash)
    except ValueError as e:
        return {"error": str(e)}
    
@app.post("/explain")
def explain_route(data: HealthInput):
    try:
        result = rebalance(data.holdings, data.profile, data.cash)
    except ValueError as e:
        return {"error": str(e)}
    return explain(client, result, data.profile)