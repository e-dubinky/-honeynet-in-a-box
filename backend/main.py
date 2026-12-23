import datetime
import ipaddress
import os
import re
from typing import Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from pymongo import MongoClient

load_dotenv()

app = FastAPI(title="HoneyNet-in-a-Box Backend")

ALLOWED_ORIGINS = [
    o.strip()
    for o in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8001,http://127.0.0.1:8001",
    ).split(",")
    if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SOC_API_TOKEN = os.getenv("SOC_API_TOKEN", "")
MONGO_URI = os.getenv("MONGO_URI", "")

events_col = None
blacklist_col = None
if MONGO_URI:
    client = MongoClient(MONGO_URI)
    db = client["honeynet"]
    events_col = db["events"]
    blacklist_col = db["blacklist"]

# In-memory fallback (resets on server restart)
events_memory: list[dict] = []
blacklist_memory: dict[str, dict] = {}


class EventIn(BaseModel):
    ip: str
    command: str
    source: str = "honeypot"


def utc_now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z")


def validate_ip(ip_str: str) -> str:
    try:
        return str(ipaddress.ip_address(ip_str.strip()))
    except ValueError:
        raise HTTPException(status_code=400, detail=f"Invalid IP address: '{ip_str}'")


def verify_token(authorization: Optional[str] = Header(default=None)):
    if not SOC_API_TOKEN:
        return
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token")
    token = authorization.replace("Bearer ", "", 1).strip()
    if token != SOC_API_TOKEN:
        raise HTTPException(status_code=403, detail="Invalid API token")


def analyze_command(cmd: str) -> tuple[str, str, str]:
    text = cmd.strip()
    lower = text.lower()

    # CRITICAL commands
    if re.search(r"\b(rm\s+-rf|chmod\s+777|passwd|useradd|nc\s+-e|wget\s+http|curl\s+http)\b", lower):
        return (
            "system_compromise",
            "CRITICAL",
            f"Critical command '{text}' attempted system modification or remote payload download.",
        )

  
    
     # HIGH commands (any cat access or sensitive school files)
    if re.search(r"\bcat\s+", lower) or any(
        k in lower
        for k in [
            "students_2026",
            "students_decoy",
            "teachers_decoy",
            "schedule_decoy",
            "passwords",
            ".env",
            "/etc/shadow",
            "mysqldump",
        ]
    ):
        return (
            "data_exfiltration",
            "HIGH",
            f"High-risk command '{text}' attempted access to sensitive school data.",
        )

    # LOW / reconnaissance (word boundaries for short commands)
    if re.search(r"\b(ls|id|whoami|pwd|uname)\b", lower):
        return (
            "reconnaissance",
            "LOW",
            f"Reconnaissance command '{text}' executed in the decoy shell.",
        )

    # Unknown / unsupported fallback (NOT MEDIUM, NO auto-block)
    return (
        "unsupported",
        "LOW",
        f"Unsupported command '{text}' was attempted in the decoy shell.",
    )


def add_to_blacklist(ip: str, reason: str, blocked_by: str) -> dict:
    entry = {
        "ip": ip,
        "blocked_at": utc_now_iso(),
        "reason": reason,
        "blocked_by": blocked_by,  # "auto" or "manual"
    }
    blacklist_memory[ip] = entry
    if blacklist_col is not None:
        blacklist_col.update_one({"ip": ip}, {"$set": entry}, upsert=True)
    return entry


@app.post("/event", dependencies=[Depends(verify_token)])
def receive_event(event: EventIn):
    clean_ip = validate_ip(event.ip)
    _, risk_level, ai_explanation = analyze_command(event.command)

    doc = {
        "ip": clean_ip,
        "command": event.command,
        "timestamp": utc_now_iso(),  # Server-generated timestamp
        "risk": risk_level,
        "explanation": ai_explanation,
        "source": event.source,
    }
    events_memory.insert(0, doc)
    if events_col is not None:
        events_col.insert_one(doc.copy())

    auto_blocked = False
    if risk_level in ("HIGH", "CRITICAL"):
        add_to_blacklist(clean_ip, f"Auto-blocked due to {risk_level} command: {event.command}", "auto")
        auto_blocked = True

    return {"status": "ok", "event": doc, "auto_blocked": auto_blocked}


@app.get("/status", dependencies=[Depends(verify_token)])
def get_status():
    if events_col is not None and blacklist_col is not None:
        events = list(events_col.find({}, {"_id": 0}).sort("timestamp", -1).limit(200))
        blacklist = list(blacklist_col.find({}, {"_id": 0}))
    else:
        events = events_memory[:200]
        blacklist = list(blacklist_memory.values())

    return {
        "events": events,
        "blacklist": blacklist,  # Array of objects: {ip, blocked_at, reason, blocked_by}
    }


@app.post("/block/{ip}", dependencies=[Depends(verify_token)])
def block_ip(ip: str):
    clean_ip = validate_ip(ip)
    entry = add_to_blacklist(clean_ip, "Manually blocked from SOC dashboard", "manual")
    return {"status": "blocked", "entry": entry}


@app.post("/unblock/{ip}", dependencies=[Depends(verify_token)])
def unblock_ip(ip: str):
    clean_ip = validate_ip(ip)
    blacklist_memory.pop(clean_ip, None)
    if blacklist_col is not None:
        blacklist_col.delete_one({"ip": clean_ip})
    return {"status": "unblocked", "ip": clean_ip}


@app.post("/reset", dependencies=[Depends(verify_token)])
def reset_demo():
    events_memory.clear()
    blacklist_memory.clear()
    if events_col is not None:
        events_col.delete_many({})
    if blacklist_col is not None:
        blacklist_col.delete_many({})
    return {"status": "reset", "message": "All demo events and blacklist entries cleared."}


@app.get("/real-server")
def real_server(request: Request):
    client_ip = request.client.host if request.client else "127.0.0.1"
    is_blocked = client_ip in blacklist_memory
    if not is_blocked and blacklist_col is not None:
        is_blocked = blacklist_col.find_one({"ip": client_ip}) is not None
    if is_blocked:
        raise HTTPException(
            status_code=403,
            detail=f"Access denied. IP {client_ip} is blacklisted by HoneyNet-in-a-Box.",
        )
    return {"status": "ok", "message": "Welcome to the real server.", "ip": client_ip}