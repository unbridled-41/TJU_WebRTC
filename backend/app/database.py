from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Any

from .schemas import ControlActionIn, SessionCreate, StatsSampleIn


DB_PATH = Path(__file__).resolve().parents[1] / "webrtc_qoe_lab.sqlite3"


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_connection() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sessions (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              room_id TEXT NOT NULL,
              mode TEXT NOT NULL,
              label TEXT,
              strategy TEXT NOT NULL DEFAULT 'default',
              weak_profile TEXT NOT NULL DEFAULT 'off',
              notes TEXT,
              started_at TEXT NOT NULL DEFAULT (datetime('now')),
              ended_at TEXT
            )
            """
        )
        _ensure_column(conn, "sessions", "label", "TEXT")
        _ensure_column(conn, "sessions", "strategy", "TEXT NOT NULL DEFAULT 'default'")
        _ensure_column(conn, "sessions", "weak_profile", "TEXT NOT NULL DEFAULT 'off'")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS stats_samples (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              session_id INTEGER NOT NULL,
              peer_id TEXT NOT NULL,
              role TEXT NOT NULL,
              direction TEXT NOT NULL,
              timestamp REAL NOT NULL,
              raw_json TEXT NOT NULL,
              sending_bitrate REAL,
              receiving_bitrate REAL,
              available_outgoing_bitrate REAL,
              packet_loss_rate REAL,
              rtt_ms REAL,
              jitter_ms REAL,
              fps REAL,
              width INTEGER,
              height INTEGER,
              frames_dropped INTEGER,
              dropped_frame_rate REAL,
              freeze_count INTEGER,
              qoe_score REAL,
              created_at TEXT NOT NULL DEFAULT (datetime('now')),
              FOREIGN KEY(session_id) REFERENCES sessions(id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS control_actions (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              session_id INTEGER NOT NULL,
              peer_id TEXT NOT NULL,
              strategy TEXT NOT NULL,
              from_level TEXT,
              to_level TEXT NOT NULL,
              max_bitrate INTEGER NOT NULL,
              max_framerate INTEGER NOT NULL,
              scale_resolution_down_by REAL NOT NULL,
              reason TEXT NOT NULL,
              qoe_score REAL,
              rtt_ms REAL,
              packet_loss_rate REAL,
              timestamp REAL NOT NULL,
              created_at TEXT NOT NULL DEFAULT (datetime('now')),
              FOREIGN KEY(session_id) REFERENCES sessions(id)
            )
            """
        )


def _ensure_column(conn: sqlite3.Connection, table: str, column: str, definition: str) -> None:
    columns = {row["name"] for row in conn.execute(f"PRAGMA table_info({table})")}
    if column not in columns:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")


def _row_to_dict(row: sqlite3.Row | None) -> dict[str, Any] | None:
    if row is None:
        return None
    return dict(row)


def create_session(payload: SessionCreate) -> dict[str, Any]:
    with get_connection() as conn:
        cursor = conn.execute(
            "INSERT INTO sessions (room_id, mode, label, strategy, weak_profile, notes) VALUES (?, ?, ?, ?, ?, ?)",
            (payload.room_id, payload.mode, payload.label, payload.strategy, payload.weak_profile, payload.notes),
        )
        session_id = int(cursor.lastrowid)
        row = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
    result = _row_to_dict(row)
    assert result is not None
    return result


def list_sessions(limit: int = 50) -> list[dict[str, Any]]:
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT * FROM sessions
            ORDER BY id DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
    return [dict(row) for row in rows]


def get_session(session_id: int) -> dict[str, Any] | None:
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
    return _row_to_dict(row)


def add_stats_sample(session_id: int, sample: StatsSampleIn) -> dict[str, Any]:
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO stats_samples (
              session_id, peer_id, role, direction, timestamp, raw_json,
              sending_bitrate, receiving_bitrate, available_outgoing_bitrate,
              packet_loss_rate, rtt_ms, jitter_ms, fps, width, height,
              frames_dropped, dropped_frame_rate, freeze_count, qoe_score
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                session_id,
                sample.peer_id,
                sample.role,
                sample.direction,
                sample.timestamp,
                json.dumps(sample.raw, ensure_ascii=False),
                sample.sending_bitrate,
                sample.receiving_bitrate,
                sample.available_outgoing_bitrate,
                sample.packet_loss_rate,
                sample.rtt_ms,
                sample.jitter_ms,
                sample.fps,
                sample.width,
                sample.height,
                sample.frames_dropped,
                sample.dropped_frame_rate,
                sample.freeze_count,
                sample.qoe_score,
            ),
        )
        sample_id = int(cursor.lastrowid)
        row = conn.execute("SELECT * FROM stats_samples WHERE id = ?", (sample_id,)).fetchone()
    result = _row_to_dict(row)
    assert result is not None
    result["raw"] = json.loads(result.pop("raw_json"))
    return result


def list_stats_samples(session_id: int, limit: int = 600) -> list[dict[str, Any]]:
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT * FROM stats_samples
            WHERE session_id = ?
            ORDER BY timestamp DESC
            LIMIT ?
            """,
            (session_id, limit),
        ).fetchall()
    result = []
    for row in reversed(rows):
        item = dict(row)
        item["raw"] = json.loads(item.pop("raw_json"))
        result.append(item)
    return result


def get_summary(session_id: int) -> dict[str, Any]:
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT
              COUNT(*) AS sample_count,
              SUM(CASE WHEN qoe_score < 50 THEN 1 ELSE 0 END) AS poor_sample_count,
              AVG(qoe_score) AS avg_qoe,
              MIN(qoe_score) AS min_qoe,
              MAX(qoe_score) AS max_qoe,
              AVG(rtt_ms) AS avg_rtt_ms,
              AVG(jitter_ms) AS avg_jitter_ms,
              AVG(packet_loss_rate) AS avg_packet_loss_rate,
              AVG(sending_bitrate) AS avg_sending_bitrate,
              AVG(receiving_bitrate) AS avg_receiving_bitrate,
              AVG(fps) AS avg_fps,
              MIN(timestamp) AS first_ts,
              MAX(timestamp) AS last_ts
            FROM stats_samples
            WHERE session_id = ?
            """,
            (session_id,),
        ).fetchone()
        action_row = conn.execute(
            "SELECT COUNT(*) AS action_count FROM control_actions WHERE session_id = ?",
            (session_id,),
        ).fetchone()
        session = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
    summary = dict(row) if row else {}
    summary["session_id"] = session_id
    summary["action_count"] = int(action_row["action_count"] if action_row else 0)
    sample_count = summary.get("sample_count") or 0
    poor_count = summary.pop("poor_sample_count", None) or 0
    summary["poor_time_ratio"] = round(poor_count / sample_count, 4) if sample_count else None
    first_ts = summary.pop("first_ts", None)
    last_ts = summary.pop("last_ts", None)
    summary["duration_s"] = round((last_ts - first_ts) / 1000, 2) if first_ts is not None and last_ts is not None else None
    if session:
        summary.update(
            {
                "room_id": session["room_id"],
                "label": session["label"],
                "strategy": session["strategy"],
                "weak_profile": session["weak_profile"],
            }
        )
    return summary


def compare_sessions(session_ids: list[int]) -> list[dict[str, Any]]:
    return [get_summary(session_id) for session_id in session_ids]


def add_control_action(session_id: int, action: ControlActionIn) -> dict[str, Any]:
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO control_actions (
              session_id, peer_id, strategy, from_level, to_level, max_bitrate,
              max_framerate, scale_resolution_down_by, reason, qoe_score,
              rtt_ms, packet_loss_rate, timestamp
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                session_id,
                action.peer_id,
                action.strategy,
                action.from_level,
                action.to_level,
                action.max_bitrate,
                action.max_framerate,
                action.scale_resolution_down_by,
                action.reason,
                action.qoe_score,
                action.rtt_ms,
                action.packet_loss_rate,
                action.timestamp,
            ),
        )
        action_id = int(cursor.lastrowid)
        row = conn.execute("SELECT * FROM control_actions WHERE id = ?", (action_id,)).fetchone()
    result = _row_to_dict(row)
    assert result is not None
    return result


def list_control_actions(session_id: int, limit: int = 200) -> list[dict[str, Any]]:
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT * FROM control_actions
            WHERE session_id = ?
            ORDER BY timestamp DESC
            LIMIT ?
            """,
            (session_id, limit),
        ).fetchall()
    return [dict(row) for row in reversed(rows)]


def build_stats_csv(session_id: int) -> str:
    rows = list_stats_samples(session_id, limit=100000)
    columns = [
        "id",
        "session_id",
        "peer_id",
        "role",
        "direction",
        "timestamp",
        "sending_bitrate",
        "receiving_bitrate",
        "available_outgoing_bitrate",
        "packet_loss_rate",
        "rtt_ms",
        "jitter_ms",
        "fps",
        "width",
        "height",
        "frames_dropped",
        "dropped_frame_rate",
        "freeze_count",
        "qoe_score",
        "created_at",
    ]
    lines = [",".join(columns)]
    for row in rows:
        values = []
        for column in columns:
            value = row.get(column)
            if value is None:
                values.append("")
            else:
                text = str(value).replace('"', '""')
                values.append(f'"{text}"' if "," in text or "\n" in text else text)
        lines.append(",".join(values))
    return "\n".join(lines) + "\n"


def build_report_markdown(session_id: int) -> str:
    session = get_session(session_id)
    if not session:
        return ""
    summary = get_summary(session_id)
    actions = list_control_actions(session_id, limit=20)
    lines = [
        f"# WebRTC QoE Lab 实验报告 - Session {session_id}",
        "",
        "## 基本信息",
        "",
        f"- 房间：{session.get('room_id')}",
        f"- 标签：{session.get('label') or ''}",
        f"- 策略：{session.get('strategy')}",
        f"- 弱网场景：{session.get('weak_profile')}",
        f"- 开始时间：{session.get('started_at')}",
        "",
        "## 指标摘要",
        "",
        f"- 样本数：{summary.get('sample_count')}",
        f"- 控制动作数：{summary.get('action_count')}",
        f"- 平均 QoE：{summary.get('avg_qoe')}",
        f"- 最低 QoE：{summary.get('min_qoe')}",
        f"- 低质量时长占比：{summary.get('poor_time_ratio')}",
        f"- 平均 RTT：{summary.get('avg_rtt_ms')} ms",
        f"- 平均 jitter：{summary.get('avg_jitter_ms')} ms",
        f"- 平均丢包率：{summary.get('avg_packet_loss_rate')}",
        f"- 平均接收码率：{summary.get('avg_receiving_bitrate')} bps",
        "",
        "## 控制动作",
        "",
    ]
    if not actions:
        lines.append("暂无控制动作。")
    else:
        lines.append("| 时间戳 | 策略 | from | to | 原因 |")
        lines.append("|---:|---|---|---|---|")
        for action in actions:
            lines.append(
                f"| {action.get('timestamp')} | {action.get('strategy')} | {action.get('from_level') or ''} | "
                f"{action.get('to_level')} | {action.get('reason')} |"
            )
    lines.append("")
    return "\n".join(lines)
