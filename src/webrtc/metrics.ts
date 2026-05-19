import type { MetricSample, PeerRole } from "../types";
import { calculateQoe } from "./qoe";

type CounterSnapshot = {
  timestamp: number;
  bytesSent?: number;
  bytesReceived?: number;
  packetsLost?: number;
  packetsReceived?: number;
  framesDropped?: number;
  framesDecoded?: number;
};

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function isVideoStats(item: Record<string, unknown>) {
  return item.kind === "video" || item.mediaType === "video";
}

function hasCandidateQualitySignal(item: Record<string, unknown>) {
  return (
    asNumber(item.currentRoundTripTime) !== undefined ||
    asNumber(item.availableOutgoingBitrate) !== undefined ||
    asNumber(item.availableIncomingBitrate) !== undefined ||
    asNumber(item.bytesSent) !== undefined ||
    asNumber(item.bytesReceived) !== undefined
  );
}

function deltaRate(current?: number, previous?: number, deltaMs?: number) {
  if (current === undefined || previous === undefined || !deltaMs || deltaMs <= 0) return undefined;
  return Math.max(0, ((current - previous) * 8 * 1000) / deltaMs);
}

export class MetricsParser {
  private previous?: CounterSnapshot;

  parse(report: RTCStatsReport, peerId: string, role: PeerRole): MetricSample {
    let outbound: RTCStats | undefined;
    let inbound: RTCStats | undefined;
    let remoteInbound: RTCStats | undefined;
    let selectedCandidate: RTCStats | undefined;
    let fallbackCandidate: RTCStats | undefined;
    let mediaSource: RTCStats | undefined;

    report.forEach((item) => {
      const candidate = item as RTCStats & Record<string, unknown>;
      if (candidate.type === "outbound-rtp" && isVideoStats(candidate)) outbound = item;
      if (candidate.type === "inbound-rtp" && isVideoStats(candidate)) inbound = item;
      if (candidate.type === "remote-inbound-rtp" && isVideoStats(candidate)) remoteInbound = item;
      if (candidate.type === "candidate-pair" && candidate.state === "succeeded" && hasCandidateQualitySignal(candidate)) {
        if (candidate.selected || candidate.nominated) selectedCandidate = item;
        if (!fallbackCandidate) fallbackCandidate = item;
      }
      if (candidate.type === "media-source" && isVideoStats(candidate)) mediaSource = item;
    });

    const now = Date.now();
    const out = outbound as (RTCStats & Record<string, unknown>) | undefined;
    const input = inbound as (RTCStats & Record<string, unknown>) | undefined;
    const remote = remoteInbound as (RTCStats & Record<string, unknown>) | undefined;
    const candidate = (selectedCandidate ?? fallbackCandidate) as (RTCStats & Record<string, unknown>) | undefined;
    const source = mediaSource as (RTCStats & Record<string, unknown>) | undefined;

    const snapshot: CounterSnapshot = {
      timestamp: now,
      bytesSent: asNumber(out?.bytesSent),
      bytesReceived: asNumber(input?.bytesReceived),
      packetsLost: asNumber(input?.packetsLost),
      packetsReceived: asNumber(input?.packetsReceived),
      framesDropped: asNumber(input?.framesDropped),
      framesDecoded: asNumber(input?.framesDecoded)
    };
    const deltaMs = this.previous ? now - this.previous.timestamp : undefined;

    const sentBitrate = deltaRate(snapshot.bytesSent, this.previous?.bytesSent, deltaMs);
    const receivedBitrate = deltaRate(snapshot.bytesReceived, this.previous?.bytesReceived, deltaMs);

    const lostDelta =
      snapshot.packetsLost !== undefined && this.previous?.packetsLost !== undefined
        ? Math.max(0, snapshot.packetsLost - this.previous.packetsLost)
        : undefined;
    const receivedDelta =
      snapshot.packetsReceived !== undefined && this.previous?.packetsReceived !== undefined
        ? Math.max(0, snapshot.packetsReceived - this.previous.packetsReceived)
        : undefined;
    const packetLossRate =
      lostDelta !== undefined && receivedDelta !== undefined && lostDelta + receivedDelta > 0
        ? lostDelta / (lostDelta + receivedDelta)
        : asNumber(remote?.fractionLost);

    const droppedDelta =
      snapshot.framesDropped !== undefined && this.previous?.framesDropped !== undefined
        ? Math.max(0, snapshot.framesDropped - this.previous.framesDropped)
        : undefined;
    const decodedDelta =
      snapshot.framesDecoded !== undefined && this.previous?.framesDecoded !== undefined
        ? Math.max(0, snapshot.framesDecoded - this.previous.framesDecoded)
        : undefined;
    const droppedFrameRate =
      droppedDelta !== undefined && decodedDelta !== undefined && droppedDelta + decodedDelta > 0
        ? droppedDelta / (droppedDelta + decodedDelta)
        : undefined;

    const fps =
      asNumber(input?.framesPerSecond) ??
      asNumber(out?.framesPerSecond) ??
      asNumber(source?.framesPerSecond) ??
      (decodedDelta !== undefined && deltaMs ? (decodedDelta * 1000) / deltaMs : undefined);

    const receivingBitrate = receivedBitrate ?? sentBitrate;
    const remoteRttSeconds = asNumber(remote?.roundTripTime);
    const candidateRttSeconds = asNumber(candidate?.currentRoundTripTime);
    const rttMs =
      remoteRttSeconds !== undefined
        ? remoteRttSeconds * 1000
        : candidateRttSeconds !== undefined
          ? candidateRttSeconds * 1000
          : undefined;
    const inboundJitterSeconds = asNumber(input?.jitter);
    const jitterMs = inboundJitterSeconds !== undefined ? inboundJitterSeconds * 1000 : undefined;
    const hasQualitySignal =
      packetLossRate !== undefined ||
      rttMs !== undefined ||
      jitterMs !== undefined ||
      fps !== undefined ||
      droppedFrameRate !== undefined ||
      receivingBitrate !== undefined;
    const qoe = hasQualitySignal
      ? calculateQoe({
          packetLossRate,
          rttMs,
          jitterMs,
          fps,
          droppedFrameRate,
          receivingBitrate
        })
      : undefined;

    const direction = outbound && inbound ? "both" : outbound ? "outbound" : inbound ? "inbound" : "unknown";
    this.previous = snapshot;

    return {
      peer_id: peerId,
      role,
      direction,
      timestamp: now,
      raw: {
        outboundId: out?.id,
        inboundId: input?.id,
        candidatePairId: candidate?.id
      },
      sending_bitrate: sentBitrate,
      receiving_bitrate: receivedBitrate,
      available_outgoing_bitrate: asNumber(candidate?.availableOutgoingBitrate),
      packet_loss_rate: packetLossRate,
      rtt_ms: rttMs,
      jitter_ms: jitterMs,
      fps,
      width: asNumber(input?.frameWidth) ?? asNumber(source?.width),
      height: asNumber(input?.frameHeight) ?? asNumber(source?.height),
      frames_dropped: asNumber(input?.framesDropped),
      dropped_frame_rate: droppedFrameRate,
      freeze_count: asNumber(input?.freezeCount),
      qoe_score: qoe
    };
  }
}
