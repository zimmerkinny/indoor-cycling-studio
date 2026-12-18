"""Pydantic schemas for the REST API."""
from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field


class MediaOut(BaseModel):
    id: int
    kind: str
    name: str
    size: int


class BlockIn(BaseModel):
    label: str = ""
    duration_sec: float = Field(60.0, gt=0, le=7200)
    power_start: float = Field(70.0, ge=1, le=250)
    power_end: float = Field(70.0, ge=1, le=250)
    cadence: int = Field(85, ge=0, le=220)
    video_id: Optional[int] = None


class BlockOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    position: int
    label: str
    duration_sec: float
    power_start: float
    power_end: float
    cadence: int
    video_id: Optional[int]


class TrainingListItem(BaseModel):
    id: int
    name: str
    block_count: int
    total_duration_sec: float
    updated_at: datetime


class TrainingDetail(BaseModel):
    id: int
    name: str
    description: str
    main_audio_id: Optional[int]
    created_at: datetime
    updated_at: datetime
    blocks: List[BlockOut]


class TrainingCreateIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)


class TrainingUpdateIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    description: str = ""
    main_audio_id: Optional[int] = None
    blocks: List[BlockIn] = []