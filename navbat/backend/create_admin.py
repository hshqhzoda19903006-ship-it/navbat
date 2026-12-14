from getpass import getpass

from main import BASE_DIR, database, hash_password, now_iso


def main():
    name = input("Boshqaruvchining ismi: ").strip()
    email = input("Elektron pochta manzili: ").strip().lower()
    password = getpass("Parol (kamida 8 ta belgi): ")
    if len(name) < 2:
        raise SystemExit("Ism kamida 2 ta belgidan iborat bo'lsin.")
    if "@" not in email or "." not in email.rsplit("@", 1)[-1]:
        raise SystemExit("To'g'ri elektron pochta manzilini kiriting.")
    if len(password) < 8 or len(password) > 128:
        raise SystemExit("Parol 8 tadan 128 tagacha belgidan iborat bo'lsin.")

    with database() as db:
        existing = db.execute("SELECT id, role FROM users WHERE email = ?", (email,)).fetchone()
        if existing:
            raise SystemExit(f"{email} manzilida hisob mavjud. Hech qanday o'zgarish qilinmadi.")
        db.execute(
            "INSERT INTO users(name, email, password_hash, role, created_at) VALUES (?, ?, ?, 'admin', ?)",
            (name, email, hash_password(password), now_iso()),
        )
    print(f"Boshqaruvchi hisobi yaratildi. Ma'lumotlar bazasi: {BASE_DIR / 'queue.db'}")


if __name__ == "__main__":
    main()
