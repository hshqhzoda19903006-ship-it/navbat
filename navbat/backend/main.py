from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import re
from pathlib import Path
import secrets
import sqlite3
from typing import Literal

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "queue.db"
SESSION_DAYS = 7
PASSWORD_ITERATIONS = 310_000
SERVICES = {
    "bank": {"name": "Bank xizmatlari", "prefix": "B", "wait": 8},
    "clinic": {"name": "Klinika qabuli", "prefix": "K", "wait": 12},
    "public": {"name": "Davlat xizmatlari", "prefix": "D", "wait": 10},
}

app = FastAPI(title="Elektron navbat API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"] ,
)


def connect():
    db = sqlite3.connect(DB_PATH, timeout=10)
    db.row_factory = sqlite3.Row
    return db


@contextmanager
def database():
    db = connect()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def initialize_db():
    with database() as db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE COLLATE NOCASE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'admin')),
                created_at TEXT NOT NULL
            )
        """)
        db.execute("""
            CREATE TABLE IF NOT EXISTS sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                token_hash TEXT NOT NULL UNIQUE,
                expires_at TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
        """)
        db.execute("""
            CREATE TABLE IF NOT EXISTS tickets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                number TEXT NOT NULL,
                service TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'waiting',
                created_at TEXT NOT NULL,
                called_at TEXT,
                finished_at TEXT,
                user_id INTEGER REFERENCES users(id)
            )
        """)
        ticket_columns = {row["name"] for row in db.execute("PRAGMA table_info(tickets)")}
        if "user_id" not in ticket_columns:
            db.execute("ALTER TABLE tickets ADD COLUMN user_id INTEGER REFERENCES users(id)")


initialize_db()


def now_utc():
    return datetime.now(timezone.utc)


def now_iso():
    return now_utc().isoformat()


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt.encode("ascii"), PASSWORD_ITERATIONS
    ).hex()
    return f"pbkdf2_sha256${PASSWORD_ITERATIONS}${salt}${digest}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algorithm, iterations, salt, expected = stored_hash.split("$", 3)
        if algorithm != "pbkdf2_sha256":
            return False
        actual = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), salt.encode("ascii"), int(iterations)
        ).hex()
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


def public_user(row):
    return {"id": row["id"], "name": row["name"], "email": row["email"], "role": row["role"]}


def create_session(db, user_id: int):
    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
    db.execute(
        "INSERT INTO sessions(user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)",
        (user_id, token_hash, (now_utc() + timedelta(days=SESSION_DAYS)).isoformat(), now_iso()),
    )
    return token, token_hash


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("name")
    @classmethod
    def trim_name(cls, value):
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Ism kamida 2 ta belgidan iborat bo'lsin")
        return value

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value):
        value = value.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Elektron pochta manzili formati noto'g'ri")
        return value


class LoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value):
        value = value.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Elektron pochta manzili formati noto'g'ri")
        return value


class TicketRequest(BaseModel):
    service: Literal["bank", "clinic", "public"]


class StatusRequest(BaseModel):
    status: Literal["done", "skipped"]


def current_user(authorization: str | None = Header(default=None)):
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Avval tizimga kiring")
    token = authorization[7:].strip()
    if not token:
        raise HTTPException(status_code=401, detail="Sessiya tokeni noto'g'ri")
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    with database() as db:
        row = db.execute(
            """SELECT users.id, users.name, users.email, users.role, sessions.token_hash
               FROM sessions JOIN users ON users.id = sessions.user_id
               WHERE sessions.token_hash = ? AND sessions.expires_at > ?""",
            (token_hash, now_iso()),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=401, detail="Sessiya tugagan. Qayta kiring")
    user = public_user(row)
    user["token_hash"] = row["token_hash"]
    return user


def admin_user(user=Depends(current_user)):
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Bu amalni faqat boshqaruvchi bajarishi mumkin")
    return user


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/")
def root():
    return {
        "message": "Elektron navbat serveri ishlayapti",
        "health": "/api/health",
        "docs": "/docs",
    }


@app.post("/api/auth/register", status_code=201)
def register(request: RegisterRequest):
    with database() as db:
        exists = db.execute("SELECT id FROM users WHERE email = ?", (request.email,)).fetchone()
        if exists:
            raise HTTPException(status_code=409, detail="Bu elektron pochta manzili bilan hisob mavjud")
        cursor = db.execute(
            "INSERT INTO users(name, email, password_hash, role, created_at) VALUES (?, ?, ?, 'user', ?)",
            (request.name, request.email, hash_password(request.password), now_iso()),
        )
        user_id = cursor.lastrowid
        row = db.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        token, _ = create_session(db, user_id)
    return {"token": token, "user": public_user(row)}


@app.post("/api/auth/login")
def login(request: LoginRequest):
    with database() as db:
        row = db.execute("SELECT * FROM users WHERE email = ?", (request.email,)).fetchone()
        if row is None or not verify_password(request.password, row["password_hash"]):
            raise HTTPException(status_code=401, detail="Elektron pochta manzili yoki parol noto'g'ri")
        token, _ = create_session(db, row["id"])
    return {"token": token, "user": public_user(row)}


@app.get("/api/auth/me")
def who_am_i(user=Depends(current_user)):
    return public_user(user)


@app.post("/api/auth/logout")
def logout(user=Depends(current_user)):
    with database() as db:
        db.execute("DELETE FROM sessions WHERE token_hash = ?", (user["token_hash"],))
    return {"status": "ok"}


@app.get("/api/state")
def get_state(user=Depends(current_user)):
    with database() as db:
        if user["role"] == "admin":
            rows = db.execute("SELECT * FROM tickets ORDER BY id ASC").fetchall()
            own_rows = []
        else:
            rows = db.execute(
                "SELECT * FROM tickets WHERE status IN ('waiting', 'called') ORDER BY id ASC"
            ).fetchall()
            own_rows = db.execute(
                "SELECT * FROM tickets WHERE user_id = ? ORDER BY id ASC", (user["id"],)
            ).fetchall()
    return {
        "tickets": [row_to_ticket(row) for row in rows],
        "myTickets": [row_to_ticket(row) for row in own_rows],
        "services": SERVICES,
        "user": public_user(user),
    }


def row_to_ticket(row):
    return {
        "id": row["id"], "number": row["number"], "service": row["service"],
        "status": row["status"], "createdAt": row["created_at"],
        "calledAt": row["called_at"], "finishedAt": row["finished_at"],
    }


@app.post("/api/tickets", status_code=201)
def create_ticket(request: TicketRequest, user=Depends(current_user)):
    service = SERVICES[request.service]
    today = now_utc().date().isoformat()
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        count = db.execute(
            "SELECT COUNT(*) FROM tickets WHERE service = ? AND created_at LIKE ?",
            (request.service, f"{today}%"),
        ).fetchone()[0]
        number = f"{service['prefix']}-{count + 1:03d}"
        cursor = db.execute(
            """INSERT INTO tickets(number, service, status, created_at, user_id)
               VALUES (?, ?, 'waiting', ?, ?)""",
            (number, request.service, now_iso(), user["id"]),
        )
        row = db.execute("SELECT * FROM tickets WHERE id = ?", (cursor.lastrowid,)).fetchone()
    return row_to_ticket(row)


@app.post("/api/tickets/call-next")
def call_next(user=Depends(admin_user)):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        current = db.execute("SELECT id FROM tickets WHERE status = 'called' LIMIT 1").fetchone()
        if current:
            raise HTTPException(status_code=409, detail="Avval joriy mijozga xizmatni yakunlang")
        row = db.execute(
            "SELECT * FROM tickets WHERE status = 'waiting' ORDER BY id ASC LIMIT 1"
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Kutish navbatida mijoz yo'q")
        db.execute(
            "UPDATE tickets SET status = 'called', called_at = ? WHERE id = ?",
            (now_iso(), row["id"]),
        )
        row = db.execute("SELECT * FROM tickets WHERE id = ?", (row["id"],)).fetchone()
    return row_to_ticket(row)


@app.patch("/api/tickets/{ticket_id}")
def finish_ticket(ticket_id: int, request: StatusRequest, user=Depends(admin_user)):
    with database() as db:
        cursor = db.execute(
            "UPDATE tickets SET status = ?, finished_at = ? WHERE id = ? AND status = 'called'",
            (request.status, now_iso(), ticket_id),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Faol navbat topilmadi")
        row = db.execute("SELECT * FROM tickets WHERE id = ?", (ticket_id,)).fetchone()
    return row_to_ticket(row)
