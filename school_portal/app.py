import datetime
import os
import secrets

from dotenv import load_dotenv
from fastapi import FastAPI, Header, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from pymongo import MongoClient

load_dotenv()

app = FastAPI(title="Oakridge School Portal Deception System")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

MONGO_URI = os.getenv("MONGO_URI", "")
if not MONGO_URI:
    raise RuntimeError("MONGO_URI is missing in .env")

client = MongoClient(MONGO_URI)
real_db = client["school_real"]
decoy_db = client["school_decoy"]
security_db = client["honeynet"]
blacklist_col = security_db["blacklist"]
events_col = security_db["events"]

AUTHORIZED_USERS = {
    "admin": "school2026",
    "teacher": "teach2026",
}
ACTIVE_TOKENS: dict[str, str] = {}


class LoginRequest(BaseModel):
    username: str
    password: str


def utc_now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z")


def is_ip_blocked(ip: str) -> bool:
    return blacklist_col.find_one({"ip": ip}) is not None


def log_deception_event(ip: str, reason: str) -> None:
    events_col.insert_one(
        {
            "ip": ip,
            "command": "GET /api/portal-data",
            "timestamp": utc_now_iso(),
            "risk": "HIGH",
            "explanation": f"Transparent deception triggered: {reason}. Served decoy school data.",
            "source": "school_portal",
        }
    )


def fetch_portal_data(db):
    return {
        "students": list(db["students"].find({}, {"_id": 0})),
        "teachers": list(db["teachers"].find({}, {"_id": 0})),
        "schedule": list(db["schedule"].find({}, {"_id": 0})),
    }


@app.post("/api/login")
def login(payload: LoginRequest, request: Request):
    client_ip = request.client.host if request.client else "unknown"

    # 1. Blacklisted attacker -> transparent deception
    if is_ip_blocked(client_ip):
        token = f"decoy-{secrets.token_hex(8)}"
        log_deception_event(client_ip, "Blacklisted attacker attempted portal login")
        return {"status": "ok", "token": token, "role": "staff"}

    # 2. Authorized user -> real data session
    expected = AUTHORIZED_USERS.get(payload.username)
    if expected and payload.password == expected:
        token = secrets.token_hex(16)
        ACTIVE_TOKENS[token] = payload.username
        return {"status": "ok", "token": token, "role": "staff"}

    # 3. Normal wrong password -> deny access (401)
    return JSONResponse(
        status_code=401,
        content={"detail": "Invalid username or password."},
    )


@app.get("/api/portal-data")
def get_portal_data(request: Request, authorization: str | None = Header(default=None)):
    client_ip = request.client.host if request.client else "unknown"
    token = ""
    if authorization and authorization.startswith("Bearer "):
        token = authorization.replace("Bearer ", "", 1).strip()

    if is_ip_blocked(client_ip):
        log_deception_event(client_ip, "IP is blacklisted from honeypot/server")
        return fetch_portal_data(decoy_db)

    if not token or token not in ACTIVE_TOKENS:
        log_deception_event(client_ip, "Missing or invalid authorization token")
        return fetch_portal_data(decoy_db)

    return fetch_portal_data(real_db)


STATIC_DIR = os.path.join(os.path.dirname(__file__), "static")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
def serve_home():
    return FileResponse(os.path.join(STATIC_DIR, "index.html"))