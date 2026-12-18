# Indoor Cycling Studio

Lokalna aplikacja do prowadzenia i wyświetlania zajęć na rowerach stacjonarnych
(indoor cycling). Bez integracji z czujnikami — czysto wizualny, audio-wideo
plan treningu „prowadzony” przez trenera.

## Stack

- **Backend:** Python (FastAPI) + SQLite (SQLAlchemy), lokalny storage plików
  audio/wideo z obsługą **Range Requests** (płynny streaming, seek w wolicji).
- **Frontend:** React + Vite + Tailwind CSS + **Wavesurfer.js** (fala dźwiękowa).

## Szybki start

```bash
./run.sh        # macOS / Linux   (Windows: start.bat)
```

Skrypt sam tworzy venv, instaluje zależności (jeśli brakuje) i uruchamia oba serwery:

- Panel trenera: **http://127.0.0.1:5173/admin**
- Ekran rzutnika: **http://127.0.0.1:5173/play/{id}** (otwieraj z panelu trenera)
- API / Swagger: http://127.0.0.1:8000/docs

Przy pierwszym starcie tworzony jest **przykładowy (mock) trening** z
wygenerowanym demo-trackiem audio (~10 min) i opcjonalnym demo-wideo (jeśli jest
ffmpeg) — UI można testować od razu.

## Widoki

### Panel trenera (`/admin`)
- lista treningów (tworzenie / edycja / usuwanie / uruchamianie rzutnika),
- edytor treningu z interaktywną osią czasu: słupki = bloki, wysokość = moc,
  kolor = strefa mocy, gradient dla ramp mocy,
- `+ BLOK` — dodawanie bloków: czas trwania (mm:ss), moc początkowa/końcowa (%),
  kadencja (RPM), opcjonalne wideo w tle, zmiana kolejności (↑/↓), usuwanie,
- podsumowanie u góry: łączny czas + czas i % udziału każdej strefy mocy
  (z uwzględnieniem ramp mocy),
- upload głównego audio (MP3/WAV/…) i wideo (MP4/WEBM/…),
- waveform (Wavesurfer.js) z play/pauza, seekiem i zsynchronizowanym
  playheadem na osi czasu,
- przycisk **ZAPISZ** — zapis całej struktury w SQLite.

### Ekran rzutnika (`/play/:id`)
- czarny, minimalistyczny fullscreen; wideo aktualnego bloku na całym tle
  (następny klip jest preloadowany wcześniej; brak wideo → animowane tło),
- HUD: **HOLD FOR** (odliczanie do końca bloku), ogromne cyfry **RPM** i **%**,
  mini-profil treningu z podświetleniem bieżącego bloku i wygaszaniem przebytych,
- rogi: **ELAPSED** / **REMAINING**,
- sterowanie ukryte (pojawia się po ruchu myszą): play/pauza, seek; skróty:
  **spacja** — play/pauza, **←/→** — ±10 s, **↑/↓** — głośność, **F** — fullscreen.

## Strefy mocy (% FTP)

| Strefa | Zakres | Kolor |
|---|---|---|
| Rozgrzewka / Cooldown | < 55% | niebieski/turkusowy `#38bdf8` |
| Tlen / Baza | 55–75% | zielony `#4ade80` |
| Tempo | 76–90% | żółty `#facc15` |
| Próg | 91–105% | pomarańczowy `#fb923c` |
| VO2Max / Sprint | > 105% | czerwony `#ef4444` |

## Struktura

```
backend/
  app/
    main.py         # FastAPI + spawnie frontendu (po zbudowaniu)
    database.py     # SQLite + storage
    models.py       # Training / Block / MediaFile
    schemas.py      # Pydantic
    seed.py         # mock trening + generatory demo (audio czysty Python, wideo ffmpeg)
    routers/
      trainings.py  # CRUD treningów (zapis całej struktury PUT-em)
      media.py      # upload + streaming z Range Requests (206)
  data/             # indoor.db + storage/ (tworzone automatycznie)
frontend/
  src/pages/        # AdminList, TrainingEditor, Player
  src/components/   # TimelineChart, WaveformPlayer
  src/zones.js      # paleta stref + statystyki (z rampami)
  src/api.js        # klient API
run.sh / start.bat  # start jednym poleceniem
```

## Uwagi

- Baza i pliki medialne lądują w `backend/data/` (ignorowane przez gita).
- Usuwanie treningu czyta także osierocone pliki medialne.
- Demo audio/wideo generowane są lokalnie przy pierwszym starcie (potrzeba
  tylko ffmpeg do wideo; bez niego działa animowane tło).