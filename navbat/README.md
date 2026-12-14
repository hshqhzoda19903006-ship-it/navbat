# Elektron navbat tizimi

Bank, klinika va davlat xizmatlari uchun navbat olish va uni boshqarish loyihasi. Foydalanuvchi qismi React va Vite'da, server qismi Python va FastAPI'da, ma'lumotlar bazasi SQLite'da yozilgan.

## Reja va bajarilgan ishlar

1. O'zbekcha, moslashuvchan sahifa tayyorlash - bajarildi.
2. Foydalanuvchi hisobini ochish va tizimga kirish - bajarildi.
3. Foydalanuvchiga navbat berish va holatini ko'rsatish - bajarildi.
4. Boshqaruvchi uchun alohida panel va ruxsatlarni sozlash - bajarildi.
5. Navbatni chaqirish, yakunlash va o'tkazib yuborish - bajarildi.
6. Ma'lumotlarni SQLite'da saqlash va asosiy holatlarni tekshirish - bajarildi.

## Rollar

- **Foydalanuvchi:** hisob ochadi, tizimga kiradi, xizmat turini tanlab navbat oladi va navbat holatini kuzatadi.
- **Boshqaruvchi:** tizimga kirib, barcha navbatlarni ko'radi, keyingi mijozni chaqiradi, xizmatni yakunlaydi yoki navbatni o'tkazib yuboradi.

Oddiy ro'yxatdan o'tish faqat foydalanuvchi hisobini yaratadi. Boshqaruvchi huquqini faqat quyidagi alohida buyruq orqali berish mumkin.

## Kerakli dasturlar

- Node.js 18 yoki undan yangi versiya va npm.
- Python 3.10 yoki undan yangi versiya.

## O'rnatish va ishga tushirish

Ikkita terminal oching.

### 1-terminal: server qismini ishga tushirish

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Server manzili: [http://127.0.0.1:8000](http://127.0.0.1:8000). Sinash va boshqarish hujjatlari: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs).

### Birinchi boshqaruvchi hisobini yaratish

Server ishlayotgan paytda yangi terminal oching:

```powershell
cd backend
.\.venv\Scripts\python.exe create_admin.py
```

Buyruq boshqaruvchining ismi, elektron pochta manzili va parolini so'raydi. Parol yozayotganda ekranda ko'rinmaydi. Shu hisob bilan saytning kirish oynasidan kiring.

### 2-terminal: saytni ishga tushirish

Loyihaning asosiy papkasida:

```powershell
npm install
npm run dev
```

Brauzerda [http://localhost:5173](http://localhost:5173) manzilini oching. Sayt server qismiga `http://127.0.0.1:8000` orqali ulanadi.

## Sinovlar

Backendning 9 ta sinovini ishga tushirish:

```powershell
.\backend\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v
```

Frontend uchun tayyor nusxa yaratish:

```powershell
npm run build
```

## Fayllar

```text
backend/main.py           Server, hisoblar, rollar va navbat amallari
backend/create_admin.py   Boshqaruvchi hisobini yaratish
backend/requirements.txt Server uchun Python paketlari
backend/tests/            Navbat va ruxsatlarni tekshiruvchi sinovlar
src/App.jsx               Sayt sahifalari va server bilan aloqa
src/main.jsx              React dasturini boshlash
index.html                Asosiy veb-sahifa
style.css                 Sahifa ko'rinishi
vite.config.js            Vite sozlamalari
```

## Server amallari

- `POST /api/auth/register` va `POST /api/auth/login` - hisob ochish va tizimga kirish.
- `GET /api/auth/me` va `POST /api/auth/logout` - kirgan hisobni ko'rish va tizimdan chiqish.
- `GET /api/state` va `POST /api/tickets` - tizimga kirgan foydalanuvchilar uchun.
- `POST /api/tickets/call-next` va `PATCH /api/tickets/{id}` - faqat boshqaruvchi uchun.
- `GET /api/health` - server ishlayotganini tekshirish.

## Hozirgi imkoniyatlar chegarasi

Bu loyiha ishlaydigan boshlang'ich nusxa hisoblanadi. Unda bir nechta filial, bir vaqtda ishlaydigan operator oynalari va SMS xabarnomalari hali yo'q. Haqiqiy ommaviy xizmatga joylashtirishdan oldin HTTPS va server xavfsizligi bo'yicha qo'shimcha sozlash kerak.
