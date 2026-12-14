#!/usr/bin/env bash
# Linux va macOS uchun. To'xtatish: Ctrl+C
set -e
cd "$(dirname "$0")"
[ -x backend/.venv/bin/python ] || python3 -m venv backend/.venv
backend/.venv/bin/python -m pip install -q -r backend/requirements.txt
[ -x node_modules/.bin/vite ] || npm install
(cd backend && exec .venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port 8000) &
trap "kill $! 2>/dev/null" EXIT
npm run dev
