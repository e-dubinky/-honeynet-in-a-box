import argparse
import getpass
import hashlib
import json
import os
import secrets
import time
from datetime import datetime, timezone
from urllib.request import Request, urlopen
from flask import Flask, request, g, jsonify, abort
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash
from database import db, close_db, seed
from demo_config import MAX_PASSWORD, setup_demo, shared_password, validate_password

app = Flask(__name__)
app.config.update(
    DATABASE=os.getenv("NOVA_DB", "nova.sqlite3"),
    MAX_CONTENT_LENGTH=4096,
    TRUSTED_HOSTS=["localhost", "127.0.0.1"],
    FORWARD=os.getenv("NOVA_SOC") == "1",
)
app.teardown_appcontext(close_db)


def rows(sql, args=()):
    return [dict(r) for r in db().execute(sql, args)]


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def log(action, target=""):
    stamp = datetime.now(timezone.utc).isoformat()
    db().execute(
        "INSERT INTO audit(time,actor,action,target,ip) VALUES(?,?,?,?,?)",
        (stamp, g.user["id"] if g.user else None, action, target, request.remote_addr),
    )
    db().commit()
    if app.config["FORWARD"]:
        event = dict(
            timestamp=stamp,
            attacker_ip=request.remote_addr,
            event_type="COMMAND",
            command="NovaCredit " + action,
            target_asset=target or "novacredit",
        )
        try:
            with urlopen(
                Request(
                    "http://127.0.0.1:8000/event",
                    json.dumps(event).encode(),
                    {"Content-Type": "application/json"},
                ),
                timeout=0.4,
            ):
                pass
        except OSError:
            app.logger.warning("SOC unavailable. Event retained locally.")


@app.before_request
def guard():
    if not request.path.startswith("/api/"):
        return
    g.token = digest(request.cookies.get("nova", ""))
    g.user = (
        db()
        .execute(
            """SELECT u.id,email,role FROM users u JOIN sessions s
        ON u.id=s.user_id WHERE token=? AND expires>?""",
            (g.token, time.time()),
        )
        .fetchone()
    )
    if request.method not in ("GET", "HEAD") and (
        request.headers.get("X-Nova") != "1"
        or request.headers.get("Origin", request.host_url[:-1]) != request.host_url[:-1]
    ):
        abort(403)
    if request.endpoint != "login":
        if not g.user:
            log("Access denied")
            abort(401)
        if g.user["role"] != "operator":
            abort(403)


@app.after_request
def headers(response):
    response.headers.update(
        {
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
            "Referrer-Policy": "no-referrer",
        }
    )
    return response


@app.errorhandler(Exception)
def error(exc):
    if isinstance(exc, HTTPException):
        return jsonify(error=exc.description), exc.code
    app.logger.exception("Request failed")
    return jsonify(error="Service temporarily unavailable."), 500


@app.get("/")
def index():
    return app.send_static_file("index.html")


@app.post("/api/login")
def login():
    data = request.get_json()
    if not isinstance(data, dict) or not all(
        isinstance(data.get(k), str) and 1 <= len(data[k]) <= MAX_PASSWORD
        for k in ("email", "password")
    ):
        abort(400, "Enter an email and password.")
    if (
        db()
        .execute(
            """SELECT count(*) FROM audit WHERE action='Login failed' AND ip=?
        AND datetime(time)>datetime('now','-1 minute')""",
            (request.remote_addr,),
        )
        .fetchone()[0]
        >= 6
    ):
        abort(429, "Too many attempts. Try again in one minute.")
    user = (
        db()
        .execute("SELECT * FROM users WHERE email=?", (data["email"].lower().strip(),))
        .fetchone()
    )
    if not user or not check_password_hash(user["password"], data["password"]):
        log("Login failed")
        abort(401, "Incorrect email or password.")
    g.user = user
    token = secrets.token_urlsafe(32)
    db().execute(
        "DELETE FROM sessions WHERE token=? OR expires<=?", (g.token, time.time())
    )
    db().execute(
        "INSERT INTO sessions VALUES(?,?,?)",
        (digest(token), user["id"], int(time.time()) + 3600),
    )
    log("Signed in")
    result = jsonify(ok=True)
    result.set_cookie(
        "nova",
        token,
        max_age=3600,
        httponly=True,
        samesite="Strict",
        secure=request.is_secure,
    )
    return result


@app.post("/api/logout")
def logout():
    db().execute("DELETE FROM sessions WHERE token=?", (g.token,))
    log("Signed out")
    result = jsonify(ok=True)
    result.delete_cookie("nova")
    return result


@app.get("/api/dashboard")
def dashboard():
    stats = rows(
        """SELECT count(*) customers,sum(status='Active') active,
        sum(status='Frozen') frozen,sum(status='Pending') pending FROM accounts"""
    )[0]
    daily = rows(
        """SELECT date(posted) day,sum(amount) volume,count(*) purchases
        FROM transactions GROUP BY day ORDER BY day"""
    )
    recent = rows(
        """SELECT t.*,c.name,c.id customer FROM transactions t
        JOIN cards k ON t.card=k.id JOIN accounts a ON k.account=a.number
        JOIN customers c ON a.customer=c.id ORDER BY posted DESC LIMIT 7"""
    )
    log("Dashboard viewed")
    return jsonify(stats=stats, daily=daily, recent=recent)


def page():
    n = request.args.get("page", "1")
    if not n.isascii() or not n.isdigit() or len(n) > 5 or int(n) < 1:
        abort(400, "Invalid page.")
    return (int(n) - 1) * 10


@app.get("/api/customers")
def customers():
    q = request.args.get("q", "").strip().lower()
    status = request.args.get("status", "")
    if len(q) > 80 or status not in ("", "Active", "Frozen", "Pending"):
        abort(400, "Invalid search or status.")
    where = " FROM portfolio WHERE instr(lower(name||' '||id||' '||email),?) AND (?='' OR status=?)"
    args = (q, status, status)
    items = rows(
        "SELECT id,name,email,status,product,masked,available"
        + where
        + " ORDER BY name LIMIT 10 OFFSET ?",
        (*args, page()),
    )
    total = db().execute("SELECT count(*)" + where, args).fetchone()[0]
    log("Customer search")
    return jsonify(items=items, total=total)


@app.route("/api/customers/<key>", methods=["GET", "PATCH"])
def profile(key):
    records = rows("SELECT * FROM portfolio WHERE id=?", (key,))
    if not records:
        abort(404, "Customer not found.")
    if request.method == "PATCH":
        data = request.get_json()
        if not isinstance(data, dict) or data.get("status") not in (
            "Active",
            "Pending",
            "Frozen",
        ):
            abort(400, "Invalid status.")
        db().execute(
            "UPDATE accounts SET status=? WHERE customer=?", (data["status"], key)
        )
        log("Status changed to " + data["status"], key)
        return jsonify(ok=True)
    log("Profile opened", key)
    return jsonify(
        customer=records[0],
        transactions=rows(
            "SELECT * FROM transactions WHERE card=? ORDER BY posted DESC",
            (records[0]["card_id"],),
        ),
    )


@app.get("/api/audit")
def audit():
    return jsonify(
        items=rows(
            """SELECT a.*,u.email FROM audit a LEFT JOIN users u ON a.actor=u.id
        ORDER BY a.id DESC LIMIT 10 OFFSET ?""",
            (page(),),
        ),
        total=db().execute("SELECT count(*) FROM audit").fetchone()[0],
    )


def initialize(reset=False):
    shared = shared_password()
    if reset and shared is not None:
        raise SystemExit(
            "Shared mode is active. Use --setup-demo to change the shared password, or unset NOVA_DEMO_PASSWORD for local recovery."
        )
    path = os.path.abspath(app.config["DATABASE"])
    print("NovaCredit database:", path, flush=True)
    if reset and not os.path.isfile(path):
        raise SystemExit("Database not found. Check the working directory and NOVA_DB.")
    conn = db()
    exists = conn.execute("SELECT 1 FROM sqlite_master WHERE name='users'").fetchone()
    if not exists:
        if reset:
            raise SystemExit("No initialized database here. Check NOVA_DB.")
        configured = shared or os.getenv("NOVA_PASSWORD")
        password = configured or secrets.token_urlsafe(14)
        validate_password(password)
        seed(password)
        if configured:
            print("Created team@nova.test using the configured password.", flush=True)
        else:
            print("First run - team@nova.test - password:", password, flush=True)
        return

    user = conn.execute(
        "SELECT id,password FROM users WHERE email=? AND role='operator'",
        ("team@nova.test",),
    ).fetchone()
    if not user:
        raise SystemExit("Demo operator missing or disabled. Check the database path.")
    if shared is not None:
        if check_password_hash(user["password"], shared):
            print("Shared demo login ready for team@nova.test.")
            return
        update_password(conn, user["id"], shared, "Shared password synchronized")
        print("Shared demo password synchronized. Previous sessions revoked.")
        return
    if not reset:
        print(
            "Existing team@nova.test account. NOVA_PASSWORD only applies on first run."
            " For local recovery, stop the server and run python app.py --reset-password.",
            flush=True,
        )
        return

    password = getpass.getpass("New password for team@nova.test: ")
    validate_password(password)
    if password != getpass.getpass("Confirm new password: "):
        raise SystemExit("Passwords do not match. No changes made.")
    update_password(conn, user["id"], password, "Local password reset")
    print("Password updated. Old sessions revoked. Start with python app.py.")


def update_password(conn, user_id, password, action):
    with conn:
        conn.execute(
            "UPDATE users SET password=? WHERE id=?",
            (generate_password_hash(password), user_id),
        )
        conn.execute("DELETE FROM sessions WHERE user_id=?", (user_id,))
        conn.execute(
            "INSERT INTO audit(time,actor,action,target,ip) VALUES(?,NULL,?,?,?)",
            (
                datetime.now(timezone.utc).isoformat(),
                action,
                "team@nova.test",
                "local",
            ),
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--setup-demo",
        action="store_true",
        help="Save the shared demo password locally and start NovaCredit",
    )
    mode.add_argument(
        "--reset-password",
        action="store_true",
        help="Reset the operator password in this local database and exit",
    )
    args = parser.parse_args()
    os.umask(0o077)
    if args.setup_demo:
        setup_demo()
    with app.app_context():
        initialize(args.reset_password)
    if not args.reset_password:
        app.run(host="127.0.0.1", port=5088)
