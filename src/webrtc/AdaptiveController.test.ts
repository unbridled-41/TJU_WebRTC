import { describe, expect, it } from "vitest";
import type { MetricSample } from "../types";
import { buildAiQoeSnapshot, decideAiAction, decideRuleAction, stepQualityLevel } from "./AdaptiveController";

function sample(partial: Partial<MetricSample>): MetricSample {
  return {
    peer_id: "peer-test",
    role: "sender",
    direction: "outbound",
    timestamp: Date.now(),
    raw: {},
    ...partial
  };
}

describe("quality level helpers", () => {
  it("clamps quality level changes", () => {
    expect(stepQualityLevel("L0", -1)).toBe("L0");
    expect(stepQualityLevel("L2", 1)).toBe("L3");
    expect(stepQualityLevel("L4", 1)).toBe("L4");
  });
});

describe("decideRuleAction", () => {
  it("downgrades quickly under severe weak network", () => {
    const decision = decideRuleAction(
      sample({ qoe_score: 42, packet_loss_rate: 0.07, rtt_ms: 420, jitter_ms: 100, fps: 12 }),
      { currentLevelId: "L4", lastActionAt: 0 },
      10_000
    );
    expect(decision.nextLevelId).toBe("L2");
  });

  it("upgrades after a stable good window", () => {
    const decision = decideRuleAction(
      sample({ qoe_score: 96, packet_loss_rate: 0, rtt_ms: 60, jitter_ms: 5, fps: 30 }),
      { currentLevelId: "L2", lastActionAt: 0, goodSince: 1_000 },
      12_000
    );
    expect(decision.nextLevelId).toBe("L3");
  });
});

describe("AI-QoE scene-aware controller", () => {
  it("recognizes pure delay and avoids a downshift", () => {
    const samples = Array.from({ length: 6 }, () =>
      sample({ qoe_score: 48, packet_loss_rate: 0, rtt_ms: 430, jitter_ms: 14, fps: 1.2, receiving_bitrate: 20_000 })
    );
    const snapshot = buildAiQoeSnapshot(samples);
    expect(snapshot.scene).toBe("delay");

    const decision = decideAiAction(samples.at(-1)!, { currentLevelId: "L3", lastActionAt: 0 }, samples.slice(0, -1), 10_000);
    expect(decision.nextLevelId).toBeUndefined();
  });

  it("downgrades under mixed weak network", () => {
    const samples = Array.from({ length: 6 }, () =>
      sample({ qoe_score: 30, packet_loss_rate: 0.06, rtt_ms: 540, jitter_ms: 150, fps: 1.2, receiving_bitrate: 180_000 })
    );
    const decision = decideAiAction(samples.at(-1)!, { currentLevelId: "L3", lastActionAt: 0 }, samples.slice(0, -1), 10_000);
    expect(decision.scene).toBe("mixed");
    expect(decision.nextLevelId).toBe("L1");
  });
});
