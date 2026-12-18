# syntax=docker/dockerfile:1

# ========== etap 1: frontend (React + Vite + Tailwind) ==========
FROM node:22-slim AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ========== etap 2: backend (FastAPI) + serwowanie frontendu ==========
# układy katalogów odwzorowują repozytorium, więc kod działa bez zmian:
#   /app/backend/app        — kod backendu
#   /app/frontend/dist      — build frontendu (serwowany przez backend, tryb SPA)
#   /app/backend/data/...   — SQLite + storage (tworzone/using w runtime)
FROM python:3.12-slim
WORKDIR /app

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

COPY backend/app ./backend/app

# wynik builda frontendu
COPY --from=frontend /build/dist ./frontend/dist

# demo-media wbudowane w obraz: seed ich nie generuje i ffmpeg nie jest potrzebny
COPY backend/data/storage/demo_track.wav backend/data/storage/demo_background.mp4 ./backend/data/storage/

EXPOSE 8000

# hosty ustawiają własny PORT (Render: 10000, Fly: 8000)
CMD ["sh", "-c", "cd /app/backend && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]