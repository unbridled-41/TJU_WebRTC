import type { MetricSample, PeerRole } from "../types";
import { postStats } from "../api/client";
import { MetricsParser } from "./metrics";

export type StatsProvider = {
  getStats: () => Promise<RTCStatsReport>;
};

export class StatsCollector {
  private timer?: number;
  private readonly parser = new MetricsParser();

  constructor(
    private readonly peerConnection: StatsProvider,
    private readonly sessionId: number,
    private readonly peerId: string,
    private readonly role: PeerRole,
    private readonly onSample: (sample: MetricSample) => void,
    private readonly onError: (error: Error) => void,
    private readonly transformSample?: (sample: MetricSample) => MetricSample
  ) {}

  start(periodMs = 1000) {
    this.stop();
    this.timer = window.setInterval(() => void this.collect(), periodMs);
    void this.collect();
  }

  stop() {
    if (this.timer) {
      window.clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private async collect() {
    try {
      const report = await this.peerConnection.getStats();
      const parsed = this.parser.parse(report, this.peerId, this.role);
      const sample = this.transformSample?.(parsed) ?? parsed;
      this.onSample(sample);
      await postStats(this.sessionId, sample);
    } catch (error) {
      this.onError(error instanceof Error ? error : new Error(String(error)));
    }
  }
}
