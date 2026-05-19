import { describe, expect, it } from "vitest";
import { MetricsParser } from "./metrics";

function report(items: Array<Record<string, unknown>>) {
  return new Map(items.map((item) => [String(item.id), item])) as unknown as RTCStatsReport;
}

describe("MetricsParser", () => {
  it("does not report perfect QoE when stats contain no quality signal", () => {
    const parser = new MetricsParser();

    const sample = parser.parse(report([]), "peer-a", "receiver");

    expect(sample.direction).toBe("unknown");
    expect(sample.qoe_score).toBeUndefined();
  });

  it("uses mediaType video stats and candidate-pair RTT fallbacks", () => {
    const parser = new MetricsParser();

    const sample = parser.parse(
      report([
        {
          id: "inbound-video",
          type: "inbound-rtp",
          mediaType: "video",
          bytesReceived: 120_000,
          packetsLost: 0,
          packetsReceived: 120,
          jitter: 0.04,
          framesPerSecond: 24,
          frameWidth: 640,
          frameHeight: 360
        },
        {
          id: "candidate-pair",
          type: "candidate-pair",
          state: "succeeded",
          currentRoundTripTime: 0.21,
          availableOutgoingBitrate: 500_000
        }
      ]),
      "peer-b",
      "receiver"
    );

    expect(sample.direction).toBe("inbound");
    expect(sample.rtt_ms).toBe(210);
    expect(sample.jitter_ms).toBe(40);
    expect(sample.raw.candidatePairId).toBe("candidate-pair");
    expect(sample.qoe_score).toBeLessThan(100);
  });
});
