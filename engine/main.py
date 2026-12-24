from dotenv import load_dotenv
from fastapi import FastAPI
from google import genai

load_dotenv()
app = FastAPI()
client = genai.Client()

@app.get("/test")
def test():
    reply = client.models.generate_content(
        model="gemini-3.5-flash-lite", contents="Reply with OK")
    return {"engine": "connected", "gemini": reply.text}

from pydantic import BaseModel
from risk_profile import risk_profile

class Answers(BaseModel):
    answers: list[int]

@app.post("/profile")
def profile(data: Answers):
    return risk_profile(data.answers)