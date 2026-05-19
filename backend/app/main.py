from __future__ import annotations

from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse, Response

from . import database
from .livekit_tokens import LiveKitConfigError, create_livekit_token
from .qoe import calculate_qoe
from .schemas import (
    ComparisonOut,
    ControlActionIn,
    ControlActionOut,
    HealthOut,
    LiveKitTokenIn,
    LiveKitTokenOut,
    SessionCreate,
    SessionOut,
    SessionSummary,
    StatsSampleIn,
    StatsSampleOut,
)
from .signaling import SignalingHub


app = FastAPI(title="WebRTC QoE Lab API")
hub = SignalingHub()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


database.init_db()


def has_qoe_signal(sample: StatsSampleIn) -> bool:
    return any(
        value is not None
        for value in (
            sample.packet_loss_rate,
            sample.rtt_ms,
            sample.jitter_ms,
            sample.fps,
            sample.dropped_frame_rate,
            sample.receiving_bitrate,
        )
    )


@app.get("/api/health", response_model=HealthOut)
def health() -> HealthOut:
    return HealthOut(status="ok", time=datetime.now(timezone.utc))


@app.post("/api/livekit/token", response_model=LiveKitTokenOut)
def livekit_token(payload: LiveKitTokenIn) -> dict:
    try:
        return create_livekit_token(payload)
    except LiveKitConfigError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/api/sessions", response_model=SessionOut)
def create_session(payload: SessionCreate) -> dict:
    return database.create_session(payload)


@app.get("/api/sessions", response_model=list[SessionOut])
def list_sessions(limit: int = 50) -> list[dict]:
    return database.list_sessions(limit=limit)


@app.get("/api/sessions/{session_id}", response_model=SessionOut)
def get_session(session_id: int) -> dict:
    session = database.get_session(session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


@app.post("/api/sessions/{session_id}/stats", response_model=StatsSampleOut)
def add_stats(session_id: int, sample: StatsSampleIn) -> dict:
    if database.get_session(session_id) is None:
        raise HTTPException(status_code=404, detail="Session not found")
    if sample.qoe_score is None and has_qoe_signal(sample):
        sample.qoe_score = calculate_qoe(
            packet_loss_rate=sample.packet_loss_rate,
            rtt_ms=sample.rtt_ms,
            jitter_ms=sample.jitter_ms,
            fps=sample.fps,
            dropped_frame_rate=sample.dropped_frame_rate,
            receiving_bitrate=sample.receiving_bitrate,
        )
    return database.add_stats_sample(session_id, sample)


@app.get("/api/sessions/{session_id}/stats", response_model=list[StatsSampleOut])
def list_stats(session_id: int, limit: int = 600) -> list[dict]:
    if database.get_session(session_id) is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return database.list_stats_samples(session_id, limit=limit)


@app.get("/api/sessions/{session_id}/summary", response_model=SessionSummary)
def get_summary(session_id: int) -> dict:
    if database.get_session(session_id) is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return database.get_summary(session_id)


@app.get("/api/compare", response_model=ComparisonOut)
def compare_sessions(session_ids: list[int] = Query(...)) -> dict:
    missing = [session_id for session_id in session_ids if database.get_session(session_id) is None]
    if missing:
        raise HTTPException(status_code=404, detail=f"Sessions not found: {missing}")
    return {"sessions": database.compare_sessions(session_ids)}


@app.get("/api/sessions/{session_id}/stats.csv")
def export_stats_csv(session_id: int) -> Response:
    if database.get_session(session_id) is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return Response(
        content=database.build_stats_csv(session_id),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="session-{session_id}-stats.csv"'},
    )


@app.get("/api/sessions/{session_id}/report.md", response_class=PlainTextResponse)
def export_report_markdown(session_id: int) -> str:
    if database.get_session(session_id) is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return database.build_report_markdown(session_id)


@app.post("/api/sessions/{session_id}/control-actions", response_model=ControlActionOut)
def add_control_action(session_id: int, action: ControlActionIn) -> dict:
    if database.get_session(session_id) is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return database.add_control_action(session_id, action)


@app.get("/api/sessions/{session_id}/control-actions", response_model=list[ControlActionOut])
def list_control_actions(session_id: int, limit: int = 200) -> list[dict]:
    if database.get_session(session_id) is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return database.list_control_actions(session_id, limit=limit)


@app.websocket("/ws/signaling/{room_id}/{peer_id}")
async def signaling_ws(websocket: WebSocket, room_id: str, peer_id: str) -> None:
    await hub.connect(room_id, peer_id, websocket)
    try:
        while True:
            message = await websocket.receive_text()
            await hub.relay(room_id, peer_id, message)
    except WebSocketDisconnect:
        hub.disconnect(room_id, peer_id)
        await hub.broadcast(
            room_id,
            {"type": "peer-left", "roomId": room_id, "peerId": peer_id},
            exclude=peer_id,
        )
