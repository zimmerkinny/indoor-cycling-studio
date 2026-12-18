"""Seed a demo training on first start: synthesized audio + optional video background.

Everything is generated locally (pure Python for audio, ffmpeg for video if present),
so the app is fully testable right after `run.sh` without any external files.
"""
import math
import random
import shutil
import subprocess
import wave
from array import array
from pathlib import Path

from . import models
from .database import STORAGE_DIR, SessionLocal

SR = 16000  # sample rate for the demo track

# (label, duration_sec, power_start, power_end, cadence, use_video)
DEMO_BLOCKS = [
    ("Rozgrzewka",        120, 45,  55,  85, False),
    ("Baza tlenowa",       90, 60,  70,  88, False),
    ("Tempo",              60, 78,  85,  90, False),
    ("Próg tolerancyjny",  60, 95, 100,  92, True),
    ("VO2Max",             45, 110, 125, 96, True),
    ("Próg — powrót",      60, 95,  88,  90, False),
    ("Baza — regeneracja", 75, 70,  65,  84, False),
    ("Sprint",             30, 130, 145, 102, True),
    ("Cooldown",           60, 50,  40,  78, False),
]


def _clamp(x: float) -> float:
    return 1.0 if x > 1.0 else (-1.0 if x < -1.0 else x)


def _make_beat(bpm: int, rng: random.Random) -> list[float]:
    """One beat cycle: pitched kick on the beat, noise hat on the off-beat."""
    beat_len = max(1, int(round(SR * 60.0 / bpm)))
    beat = [0.0] * beat_len
    for i in range(beat_len):
        t = i / SR
        env = math.exp(-t * 13.0)
        freq = 42.0 + 95.0 * math.exp(-t * 28.0)
        beat[i] += 0.85 * env * math.sin(2.0 * math.pi * freq * t)
    hat_at = beat_len // 2
    hat_n = min(beat_len - hat_at, int(0.04 * SR))
    for i in range(hat_n):
        t = i / SR
        beat[hat_at + i] += 0.16 * math.exp(-t * 55.0) * (rng.random() * 2.0 - 1.0)
    return beat


# 1 s pad tile: 110 Hz sine (110 whole cycles) x 1 Hz tremolo (1 whole cycle)
# -> tiles seamlessly across the whole track.
PAD_TILE = [
    0.10 * (0.6 + 0.4 * math.sin(2.0 * math.pi * (i / SR))) * math.sin(2.0 * math.pi * 110.0 * (i / SR))
    for i in range(SR)
]


def generate_demo_audio(path: Path, segments: list[tuple]) -> None:
    """Synthesize a ~10 min rhythmic demo track (kick/hat/bass pad)."""
    rng = random.Random(1234)
    out = array("h")
    for seg_dur, bpm in segments:
        beat = _make_beat(bpm, rng)
        beat_len = len(beat)
        seg_n = int(seg_dur * SR)
        beat_full = (beat * (seg_n // beat_len + 1))[:seg_n]
        pad_full = (PAD_TILE * (seg_n // SR + 1))[:seg_n]
        out.extend(
            array("h", (int(_clamp(b + p) * 32767) for b, p in zip(beat_full, pad_full)))
        )
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(out.tobytes())


def _find_ffmpeg() -> str | None:
    found = shutil.which("ffmpeg")
    if found:
        return found
    for candidate in (
        str(Path.home() / ".local/bin/ffmpeg"),
        "/opt/homebrew/bin/ffmpeg",
        "/usr/local/bin/ffmpeg",
    ):
        if Path(candidate).exists():
            return candidate
    return None


def try_generate_video(path: Path) -> bool:
    """Best-effort 60 s looping background video via ffmpeg (several fallbacks)."""
    ffmpeg = _find_ffmpeg()
    if not ffmpeg:
        return False
    sources = [
        ["-f", "lavfi", "-i", "mandelbrot=s=1280x720:r=30"],
        ["-f", "lavfi", "-i", "gradients=s=1280x720:r=30:speed=0.03"],
        ["-f", "lavfi", "-i", "testsrc2=s=1280x720:r=30"],
    ]
    codecs = [
        ["-c:v", "libx264", "-pix_fmt", "yuv420p"],
        ["-c:v", "mpeg4", "-q:v", "6"],
    ]
    for src in sources:
        for codec in codecs:
            cmd = [ffmpeg, "-y", *src, "-t", "60", *codec, "-movflags", "+faststart", str(path)]
            try:
                r = subprocess.run(cmd, capture_output=True, timeout=180)
                if r.returncode == 0 and path.exists() and path.stat().st_size > 1000:
                    return True
            except Exception:
                continue
    return False


def seed_if_empty() -> None:
    db = SessionLocal()
    try:
        if db.query(models.Training).count() > 0:
            return

        print("[seed] tworzenie przykładowego treningu (demo)...")
        audio_path = Path(STORAGE_DIR) / "demo_track.wav"
        if not audio_path.exists():
            # beat follows the block cadence 1:1 — the rider can pedal to the beat
            generate_demo_audio(audio_path, [(dur, cad) for _, dur, _, _, cad, _ in DEMO_BLOCKS])
        audio = models.MediaFile(
            kind="audio",
            stored_name=audio_path.name,
            original_name="demo_track.wav",
            size=audio_path.stat().st_size,
        )
        db.add(audio)
        db.flush()

        video = None
        video_path = Path(STORAGE_DIR) / "demo_background.mp4"
        if video_path.exists():
            # plik już jest (np. wbudowany w obraz Dockera) — wystarczy go zarejestrować
            video = models.MediaFile(
                kind="video",
                stored_name=video_path.name,
                original_name=video_path.name,
                size=video_path.stat().st_size,
            )
            db.add(video)
            db.flush()
        else:
            print("[seed] generowanie demo wideo (ffmpeg)...")
            if try_generate_video(video_path):
                video = models.MediaFile(
                    kind="video",
                    stored_name=video_path.name,
                    original_name="demo_background.mp4",
                    size=video_path.stat().st_size,
                )
                db.add(video)
                db.flush()
            else:
                print("[seed] ffmpeg niedostępny — pomijam demo wideo (tło animowane).")

        training = models.Training(
            name="Trening demo — 10 min (MOCK)",
            description="Automatycznie wygenerowany przykładowy trening. Edytuj bloki, moc i kadencję w panelu trenera.",
            main_audio_id=audio.id,
        )
        db.add(training)
        db.flush()
        for pos, (label, dur, ps, pe, cad, use_video) in enumerate(DEMO_BLOCKS):
            db.add(
                models.Block(
                    training_id=training.id,
                    position=pos,
                    label=label,
                    duration_sec=dur,
                    power_start=ps,
                    power_end=pe,
                    cadence=cad,
                    video_id=(video.id if (video and use_video) else None),
                )
            )
        db.commit()
        print(f"[seed] gotowe — trening '{training.name}' (id={training.id}).")
    finally:
        db.close()