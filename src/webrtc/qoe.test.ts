import { describe, expect, it } from "vitest";
import { calculateQoe, qualityLabel } from "./qoe";

describe("calculateQoe", () => {
  it("keeps clean network above excellent threshold", () => {
    const qoe = calculateQoe({ packetLossRate: 0, rttMs: 45, jitterMs: 5, fps: 30, receivingBitrate: 1_200_000 });
    expect(qoe).toBeGreaterThan(90);
    expect(qualityLabel(qoe)).toBe("Excellent");
  });

  it("penalizes lossy and delayed network", () => {
    const qoe = calculateQoe({
      packetLossRate: 0.08,
      rttMs: 450,
      jitterMs: 140,
      fps: 12,
      droppedFrameRate: 0.1,
      receivingBitrate: 250_000
    });
    expect(qoe).toBeLessThan(45);
  });
});

