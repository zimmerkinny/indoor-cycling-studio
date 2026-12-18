"""CRUD for trainings and their blocks (full-structure save on PUT)."""
from pathlib import Path
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import STORAGE_DIR, get_db
from ..models import Block, MediaFile, Training
from ..schemas import (
    BlockIn,
    BlockOut,
    TrainingCreateIn,
    TrainingDetail,
    TrainingListItem,
    TrainingUpdateIn,
)

router = APIRouter(prefix="/api/trainings", tags=["trainings"])


def _get_or_404(db: Session, training_id: int) -> Training:
    t = db.get(Training, training_id)
    if not t:
        raise HTTPException(status_code=404, detail="Nie znaleziono treningu.")
    return t


def _detail(t: Training) -> TrainingDetail:
    return TrainingDetail(
        id=t.id,
        name=t.name,
        description=t.description or "",
        main_audio_id=t.main_audio_id,
        created_at=t.created_at,
        updated_at=t.updated_at,
        blocks=[
            BlockOut.model_validate(b) for b in sorted(t.blocks, key=lambda b: b.position)
        ],
    )


@router.get("", response_model=List[TrainingListItem])
def list_trainings(db: Session = Depends(get_db)):
    rows = db.query(Training).order_by(Training.updated_at.desc()).all()
    return [
        TrainingListItem(
            id=t.id,
            name=t.name,
            block_count=len(t.blocks),
            total_duration_sec=sum(b.duration_sec for b in t.blocks),
            updated_at=t.updated_at,
        )
        for t in rows
    ]


@router.post("", response_model=TrainingDetail, status_code=201)
def create_training(data: TrainingCreateIn, db: Session = Depends(get_db)):
    t = Training(name=data.name.strip())
    db.add(t)
    db.commit()
    db.refresh(t)
    return _detail(t)


@router.get("/{training_id}", response_model=TrainingDetail)
def get_training(training_id: int, db: Session = Depends(get_db)):
    return _detail(_get_or_404(db, training_id))


@router.put("/{training_id}", response_model=TrainingDetail)
def update_training(training_id: int, data: TrainingUpdateIn, db: Session = Depends(get_db)):
    t = _get_or_404(db, training_id)

    if data.main_audio_id is not None:
        m = db.get(MediaFile, data.main_audio_id)
        if not m:
            raise HTTPException(status_code=400, detail="Main audio: nie znaleziono pliku.")
        if m.kind != "audio":
            raise HTTPException(status_code=400, detail="Główny ścieżka musi być plikiem audio.")

    for b in data.blocks:
        if b.video_id is not None:
            m = db.get(MediaFile, b.video_id)
            if not m:
                raise HTTPException(status_code=400, detail="Wideo bloku: nie znaleziono pliku.")
            if m.kind != "video":
                raise HTTPException(status_code=400, detail="Blok: załącznik musi być plikiem wideo.")

    t.name = data.name.strip()
    t.description = data.description
    t.main_audio_id = data.main_audio_id

    # Replace the whole block list (simple + atomic; positions are re-indexed).
    for old in list(t.blocks):
        db.delete(old)
    db.flush()
    for pos, b_in in enumerate(data.blocks):
        db.add(
            Block(
                training_id=t.id,
                position=pos,
                label=b_in.label,
                duration_sec=b_in.duration_sec,
                power_start=b_in.power_start,
                power_end=b_in.power_end,
                cadence=b_in.cadence,
                video_id=b_in.video_id,
            )
        )
    db.commit()
    db.refresh(t)
    return _detail(t)


@router.delete("/{training_id}")
def delete_training(training_id: int, db: Session = Depends(get_db)):
    t = _get_or_404(db, training_id)

    referenced = {t.main_audio_id} | {b.video_id for b in t.blocks}
    for old in list(t.blocks):
        db.delete(old)
    db.delete(t)
    db.flush()

    # Remove media files that are no longer referenced by any training.
    for mid in referenced:
        if not mid:
            continue
        still_used = (
            db.query(Training).filter(Training.main_audio_id == mid).count()
            or db.query(Block).filter(Block.video_id == mid).count()
        )
        if not still_used:
            m = db.get(MediaFile, mid)
            if m:
                path = Path(STORAGE_DIR) / m.stored_name
                try:
                    if path.exists():
                        path.unlink()
                except OSError:
                    pass
                db.delete(m)

    db.commit()
    return {"ok": True}