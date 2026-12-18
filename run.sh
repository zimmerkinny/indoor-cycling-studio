#!/usr/bin/env bash
# Indoor Cycling Studio — uruchamia backend (FastAPI) i frontend (Vite) jedna komenda.
set -e
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACK="$ROOT/backend"
FRONT="$ROOT/frontend"

if ! command -v python3 >/dev/null 2>&1; then
  echo "[blad] Nie znaleziono python3." >&2
  exit 1
fi
if ! command -v npm >/dev/null 2>&1; then
  echo "[blad] Nie znaleziono npm. Zainstaluj Node.js: https://nodejs.org" >&2
  exit 1
fi

# --- backend ---
if [ ! -x "$BACK/.venv/bin/python" ]; then
  echo "[setup] Tworzenie wirtualnego srodowiska Python…"
  python3 -m venv "$BACK/.venv"
  "$BACK/.venv/bin/pip" install -q -r "$BACK/requirements.txt"
fi

# --- frontend ---
if [ ! -d "$FRONT/node_modules" ]; then
  echo "[setup] Instalowanie paczek npm…"
  (cd "$FRONT" && npm install --no-audit --no-fund)
fi

echo ""
echo "  Indoor Cycling Studio"
echo "  ---------------------"
echo "  Panel trenera : http://127.0.0.1:5173/admin"
echo "  API / docs    : http://127.0.0.1:8000/docs"
echo ""

(cd "$BACK" && exec .venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000) &
BACK_PID=$!
(cd "$FRONT" && exec npm run dev) &
FRONT_PID=$!

trap 'echo ""; echo "Zatrzymywanie…"; kill $BACK_PID $FRONT_PID 2>/dev/null; wait' EXIT INT TERM
wait