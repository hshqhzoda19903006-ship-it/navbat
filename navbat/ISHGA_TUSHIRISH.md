# Loyihani ishga tushirish

## 1. Bir marta o'rnatib oling

- Node.js 18 yoki yangiroq: https://nodejs.org
- Python 3.10 yoki yangiroq: https://python.org (o'rnatishda **Add to PATH** ni belgilang)

## 2. Ishga tushiring

Avval zip arxivni to'liq oching (Extract All).

- **Windows:** `start.bat` ni ikki marta bosing.
- **Linux / macOS:** terminalda `bash start.sh`

Birinchi marta internet kerak va bir necha daqiqa ketishi mumkin.
Sayt: http://localhost:5173

Windows'da ikkita qora oyna ochiladi. Ularni yopsangiz, sayt to'xtaydi.

## 3. Boshqaruvchi (admin) hisobi

`start.bat` ishlab turganda `admin.bat` ni bosing va ism, pochta, parol kiriting.
Linux / macOS: `cd backend && .venv/bin/python create_admin.py`

Keyin saytga shu pochta va parol bilan kiring.

## Internetga (Netlify) joylash - ixtiyoriy

Loyiha papkasida:

```
npm install
npx netlify-cli login
npx netlify-cli deploy --prod
```

Keyin Netlify'da **Environment variables** bo'limiga `ADMIN_EMAIL` va
`ADMIN_PASSWORD` (kamida 8 belgi) qo'shib, `deploy --prod` ni qayta bajaring.

Netlify'da server sifatida `netlify/functions/api.mjs` ishlaydi, lokalda esa
`backend/main.py`. Serverga o'zgartirish kiritsangiz, ikkalasini ham yangilang.
