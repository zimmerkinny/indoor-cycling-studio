"""SQLAlchemy models: MediaFile, Training, Block."""
from datetime import datetime, timezone
from typing import List, Optional

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class MediaFile(Base):
    __tablename__ = "media_files"

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(10))  # "audio" | "video"
    stored_name: Mapped[str] = mapped_column(String(255))  # file name on disk
    original_name: Mapped[str] = mapped_column(String(255))
    size: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Training(Base):
    __tablename__ = "trainings"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(255))
    description: Mapped[str] = mapped_column(Text, default="")
    main_audio_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("media_files.id"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=utcnow, onupdate=utcnow
    )

    main_audio: Mapped[Optional[MediaFile]] = relationship(lazy="joined")
    blocks: Mapped[List["Block"]] = relationship(
        back_populates="training",
        order_by="Block.position",
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class Block(Base):
    __tablename__ = "blocks"

    id: Mapped[int] = mapped_column(primary_key=True)
    training_id: Mapped[int] = mapped_column(ForeignKey("trainings.id"))
    position: Mapped[int] = mapped_column(Integer, default=0)
    label: Mapped[str] = mapped_column(String(255), default="")
    duration_sec: Mapped[float] = mapped_column(Float, default=60.0)
    power_start: Mapped[float] = mapped_column(Float, default=70.0)  # % FTP
    power_end: Mapped[float] = mapped_column(Float, default=70.0)    # % FTP
    cadence: Mapped[int] = mapped_column(Integer, default=85)        # RPM
    video_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("media_files.id"), nullable=True
    )

    training: Mapped["Training"] = relationship(back_populates="blocks")
    video: Mapped[Optional[MediaFile]] = relationship(lazy="joined")