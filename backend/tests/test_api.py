from fastapi.testclient import TestClient
import jwt

from app.main import app


client = TestClient(app)


def test_health_endpoint():
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_livekit_token_requires_config(monkeypatch):
    monkeypatch.delenv("LIVEKIT_URL", raising=False)
    monkeypatch.delenv("LIVEKIT_API_KEY", raising=False)
    monkeypatch.delenv("LIVEKIT_API_SECRET", raising=False)

    response = client.post("/api/livekit/token", json={"room_id": "lk-room", "peer_id": "peer-a", "role": "sender"})

    assert response.status_code == 503


def test_livekit_token_contains_room_grant(monkeypatch):
    monkeypatch.setenv("LIVEKIT_URL", "ws://livekit.example:7880")
    monkeypatch.setenv("LIVEKIT_API_KEY", "devkey")
    monkeypatch.setenv("LIVEKIT_API_SECRET", "unit-secret")

    response = client.post("/api/livekit/token", json={"room_id": "lk-room", "peer_id": "peer-a", "role": "sender"})

    assert response.status_code == 200
    body = response.json()
    decoded = jwt.decode(body["token"], "unit-secret", algorithms=["HS256"], audience=None, options={"verify_aud": False})
    assert body["url"] == "ws://livekit.example:7880"
    assert decoded["iss"] == "devkey"
    assert decoded["sub"] == "sender-peer-a"
    assert decoded["video"]["room"] == "lk-room"
    assert decoded["video"]["roomJoin"] is True
    assert decoded["video"]["canPublish"] is True


def test_session_stats_roundtrip():
    created = client.post(
        "/api/sessions",
        json={"room_id": "test-room", "mode": "local", "label": "unit", "strategy": "default", "weak_profile": "off"},
    ).json()
    session_id = created["id"]
    assert created["label"] == "unit"
    assert created["strategy"] == "default"

    sample_response = client.post(
        f"/api/sessions/{session_id}/stats",
        json={
            "peer_id": "peer-a",
            "role": "sender",
            "direction": "outbound",
            "timestamp": 1000.0,
            "sending_bitrate": 850000,
            "receiving_bitrate": 820000,
            "packet_loss_rate": 0.01,
            "rtt_ms": 60,
            "jitter_ms": 8,
            "fps": 30,
            "raw": {"type": "unit-test"},
        },
    )

    assert sample_response.status_code == 200
    assert sample_response.json()["qoe_score"] > 70

    stats = client.get(f"/api/sessions/{session_id}/stats").json()
    assert len(stats) == 1
    assert stats[0]["raw"]["type"] == "unit-test"

    summary = client.get(f"/api/sessions/{session_id}/summary").json()
    assert summary["sample_count"] == 1
    assert summary["avg_qoe"] > 70
    assert summary["strategy"] == "default"
    assert summary["poor_time_ratio"] == 0


def test_stats_without_quality_signal_does_not_get_perfect_qoe():
    created = client.post("/api/sessions", json={"room_id": "no-signal-room", "mode": "local"}).json()
    session_id = created["id"]

    sample_response = client.post(
        f"/api/sessions/{session_id}/stats",
        json={
            "peer_id": "peer-a",
            "role": "receiver",
            "direction": "unknown",
            "timestamp": 1000.0,
            "raw": {"type": "no-quality-signal"},
        },
    )

    assert sample_response.status_code == 200
    assert sample_response.json()["qoe_score"] is None


def test_signaling_websocket_relays_messages():
    room_id = "ws-test-room"
    with client.websocket_connect(f"/ws/signaling/{room_id}/peer-a") as peer_a:
        assert peer_a.receive_json()["type"] == "room-state"
        with client.websocket_connect(f"/ws/signaling/{room_id}/peer-b") as peer_b:
            joined = peer_a.receive_json()
            assert joined["type"] == "peer-joined"
            assert joined["peerId"] == "peer-b"

            peer_b.receive_json()
            peer_b.send_json({"type": "offer", "payload": {"sdp": "fake-sdp"}})
            relayed = peer_a.receive_json()
            assert relayed["type"] == "offer"
            assert relayed["peerId"] == "peer-b"


def test_control_actions_roundtrip():
    created = client.post("/api/sessions", json={"room_id": "control-test", "mode": "local"}).json()
    session_id = created["id"]

    response = client.post(
        f"/api/sessions/{session_id}/control-actions",
        json={
            "peer_id": "peer-a",
            "strategy": "rule-qoe",
            "from_level": "L3",
            "to_level": "L2",
            "max_bitrate": 600000,
            "max_framerate": 20,
            "scale_resolution_down_by": 2,
            "reason": "qoe=48.2",
            "qoe_score": 48.2,
            "rtt_ms": 260,
            "packet_loss_rate": 0.04,
            "timestamp": 1000,
        },
    )

    assert response.status_code == 200
    assert response.json()["to_level"] == "L2"

    actions = client.get(f"/api/sessions/{session_id}/control-actions").json()
    assert len(actions) == 1
    assert actions[0]["strategy"] == "rule-qoe"


def test_session_list_compare_and_exports():
    first = client.post(
        "/api/sessions",
        json={"room_id": "compare-room", "mode": "local", "label": "Default weak", "strategy": "default", "weak_profile": "clumsy-loss"},
    ).json()
    second = client.post(
        "/api/sessions",
        json={"room_id": "compare-room", "mode": "local", "label": "Rule weak", "strategy": "rule-qoe", "weak_profile": "clumsy-loss"},
    ).json()

    for session in (first, second):
        client.post(
            f"/api/sessions/{session['id']}/stats",
            json={
                "peer_id": "peer-a",
                "role": "receiver",
                "direction": "inbound",
                "timestamp": 1000.0,
                "receiving_bitrate": 500000,
                "packet_loss_rate": 0.04,
                "rtt_ms": 240,
                "jitter_ms": 50,
                "fps": 20,
                "qoe_score": 55,
                "raw": {},
            },
        )

    sessions = client.get("/api/sessions?limit=5").json()
    assert any(item["id"] == second["id"] for item in sessions)

    comparison = client.get(f"/api/compare?session_ids={first['id']}&session_ids={second['id']}").json()
    assert len(comparison["sessions"]) == 2
    assert comparison["sessions"][1]["strategy"] == "rule-qoe"

    csv_response = client.get(f"/api/sessions/{first['id']}/stats.csv")
    assert csv_response.status_code == 200
    assert "qoe_score" in csv_response.text

    report_response = client.get(f"/api/sessions/{second['id']}/report.md")
    assert report_response.status_code == 200
    assert "WebRTC QoE Lab 实验报告" in report_response.text
