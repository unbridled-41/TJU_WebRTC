from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class SessionCreate(BaseModel):
    room_id: str = Field(default="lab-room")
    mode: str = Field(default="local")
    label: str | None = None
    strategy: str = Field(default="default")
    weak_profile: str = Field(default="off")
    notes: str | None = None


class SessionOut(BaseModel):
    id: int
    room_id: str
    mode: str
    label: str | None = None
    strategy: str = "default"
    weak_profile: str = "off"
    notes: str | None = None
    started_at: str
    ended_at: str | None = None


class StatsSampleIn(BaseModel):
    peer_id: str
    role: Literal["sender", "receiver", "unknown"] = "unknown"
    direction: Literal["outbound", "inbound", "both", "unknown"] = "unknown"
    timestamp: float
    raw: dict[str, Any] = Field(default_factory=dict)
    sending_bitrate: float | None = None
    receiving_bitrate: float | None = None
    available_outgoing_bitrate: float | None = None
    packet_loss_rate: float | None = None
    rtt_ms: float | None = None
    jitter_ms: float | None = None
    fps: float | None = None
    width: int | None = None
    height: int | None = None
    frames_dropped: int | None = None
    dropped_frame_rate: float | None = None
    freeze_count: int | None = None
    qoe_score: float | None = None


class StatsSampleOut(StatsSampleIn):
    id: int
    session_id: int
    created_at: str


class SessionSummary(BaseModel):
    session_id: int
    room_id: str | None = None
    label: str | None = None
    strategy: str | None = None
    weak_profile: str | None = None
    sample_count: int
    action_count: int = 0
    avg_qoe: float | None = None
    min_qoe: float | None = None
    max_qoe: float | None = None
    avg_rtt_ms: float | None = None
    avg_jitter_ms: float | None = None
    avg_packet_loss_rate: float | None = None
    avg_sending_bitrate: float | None = None
    avg_receiving_bitrate: float | None = None
    avg_fps: float | None = None
    poor_time_ratio: float | None = None
    duration_s: float | None = None


class ControlActionIn(BaseModel):
    peer_id: str
    strategy: str
    from_level: str | None = None
    to_level: str
    max_bitrate: int
    max_framerate: int
    scale_resolution_down_by: float
    reason: str
    qoe_score: float | None = None
    rtt_ms: float | None = None
    packet_loss_rate: float | None = None
    timestamp: float


class ControlActionOut(ControlActionIn):
    id: int
    session_id: int
    created_at: str


class LiveKitTokenIn(BaseModel):
    room_id: str = Field(default="lab-room")
    peer_id: str
    role: Literal["sender", "receiver"] = "receiver"


class LiveKitTokenOut(BaseModel):
    url: str
    token: str
    room_id: str
    identity: str
    expires_in: int


class ComparisonOut(BaseModel):
    sessions: list[SessionSummary]


class HealthOut(BaseModel):
    status: str
    time: datetime
