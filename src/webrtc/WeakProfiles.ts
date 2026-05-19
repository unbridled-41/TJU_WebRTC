import type { MetricSample, WeakProfile } from "../types";
import { calculateQoe } from "./qoe";

function updateQoe(sample: MetricSample): MetricSample {
  return {
    ...sample,
    qoe_score: calculateQoe({
      packetLossRate: sample.packet_loss_rate,
      rttMs: sample.rtt_ms,
      jitterMs: sample.jitter_ms,
      fps: sample.fps,
      droppedFrameRate: sample.dropped_frame_rate,
      receivingBitrate: sample.receiving_bitrate ?? sample.sending_bitrate
    })
  };
}

export function applyWeakProfile(sample: MetricSample, profile: WeakProfile, tick = Date.now()): MetricSample {
  if (profile === "off") return sample;

  const phase = Math.sin(tick / 2500);
  const adjusted: MetricSample = { ...sample };

  if (profile === "mild-delay") {
    adjusted.rtt_ms = Math.max(sample.rtt_ms ?? 0, 180 + phase * 35);
    adjusted.jitter_ms = Math.max(sample.jitter_ms ?? 0, 35 + Math.abs(phase) * 18);
    adjusted.packet_loss_rate = Math.max(sample.packet_loss_rate ?? 0, 0.012);
  }

  if (profile === "random-loss") {
    adjusted.rtt_ms = Math.max(sample.rtt_ms ?? 0, 130 + Math.abs(phase) * 80);
    adjusted.jitter_ms = Math.max(sample.jitter_ms ?? 0, 70 + Math.abs(phase) * 40);
    adjusted.packet_loss_rate = Math.max(sample.packet_loss_rate ?? 0, 0.055 + Math.max(0, phase) * 0.025);
  }

  if (profile === "bandwidth-drop") {
    adjusted.rtt_ms = Math.max(sample.rtt_ms ?? 0, 210 + Math.abs(phase) * 70);
    adjusted.jitter_ms = Math.max(sample.jitter_ms ?? 0, 45 + Math.abs(phase) * 25);
    adjusted.packet_loss_rate = Math.max(sample.packet_loss_rate ?? 0, 0.025);
    adjusted.receiving_bitrate = Math.min(sample.receiving_bitrate ?? sample.sending_bitrate ?? 650_000, 420_000 + Math.max(0, phase) * 140_000);
  }

  if (profile === "mixed") {
    adjusted.rtt_ms = Math.max(sample.rtt_ms ?? 0, 320 + phase * 90);
    adjusted.jitter_ms = Math.max(sample.jitter_ms ?? 0, 95 + Math.abs(phase) * 55);
    adjusted.packet_loss_rate = Math.max(sample.packet_loss_rate ?? 0, 0.07 + Math.max(0, phase) * 0.035);
    adjusted.receiving_bitrate = Math.min(sample.receiving_bitrate ?? sample.sending_bitrate ?? 500_000, 360_000);
    adjusted.fps = Math.min(sample.fps ?? 30, 16 + Math.max(0, phase) * 4);
  }

  adjusted.raw = {
    ...adjusted.raw,
    weakProfile: profile,
    syntheticImpairment: true
  };

  return updateQoe(adjusted);
}

