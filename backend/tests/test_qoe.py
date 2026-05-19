from app.qoe import calculate_qoe, quality_level


def test_qoe_is_high_for_clean_network():
    qoe = calculate_qoe(packet_loss_rate=0.0, rtt_ms=40, jitter_ms=5, fps=30, receiving_bitrate=1_200_000)
    assert qoe >= 90
    assert quality_level(qoe) == "Excellent"


def test_qoe_penalizes_loss_latency_and_low_fps():
    qoe = calculate_qoe(
        packet_loss_rate=0.06,
        rtt_ms=420,
        jitter_ms=120,
        fps=12,
        dropped_frame_rate=0.08,
        receiving_bitrate=250_000,
    )
    assert qoe < 50
    assert quality_level(qoe) in {"Poor", "Bad"}

