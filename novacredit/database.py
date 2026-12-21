import random
import sqlite3
from datetime import datetime, timedelta, timezone
from flask import g, current_app
from werkzeug.security import generate_password_hash

SCHEMA = """
CREATE TABLE users(id INTEGER PRIMARY KEY, email TEXT UNIQUE, password TEXT, role TEXT);
CREATE TABLE sessions(token TEXT PRIMARY KEY, user_id INTEGER REFERENCES users, expires INTEGER);
CREATE TABLE customers(id TEXT PRIMARY KEY, name TEXT, national_id TEXT UNIQUE, dob TEXT,
 phone TEXT, email TEXT UNIQUE, address TEXT, joined TEXT);
CREATE TABLE accounts(number TEXT PRIMARY KEY, customer TEXT UNIQUE REFERENCES customers,
 status TEXT CHECK(status IN ('Active','Frozen','Pending')), credit_limit INTEGER);
CREATE TABLE cards(id INTEGER PRIMARY KEY, account TEXT REFERENCES accounts,
 product TEXT, masked TEXT, expiry TEXT);
CREATE TABLE transactions(id INTEGER PRIMARY KEY, card INTEGER REFERENCES cards,
 merchant TEXT, amount INTEGER, posted TEXT);
CREATE INDEX history ON transactions(card,posted);
CREATE TABLE audit(id INTEGER PRIMARY KEY, time TEXT, actor INTEGER REFERENCES users,
 action TEXT, target TEXT, ip TEXT);
CREATE VIEW portfolio AS SELECT c.*, a.number, a.status, a.credit_limit, k.product,
 k.masked,k.expiry,k.id AS card_id,a.credit_limit-coalesce(sum(t.amount),0) AS available
 FROM customers c JOIN accounts a ON c.id=a.customer JOIN cards k ON k.account=a.number
 LEFT JOIN transactions t ON k.id=t.card GROUP BY k.id;
"""


def db():
    if "db" not in g:
        g.db = sqlite3.connect(current_app.config["DATABASE"], timeout=10)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys=ON")
    return g.db


def close_db(error):
    if "db" in g:
        g.pop("db").close()


def seed(password):
    conn = db()
    if conn.execute("SELECT 1 FROM sqlite_master WHERE name='users'").fetchone():
        return
    conn.executescript("BEGIN;" + SCHEMA)
    conn.execute(
        "INSERT INTO users VALUES(1,?,?,?)",
        ("team@nova.test", generate_password_hash(password), "operator"),
    )
    rng = random.Random(513)
    now = datetime.now(timezone.utc)
    names = "Avery Maya Theo Hana Jordan Mateo Iris Amara Noah Luca Elia Aria Kai Zara Evan Nina".split()
    surnames = "Vale Linden Wren Calder Ellis Bell Rowan West Hart Reed".split()
    merchants = [
        "Orbit Grocers",
        "Luma Transit",
        "Juniper Coffee",
        "Moss Books",
        "Solstice Air",
        "Lakeway Market",
        "Pine Studio",
        "Breeze Mobile",
    ]
    for i in range(160):
        key, number = f"NC-{1001+i}", f"DEMO-AC-{80401+i}"
        name = names[i % 16] + " " + surnames[i // 16]
        status = rng.choice(["Active"] * 8 + ["Pending", "Frozen"])
        joined = now - timedelta(days=rng.randint(40, 360))
        conn.execute(
            "INSERT INTO customers VALUES(?,?,?,?,?,?,?,?)",
            (
                key,
                name,
                f"TEST-ID-{i+30100}",
                f"{rng.randint(1960,2003)}-{rng.randint(1,12):02}-{rng.randint(1,28):02}",
                f"+1 (000) 555-{1000+i}",
                f'{name.lower().replace(" ",".")}@example.test',
                f"{i+11} Nova Lane, Crescent Bay, ZZ 00000",
                joined.date().isoformat(),
            ),
        )
        conn.execute(
            "INSERT INTO accounts VALUES(?,?,?,?)",
            (number, key, status, rng.choice([500000, 750000, 1000000, 1500000])),
        )
        conn.execute(
            "INSERT INTO cards VALUES(?,?,?,?,?)",
            (
                i + 1,
                number,
                rng.choice(["Nova One", "Nova Plus", "Nova Reserve"]),
                f"•••• •••• •••• {3001+37*i}",
                f"{rng.randint(1,12):02}/{(now.year+3)%100:02}",
            ),
        )
        if status != "Pending":
            for _ in range(rng.randint(9, 22)):
                date = now - timedelta(minutes=rng.randrange(60 * 24 * 30))
                conn.execute(
                    "INSERT INTO transactions(card,merchant,amount,posted) VALUES(?,?,?,?)",
                    (
                        i + 1,
                        rng.choice(merchants),
                        rng.randint(225, 18900),
                        date.isoformat(),
                    ),
                )
    conn.commit()
