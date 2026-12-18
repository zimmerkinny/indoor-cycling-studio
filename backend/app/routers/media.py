"""Media uploads + Range-request streaming for local audio/video files."""
import os
import uuid
from pathlib import Path
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, Response, StreamingResponse
from sqlalchemy.orm import Session

from ..database import STORAGE_DIR, get_db
from ..models import Block, MediaFile, Training
from ..schemas import MediaOut

router = APIRouter(prefix="/api/media", tags=["media"])

AUDIO_EXT = {".mp3", ".wav", ".m4a", ".ogg", ".flac"}
VIDEO_EXT = {".mp4", ".webm", ".mov", ".mkv", ".m4v"}
MIME = {
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".ogg": "audio/ogg",
    ".flac": "audio/flac",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mov": "video/quicktime",
    ".mkv": "video/x-matroska",
    ".m4v": "video/x-m4v",
}

CHUNK = 256 * 1024


def _to_out(m: MediaFile) -> MediaOut:
    return MediaOut(id=m.id, kind=m.kind, name=m.original_name, size=m.size)


@router.get("", response_model=List[MediaOut])
def list_media(db: Session = Depends(get_db)):
    rows = db.query(MediaFile).order_by(MediaFile.id).all()
    return [_to_out(m) for m in rows]


@router.post("", response_model=MediaOut, status_code=201)
async def upload_media(file: UploadFile, db: Session = Depends(get_db)):
    if not file.filename:
        raise HTTPException(status_code=400, detail="Brak nazwy pliku.")
    ext = os.path.splitext(file.filename)[1].lower()
    if ext in AUDIO_EXT:
        kind = "audio"
    elif ext in VIDEO_EXT:
        kind = "video"
    else:
        raise HTTPException(
            status_code=400,
            detail=f"Nieobsługiwany format '{ext}'. Allowed: {', '.join(sorted(AUDIO_EXT | VIDEO_EXT))}",
        )

    stored_name = f"{uuid.uuid4().hex}{ext}"
    path = Path(STORAGE_DIR) / stored_name
    size = 0
    try:
        with open(path, "wb") as f:
            while chunk := await file.read(1024 * 1024):
                f.write(chunk)
                size += len(chunk)
    except OSError as e:
        raise HTTPException(status_code=500, detail=f"Błąd zapisu pliku: {e}")

    m = MediaFile(
        kind=kind,
        stored_name=stored_name,
        original_name=os.path.basename(file.filename),
        size=size,
    )
    db.add(m)
    db.commit()
    db.refresh(m)
    return _to_out(m)


@router.delete("/{media_id}", status_code=200)
def delete_media(media_id: int, db: Session = Depends(get_db)):
    m = db.get(MediaFile, media_id)
    if not m:
        raise HTTPException(status_code=404, detail="Nie znaleziono pliku.")
    in_use = (
        db.query(Training).filter(Training.main_audio_id == media_id).count()
        or db.query(Block).filter(Block.video_id == media_id).count()
    )
    if in_use:
        raise HTTPException(
            status_code=409,
            detail="Plik jest używany przez trening(i). Najpierw odłącz go w edytorze.",
        )
    path = Path(STORAGE_DIR) / m.stored_name
    try:
        if path.exists():
            path.unlink()
    except OSError:
        pass
    db.delete(m)
    db.commit()
    return {"ok": True}


def _range_response(path: Path, media_type: str, request: Request) -> Response:
    """Serve a file, honouring a single HTTP Range (bytes) request."""
    size = path.stat().st_size
    range_header = request.headers.get("range")

    if not range_header:
        return FileResponse(
            path,
            media_type=media_type,
            headers={"Accept-Ranges": "bytes", "Cache-Control": "public, max-age=3600"},
        )

    try:
        units, rng = range_header.split("=", 1)
        if units.strip().lower() != "bytes":
            raise ValueError("unsupported units")
        start_s, _, end_s = rng.partition("-")
        start_s, end_s = start_s.strip(), end_s.strip()
        if start_s == "":
            if end_s == "":
                raise ValueError("empty range")
            suffix = int(end_s)
            start = max(0, size - suffix)
            end = size - 1
        else:
            start = int(start_s)
            end = int(end_s) if end_s else size - 1
        end = min(end, size - 1)
        if start > end or start >= size or start < 0:
            return Response(
                status_code=416,
                headers={
                    "Content-Range": f"bytes */{size}",
                    "Accept-Ranges": "bytes",
                },
            )
    except (ValueError, IndexError):
        # Malformed Range -> fall back to the full file.
        return FileResponse(
            path,
            media_type=media_type,
            headers={"Accept-Ranges": "bytes"},
        )

    def iterate():
        remaining = end - start + 1
        with open(path, "rb") as f:
            f.seek(start)
            while remaining > 0:
                chunk = f.read(min(CHUNK, remaining))
                if not chunk:
                    break
                remaining -= len(chunk)
                yield chunk

    headers = {
        "Content-Range": f"bytes {start}-{end}/{size}",
        "Accept-Ranges": "bytes",
        "Content-Length": str(end - start + 1),
        "Cache-Control": "public, max-age=3600",
    }
    return StreamingResponse(iterate(), status_code=206, headers=headers, media_type=media_type)


@router.get("/{media_id}/file")
def stream_media(media_id: int, request: Request, db: Session = Depends(get_db)):
    m = db.get(MediaFile, media_id)
    if not m:
        raise HTTPException(status_code=404, detail="Nie znaleziono pliku.")
    path = Path(STORAGE_DIR) / m.stored_name
    if not path.exists():
        raise HTTPException(status_code=410, detail="Plik na dysku nie istnieje.")
    ext = os.path.splitext(m.stored_name)[1].lower()
    return _range_response(path, MIME.get(ext, "application/octet-stream"), request)