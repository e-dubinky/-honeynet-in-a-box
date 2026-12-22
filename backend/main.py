import datetime
import os
from typing import List, Set

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

load_dotenv()

app = FastAPI(title="HoneyNet-in-a-Box Backend")

# Allow the dashboard (Frontend) to perform polling without CORS blocks
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Database Configuration (MongoDB Atlas + local in-memory fallback) ---
MONGO_URI = os.getenv("MONGO_URI", "")
events_col = None
blacklist_col = None

if MONGO_URI:
    try:
        from pymongo import MongoClient

        client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=3000)
        db = client["honeynet"]
        events_col = db["events"]
        blacklist_col = db["blacklist"]
        client.admin.command("ping")
        print("[DB] Connected to MongoDB Atlas successfully!")
    except Exception as e:
        print(f"[DB] MongoDB connection failed, using in-memory storage: {e}")
        events_col = None
        blacklist_col = None
else:
    print("[DB] MONGO_URI not set — running with in-memory storage.")

events_memory: List[dict] = []
blacklist_memory: Set[str] = set()

# --- Local Rule Dictionary for Command Analysis ---
COMMAND_ANALYSIS = {
    "credit_cards.csv": (
        "credit_cards",
        "HIGH",
        "The attacker is attempting to access credit card details. Decoy data was provided.",
    ),
    "/etc/passwd": (
        "system_users",
        "HIGH",
        "The attacker is attempting to read the system users file.",
    ),
    "passwords.txt": (
        "credentials",
        "HIGH",
        "The attacker is searching for stored passwords in a text file.",
    ),
    "wget": (
        "malware_download",
        "CRITICAL",
        "The attacker is attempting to download an external file or malware to the server.",
    ),
    "curl": (
        "malware_download",
        "CRITICAL",
        "The attacker is attempting to make an external network request or download a script.",
    ),
    "rm": (
        "destruction",
        "CRITICAL",
        "The attacker is attempting to delete files from the system.",
    ),
    "whoami": (
        "reconnaissance",
        "LOW",
        "The attacker is checking which user privileges they are logged in with.",
    ),
    "id": (
        "reconnaissance",
        "LOW",
        "The attacker is checking their user and group IDs.",
    ),
    "ls": (
        "discovery",
        "MEDIUM",
        "The attacker is scanning the files and directories on the server.",
    ),
    "pwd": (
        "discovery",
        "LOW",
        "The attacker is checking their current working directory.",
    ),
    "uname": (
        "reconnaissance",
        "LOW",
        "The attacker is gathering information about the operating system version.",
    ),
}


class EventIn(BaseModel):
    attacker_ip: str | None = None
    ip: str | None = None
    timestamp: str | None = None
    event_type: str = "COMMAND"
    command: str = ""
    target_asset: str = ""


def utc_now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z")


def analyze_command(cmd: str) -> tuple[str, str, str]:
    cmd_lower = cmd.lower()
    for keyword, result in COMMAND_ANALYSIS.items():
        if keyword in cmd_lower:
            return result
    return (
        "general_shell",
        "MEDIUM",
        f"The attacker executed the command '{cmd}' in the decoy environment. Action logged for analysis.",
    )


def add_to_blacklist(ip: str, reason: str = "Manual block", blocked_by: str = "manual") -> None:
    doc = {
        "ip": ip,
        "blocked_at": utc_now_iso(),
        "reason": reason,
        "blocked_by": blocked_by,
    }
    if blacklist_col is not None:
        blacklist_col.update_one({"ip": ip}, {"$set": doc}, upsert=True)
    else:
        blacklist_memory.add(ip)


def is_ip_blocked(ip: str) -> bool:
    if blacklist_col is not None:
        return blacklist_col.find_one({"ip": ip}) is not None
    return ip in blacklist_memory


def get_all_blocked_ips() -> List[str]:
    if blacklist_col is not None:
        return [doc["ip"] for doc in blacklist_col.find({}, {"_id": 0, "ip": 1})]
    return list(blacklist_memory)


def save_event(event_dict: dict) -> None:
    if events_col is not None:
        events_col.insert_one(event_dict.copy())
    else:
        events_memory.append(event_dict)


def get_all_events() -> List[dict]:
    if events_col is not None:
        return list(events_col.find({}, {"_id": 0}))
    return events_memory


# --- 4 Main Endpoints ---


@app.post("/event", status_code=201)
def receive_event(event: EventIn):
    ip = event.attacker_ip or event.ip or "unknown"
    timestamp = event.timestamp or utc_now_iso()
    target_asset, risk_level, ai_explanation = analyze_command(event.command)

    # Automatic blocking only for dangerous commands (HIGH / CRITICAL)
    if risk_level in ("HIGH", "CRITICAL"):
        add_to_blacklist(
            ip=ip,
            reason=f"{risk_level} command detected",
            blocked_by="auto",
        )

    enriched_event = {
        "ip": ip,
        "command": event.command,
        "timestamp": timestamp,
        "risk": risk_level,
        "explanation": ai_explanation,
        "source": "local",
    }
    save_event(enriched_event)
    print(f"[EVENT] {ip} -> {event.command} | Risk: {risk_level} | Blocked: {is_ip_blocked(ip)}")
    return {"status": "ok", "event": enriched_event}


@app.get("/status")
def get_status():
    events = get_all_events()
    blocked_ips = get_all_blocked_ips()
    return {
        "total_events": len(events),
        "blocked_ips": blocked_ips,
        "events": events,
    }


@app.post("/block/{ip}")
def block_ip(ip: str):
    add_to_blacklist(
        ip=ip,
        reason="Manual block",
        blocked_by="manual",
    )
    return {"status": "blocked", "ip": ip}


@app.post("/reset")
def reset_demo():
    if events_col is not None:
        events_col.delete_many({})
    else:
        events_memory.clear()

    if blacklist_col is not None:
        blacklist_col.delete_many({})
    else:
        blacklist_memory.clear()

    return {"status": "reset_complete"}


# --- Real Server Simulation Endpoint (returns 403 for blocked attackers) ---
@app.get("/real-server")
def real_server(request: Request):
    client_ip = request.client.host if request.client else "unknown"
    if is_ip_blocked(client_ip):
        return JSONResponse(
            status_code=403,
            content={"detail": f"403 Blocked: IP address {client_ip} has been blocked from accessing the real server."},
        )
    return {"status": "ok", "message": "Welcome to the real server! Access granted."}