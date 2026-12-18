# Wdrożenie na hosting (opcja B)

Aplikacja jest spakowana w kontener **Docker** — jeden `Dockerfile` buduje całość:
frontend (React/Vite) + backend (FastAPI/SQLite) + wbudowane demo-media.
Kontener serwowuje API i frontend z jednego portu.

## Co jest w obrazie

- build frontendu (Node) → statyczne pliki serwowane przez backend (tryb SPA),
- backend Python + zależności z `backend/requirements.txt`,
- demo track audio + demo wideo wbudowane w `/app/backend/data/storage/`
  → przy pierwszym starcie seed tworzy przykładowy trening **bez generowania
  czegokolwiek** (ffmpeg nie jest potrzebny),
- baza SQLite tworzona automatycznie przy pierwszym starcie.

## Test lokalny kontenera (opcjonalnie)

```bash
docker compose up --build
# → http://127.0.0.1:8080/admin
```

---

## Wariant 1 — Render (darmowy, bez karty) ⭐ najprostszy start

1. Wrzuć projekt na GitHub:

   ```bash
   cd "indoor project"
   git init && git add -A && git commit -m "Indoor Cycling Studio"
   # utwórz puste repozytorium na github.com, następnie:
   git remote add origin https://github.com/<twoj-login>/indoor-cycling.git
   git push -u origin main
   ```

2. Wejdź na **dashboard.render.com** → **New → Web Service** → połącz repozytorium.
3. Render wykryje Dockerfile automatycznie. Ustaw:
   - Name: `indoor-cycling-studio` (dowolna),
   - Region: Frankfurt,
   - Plan: **Free**,
   - Health Check Path: `/api/health`
4. **Create Web Service** — po ~3-5 minutach aplikacja działa pod
   `https://indoor-cycling-studio.onrender.com`.

⚠️ Plan Free: serwis „zasypia" po 15 min bez ruchu — pierwszy odwiedzający
czeka wtedy ~30-60 s (zimny start). Zapisy/uploady mogą zniknąć po restarcie
(demo-data i tak odtwarzany przez seed).

---

## Wariant 2 — Fly.io (~2-3 $/mies., szybki, bez długich zimnych startów)

1. Zainstaluj flyctl: `brew install flyctl`
   (instrukcja: https://fly.io/docs/hands-on/install-flyctl/)
2. `fly auth signup` (konto + karta)
3. W katalogu projektu:

   ```bash
   fly launch --no-deploy   # ustaw unikalną nazwę w app = ... w fly.toml
   fly deploy
   ```

4. URL: `https://<twoja-nazwa>.fly.dev`

Opcjonalnie — trwały katalog danych (zapisy treningów przetrwają restarty):

```bash
fly volumes create indoor_data --size 1 --region fra
# odkomentuj blok [[mounts]] w fly.toml, potem: fly deploy
```

---

## Test po wdrożeniu

- `https://<url>/api/health` → `{"ok":true}`
- `https://<url>/admin` → panel trenera
- `https://<url>/play/1` → ekran rzutnika

## Aktualizacje

- **Render:** `git push` → automatyczny redeploy (`autoDeploy: true` w render.yaml)
- **Fly:** `fly deploy`

## Bezpieczeństwo / uwagi

- Aplikacja **nie ma logowania** — każdy z linkiem ma dostęp. Nie wgrywaj prywatnych plików.
- Demo-media są wbudowane w obraz; własne uploady trzymaj lokalnie lub na wolumenie.
- Limity darmowych planów potrafią się zmieniać — przed pokazom klientowi sprawdź aktualny status.

## Inne hostingi

- **Railway** — podobnie jak Render (kredyt próbny, potem płatny).
- **VPS (Hetzner itp.)** — pełna kontrola: `docker compose up -d` + reverse proxy (nginx/Caddy).
- **PythonAnywhere** — nie rekomendowany (brak Dockera, ręczna konfiguracja ASGI).