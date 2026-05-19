from __future__ import annotations


def clamp(value: float, minimum: float = 0.0, maximum: float = 100.0) -> float:
    return max(minimum, min(maximum, value))


def calculate_qoe(
    *,
    packet_loss_rate: float | None = None,
    rtt_ms: float | None = None,
    jitter_ms: float | None = None,
    fps: float | None = None,
    target_fps: float = 30.0,
    dropped_frame_rate: float | None = None,
    receiving_bitrate: float | None = None,
    target_bitrate: float = 1_000_000.0,
) -> float:
    """Calculate a reproducible QoE proxy score for experiment comparison."""
    score = 100.0

    loss = max(0.0, packet_loss_rate or 0.0)
    score -= min(35.0, loss * 100.0 * 10.0)

    rtt = max(0.0, rtt_ms or 0.0)
    if rtt > 150.0:
        score -= min(20.0, (rtt - 150.0) / 250.0 * 20.0)

    jitter = max(0.0, jitter_ms or 0.0)
    if jitter > 30.0:
        score -= min(15.0, (jitter - 30.0) / 120.0 * 15.0)

    actual_fps = max(0.0, fps if fps is not None else target_fps)
    if target_fps > 0 and actual_fps < target_fps:
        score -= min(20.0, (target_fps - actual_fps) / target_fps * 20.0)

    dropped = max(0.0, dropped_frame_rate or 0.0)
    score -= min(20.0, dropped * 100.0)

    bitrate = max(0.0, receiving_bitrate if receiving_bitrate is not None else target_bitrate)
    if target_bitrate > 0 and bitrate < target_bitrate * 0.65:
        score -= min(15.0, (target_bitrate * 0.65 - bitrate) / (target_bitrate * 0.65) * 15.0)

    return round(clamp(score), 2)


def quality_level(qoe: float) -> str:
    if qoe >= 85:
        return "Excellent"
    if qoe >= 70:
        return "Good"
    if qoe >= 50:
        return "Fair"
    if qoe >= 30:
        return "Poor"
    return "Bad"

